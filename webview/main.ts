import { createLoomMarkEditor, createShironeEditorExtensions, type LoomMarkEditor } from '@llingshu/loommark-core';
import { EditorView } from '@codemirror/view';
import '@llingshu/loommark-core/style.css';
import './vscode-theme.css';
import type { HostToWebview, PerformanceEvent, WebviewToHost } from '../src/protocol';
import { CommentSyncState } from '../src/comment-sync-state';
import { CommentPanel, type CommentPanelState } from './comment-panel';

declare function acquireVsCodeApi<State>(): {
  postMessage(message: WebviewToHost): void;
  getState(): State | undefined;
  setState(state: State): void;
};

type SavedState = {
  commentPanel?: CommentPanelState;
  text: string;
  documentRevision: number;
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
let commentSync = new CommentSyncState();
let pendingCommentSelections = new Map<number, true>();
let applyingHostSnapshot = false;
let nextPasteRequestId = 1;
const pendingPasteRequests = new Map<number, (result: PasteImageResult) => void>();
let pendingLinkRequest: ((result: LinkOpenResult) => void) | undefined;
let initialized = false;
let connected = false;
let initialConnectionTimeout: number | undefined;
const syncTimeouts = new Map<number, number>();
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
    perfLog('init-received', `textLength=${message.text.length}`);
    clearInitialConnectionTimeout();
    clearAllSyncTimeouts();
    pendingCommentSelections.clear();
    commentSync = new CommentSyncState();
    initialized = true;
    commentPanelState = commentPanel?.getDraftState() ?? commentPanelState;
    commentPanel?.destroy();
    editor?.destroy();
    const editorStartedAt = performance.now();
    editor = createLoomMarkEditor(root, {
      ...message,
      documentRevision: message.revision,
      initialOutlineCollapsed: savedState?.outlineCollapsed,
      initialCursor: savedState?.cursor,
      initialViewport: savedState?.viewport,
      onSync(text, baseRevision, clientRevision) {
        commentSync.beginSync(clientRevision);
        vscode.postMessage({ type: 'edit', text, baseRevision, clientRevision });
        clearSyncTimeout(clientRevision);
        syncTimeouts.set(clientRevision, window.setTimeout(() => {
          syncTimeouts.delete(clientRevision);
          showConnectionWarning();
        }, 8000));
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
        lastEditorState = { ...state, commentPanel: commentPanelState };
        vscode.setState(lastEditorState);
      },
      comments: {
        onOpen(thread) {
          commentPanel?.open(thread.id);
        },
      },
      extensions: [
        createShironeEditorExtensions({ mode: 'components' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applyingHostSnapshot) commentSync.markLocalChange();
        }),
      ],
    });
    if (editor.comments) commentPanel = new CommentPanel(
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
        if (lastEditorState) vscode.setState({ ...lastEditorState, commentPanel: state });
      },
    );
    perfLog('editor-created', `duration=${Math.round(performance.now() - editorStartedAt)}ms`);
    root.append(connectionWarning);
    hideConnectionWarning();
    requestAnimationFrame(() => requestAnimationFrame(() => perfLog('first-frame')));
  } else if (message.type === 'configuration') {
    perfLog('configuration-received');
    editor?.updateConfiguration(message);
    commentPanel?.updateConfiguration(message);
  } else if (message.type === 'ack') {
    clearSyncTimeout(message.clientRevision);
    hideConnectionWarning();
    applyingHostSnapshot = true;
    try {
      editor?.acknowledgeSync(message.clientRevision, message.documentRevision, message.text);
    } finally {
      applyingHostSnapshot = false;
    }
    commentSync.acknowledge(message.clientRevision);
    resolveCommentSelections();
  } else if (message.type === 'syncError') {
    clearSyncTimeout(message.clientRevision);
    showConnectionWarning(`VS Code rejected this edit: ${message.error} The visible text is not confirmed on disk.`);
  } else if (message.type === 'documentChanged') {
    applyingHostSnapshot = true;
    try {
      editor?.setText(message.text, message.documentRevision);
    } finally {
      applyingHostSnapshot = false;
    }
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
    commentPanel?.create();
  } else if (message.type === 'selectComment') {
    editor?.comments?.select(message.threadId, true);
  } else if (message.type === 'linkOpenResult') {
    pendingLinkRequest?.(message);
    pendingLinkRequest = undefined;
  } else if (message.type === 'imagePasteResult') {
    const resolve = pendingPasteRequests.get(message.requestId);
    pendingPasteRequests.delete(message.requestId);
    resolve?.(message);
  } else if (message.type === 'requestDiagnostics') {
    const report = editor ? JSON.stringify(editor.getDiagnosticsReport(), null, 2) : '{}';
    vscode.postMessage({ type: 'diagnostics', report });
  }
});

window.addEventListener('focus', () => {
  if (!connected) requestInitialization('window-focus');
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !connected) requestInitialization('visibility-restored');
});

requestInitialization();
