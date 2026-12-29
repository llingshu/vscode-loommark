import { isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { EditorState, Transaction, type Extension, type StateCommand } from '@codemirror/state';

export type HistoryCommand = 'undo' | 'redo';
type HistoryView = Parameters<StateCommand>[0];
type KeyInput = Pick<KeyboardEvent, 'keyCode' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** The undo and redo shortcuts VS Code forwards from a Webview, by the key codes it uses itself. */
export function historyCommandOf(event: KeyInput, mac: boolean): HistoryCommand | undefined {
  if (event.altKey || !(mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)) return undefined;
  if (event.keyCode === 90) return event.shiftKey ? 'redo' : 'undo';
  if (event.keyCode === 89 && !mac && !event.shiftKey) return 'redo';
  return undefined;
}

export function hasHistory(state: EditorState): boolean {
  return undoDepth(state) > 0 || redoDepth(state) > 0;
}

/**
 * Gives each undo or redo key press to exactly one history.
 *
 * VS Code listens on the Webview's window and runs its own undo on the TextDocument for the same key
 * press the editor has just handled. The document then moves to a newer revision before the editor's
 * undo is sent, and the host refuses that edit as stale. Listening on the document, one step before
 * the window, keeps a handled key press from reaching VS Code.
 *
 * An editor without a history of its own (just opened, or rebuilt when its tab was shown again)
 * leaves the key to VS Code, which still knows the earlier edits.
 */
export function installHistoryKeys(options: {
  document: Document;
  mac: boolean;
  /** The document editor, or undefined where only the focused field has a history. */
  getView(): HistoryView | undefined;
  /** True when the event comes from the text of the document editor. */
  isDocumentEditor(target: EventTarget | null): boolean;
}): void {
  options.document.addEventListener('keydown', (event) => {
    const command = historyCommandOf(event, options.mac);
    if (!command) return;
    if (options.isDocumentEditor(event.target) || !isEditable(event.target)) {
      const view = options.getView();
      if (!view || !hasHistory(view.state)) return;
      // CodeMirror marks the keys it handled; elsewhere in the tab (a focused button) run it here.
      if (!event.defaultPrevented) (command === 'undo' ? undo : redo)(view);
    } else if (!event.defaultPrevented) {
      // Table cells and search fields: the browser's own history for that field. VS Code cancels the
      // key's default action, so ask for it explicitly.
      options.document.execCommand(command);
    }
    event.preventDefault();
    event.stopPropagation();
  });
}

function isEditable(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(element?.isContentEditable || element?.matches?.('input, textarea'));
}

/**
 * Keeps text that arrives from VS Code out of the editor's undo history: undo must not take back what
 * another program, or VS Code's own undo, did to the file. `current` describes the host change being
 * applied; the user's own edits from the comments view stay undoable, as a step of their own.
 */
export function hostChangeHistory(current: () => { undoable: boolean } | undefined): Extension {
  return EditorState.transactionExtender.of((transaction) => {
    const change = transaction.docChanged ? current() : undefined;
    if (!change) return null;
    return { annotations: change.undoable ? isolateHistory.of('full') : Transaction.addToHistory.of(false) };
  });
}
