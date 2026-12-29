import { createLoomMarkEditor, type LoomMarkEditor } from '@llingshu/loommark-core';
import { EditorView } from '@codemirror/view';
import '@fontsource/outfit/400.css';
import '@fontsource/outfit/600.css';
import '@fontsource/outfit/700.css';
import '@fontsource/outfit/800.css';
import '@fontsource-variable/jetbrains-mono';
// Code comments and italic tokens need the real italic face: the Shirone styles turn off synthesized italics.
import '@fontsource-variable/jetbrains-mono/wght-italic.css';
import '@llingshu/loommark-core/style.css';
import 'katex/dist/katex.min.css';
import './vscode-theme.css';
import type { HistoryCommand, HostEditorConfiguration, HostToWebview, PerformanceEvent, PresentationTheme, WebviewToHost } from '../src/protocol';
import { CommentSyncState } from '../src/comment-sync-state';
import { EditQueue } from '../src/edit-queue';
import { CommentPanel, type CommentPanelState } from './comment-panel';
import { type HostChange, installHistoryKeys, StepHistory } from './undo';
import { applyShironePresentation, createWysiwygExtension, enhanceCodeBlocks } from './wysiwyg';

declare function acquireVsCodeApi<State>(): {
  postMessage(message: WebviewToHost): void;
  getState(): State | undefined;
  setState(state: State): void;
};

type SavedState = {
  commentPanel?: CommentPanelState;
  /** Comments view only: the document the saved drafts belong to. */
  commentDocumentKey?: string;
  text?: string;
  documentRevision?: number;
  outlineCollapsed?: boolean;
  cursor?: number;
  viewport?: { scrollTop: number; anchor: number; offset: number };
};
type LinkOpenResult = { status: 'opened' | 'error'; resolvedUri?: string; error?: string };
type PasteImageResult = { relativePath?: string; error?: string };

