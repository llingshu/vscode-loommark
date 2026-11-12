import {
  HtmlRenderer,
  MarkdownDocumentParser,
  SyntaxRegistry,
  commentRecordBehavior,
  createShironeEditorExtensions,
  decorateReaderComments,
  detailedFencedCodeRanges,
  parseComments,
  registerCommentSyntax,
  shironeEditorRanges,
  type ShironeComponentRange,
} from '@llingshu/loommark-core';
import type { Extension } from '@codemirror/state';
import type { ContentNode, HtmlNodeBehavior, RenderContext } from '@llingshu/loommark-core';
import type { PresentationTheme } from '../src/protocol';
import {
  createShironeBehaviors,
  ensureExpressiveCodeStyles,
  ensureExpressiveCodeCachedHtml,
  promoteLongTextMarkerLabels,
  getExpressiveCodeCachedHtml,
  renderExpressiveCodeHost,
  registerShironeExtensions,
  restoreExpressiveCodeFromCache,
  refreshExpressiveCodeInteractions,
} from './shirone/extensions.js';
import { applyShironeScheme } from './shirone/mc-engine.js';
import { enhanceShironeWidgets, installShironeInteractions } from './shirone/interactions.js';
import './shirone/shirone-theme/index.css';

const shironeM3Theme = {
  id: 'shirone',
  tokens: {},
  classes: { document: 'custom-md lm-theme-shirone' },
} as const;

const renderableTypes = new Set([
  'panel', 'note', 'info', 'tip', 'important', 'warning', 'caution',
  'details', 'grid', 'steps', 'tabs', 'collapse', 'field-group', 'field',
  'option-groups', 'file-tree', 'fileTree', 'code-tree', 'codeTree',
  'github', 'youtube', 'bilibili', 'acfun', 'artplayer', 'mermaid',
]);

const registry = registerShironeExtensions(new SyntaxRegistry());
registerCommentSyntax(registry);
const parser = new MarkdownDocumentParser(registry);
let revision = 0;

export async function warmCodePreviews(source: string): Promise<boolean> {
  const missing = detailedFencedCodeRanges(source).filter(block =>
    block.language.toLowerCase() !== 'mermaid' && !getExpressiveCodeCachedHtml(
      block.code, block.language || 'plaintext', source.slice(block.languageTo, block.openTo).trim(),
      presentation.dark ? 'dark' : 'light',
    ));
  await Promise.all(missing.map(block => {
    return ensureExpressiveCodeCachedHtml(
      block.code,
      block.language || 'plaintext',
      source.slice(block.languageTo, block.openTo).trim(),
      presentation.dark ? 'dark' : 'light',
    ).then(() => undefined);
  }));
  return missing.length > 0;
}
const classicTheme = {
  id: 'loommark',
  tokens: {},
  classes: { document: 'custom-md' },
} as const;

function renderLoomMarkTabs(node: ContentNode, _children: string, context: RenderContext): string {
  const tabs = Array.isArray(node.attrs.tabs)
    ? node.attrs.tabs.filter(tab => typeof tab === 'object' && tab !== null && !Array.isArray(tab)).map(tab => tab as Record<string, unknown>)
    : [];
  if (!tabs.length) return context.renderSlots(node);
  const offset = node.source?.from ?? 0;
  const id = `loommark-tabs-${offset}`;
  const hasActive = tabs.some(tab => tab?.active === true);
  const buttons: string[] = [];
  const panels: string[] = [];
  tabs.forEach((tab, index) => {
    const active = tab?.active === true || (!hasActive && index === 0);
    const value = String(tab?.value ?? index + 1);
    const title = String(tab?.title ?? `Tab ${index + 1}`);
    const content = (node.slots[`tab-${index}`] ?? []).map(child => context.renderNode(child)).join('');
    buttons.push(`<button type="button" class="lm-editor-tabs__tab${active ? ' is-active' : ''}" id="${id}-tab-${index + 1}" role="tab" aria-controls="${id}-panel-${index + 1}" aria-selected="${active}" tabindex="${active ? 0 : -1}" data-option-value="${escapeAttribute(value)}">${escapeHtml(title)}</button>`);
    panels.push(`<section class="lm-editor-tabs__panel${active ? ' is-active' : ''}" id="${id}-panel-${index + 1}" role="tabpanel" aria-labelledby="${id}-tab-${index + 1}" tabindex="0" data-option-value="${escapeAttribute(value)}"${active ? '' : ' hidden'}><h4>${escapeHtml(title)}</h4>${content}</section>`);
  });
  return `<div class="lm-editor-tabs" data-option-group><div class="lm-editor-tabs__list" role="tablist">${buttons.join('')}</div><div class="lm-editor-tabs__panels">${panels.join('')}</div></div>`;
}

