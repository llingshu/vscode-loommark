import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import {
  appendComment,
  createCommentThread,
  deleteComment,
  deleteCommentThread,
  editComment,
  parseComments,
  reattachCommentThread,
  renumberComment,
  setCommentColor,
  setThreadStatus,
  singleSplice,
  type CommentModel,
} from '@llingshu/loommark-core/pure';
import type { HostToWebview, WebviewToHost } from './protocol';
import { buildCommentParentMap, buildCommentTree, commentTreeContextValue, commentTreeTooltip, type CommentTreeNode } from './comment-view-model';

type CommentSelection = Extract<WebviewToHost, { type: 'commentSelection' }>;
type ActiveCommentEditor = { document: vscode.TextDocument; panel: vscode.WebviewPanel };
type ThreadContext = { node: CommentTreeNode; model: CommentModel; source: string; document: vscode.TextDocument; panel: vscode.WebviewPanel; version: number };
type PendingSelection = {
  panel: vscode.WebviewPanel;
  resolve: (selection: CommentSelection) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

function isTreeNode(value: unknown): value is CommentTreeNode {
  return Boolean(value && typeof value === 'object'
    && typeof (value as CommentTreeNode).kind === 'string'
    && typeof (value as CommentTreeNode).id === 'string');
}

function newId(prefix: 't' | 'c'): string {
  return `${prefix}${randomUUID().replaceAll('-', '')}`;
}

export class CommentTreeProvider implements vscode.TreeDataProvider<CommentTreeNode>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<CommentTreeNode | undefined>();
  readonly onDidChangeTreeData = this.changeEmitter.event;
  private document: vscode.TextDocument | undefined;
  private panel: vscode.WebviewPanel | undefined;
  private roots: CommentTreeNode[] = [];
  private parentById = new Map<string, CommentTreeNode>();
  private treeView: vscode.TreeView<CommentTreeNode> | undefined;
  private nextRequestId = 1;
  private readonly pendingSelections = new Map<number, PendingSelection>();

  attachTreeView(treeView: vscode.TreeView<CommentTreeNode>): void {
    this.treeView = treeView;
  }

  setActiveDocument(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
    this.document = document;
    this.panel = panel;
    this.refresh();
  }

  updateDocument(document: vscode.TextDocument): void {
    if (document.uri.toString() !== this.document?.uri.toString()) return;
    this.document = document;
    this.refresh();
  }

  clearPanel(panel: vscode.WebviewPanel): void {
    this.rejectPanelSelections(panel, new Error('LoomMark editor was closed.'));
    if (this.panel !== panel) return;
    this.document = undefined;
    this.panel = undefined;
    this.roots = [];
    this.parentById.clear();
    this.changeEmitter.fire(undefined);
  }

  getActiveEditor(): ActiveCommentEditor | undefined {
    return this.document && this.panel ? { document: this.document, panel: this.panel } : undefined;
  }

  acceptSelection(panel: vscode.WebviewPanel, selection: CommentSelection): void {
    const pending = this.pendingSelections.get(selection.requestId);
    if (!pending || pending.panel !== panel) return;
    clearTimeout(pending.timeout);
    this.pendingSelections.delete(selection.requestId);
    pending.resolve(selection);
  }

  async requestSelection(panel: vscode.WebviewPanel): Promise<CommentSelection> {
    const requestId = this.nextRequestId++;
    return new Promise<CommentSelection>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingSelections.delete(requestId);
        void Promise.resolve(panel.webview.postMessage({ type: 'cancelCommentSelection', requestId } satisfies HostToWebview)).catch(() => false);
        reject(new Error('Timed out while reading the current Webview selection.'));
      }, 15000);
      this.pendingSelections.set(requestId, { panel, resolve, reject, timeout });
      void panel.webview.postMessage({ type: 'requestCommentSelection', requestId } satisfies HostToWebview)
        .then((delivered) => {
          if (!delivered && this.pendingSelections.has(requestId)) {
            clearTimeout(timeout);
            this.pendingSelections.delete(requestId);
            void Promise.resolve(panel.webview.postMessage({ type: 'cancelCommentSelection', requestId } satisfies HostToWebview)).catch(() => false);
            reject(new Error('Could not reach the LoomMark editor.'));
          }
        }, (error: unknown) => {
          if (!this.pendingSelections.has(requestId)) return;
          clearTimeout(timeout);
          this.pendingSelections.delete(requestId);
          void Promise.resolve(panel.webview.postMessage({ type: 'cancelCommentSelection', requestId } satisfies HostToWebview)).catch(() => false);
          reject(error instanceof Error ? error : new Error(String(error)));
        });
    });
  }

  async revealThread(threadId: string): Promise<void> {
    const thread = this.roots.find((node) => node.kind === 'thread' && node.threadId === threadId);
    if (!thread) return;
    try {
      await this.treeView?.reveal(thread, { select: true, focus: true, expand: true });
    } catch (error) {
      console.warn('LoomMark could not reveal the comment tree item.', error);
    } finally {
      if (this.panel) await Promise.resolve(this.panel.webview.postMessage({ type: 'selectComment', threadId } satisfies HostToWebview)).catch(() => false);
    }
  }

  async selectThread(threadId: string): Promise<void> {
    if (!this.panel || !this.document) {
      void vscode.window.showInformationMessage('Open a LoomMark Markdown editor to navigate to a comment.');
      return;
    }
    await this.panel.webview.postMessage({ type: 'selectComment', threadId } satisfies HostToWebview);
  }

  getTreeItem(node: CommentTreeNode): vscode.TreeItem {
    const item = new vscode.TreeItem(
      node.label,
      node.children.length ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None,
    );
    item.id = node.id;
    item.description = node.description;
    item.tooltip = commentTreeTooltip(node);
    item.contextValue = commentTreeContextValue(node);
    item.iconPath = new vscode.ThemeIcon(node.kind === 'diagnostics' || node.kind === 'diagnostic'
      ? 'warning'
      : node.kind === 'thread'
        ? node.orphan ? 'comment-unresolved' : node.status === 'resolved' ? 'check' : 'comment-discussion'
        : 'comment');
    if ((node.kind === 'thread' || node.kind === 'message') && node.threadId) {
      item.command = {
        command: 'loommark.selectComment',
        title: 'Show Comment',
        arguments: [node.threadId],
      };
    }
    return item;
  }

  getChildren(node?: CommentTreeNode): CommentTreeNode[] {
    return node?.children ?? this.roots;
  }

  getParent(node: CommentTreeNode): CommentTreeNode | undefined {
    return this.parentById.get(node.id);
  }

  registerCommands(): vscode.Disposable[] {
    return [
      vscode.commands.registerCommand('loommark.addComment', () => this.reportError(() => this.addComment())),
      vscode.commands.registerCommand('loommark.selectComment', (threadId: string) => this.selectThread(threadId)),
      vscode.commands.registerCommand('loommark.reattachComment', (node: unknown) => this.reportError(() => this.reattachThread(node))),
      vscode.commands.registerCommand('loommark.replyComment', (node: unknown) => this.reportError(() => this.replyComment(node))),
      vscode.commands.registerCommand('loommark.editComment', (node: unknown) => this.reportError(() => this.editMessage(node))),
      vscode.commands.registerCommand('loommark.deleteComment', (node: unknown) => this.reportError(() => this.deleteMessage(node))),
      vscode.commands.registerCommand('loommark.deleteCommentThread', (node: unknown) => this.reportError(() => this.deleteThread(node))),
      vscode.commands.registerCommand('loommark.toggleCommentStatus', (node: unknown) => this.reportError(() => this.toggleStatus(node))),
      vscode.commands.registerCommand('loommark.setCommentColor', (node: unknown) => this.reportError(() => this.setColor(node))),
      vscode.commands.registerCommand('loommark.renumberComment', (node: unknown) => this.reportError(() => this.renumber(node))),
    ];
  }

  dispose(): void {
    for (const [requestId, pending] of this.pendingSelections) {
      clearTimeout(pending.timeout);
      void Promise.resolve(pending.panel.webview.postMessage({ type: 'cancelCommentSelection', requestId } satisfies HostToWebview)).catch(() => false);
      pending.reject(new Error('LoomMark comment view was disposed.'));
    }
    this.pendingSelections.clear();
    this.changeEmitter.dispose();
  }

  private refresh(): void {
    this.roots = this.document ? buildCommentTree(parseComments(this.document.getText())) : [];
    this.parentById = buildCommentParentMap(this.roots);
    this.changeEmitter.fire(undefined);
  }

  private rejectPanelSelections(panel: vscode.WebviewPanel, error: Error): void {
    for (const [requestId, pending] of this.pendingSelections) {
      if (pending.panel !== panel) continue;
      clearTimeout(pending.timeout);
      this.pendingSelections.delete(requestId);
      void Promise.resolve(panel.webview.postMessage({ type: 'cancelCommentSelection', requestId } satisfies HostToWebview)).catch(() => false);
      pending.reject(error);
    }
  }

  private requireActive(): ActiveCommentEditor | undefined {
    const active = this.getActiveEditor();
    if (!active) void vscode.window.showInformationMessage('Open a LoomMark Markdown editor first.');
    return active;
  }

  private async threadFor(node: unknown): Promise<ThreadContext | undefined> {
    if (!isTreeNode(node) || !node.threadId || (node.kind !== 'thread' && node.kind !== 'message')) {
      void vscode.window.showInformationMessage('Select a comment thread or message first.');
      return undefined;
    }
    const active = this.requireActive();
    if (!active) return undefined;
    const selection = await this.requestSelection(active.panel);
    if (active.document.getText() !== selection.source) {
      throw new Error('The Markdown changed while synchronizing the editor. Run the comment command again.');
    }
    const source = selection.source;
    const model = parseComments(source);
    if (model.diagnostics.length) {
      void vscode.window.showWarningMessage(`Fix the ${model.diagnostics.length} comment diagnostic(s) before editing threads.`);
      return undefined;
    }
    if (!model.threads.some((thread) => thread.id === node.threadId)) {
      void vscode.window.showInformationMessage('That comment thread no longer exists. Refresh the Comments view and try again.');
      return undefined;
    }
    return { node, model, source, document: active.document, panel: active.panel, version: active.document.version };
  }

  private async applyThreadSource(context: ThreadContext, nextSource: string): Promise<void> {
    const current = await this.requestSelection(context.panel);
    if (current.source !== context.source || context.document.getText() !== current.source) {
      throw new Error('The Markdown changed while the comment command was open. Run it again.');
    }
    await this.applySource(context.document, nextSource, context.version, context.source);
  }

  private async reportError(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      void vscode.window.showErrorMessage(`LoomMark comment operation failed: ${String(error)}`);
    }
  }

  private async addComment(): Promise<void> {
    const active = this.requireActive();
    if (!active) return;
    const version = active.document.version;
    let selection = await this.requestSelection(active.panel);
    if (active.document.getText() !== selection.source) {
      throw new Error('The Markdown changed while reading the selection. Run Add Comment again.');
    }
    if (selection.from === selection.to) throw new Error('Select text or a complete block before adding a comment.');
    const body = await vscode.window.showInputBox({ prompt: 'New comment', placeHolder: 'Write a comment' });
    if (body === undefined) return;
    const latest = await this.requestSelection(active.panel);
    if (latest.source !== selection.source || active.document.getText() !== latest.source) {
      throw new Error('The Markdown changed while the comment dialog was open. Run Add Comment again.');
    }
    selection = latest;
    const next = createCommentThread(selection.source, selection.from, selection.to, {
      id: newId('c'), thread: newId('t'), body,
    });
    await this.applySource(active.document, next, version, selection.source);
  }

  private async reattachThread(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context) return;
    if (context.node.kind !== 'thread' || !context.node.orphan) {
      throw new Error('Only an orphaned thread can be reattached.');
    }
    const selection = await this.requestSelection(context.panel);
    if (context.document.version !== context.version && context.document.getText() !== selection.source) {
      throw new Error('The Markdown changed while reading the selection. Run Attach Comment to Selection again.');
    }
    if (selection.from === selection.to) throw new Error('Select text in the paragraph that should own this comment.');
    const next = reattachCommentThread(selection.source, context.node.threadId!, selection.from, selection.to);
    await this.applyThreadSource(context, next);
  }

  private async replyComment(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context) return;
    const selected = context.node.kind === 'message'
      ? context.model.threads.find((thread) => thread.id === context.node.threadId)?.messages.find((message) => message.id === context.node.messageId)
      : undefined;
    const body = await vscode.window.showInputBox({ prompt: 'Reply to comment', placeHolder: 'Write a reply' });
    if (body === undefined) return;
    const next = appendComment(context.source, {
      id: newId('c'), thread: context.node.threadId!, body,
      ...(selected ? { replyTo: selected.id } : {}),
    });
    await this.applyThreadSource(context, next);
  }

  private async editMessage(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context || context.node.kind !== 'message' || !context.node.messageId) return;
    const thread = context.model.threads.find((candidate) => candidate.id === context.node.threadId);
    const message = thread?.messages.find((candidate) => candidate.id === context.node.messageId);
    if (!message) return;
    const body = await vscode.window.showInputBox({ prompt: 'Edit comment', value: message.body });
    if (body === undefined) return;
    await this.applyThreadSource(context, editComment(context.source, context.node.threadId!, message.id, body));
  }

  private async deleteMessage(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context || context.node.kind !== 'message' || !context.node.messageId) return;
    const confirmation = await vscode.window.showWarningMessage('Delete this comment?', { modal: true }, 'Delete');
    if (confirmation !== 'Delete') return;
    await this.applyThreadSource(context, deleteComment(context.source, context.node.threadId!, context.node.messageId));
  }

  private async deleteThread(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context) return;
    const confirmation = await vscode.window.showWarningMessage('Delete this entire comment thread?', { modal: true }, 'Delete Thread');
    if (confirmation !== 'Delete Thread') return;
    await this.applyThreadSource(context, deleteCommentThread(context.source, context.node.threadId!));
  }

  private async toggleStatus(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context) return;
    const thread = context.model.threads.find((candidate) => candidate.id === context.node.threadId);
    if (!thread) return;
    const status = thread.status === 'resolved' ? 'open' : 'resolved';
    await this.applyThreadSource(context, setThreadStatus(context.source, thread.id, status));
  }

  private async setColor(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context) return;
    const color = await vscode.window.showInputBox({
      prompt: 'Thread color (hex)', value: '#2563eb', placeHolder: '#2563eb',
      validateInput: (value) => /^#[0-9a-f]{6}$/i.test(value) ? undefined : 'Enter a six-digit hex color such as #2563eb.',
    });
    if (color === undefined) return;
    await this.applyThreadSource(context, setCommentColor(context.source, context.node.threadId!, color));
  }

  private async renumber(argument: unknown): Promise<void> {
    const context = await this.threadFor(argument);
    if (!context) return;
    const value = await vscode.window.showInputBox({
      prompt: 'Positive display number', value: String(context.model.threads.find((thread) => thread.id === context.node.threadId)?.displayNumber ?? ''),
      validateInput: (text) => /^[1-9]\d*$/.test(text) && Number.isSafeInteger(Number(text)) ? undefined : 'Enter a positive integer.',
    });
    if (value === undefined) return;
    await this.applyThreadSource(context, renumberComment(context.source, context.node.threadId!, Number(value)));
  }

  private async applySource(document: vscode.TextDocument, nextSource: string, expectedVersion: number, expectedSource: string): Promise<void> {
    if (document.version !== expectedVersion && document.getText() !== expectedSource) {
      throw new Error('The Markdown changed before the comment edit could be applied.');
    }
    const current = document.getText();
    const splice = singleSplice(current, nextSource);
    if (!splice) return;
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, new vscode.Range(document.positionAt(splice.from), document.positionAt(splice.to)), splice.insert);
    if (!await vscode.workspace.applyEdit(edit)) throw new Error('VS Code rejected the Markdown edit.');
    this.updateDocument(document);
  }
}