const vscode = acquireVsCodeApi<SavedState>();
const webviewStartedAt = performance.now();
const webviewInstanceId = Math.random().toString(36).slice(2, 10);
const performanceEvents: PerformanceEvent[] = [];
const perfLog = (phase: string, detail = ''): void => {
  const event: PerformanceEvent = {
    at: new Date().toISOString(),
    phase: `webview:${phase}`,
    elapsedMs: Math.round(performance.now() - webviewStartedAt),
    detail: [`instance=${webviewInstanceId}`, detail].filter(Boolean).join(' '),
  };
  performanceEvents.push(event);
  while (performanceEvents.length > 100) performanceEvents.shift();
  vscode.postMessage({ type: 'performance', events: performanceEvents });
  console.info(`[LoomMark perf] ${event.phase} +${event.elapsedMs}ms${detail ? ` ${detail}` : ''}`);
};
perfLog('script-start');
const savedState = vscode.getState();
let lastEditorState = savedState;
let commentPanelState = savedState?.commentPanel;
const root: HTMLElement = (() => {
  const candidate = document.getElementById('loommark-root');
  if (!candidate) throw new Error('Missing #loommark-root element');
  return candidate;
})();
let editor: LoomMarkEditor | undefined;
let commentPanel: CommentPanel | undefined;
const sidebarMode = document.body.classList.contains('loommark-comments-view');
function mountNavigationButtons(outlineEnabled: boolean): void {
  if (sidebarMode) return;
  root.querySelector('.loommark-outline-native-fab')?.remove();
  root.querySelector('.loommark-discussions-fab')?.remove();
  const outlineButton = document.createElement('button');
  outlineButton.type = 'button';
  outlineButton.className = 'loommark-outline-native-fab';
  outlineButton.title = 'Open the VS Code outline';
  outlineButton.setAttribute('aria-label', outlineButton.title);
  outlineButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h11M4 18h16"/></svg>';
  outlineButton.hidden = !outlineEnabled;
  outlineButton.addEventListener('click', () => vscode.postMessage({ type: 'openOutlineView' }));
  const discussionsButton = document.createElement('button');
  discussionsButton.type = 'button';
  discussionsButton.className = 'loommark-discussions-fab';
  discussionsButton.title = 'Open the LoomMark Discussions view';
  discussionsButton.setAttribute('aria-label', discussionsButton.title);
  discussionsButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H4l2-4.2A8 8 0 1 1 20 11.5Z"/></svg>';
  discussionsButton.addEventListener('click', () => vscode.postMessage({ type: 'openDiscussionView' }));
  root.append(outlineButton, discussionsButton);
  document.body.classList.toggle('loommark-outline-disabled', !outlineEnabled);
}
// Restored with the drafts so a reloaded comments view does not mistake its first init for a
// switch to another document and discard them.
let sidebarDocumentKey: string | undefined = savedState?.commentDocumentKey;
/** Single writer for Webview state, so editor and draft updates cannot drop each other's fields. */
function persistState(next: SavedState): void {
  lastEditorState = sidebarMode ? { ...next, commentDocumentKey: sidebarDocumentKey } : next;
  vscode.setState(lastEditorState);
}
let nextSidebarSelectionId = 1;
const sidebarSelections = new Map<number, (ok: boolean) => void>();
function prepareSidebarSelection(): Promise<boolean> {
  if (!sidebarMode) return Promise.resolve(true);
  const requestId = nextSidebarSelectionId++;
  return new Promise(resolve => {
    sidebarSelections.set(requestId, resolve);
    vscode.postMessage({ type: 'sidebarSelectionRequest', requestId });
    window.setTimeout(() => { if (sidebarSelections.delete(requestId)) resolve(false); }, 15000);
  });
}
function layoutDiagnostics(): Record<string, unknown> {
  const measure = (selector: string) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      className: element.className,
      left: rect.left, right: rect.right, width: rect.width,
      clientWidth: element.clientWidth, offsetWidth: element.offsetWidth,
      scrollWidth: element.scrollWidth, scrollHeight: element.scrollHeight,
      overflowX: style.overflowX, overflowY: style.overflowY,
      paddingLeft: style.paddingLeft, paddingRight: style.paddingRight,
      marginLeft: style.marginLeft, marginRight: style.marginRight,
      scrollbarWidth: style.scrollbarWidth, scrollbarColor: style.scrollbarColor,
    };
  };
  const scroller = document.querySelector<HTMLElement>('#loommark-root > .loommark-editor-root > .cm-editor .cm-scroller');
  return {
    version: '2026-11-09-body-padding-reset',
    viewportWidth: window.innerWidth,
    visualViewportWidth: window.visualViewport?.width,
    devicePixelRatio: window.devicePixelRatio,
    bodyClass: document.body.className,
    html: measure('html'), body: measure('body'),
    root: measure('#loommark-root'), editorRoot: measure('#loommark-root > .loommark-editor-root'),
    editor: measure('#loommark-root > .loommark-editor-root > .cm-editor'),
    scroller: measure('#loommark-root > .loommark-editor-root > .cm-editor .cm-scroller'),
    webkitScrollbarWidth: scroller ? getComputedStyle(scroller, '::-webkit-scrollbar').width : null,
    webkitScrollbarButtonDisplay: scroller ? getComputedStyle(scroller, '::-webkit-scrollbar-button').display : null,
  };
}
let commentSync = new CommentSyncState();
let pendingCommentSelections = new Map<number, true>();
let applyingHostSnapshot: HostChange | undefined;
let nextPasteRequestId = 1;
const pendingPasteRequests = new Map<number, (result: PasteImageResult) => void>();
let pendingLinkRequest: ((result: LinkOpenResult) => void) | undefined;
let initialized = false;
let connected = false;
let initialConnectionTimeout: number | undefined;
const syncTimeouts = new Map<number, number>();
const createEditQueue = () => new EditQueue(({ text, baseRevision, clientRevision, steps }) => {
  vscode.postMessage({ type: 'edit', text, baseRevision, clientRevision, steps });
  clearSyncTimeout(clientRevision);
  syncTimeouts.set(clientRevision, window.setTimeout(() => {
    syncTimeouts.delete(clientRevision);
    showConnectionWarning();
    edits.release(clientRevision);
    history.forget();
  }, 8000));
});
let edits = createEditQueue();
let history = new StepHistory();
let documentRevision = 0;
/** Requests to VS Code that Core did not start count down from -1, apart from Core's revisions. */
let nextRequestRevision = -1;

/**
 * Takes text from VS Code into the editor. Core leaves it out while local changes are unsent.
 * `reveal`: it is the result of an undo or redo, so go to the place that changed.
 */
function takeHostText(source: HostChange, reveal: boolean, take: () => void): void {
  const before = editor?.getText();
  applyingHostSnapshot = source;
  try {
    take();
  } finally {
    applyingHostSnapshot = undefined;
  }
  const view = editor?.comments?.getView();
  if (reveal && view && editor?.getText() !== before) history.showHostChange(view);
}