function renderLoomMarkDetails(node: ContentNode, children: string): string {
  const title = String(node.attrs.title ?? node.attrs.label ?? 'Details');
  return `<details class="lm-editor-details"><summary>${escapeHtml(title)}</summary><div class="lm-editor-details__body">${children}</div></details>`;
}

function classicBehaviors(): Record<string, HtmlNodeBehavior> {
  return {
    'option-groups': renderLoomMarkTabs,
    'admonition-details': renderLoomMarkDetails,
    codeBlock: (node) => cachedCodeBlock(node, presentation.dark)
      ?? `<pre><code>${escapeHtml(String(node.attrs.value ?? ''))}</code></pre>`,
    annotation: renderLegacyAnnotation,
    commentRecord: commentRecordBehavior,
  };
}

const presentation: { theme: PresentationTheme; dark: boolean; renderer: HtmlRenderer } = {
  theme: 'shirone-m3',
  dark: false,
  renderer: new HtmlRenderer({ theme: shironeM3Theme, behaviors: createShironeBehaviors() }),
};

function setPresentation(theme: PresentationTheme, dark: boolean): void {
  const shironeBehaviors = createShironeBehaviors();
  const behaviors: Record<string, HtmlNodeBehavior> = theme === 'shirone-m3'
    ? {
      ...shironeBehaviors,
      codeBlock: (node, children, context) => cachedCodeBlock(node, dark)
        ?? shironeBehaviors.codeBlock(node, children, context),
      annotation: renderLegacyAnnotation,
      commentRecord: commentRecordBehavior,
    }
    : classicBehaviors();
  presentation.theme = theme;
  presentation.dark = dark;
  presentation.renderer = new HtmlRenderer({
    theme: theme === 'shirone-m3' ? shironeM3Theme : classicTheme,
    behaviors,
  });
}

