import type { EditorConfiguration } from '@llingshu/loommark-core/pure';

// Imports from the /pure subpath, not the bare package — these types and CARD_MODE_ORDER (an
// actual runtime value, not just a type) have zero CodeMirror/DOM dependency, and this module is
// shared by both extension.ts (Node.js) and webview/main.ts (browser); resolving through the
// bare package here would pull the whole CodeMirror-dependent bundle into the Node.js side too.
export type {
  BackgroundConfiguration,
  CardImageConfiguration,
  CardMode,
  EditorConfiguration,
  EditorTheme,
  OrderedListStyle,
  OutlineMode,
  TableMode,
  TableStyle,
} from '@llingshu/loommark-core/pure';
export { CARD_MODE_ORDER } from '@llingshu/loommark-core/pure';

export type PresentationTheme = 'loommark' | 'shirone-m3';
export type HostEditorConfiguration = EditorConfiguration & { presentationTheme: PresentationTheme; commentShowAuthor: boolean };

export type HostToWebview =
  | ({ type: 'init'; text: string; revision: number; resourceBase: string; wikiFiles: string[]; documentKey?: string } & HostEditorConfiguration)
  | ({ type: 'configuration' } & HostEditorConfiguration)
  | { type: 'ack'; clientRevision: number; documentRevision: number; text: string }
  | { type: 'syncError'; clientRevision: number; error: string }
  /** `undoable`: the user's own edit from the comments view, which undo in the editor may take back. */
  | { type: 'documentChanged'; text: string; documentRevision: number; undoable?: boolean }
  | { type: 'revealHeading'; ordinal: number }
  | { type: 'requestCommentSelection'; requestId: number }
  | { type: 'cancelCommentSelection'; requestId: number }
  | { type: 'selectComment'; threadId: string }
  | { type: 'composeComment' }
  | { type: 'wikiFilesChanged'; wikiFiles: string[] }
  | { type: 'linkOpenResult'; href: string; status: 'opened' | 'error'; resolvedUri?: string; error?: string }
  | { type: 'requestDiagnostics' }
  | { type: 'imagePasteResult'; requestId: number; relativePath?: string; error?: string }
  | { type: 'sidebarSelection'; requestId: number; from: number; to: number; source: string; error?: string }
  | { type: 'sidebarEmpty' };

export type PerformanceEvent = {
  at: string;
  phase: string;
  elapsedMs: number;
  detail?: string;
};

export type WebviewToHost =
  | { type: 'ready' }
  | { type: 'edit'; text: string; baseRevision: number; clientRevision: number }
  | { type: 'openLink'; href: string; wiki?: boolean }
  | { type: 'diagnostics'; report: string }
  | { type: 'pasteImage'; requestId: number; data: string; mimeType: string }
  | { type: 'performance'; events: PerformanceEvent[] }
  | { type: 'commentSelection'; requestId: number; from: number; to: number; source: string }
  | { type: 'commentOpen'; threadId: string }
  | { type: 'sidebarSelectionRequest'; requestId: number }
  | { type: 'openDiscussionView' }
  | { type: 'openOutlineView' }
  | { type: 'openDiscussionComposer' };

export function isWebviewMessage(value: unknown): value is WebviewToHost {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  if (message.type === 'ready') return true;
  if (message.type === 'commentSelection') {
    return Number.isSafeInteger(message.requestId)
      && (message.requestId as number) > 0
      && typeof message.source === 'string'
      && Number.isSafeInteger(message.from)
      && Number.isSafeInteger(message.to)
      && (message.from as number) >= 0
      && (message.to as number) >= (message.from as number)
      && (message.to as number) <= (message.source as string).length;
  }
  if (message.type === 'commentOpen') {
    return typeof message.threadId === 'string' && message.threadId.trim().length > 0;
  }
  if (message.type === 'sidebarSelectionRequest') return Number.isSafeInteger(message.requestId) && (message.requestId as number) > 0;
  if (message.type === 'openDiscussionView') return true;
  if (message.type === 'openOutlineView') return true;
  if (message.type === 'openDiscussionComposer') return true;
  if (message.type === 'diagnostics') return typeof message.report === 'string';
  if (message.type === 'pasteImage') {
    return Number.isInteger(message.requestId)
      && typeof message.data === 'string'
      && typeof message.mimeType === 'string';
  }
  if (message.type === 'performance') {
    return Array.isArray(message.events) && message.events.every((event) => {
      if (!event || typeof event !== 'object') return false;
      const candidate = event as Record<string, unknown>;
      return typeof candidate.at === 'string'
        && typeof candidate.phase === 'string'
        && typeof candidate.elapsedMs === 'number'
        && (candidate.detail === undefined || typeof candidate.detail === 'string');
    });
  }
  return (message.type === 'edit'
    && typeof message.text === 'string'
    && Number.isInteger(message.baseRevision)
    && Number.isInteger(message.clientRevision)
    ) || (message.type === 'openLink'
      && typeof message.href === 'string'
      && (message.wiki === undefined || typeof message.wiki === 'boolean'));
}