function runHistoryCommand(command: HistoryCommand): boolean {
  // The comments view does not show its document editor; the key belongs to VS Code there.
  const view = sidebarMode ? undefined : editor?.comments?.getView();
  if (!view) return false;
  if (!history.run(command, view)) {
    edits.submit({
      text: view.state.doc.toString(),
      baseRevision: documentRevision,
      clientRevision: nextRequestRevision--,
      steps: [{ command }],
    });
  }
  return true;
}
const connectionWarningMessage = document.createElement('p');
const defaultConnectionWarning = 'LoomMark lost its connection to VS Code. The text visible here may exist only in this editor and is not confirmed on disk.';

function sendCommentSelection(requestId: number): void {
  if (!commentSync.isClean || !pendingCommentSelections.has(requestId)) return;
  pendingCommentSelections.delete(requestId);
  const selection = editor?.comments?.getView()?.state.selection.main;
  const source = editor?.getText() ?? '';
  vscode.postMessage({
    type: 'commentSelection',
    requestId,
    from: selection?.from ?? 0,
    to: selection?.to ?? 0,
    source,
  });
}

function resolveCommentSelections(): void {
  if (!commentSync.isClean) return;
  for (const requestId of pendingCommentSelections.keys()) sendCommentSelection(requestId);
}

function applyPresentationTheme(theme: PresentationTheme = 'shirone-m3'): void {
  document.body.dataset.loommarkPresentationTheme = theme;
  // Core's Shirone preset sets the root's classes, colour tokens, code styles and interactions.
  applyShironePresentation(root, theme, document.body.classList.contains('vscode-dark'));
}

applyPresentationTheme();

let latestConfiguration: HostEditorConfiguration | undefined;

function applyConfiguration(configuration: HostEditorConfiguration): void {
  latestConfiguration = configuration;
  applyPresentationTheme(configuration.presentationTheme);
  editor?.updateConfiguration({ ...configuration, outline: 'off' });
  mountNavigationButtons(configuration.outline !== 'off');
  editor?.refresh();
  commentPanel?.updateConfiguration(configuration);
  requestAnimationFrame(() => enhanceCodeBlocks(root));
}

// VS Code switches `vscode-light` / `vscode-dark` on <body> while the Webview stays open. The
// Shirone M3 scheme, code previews and comment composers are derived from that class, so a live
// theme change must re-run the configuration path; otherwise light tokens remain on a dark page.
let bodyIsDark = document.body.classList.contains('vscode-dark');
new MutationObserver(() => {
  const dark = document.body.classList.contains('vscode-dark');
  if (dark === bodyIsDark) return;
  bodyIsDark = dark;
  perfLog('color-theme-changed', dark ? 'dark' : 'light');
  if (latestConfiguration) applyConfiguration(latestConfiguration);
  else applyPresentationTheme();
}).observe(document.body, { attributes: true, attributeFilter: ['class'] });

root.addEventListener('click', event => {
  const target = event.target instanceof Element ? event.target : null;
  const marker = target?.closest<HTMLElement>(
    '.cm-loommark-shirone-wysiwyg-body-preview .lm-comment-anchor[data-comment-thread], '
    + '.cm-loommark-shirone-wysiwyg-body-preview .lm-comment-block[data-comment-thread]',
  );
  if (!marker || !root.contains(marker)) return;
  if (marker.classList.contains('lm-comment-block') && target?.closest('a,button,input,select,textarea,summary')) return;
  const id = marker.dataset.commentThread;
  if (!id || !editor?.comments?.getModel().threads.some(thread => thread.id === id)) return;
  event.preventDefault();
  event.stopPropagation();
  if (commentPanel) commentPanel.open(id);
  else vscode.postMessage({ type: 'commentOpen', threadId: id });
}, true);

const connectionWarning = document.createElement('section');
connectionWarning.className = 'loommark-connection-warning';
connectionWarning.hidden = true;
connectionWarning.setAttribute('role', 'alert');
connectionWarning.tabIndex = -1;
connectionWarning.innerHTML = `
  <strong>Markdown has not been saved</strong>
  <div class="loommark-connection-warning-actions">
    <button type="button" data-loommark-copy-recovery>Copy recovery text</button>
    <button type="button" data-loommark-retry-connection>Retry connection</button>
  </div>
`;
connectionWarningMessage.textContent = defaultConnectionWarning;
connectionWarning.querySelector('.loommark-connection-warning-actions')?.before(connectionWarningMessage);
root.append(connectionWarning);

function clearInitialConnectionTimeout(): void {
  if (initialConnectionTimeout !== undefined) {
    window.clearTimeout(initialConnectionTimeout);
    initialConnectionTimeout = undefined;
  }
}

function clearSyncTimeout(clientRevision: number): void {
  const timeout = syncTimeouts.get(clientRevision);
  if (timeout !== undefined) window.clearTimeout(timeout);
  syncTimeouts.delete(clientRevision);
}

