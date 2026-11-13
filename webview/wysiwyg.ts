import { shironeEditorRanges } from '@llingshu/loommark-core';
import { createShironePreset } from '@llingshu/loommark-core/shirone';
import type { Extension } from '@codemirror/state';
import type { PresentationTheme } from '../src/protocol';
// Theme, ported 5173 editor rules and host corrections, in that order.
import '@llingshu/loommark-core/shirone.css';

// The whole Shirone presentation (renderer, code highlighting, interactions, colour tokens,
// styles) comes from Core's preset. One preset serves the main editor and every comment
// composer, so they share one code cache and switch theme together.
const shirone = createShironePreset();

/** Editor extension for live previews. The preset highlights code and finishes previews itself
 *  after every change, so editors need no scheduling of their own. */
export function createWysiwygExtension(): Extension {
  return shirone.extension;
}

/** Rendered components of a comment body, for the read-only comment cards. */
export function renderCommentComponents(source: string): { from: number; to: number; html: string }[] {
  const blocks: { from: number; to: number; html: string }[] = [];
  let coveredTo = 0;
  for (const component of shironeEditorRanges(source).components) {
    const from = component.blockFrom, to = component.blockTo;
    if (from === undefined || to === undefined || from < coveredTo || to <= from) continue;
    const html = shirone.renderComponent(component, source);
    if (!html) continue;
    blocks.push({ from, to, html });
    coveredTo = to;
  }
  return blocks;
}

/** Finish rendered HTML outside an editor (comment cards): highlight code, draw diagrams. */
export function enhanceCodeBlocks(root: ParentNode): void {
  shirone.enhance(root);
}

const attached = new WeakSet<HTMLElement>();

export function applyShironePresentation(root: HTMLElement, theme: PresentationTheme, dark: boolean): void {
  if (shirone.presentation.theme !== theme || shirone.presentation.dark !== dark) shirone.setPresentation({ theme, dark });
  if (!attached.has(root)) {
    attached.add(root);
    shirone.attach(root);
  }
  // Layers outside the editor root (menus, dialogs appended to <body>) keep light tokens.
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.ecTheme;
  shirone.applyScheme(document.documentElement, { dark: false });
}
