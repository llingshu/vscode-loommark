import { createLoomMarkEditor, type CommentController, type CommentThread, type EditorConfiguration, type LoomMarkEditor } from '@llingshu/loommark-core';
import { Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { buildCommentTree } from '../src/comment-view-model';
import type { HostEditorConfiguration, PresentationTheme } from '../src/protocol';
import './comment-panel.css';
import { applyShironePresentation, createWysiwygExtension, enhanceCodeBlocks, renderCommentComponents, warmCodePreviews } from './wysiwyg';

const paths: Record<string, string> = {
  number: 'M5 3 3 21M15 3l-2 18M1 9h19M0 15h19',
  color: 'm14 3 7 7-10 10H4v-7ZM11 6l7 7M3 21h6',
  delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  locate: 'M12 2v4M12 18v4M2 12h4M18 12h4M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  resolve: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7 12l3 3 7-7',
  close: 'm6 6 12 12M6 18 18 6',
  collapse: 'm15 18-6-6 6-6',
  expand: 'm9 18 6-6-6-6',
  reply: 'M4 4v8a4 4 0 0 0 4 4h12m-5-5 5 5-5 5',
  add: 'M12 5v14M5 12h14',
  comment: 'M20 11.5a8 8 0 0 1-8 8H4l2-4.2A8 8 0 1 1 20 11.5Z',
};
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name] ?? paths.reply); svg.append(path); return svg;
}
function button(label: string, action: () => void, glyph?: string): HTMLButtonElement {
  const b = el('button', glyph ? 'lmp-icon' : 'lmp-link', glyph ? undefined : label);
  b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
  if (glyph) b.append(icon(glyph)); b.addEventListener('click', action); return b;
}
type MarkdownNode = { type: string; value?: string; url?: string; alt?: string | null; ordered?: boolean | null; children?: MarkdownNode[] };
function renderCommentBody(source: string, theme: PresentationTheme, openLink: (href: string) => void): HTMLElement {
  const root = el('div', theme === 'shirone-m3' ? 'custom-md lmp-comment-body' : 'lmp-comment-body');
  const render = (node: MarkdownNode): Node => {
    if (node.type === 'text' || node.type === 'html') return document.createTextNode(node.value ?? '');
    const tags: Record<string, string> = { paragraph: 'p', strong: 'strong', emphasis: 'em', inlineCode: 'code', code: 'pre', blockquote: 'blockquote', list: node.ordered ? 'ol' : 'ul', listItem: 'li', break: 'br', heading: 'strong', thematicBreak: 'hr' };
    if (node.type === 'link') {
      const link = el('a');
      if (node.url && !/^(javascript|data|vbscript):/i.test(node.url)) {
        link.href = '#'; link.addEventListener('click', event => { event.preventDefault(); openLink(node.url!); });
      }
      for (const child of node.children ?? []) link.append(render(child)); return link;
    }
    if (node.type === 'image') return document.createTextNode(node.alt || node.url || '');
    const target = document.createElement(tags[node.type] ?? 'span');
    if (node.value) target.textContent = node.value;
    for (const child of node.children ?? []) target.append(render(child));
    return target;
  };
  const appendMarkdown = (segment: string): void => {
    for (const node of fromMarkdown(segment).children) root.append(render(node));
  };
  let cursor = 0;
  for (const block of renderCommentComponents(source)) {
    appendMarkdown(source.slice(cursor, block.from));
    const template = document.createElement('template');
    template.innerHTML = block.html;
    root.append(template.content);
    cursor = block.to;
  }
  appendMarkdown(source.slice(cursor));
  return root;
}
export type Composer = { key: string; thread?: string; message?: string; replyTo?: string; from?: number; to?: number; source: string; body: string };
export type CommentPanelState = { drafts: Composer[] };
export class CommentPanel {
  private readonly rail = el('aside', 'lmp-rail');
  private readonly floating = el('aside', 'lmp-floating');
  private readonly toggle: HTMLButtonElement;
  private readonly error = el('p', 'lmp-error');
  private active: string | undefined;
  private filter = 'all';
  private composer: Composer | undefined;
  private readonly drafts = new Map<string, Composer>();
  private readonly miniEditors = new Map<HTMLElement, LoomMarkEditor>();
  private contextMenu: HTMLElement | undefined;
  private tools: { thread: string; kind: 'number' | 'color' | 'delete' | 'deleteMessage'; message?: string } | undefined;
  private readonly unsubscribe: () => void;
  private floatPosition: { x: number; y: number } | undefined;
  private drag: { dx: number; dy: number } | undefined;
  private readonly onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') { this.closeContextMenu(); this.closeFloat(); } };
  private readonly onDocumentPointer = (event: PointerEvent): void => {
    if (this.contextMenu && !(event.target instanceof Node && this.contextMenu.contains(event.target))) this.closeContextMenu();
  };
  private readonly onOutlineOpen = (event: MouseEvent): void => {
    if (window.innerWidth >= 1120 || !this.root.classList.contains('lmp-sidebar-open') ||
        !(event.target instanceof Element) || !event.target.closest('.loommark-outline-fab')) return;
    this.root.classList.remove('lmp-sidebar-open');
    this.updateToggle(false);
    this.render();
  };
  private readonly onMove = (event: PointerEvent): void => {
    if (!this.drag) return;
    const x = Math.max(8, Math.min(window.innerWidth - Math.min(380, window.innerWidth - 16) - 8, event.clientX - this.drag.dx));
    const y = Math.max(8, Math.min(window.innerHeight - 80, event.clientY - this.drag.dy));
    this.floatPosition = { x, y }; this.floating.style.left = `${x}px`; this.floating.style.top = `${y}px`;
  };
  private readonly onUp = (): void => { this.drag = undefined; };
  constructor(
    private readonly root: HTMLElement,
    private readonly controller: CommentController,
    private readonly openLink: (href: string, wiki: boolean) => Promise<{ status: 'opened' | 'error'; resolvedUri?: string; error?: string }>,
    private configuration: HostEditorConfiguration,
    private readonly resourceBase: string,
    private wikiFiles: string[],
    state?: CommentPanelState,
    private readonly onDraftState: (state: CommentPanelState) => void = () => {},
    private readonly prepareSelection: () => Promise<boolean> = async () => true,
  ) {
    for (const draft of state?.drafts ?? []) {
      if (draft && typeof draft.key === 'string' && typeof draft.body === 'string' && typeof draft.source === 'string') this.drafts.set(draft.key, { ...draft });
    }
    this.rail.setAttribute('aria-label', '批注侧栏'); this.floating.setAttribute('aria-label', '批注浮窗'); this.floating.hidden = true;
    this.toggle = button('收起批注侧栏', () => {
      const open = !this.root.classList.contains('lmp-sidebar-open');
      if (open && window.innerWidth < 1120 && !this.root.classList.contains('outline-collapsed')) {
        this.root.querySelector<HTMLButtonElement>('.loommark-outline-toggle')?.click();
      }
      this.root.classList.toggle('lmp-sidebar-open', open);
      this.updateToggle(open);
      this.render();
    }, 'collapse');
    this.toggle.classList.add('lmp-toggle'); this.toggle.setAttribute('aria-expanded', 'true');
    root.classList.add('lmp-sidebar-open'); root.append(this.rail, this.floating, this.toggle);
    this.error.setAttribute('role', 'alert');
    this.unsubscribe = controller.subscribe(() => this.render());
    root.addEventListener('click', this.onOutlineOpen, true);
    window.addEventListener('keydown', this.onKey); window.addEventListener('pointermove', this.onMove); window.addEventListener('pointerup', this.onUp);
    document.addEventListener('pointerdown', this.onDocumentPointer, true);
    this.render();
  }
  getDraftState(): CommentPanelState { return { drafts: Array.from(this.drafts.values(), draft => ({ ...draft })) }; }
  updateConfiguration(configuration: HostEditorConfiguration): void {
    const authorVisibilityChanged = this.configuration.commentShowAuthor !== configuration.commentShowAuthor;
    const presentationChanged = this.configuration.presentationTheme !== configuration.presentationTheme;
    this.configuration = configuration;
    for (const [host, mini] of this.miniEditors) {
      host.dataset.loommarkPresentationTheme = configuration.presentationTheme;
      applyShironePresentation(host, configuration.presentationTheme ?? 'shirone-m3', document.body.classList.contains('vscode-dark'));
      mini.updateConfiguration(this.miniConfiguration());
      mini.refresh();
      requestAnimationFrame(() => enhanceCodeBlocks(host));
    }
    if (authorVisibilityChanged || presentationChanged) this.render();
  }
  updateWikiFiles(wikiFiles: string[]): void {
    this.wikiFiles = wikiFiles;
    for (const mini of this.miniEditors.values()) mini.setWikiFiles(wikiFiles);
  }
  destroy(): void {
    this.closeContextMenu();
    this.destroyMiniEditors();
    this.unsubscribe(); this.rail.remove(); this.floating.remove(); this.toggle.remove(); this.root.classList.remove('lmp-sidebar-open');
    this.root.removeEventListener('click', this.onOutlineOpen, true);
    window.removeEventListener('keydown', this.onKey); window.removeEventListener('pointermove', this.onMove); window.removeEventListener('pointerup', this.onUp);
    document.removeEventListener('pointerdown', this.onDocumentPointer, true);
  }
  open(id: string): void {
    const view = this.controller.getView();
    const badge = Array.from(view?.dom.querySelectorAll<HTMLElement>('.lm-comment-badge') ?? []).find(node => node.dataset.commentThread === id);
    if (badge) {
      const rect = badge.getBoundingClientRect();
      this.floatPosition = { x: Math.max(8, Math.min(window.innerWidth - Math.min(380, window.innerWidth - 16) - 8, rect.left)), y: Math.max(8, Math.min(window.innerHeight - 300, rect.bottom + 12)) };
    }
    this.active = id; this.composer = Array.from(this.drafts.values()).reverse().find(draft => draft.thread === id); this.tools = undefined; this.controller.select(id);
    if (!document.body.classList.contains('loommark-comments-view')) this.floating.hidden = false;
    this.render();
    if (document.body.classList.contains('loommark-comments-view')) {
      const reducedMotion = document.body.classList.contains('vscode-reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.rail.querySelector<HTMLElement>(`[data-thread-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }
  async create(): Promise<void> {
    if (!await this.prepareSelection()) { this.fail('无法读取正文选区，请先激活 LoomMark 编辑器。'); return; }
    const range = this.controller.getView()?.state.selection.main;
    if (!range || range.empty) { this.fail('请先在正文选择需要批注的文字或完整组件。'); return; }
    this.active = undefined; this.tools = undefined;
    this.composer = { key: 'new', from: range.from, to: range.to, source: this.controller.getSource(), body: this.drafts.get('new')?.body ?? '' };
    this.drafts.set('new', this.composer);
    if (!document.body.classList.contains('loommark-comments-view')) this.floating.hidden = false;
    this.render(); this.focusComposer(document.body.classList.contains('loommark-comments-view') ? this.rail : this.floating, this.composer.key);
  }
  private closeFloat(): void { this.floating.hidden = true; this.composer = undefined; this.tools = undefined; }
  private closeContextMenu(): void { this.contextMenu?.remove(); this.contextMenu = undefined; }
  private showContextMenu(event: MouseEvent | KeyboardEvent, actions: [string, () => void][]): void {
    event.preventDefault(); event.stopPropagation(); this.closeContextMenu();
    const menu = el('div', 'lmp-context-menu'); menu.setAttribute('role', 'menu');
    for (const [label, action] of actions) {
      const item = button(label, () => { this.closeContextMenu(); action(); });
      item.setAttribute('role', 'menuitem'); menu.append(item);
    }
    document.body.append(menu); this.contextMenu = menu;
    const rect = event instanceof MouseEvent ? { x: event.clientX, y: event.clientY } : (event.target as HTMLElement).getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(rect.x, window.innerWidth - menu.offsetWidth - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(rect.y, window.innerHeight - menu.offsetHeight - 4))}px`;
    menu.querySelector<HTMLButtonElement>('button')?.focus();
  }
  private fail(message: string): void {
    this.error.textContent = message;
    this.root.classList.add('lmp-sidebar-open');
    this.updateToggle(true);
    this.render();
  }
  private updateToggle(open: boolean): void {
    this.toggle.setAttribute('aria-expanded', String(open));
    this.toggle.setAttribute('aria-label', open ? '收起批注侧栏' : '展开批注侧栏');
    this.toggle.title = open ? '收起批注侧栏' : '展开批注侧栏';
    this.toggle.replaceChildren(icon(open ? 'collapse' : 'comment'));
  }
  private miniConfiguration(): EditorConfiguration {
    return {
      ...this.configuration,
      outline: 'off',
      cardMode: 'off',
      background: { ...this.configuration.background, enabled: false, status: 'disabled', imageUri: undefined },
      cardImage: { ...this.configuration.cardImage, enabled: false, status: 'disabled', imageUris: [] },
    };
  }
  private destroyMiniEditors(): void {
    for (const [host, mini] of this.miniEditors) {
      const key = host.dataset.composerKey;
      const draft = key ? this.drafts.get(key) : undefined;
      if (draft) draft.body = mini.getText();
      mini.destroy();
      host.replaceChildren();
    }
    this.miniEditors.clear();
  }
  private mountMiniEditors(): void {
    for (const host of Array.from(this.root.querySelectorAll<HTMLElement>('.lmp-mini-editor-host[data-composer-key]'))) {
      const key = host.dataset.composerKey!;
      const draft = this.drafts.get(key);
      if (!draft) continue;
      const presentationTheme: PresentationTheme = this.configuration.presentationTheme ?? 'shirone-m3';
      host.dataset.loommarkPresentationTheme = presentationTheme;
      applyShironePresentation(host, presentationTheme, document.body.classList.contains('vscode-dark'));
      const observer = new MutationObserver(() => enhanceCodeBlocks(host));
      observer.observe(host, { childList: true, subtree: true });
      const miniRef: { editor?: LoomMarkEditor } = {};
      let previewGeneration = 0;
      let previewTimer: number | undefined;
      const schedulePreview = (source: string): void => {
        const generation = ++previewGeneration;
        if (previewTimer !== undefined) window.clearTimeout(previewTimer);
        previewTimer = window.setTimeout(() => {
          previewTimer = undefined;
          void warmCodePreviews(source).then(changed => {
            if (!changed || generation !== previewGeneration || miniRef.editor?.getText() !== source) return;
            miniRef.editor.refresh();
            requestAnimationFrame(() => enhanceCodeBlocks(host));
          }).catch(error => console.warn('[LoomMark] Comment code preview failed', error));
        }, 60);
      };
      const mini = createLoomMarkEditor(host, {
        ...this.miniConfiguration(),
        text: draft.body,
        resourceBase: this.resourceBase,
        wikiFiles: this.wikiFiles,
        onSync: (text, baseRevision, clientRevision) => {
          draft.body = text;
          miniRef.editor?.acknowledgeSync(clientRevision, baseRevision, text);
        },
        onOpenLink: (href, wiki) => this.openLink(href, wiki),
        onStateChange: () => {},
        extensions: [
          createWysiwygExtension({ theme: presentationTheme, dark: document.body.classList.contains('vscode-dark') }),
          // CodeMirror's default keymap (included by Core) binds Mod-Enter to insertBlankLine, so the
          // submit shortcut needs the highest precedence. Re-rendering moves this host into a fresh
          // <form>; resolve it at key time rather than submitting one captured at mount.
          Prec.highest(keymap.of([{ key: 'Mod-Enter', preventDefault: true, run: view => {
            const current = view.dom.closest('form');
            if (!current) return false;
            current.requestSubmit();
            return true;
          } }])),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            const text = update.state.doc.toString();
            schedulePreview(text);
            draft.body = text;
            this.onDraftState(this.getDraftState());
            for (const [otherHost, other] of this.miniEditors) {
              if (otherHost.dataset.composerKey === key && other !== miniRef.editor && other.getText() !== text) other.setText(text);
            }
          }),
        ],
      });
      miniRef.editor = mini;
      schedulePreview(mini.getText());
      const originalDestroy = mini.destroy.bind(mini);
      mini.destroy = () => {
        previewGeneration++;
        if (previewTimer !== undefined) window.clearTimeout(previewTimer);
        miniRef.editor = undefined;
        observer.disconnect();
        originalDestroy();
      };
      this.miniEditors.set(host, mini);
      requestAnimationFrame(() => enhanceCodeBlocks(host));
    }
  }
  private focusComposer(surface: ParentNode, key: string): void {
    const host = Array.from(surface.querySelectorAll<HTMLElement>('.lmp-mini-editor-host')).find(node => node.dataset.composerKey === key);
    if (host) this.miniEditors.get(host)?.focus();
  }
  private run(action: () => void): void {
    try {
      if (this.controller.getModel().diagnostics.length) throw new Error('请先修复批注格式诊断，再修改讨论。');
      action(); this.error.textContent = ''; this.error.remove(); this.render();
    } catch (error) { this.fail(error instanceof Error ? error.message : String(error)); }
  }
  private compose(thread: CommentThread, message?: string, edit = false): void {
    this.tools = undefined;
    const key = `${edit ? 'edit' : 'reply'}:${thread.id}:${message ?? ''}`;
    const previous = this.drafts.get(key);
    this.composer = { key, thread: thread.id, ...(edit ? { message } : { replyTo: message }), source: this.controller.getSource(), body: previous?.body ?? (edit ? thread.messages.find(m => m.id === message)?.body ?? '' : '') };
    this.drafts.delete(key); this.drafts.set(key, this.composer);
    this.active = thread.id; this.render();
    const surface = this.floating.hidden ? this.rail : this.floating;
    this.focusComposer(surface, key);
  }
  private renderComposer(): HTMLElement {
    const draft = this.composer!;
    const form = el('form', 'lmp-composer');
    const shell = el('div', 'lmp-mini-shell');
    const editorHost = el('div', 'lmp-mini-editor-host');
    editorHost.dataset.composerKey = draft.key;
    editorHost.setAttribute('aria-label', draft.message ? '编辑评论' : '评论内容');
    const submit = el('button', 'lmp-submit', draft.message ? '保存修改' : draft.thread ? '回复' : '添加批注'); submit.type = 'submit';
    const cancel = button(draft.message ? '取消编辑' : '取消', () => { this.drafts.delete(draft.key); this.composer = undefined; this.render(); });
    const foot = el('div', 'lmp-mini-foot');
    foot.append(cancel, submit);
    shell.append(editorHost, foot);
    form.append(shell);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const mountedHost = Array.from(form.querySelectorAll<HTMLElement>('.lmp-mini-editor-host'))[0];
      const mini = mountedHost ? this.miniEditors.get(mountedHost) : undefined;
      if (mini) draft.body = mini.getText();
      this.run(() => {
        if (!draft.body.trim()) throw new Error('请输入评论内容。');
        if (!draft.thread && draft.source !== this.controller.getSource()) throw new Error('正文已变化，请重新选择批注位置；草稿仍保留在这里。');
        if (draft.message && draft.source !== this.controller.getSource()) throw new Error('正文已变化，请重新打开编辑；草稿仍保留在这里。');
        if (draft.message) this.controller.edit(draft.thread!, draft.message, draft.body);
        else if (draft.thread) this.controller.reply({ thread: draft.thread, id: `c${crypto.randomUUID().replaceAll('-', '')}`, ...(draft.replyTo ? { replyTo: draft.replyTo } : {}), body: draft.body, at: new Date().toISOString() });
        else {
          const id = `t${crypto.randomUUID().replaceAll('-', '')}`;
          this.controller.create(draft.from!, draft.to!, { thread: id, id: `c${crypto.randomUUID().replaceAll('-', '')}`, body: draft.body, at: new Date().toISOString() }); this.active = id;
        }
        this.drafts.delete(draft.key); this.composer = undefined;
      });
    }); return form;
  }
  private renderTools(thread: CommentThread): HTMLElement {
    const tools = this.tools!; const form = el('form', 'lmp-tool-form');
    if (tools.kind === 'delete' || tools.kind === 'deleteMessage') {
      form.append(el('p', '', tools.kind === 'delete' ? '删除整个讨论及其全部回复？' : '删除这条评论？'));
    }
    const input = el('input');
    if (tools.kind === 'number') { input.type = 'number'; input.min = '1'; input.step = '1'; input.value = String(thread.displayNumber); input.setAttribute('aria-label', '批注编号'); form.append(input); }
    if (tools.kind === 'color') { input.type = 'color'; input.value = thread.color ?? '#b06d12'; input.setAttribute('aria-label', '批注颜色'); form.append(input); }
    const submit = el('button', 'lmp-submit', tools.kind.startsWith('delete') ? '确认删除' : '保存'); submit.type = 'submit';
    form.append(button('取消', () => { this.tools = undefined; this.render(); }), submit);
    form.addEventListener('submit', e => { e.preventDefault(); this.run(() => {
      if (tools.kind === 'number') this.controller.renumber(thread.id, input.value);
      if (tools.kind === 'color') this.controller.setColor(thread.id, input.value);
      if (tools.kind === 'delete') {
        this.controller.deleteThread(thread.id);
        for (const [key, draft] of this.drafts) if (draft.thread === thread.id) this.drafts.delete(key);
        if (this.active === thread.id) this.closeFloat();
      }
      if (tools.kind === 'deleteMessage') this.controller.deleteMessage(thread.id, tools.message!);
      this.tools = undefined;
    }); }); return form;
  }
  private reattach(thread: CommentThread): void {
    void this.prepareSelection().then(ok => this.run(() => {
      if (!ok) throw new Error('无法读取正文选区。');
      const range = this.controller.getView()?.state.selection.main;
      if (!range || range.empty) throw new Error('请先在正文选中新的批注目标。');
      this.controller.reattach(thread.id, range.from, range.to);
      this.active = thread.id;
      this.controller.select(thread.id, true);
    }));
  }
  private card(thread: CommentThread, floating = false): HTMLElement {
    const card = el('article', `lmp-thread${thread.id === this.active ? ' is-active' : ''}`); card.dataset.threadId = thread.id;
    const showTool = (kind: 'number' | 'color' | 'delete'): void => { this.tools = { thread: thread.id, kind }; this.render(); };
    card.addEventListener('contextmenu', event => {
      if (event.target instanceof Element && event.target.closest('.lmp-composer')) return;
      this.showContextMenu(event, [
      ['补充一条回复', () => this.compose(thread)],
      ['更改编号', () => showTool('number')],
      ['更改颜色', () => showTool('color')],
      ['重新绑定到正文选区', () => this.reattach(thread)],
      ['删除讨论', () => showTool('delete')],
    ]); });
    const header = el('header', 'lmp-thread-head');
    const number = el('span', 'lmp-number', String(thread.displayNumber));
    number.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(thread.color ?? '') ? thread.color! : '#b06d12';
    header.append(number);
    if (thread.orphan || thread.status === 'resolved') header.append(el('span', `lmp-status${thread.status === 'resolved' ? ' is-resolved' : ''}`, thread.orphan ? '锚点丢失' : '已解决'));
    const tools = el('div', 'lmp-headtools');
    tools.append(button('补充一条回复', () => this.compose(thread), 'reply'), button('定位正文/重新绑定', () => {
      if (thread.orphan) { this.reattach(thread); return; }
      void this.prepareSelection().then(ok => this.run(() => {
      if (!ok) throw new Error('无法读取正文选区。');
      this.active = thread.id; this.controller.select(thread.id, true);
    })); }, 'locate'), button(thread.status === 'resolved' ? '重新打开' : '标记已解决', () => this.run(() => this.controller.setStatus(thread.id, thread.status === 'resolved' ? 'open' : 'resolved')), 'resolve'));
    if (floating) tools.append(button('关闭浮窗', () => this.closeFloat(), 'close'));
    header.append(tools); card.append(header);
    const quote = button(thread.quote ?? '锚点已丢失', () => { this.active = thread.id; this.controller.select(thread.id, true); this.render(); });
    quote.className = 'lmp-quote'; quote.title = thread.quote ?? '锚点已丢失'; card.append(quote);
    if (thread.orphan) card.append(el('p', 'lmp-reattach-hint', '在正文中选中新的目标，再点右上角准星重新绑定。'));
    if (this.tools?.thread === thread.id) card.append(this.renderTools(thread));
    const projection = buildCommentTree({ ...this.controller.getModel(), threads: [thread], diagnostics: [] }).find(n => n.kind === 'thread');
    const messages = el('div', 'lmp-messages');
    const renderMessage = (node: NonNullable<typeof projection>): HTMLElement => {
      const message = thread.messages.find(m => m.id === node.messageId)!;
      const row = el('section', 'lmp-message');
      const main = el('div', 'lmp-message-main'); const meta = el('div', 'lmp-meta');
      if (this.configuration.commentShowAuthor) meta.append(el('strong', '', message.author || '匿名'));
      if (message.legacy) meta.append(el('span', 'lmp-legacy', '旧旁注'));
      if (this.configuration.commentShowAuthor && message.at) { const time = el('time', '', message.at.match(/T(\d{2}:\d{2})/)?.[1] ?? message.at); time.dateTime = message.at; time.title = message.at; meta.append(time); }
      if (meta.childNodes.length) main.append(meta);
      if (this.composer?.thread === thread.id && this.composer.message === message.id) main.append(this.renderComposer());
      else {
        const content = renderCommentBody(message.body, this.configuration.presentationTheme, href => { void this.openLink(href, false); });
        content.classList.add('lmp-editable');
        content.tabIndex = 0; content.setAttribute('role', 'button');
        content.setAttribute('aria-label', '编辑批注内容');
        content.addEventListener('click', event => {
          if (event.target instanceof Element && event.target.closest('a,button,input,select,textarea')) return;
          this.compose(thread, message.id, true);
        });
        content.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.compose(thread, message.id, true); }
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) this.showContextMenu(event, [
            ['回复此条', () => this.compose(thread, message.id)],
            ['删除此条', () => { this.tools = { thread: thread.id, kind: 'deleteMessage', message: message.id }; this.render(); }],
          ]);
        });
        main.append(content);
      }
      row.addEventListener('contextmenu', event => {
        if (event.target instanceof Element && event.target.closest('.lmp-composer')) return;
        this.showContextMenu(event, [
        ['回复此条', () => this.compose(thread, message.id)],
        ['删除此条', () => { this.tools = { thread: thread.id, kind: 'deleteMessage', message: message.id }; this.render(); }],
      ]); });
      row.append(main);
      if (node.children.length) { const nested = el('div', 'lmp-replies'); nested.append(...node.children.map(renderMessage)); row.append(nested); }
      return row;
    };
    messages.append(...(projection?.children ?? []).map(renderMessage)); card.append(messages);
    if (this.composer?.thread === thread.id && !this.composer.message) card.append(this.renderComposer());
    return card;
  }
  private render(): void {
    this.closeContextMenu();
    this.destroyMiniEditors();
    this.onDraftState(this.getDraftState());
    const model = this.controller.getModel(); const scroll = this.rail.querySelector('.lmp-list')?.scrollTop ?? 0;
    const header = el('header', 'lmp-rail-head'); const top = el('div', 'lmp-rail-top');
    top.append(el('h2', '', '批注'), button('添加批注', () => this.create(), 'add'));
    const isOpen = this.root.classList.contains('lmp-sidebar-open');
    this.updateToggle(isOpen);
    if (isOpen) top.append(this.toggle);
    const tabs = el('div', 'lmp-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', '筛选批注');
    for (const [value, label] of [['all', '全部'], ['open', '未解决'], ['resolved', '已解决']]) {
      const tab = button(label, () => { this.filter = value; this.render(); }); tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(this.filter === value)); tabs.append(tab);
    }
    header.append(top, tabs);
    const list = el('div', 'lmp-list');
    const threads = model.threads.filter(t => this.filter === 'all' || (this.filter === 'open' ? t.status !== 'resolved' : t.status === 'resolved'));
    list.append(...threads.map(t => this.card(t)));
    if (document.body.classList.contains('loommark-comments-view') && this.composer && !this.composer.thread) list.prepend(this.renderComposer());
    if (!threads.length) list.append(el('p', 'lmp-empty', model.threads.length ? '没有符合条件的批注。' : '选择正文后，点击 + 添加批注。'));
    this.rail.replaceChildren(header, list); list.scrollTop = scroll;
    if (!isOpen) this.root.append(this.toggle);
    if (model.diagnostics.length) this.rail.prepend(el('p', 'lmp-error', model.diagnostics.join('；')));
    if (this.error.textContent) this.rail.prepend(this.error);
    if (!this.floating.hidden) {
      const thread = model.threads.find(t => t.id === this.active);
      if (!thread && !this.composer) { this.closeFloat(); return; }
      const handle = el('div', 'lmp-drag', '⠿ 拖动定位'); handle.tabIndex = 0; handle.setAttribute('role', 'button'); handle.setAttribute('aria-label', '移动浮窗，方向键调整');
      handle.addEventListener('pointerdown', e => { if (e.button !== 0) return; const r = this.floating.getBoundingClientRect(); this.drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; e.preventDefault(); });
      handle.addEventListener('keydown', e => { const delta = e.shiftKey ? 20 : 5; const dirs: Record<string, number[]> = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] }; const d = dirs[e.key]; if (!d) return; e.preventDefault(); const r = this.floating.getBoundingClientRect(); this.drag = { dx: 0, dy: 0 }; this.onMove({ clientX: r.left + d[0], clientY: r.top + d[1] } as PointerEvent); this.drag = undefined; });
      this.floating.replaceChildren(handle);
      if (thread) this.floating.append(this.card(thread, true));
      else { const head = el('header', 'lmp-thread-head', '添加批注'); head.append(button('关闭浮窗', () => this.closeFloat(), 'close')); this.floating.append(head, this.renderComposer()); }
      if (this.floatPosition) { this.floating.style.left = `${this.floatPosition.x}px`; this.floating.style.top = `${this.floatPosition.y}px`; }
    }
    this.mountMiniEditors();
    requestAnimationFrame(() => enhanceCodeBlocks(this.rail));
  }
}