function clearAllSyncTimeouts(): void {
  for (const clientRevision of syncTimeouts.keys()) clearSyncTimeout(clientRevision);
}

function requestInitialization(reason = 'startup'): void {
  perfLog('ready-sent', `reason=${reason}`);
  vscode.postMessage({ type: 'ready' });
}

function showConnectionWarning(detail = defaultConnectionWarning): void {
  connected = false;
  perfLog('connection-warning-shown', detail);
  root.classList.add('loommark-sync-offline');
  connectionWarningMessage.textContent = detail;
  connectionWarning.hidden = false;
  connectionWarning.focus({ preventScroll: true });
}

function hideConnectionWarning(): void {
  const wasConnected = connected;
  connected = true;
  if (!wasConnected) perfLog('connection-restored');
  root.classList.remove('loommark-sync-offline');
  connectionWarning.hidden = true;
}

connectionWarning.querySelector<HTMLButtonElement>('[data-loommark-copy-recovery]')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(editor?.getText() ?? savedState?.text ?? '');
  } catch {
    // The visible warning remains; a browser clipboard denial must not look like a successful copy.
    return;
  }
});
connectionWarning.querySelector<HTMLButtonElement>('[data-loommark-retry-connection]')?.addEventListener('click', () => {
  requestInitialization('retry-button');
});

// Do not leave a newly reloaded Webview as an apparently-editable blank surface while waiting for
// its extension host to attach.
initialConnectionTimeout = window.setTimeout(() => {
  if (!initialized) showConnectionWarning();
}, 8000);