function escapeAttribute(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function escapeHtml(value: string): string {
  return escapeAttribute(value);
}

function renderLegacyAnnotation(node: ContentNode): string {
  const id = typeof node.attrs.id === 'number' ? `legacy-${node.attrs.id}` : `legacy-offset-${node.source?.from ?? 0}`;
  return `<button type="button" class="lm-comment-anchor" data-comment-thread="${escapeAttribute(id)}" aria-label="打开旧批注">批注</button>`;
}

function cachedCodeBlock(node: ContentNode, dark: boolean): string | undefined {
  const language = String(node.attrs.fenceLanguage ?? node.attrs.language ?? 'plaintext');
  if (language.toLowerCase() === 'mermaid') return undefined;
  return getExpressiveCodeCachedHtml(
    String(node.attrs.value ?? ''), language || 'plaintext', String(node.attrs.meta ?? ''), dark ? 'dark' : 'light',
  );
}

function renderComponent(component: ShironeComponentRange, source: string): string | undefined {
  if (!renderableTypes.has(component.name)) return undefined;
  const from = component.blockFrom;
  const to = component.blockTo;
  if (from === undefined || to === undefined) return undefined;
  const componentSource = source.slice(from, to);
  const parsedDocument = parser.parse(componentSource, revision++).document;
  const expectedType = component.name === 'tabs' || component.name === 'option-groups'
    ? 'option-groups'
    : component.name === 'details' || component.name === 'admonition-details'
      ? 'admonition-details'
      : component.name === 'file-tree' ? 'fileTree'
        : component.name === 'mermaid' ? 'codeBlock' : component.name;
  const node = parsedDocument.slots.default.find(item => item.type === expectedType
    || component.name === 'code-tree' && item.type === 'codeTree');
  if (!node) return undefined;
  let html = presentation.renderer.renderNode(node, componentSource)
    .replaceAll('shirone-options-0', `shirone-options-${from}`)
    .replaceAll('loommark-tabs-0', `loommark-tabs-${from}`)
    .replaceAll('shirone-mermaid-0', `shirone-mermaid-${from}`);
  html = html.replace(/data-comment-thread="legacy-offset-(\d+)"/g, (_match, offset: string) =>
    `data-comment-thread="legacy-offset-${from + Number(offset)}"`);
  const threads = parseComments(source).threads.filter(thread => thread.target
    && thread.target.from >= from && thread.target.to <= to);
  for (const thread of threads) {
    if (thread.targetKind === 'block' && thread.target?.from === from && thread.target.to === to) {
      html += `<button type="button" data-comment-thread="${escapeAttribute(thread.id)}">批注</button>`;
    }
  }
  return decorateReaderComments(html, document, { threads });
}

export function renderCommentComponents(source: string): { from: number; to: number; html: string }[] {
  const blocks: { from: number; to: number; html: string }[] = [];
  let coveredTo = 0;
  for (const component of shironeEditorRanges(source).components) {
    const from = component.blockFrom, to = component.blockTo;
    if (from === undefined || to === undefined || from < coveredTo || to <= from) continue;
    const html = renderComponent(component, source);
    if (!html) continue;
    blocks.push({ from, to, html });
    coveredTo = to;
  }
  return blocks;
}

export function enhanceCodeBlocks(root: ParentNode): void {
  if (typeof document === 'undefined') return;
  const scope = root instanceof HTMLElement ? root : document.documentElement;
  installShironeInteractions(document, scope);
  const hosts = Array.from(root.querySelectorAll<HTMLElement>('[data-expressive-code-host]'));
  const theme = presentation.theme === 'shirone-m3' && presentation.dark ? 'dark' : 'light';
  for (const host of hosts) {
    const meta = host.getAttribute('data-expressive-code-meta') ?? '';
    const blockTheme = meta.match(/(?:^|\s)color-scheme=(?:["']?)(dark|light)(?:["']?)(?:\s|$)/i)?.[1]?.toLowerCase()
      ?? (/(?:^|\s)(?:theme|frame)=["']?starlight["']?(?:\s|$)/i.test(meta) ? 'dark' : theme);
    host.dataset.ecTheme = blockTheme;
    for (const code of Array.from(host.querySelectorAll('code'))) code.dataset.ecTheme = blockTheme;
    for (const renderer of Array.from(host.querySelectorAll<HTMLElement>('.expressive-code'))) renderer.dataset.ecTheme = blockTheme;
    promoteLongTextMarkerLabels(host);
  }
  enhanceShironeWidgets(root, scope);
  const pending = hosts.filter(host => !restoreExpressiveCodeFromCache(host));
  // Core can inject a cached code preview directly without a host wrapper.
  // Starlight's controls still need their document listeners in that path.
  if (root.querySelector('.expressive-code')) refreshExpressiveCodeInteractions();
  if (!pending.length) return;
  void ensureExpressiveCodeStyles(document).then(() => {
    for (const host of pending) {
      if (!host.isConnected) continue;
      void renderExpressiveCodeHost(host).catch(error => {
        console.warn('[LoomMark] Expressive Code preview failed', error);
      });
    }
  }).catch(error => {
    console.warn('[LoomMark] Expressive Code styles failed', error);
  });
}

export function applyShironePresentation(root: HTMLElement, theme: PresentationTheme, dark: boolean): void {
  root.classList.toggle('shirone-theme-scope', theme === 'shirone-m3');
  root.classList.toggle('dark', theme === 'shirone-m3' && dark);
  root.dataset.ecTheme = dark ? 'dark' : 'light';
  setPresentation(theme, dark);
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.ecTheme;
  applyShironeScheme(document.documentElement, { hue: 315, dark: false, style: 'monochrome', spec: '2025' });
  applyShironeScheme(root, { hue: 315, dark, style: 'monochrome', spec: '2025' });
  void ensureExpressiveCodeStyles(document);
}

export function createWysiwygExtension(options?: { theme?: PresentationTheme; dark?: boolean }): Extension {
  const theme = options?.theme ?? presentation.theme;
  const dark = options?.dark ?? presentation.dark;
  setPresentation(theme, dark);
  return createShironeEditorExtensions({
    mode: 'wysiwyg',
    renderComponent: renderComponent,
    renderFencedCode: (block, meta, theme) => getExpressiveCodeCachedHtml(
      block.code,
      block.language || 'plaintext',
      meta,
      theme === 'dark' ? 'dark' : 'light',
    ),
    fencedCodeTheme: () => presentation.dark ? 'dark' : 'light',
  });
}