window.addEventListener('message', (event: MessageEvent<HostToWebview>) => {
  const message = event.data;
  if (message.type === 'init') {
    const switchedSidebarDocument = sidebarMode && sidebarDocumentKey !== message.documentKey;
    if (switchedSidebarDocument) {
      commentPanelState = undefined;
      sidebarDocumentKey = message.documentKey;
    }
    perfLog('init-received', `textLength=${message.text.length}`);
    clearInitialConnectionTimeout();
    clearAllSyncTimeouts();
    pendingCommentSelections.clear();
    commentSync = new CommentSyncState();
    edits = createEditQueue();
    history = new StepHistory();
    documentRevision = message.revision;
    initialized = true;
    if (!switchedSidebarDocument) commentPanelState = commentPanel?.getDraftState() ?? commentPanelState;
    commentPanel?.destroy();
    editor?.destroy();
    latestConfiguration = message;
    applyPresentationTheme(message.presentationTheme);
    const editorStartedAt = performance.now();
    editor = createLoomMarkEditor(root, {
      ...message,
      outline: 'off',
      documentRevision: message.revision,
      initialOutlineCollapsed: savedState?.outlineCollapsed,
      initialCursor: savedState?.cursor,
      initialViewport: savedState?.viewport,
      onSync(text, baseRevision, clientRevision) {
        commentSync.beginSync(clientRevision);
        const doc = editor?.comments?.getView()?.state.doc;
        edits.submit({ text, baseRevision, clientRevision, steps: doc ? history.take(doc) : [{ text }] });
      },
      onPasteImage(data, mimeType) {
        return new Promise((resolve) => {
          const requestId = nextPasteRequestId++;
          pendingPasteRequests.set(requestId, resolve);
          vscode.postMessage({ type: 'pasteImage', requestId, data, mimeType });
        });
      },
      onOpenLink(href, wiki) {
        return new Promise((resolve) => {
          pendingLinkRequest = resolve;
          vscode.postMessage({ type: 'openLink', href, wiki });
        });
      },
      onStateChange(state) {
        persistState({ ...state, commentPanel: commentPanelState });
      },
      comments: {
        onOpen(thread) {
          if (commentPanel) commentPanel.open(thread.id);
          else vscode.postMessage({ type: 'commentOpen', threadId: thread.id });
        },
      },
      extensions: [
        createWysiwygExtension(),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applyingHostSnapshot) commentSync.markLocalChange();
          history.record(update, applyingHostSnapshot);
        }),
      ],
    });
    if (sidebarMode && editor.comments) commentPanel = new CommentPanel(
      root,
      editor.comments,
      (href, wiki) => new Promise(resolve => {
        pendingLinkRequest = resolve;
        vscode.postMessage({ type: 'openLink', href, wiki });
      }),
      message,
      message.resourceBase,
      message.wikiFiles,
      commentPanelState,
      state => {
        commentPanelState = state;
        // Persist drafts on their own: VS Code disposes a collapsed comments view and restores
        // only this state, independent of whether the editor has reported any.
        persistState({ ...lastEditorState, commentPanel: state });
      },
      prepareSidebarSelection,
    );
    mountNavigationButtons(message.outline !== 'off');
    perfLog('editor-created', `duration=${Math.round(performance.now() - editorStartedAt)}ms`);
    root.append(connectionWarning);
    hideConnectionWarning();
    requestAnimationFrame(() => enhanceCodeBlocks(root));
    requestAnimationFrame(() => requestAnimationFrame(() => perfLog('first-frame')));
  } else if (message.type === 'configuration') {
    perfLog('configuration-received');
    applyConfiguration(message);
  } else if (message.type === 'ack') {
    clearSyncTimeout(message.clientRevision);
    hideConnectionWarning();
    const { settled, baseRevision } = edits.acknowledge(message, editor?.getText() ?? message.text);
    documentRevision = baseRevision;
    takeHostText('sync', message.clientRevision < 0, () => {
      for (const clientRevision of settled) {
        editor?.acknowledgeSync(clientRevision, baseRevision, message.text);
        commentSync.acknowledge(clientRevision);
      }
      // Core does not know the requests it did not start, so it has not taken their result.
      if (message.clientRevision < 0) editor?.setText(message.text, baseRevision);
    });
    resolveCommentSelections();
  } else if (message.type === 'syncError') {
    clearSyncTimeout(message.clientRevision);
    showConnectionWarning(`VS Code rejected this edit: ${message.error} The visible text is not confirmed on disk.`);
    edits.release(message.clientRevision);
    history.forget();
  } else if (message.type === 'documentChanged') {
    takeHostText(message.command ?? 'edit', message.command !== undefined, () => editor?.setText(message.text, message.documentRevision));
    if (editor?.getText() === message.text) documentRevision = message.documentRevision;
  } else if (message.type === 'sidebarSelection') {
    const resolve = sidebarSelections.get(message.requestId);
    sidebarSelections.delete(message.requestId);
    if (!resolve) return;
    const view = editor?.comments?.getView();
    if (message.error || !view || editor?.getText() !== message.source || message.from === message.to) { resolve(false); return; }
    view.dispatch({ selection: { anchor: message.from, head: message.to } });
    resolve(true);
  } else if (message.type === 'sidebarEmpty') {
    for (const resolve of sidebarSelections.values()) resolve(false);
    sidebarSelections.clear();
    commentPanel?.destroy(); commentPanel = undefined;
    editor?.destroy(); editor = undefined;
    root.replaceChildren();
    const empty = document.createElement('p'); empty.className = 'lmp-empty';
    empty.textContent = 'Open a LoomMark document to see its discussions here.'; root.append(empty);
  } else if (message.type === 'revealHeading') {
    editor?.revealHeadingByOrdinal(message.ordinal);
  } else if (message.type === 'wikiFilesChanged') {
    perfLog('wiki-files-received', `count=${message.wikiFiles.length}`);
    editor?.setWikiFiles(message.wikiFiles);
    commentPanel?.updateWikiFiles(message.wikiFiles);
  } else if (message.type === 'requestCommentSelection') {
    pendingCommentSelections.set(message.requestId, true);
    sendCommentSelection(message.requestId);
  } else if (message.type === 'cancelCommentSelection') {
    pendingCommentSelections.delete(message.requestId);
  } else if (message.type === 'composeComment') {
    if (commentPanel) void commentPanel.create();
    else vscode.postMessage({ type: 'openDiscussionComposer' });
  } else if (message.type === 'selectComment') {
    if (commentPanel) commentPanel.open(message.threadId);
    else editor?.comments?.select(message.threadId, true);
  } else if (message.type === 'linkOpenResult') {
    pendingLinkRequest?.(message);
    pendingLinkRequest = undefined;
  } else if (message.type === 'imagePasteResult') {
    const resolve = pendingPasteRequests.get(message.requestId);
    pendingPasteRequests.delete(message.requestId);
    resolve?.(message);
  } else if (message.type === 'requestDiagnostics') {
    const report = JSON.stringify({ core: editor?.getDiagnosticsReport(), layout: layoutDiagnostics() }, null, 2);
    vscode.postMessage({ type: 'diagnostics', report });
  }
});

installHistoryKeys({
  document,
  mac: /Mac|iPhone|iPad/.test(navigator.platform),
  run: runHistoryCommand,
  isDocumentEditor: (target) => target !== null && editor?.comments?.getView()?.contentDOM === target,
});

window.addEventListener('focus', () => {
  if (!connected) requestInitialization('window-focus');
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !connected) requestInitialization('visibility-restored');
});

requestInitialization();
