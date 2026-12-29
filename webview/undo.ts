import { type ChangeSet, EditorSelection, type EditorState, type Text, Transaction, type TransactionSpec } from '@codemirror/state';
import type { EditStep, HistoryCommand } from '../src/protocol';

type KeyInput = Pick<KeyboardEvent, 'keyCode' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;
type HistoryView = { readonly state: EditorState; dispatch(spec: TransactionSpec): void };
type Update = { docChanged: boolean; changes: ChangeSet; startState: EditorState; state: EditorState };
/** The changes that take the text one step back (or forward), and the selection that belongs there. */
type Step = { changes: ChangeSet; selection: EditorSelection };

/** What moved text from VS Code into the editor. `sync`: the document differs from what was sent. */
export type HostChange = HistoryCommand | 'edit' | 'sync';

/**
 * The editor's view of VS Code's undo history for the document.
 *
 * VS Code's history is the only one that counts: the Edit menu uses it, and it outlives the Webview.
 * Its steps are the edits the Webview sent, not CodeMirror's own undo groups. This class keeps the
 * same steps, so an undo can be shown at once while VS Code is asked to undo that very step. The
 * steps nearest the present are known here; older ones, from before the Webview was built, only in
 * VS Code. Whenever the two no longer match, the steps here are dropped and VS Code alone decides.
 */
export class StepHistory {
  private undoSteps: Step[] = [];
  private redoSteps: Step[] = [];
  /** Local changes not yet closed into a step. */
  private open: { before: Text; inverse: ChangeSet; selection: EditorSelection } | undefined;
  private outgoing: EditStep[] = [];
  private replaying = false;
  private landing: EditorSelection | undefined;

  /** Follows every change of the text; `host` tells where one that is not the user's came from. */
  record(update: Update, host?: HostChange): void {
    if (!update.docChanged || this.replaying) return;
    this.landing = undefined;
    const { startState, state } = update;
    const inverse = update.changes.invert(startState.doc);
    if (!host) {
      this.open = this.open
        ? { ...this.open, inverse: inverse.compose(this.open.inverse) }
        : { before: startState.doc, inverse, selection: startState.selection };
      return;
    }
    const step = { changes: inverse, selection: startState.selection };
    if (host === 'edit' && !this.open) {
      this.undoSteps.push(step);
      this.redoSteps = [];
      return;
    }
    const [from, to] = host === 'undo' ? [this.undoSteps, this.redoSteps] : [this.redoSteps, this.undoSteps];
    const known = host === 'undo' || host === 'redo' ? from.at(-1) : undefined;
    if (!this.open && known?.changes.length === startState.doc.length && known.changes.apply(startState.doc).eq(state.doc)) {
      from.pop();
      to.push(step);
      this.landing = known.selection;
    } else {
      this.forget();
      update.changes.iterChangedRanges((_fromA, _toA, _fromB, toB) => { this.landing = EditorSelection.single(toB); });
    }
  }

  /** After an undo or redo VS Code ran: moves the cursor to what it changed. */
  showHostChange(view: HistoryView): void {
    if (this.landing) view.dispatch({ selection: this.landing, scrollIntoView: true });
  }

  /**
   * Undoes or redoes one step in the editor and notes it for VS Code. Returns false when the step is
   * not known here and nothing else is waiting to be sent: VS Code then has to be asked on its own.
   */
  run(command: HistoryCommand, view: HistoryView): boolean {
    this.close(view.state.doc);
    const [from, to] = command === 'undo' ? [this.undoSteps, this.redoSteps] : [this.redoSteps, this.undoSteps];
    const step = from.pop();
    if (!step) {
      this.forget();
      if (this.outgoing.length === 0) return false;
      this.outgoing.push({ command });
      return true;
    }
    const { doc, selection } = view.state;
    this.replaying = true;
    try {
      view.dispatch({
        changes: step.changes,
        selection: step.selection,
        scrollIntoView: true,
        userEvent: command,
        annotations: Transaction.addToHistory.of(false),
      });
    } finally {
      this.replaying = false;
    }
    to.push({ changes: step.changes.invert(doc), selection });
    this.outgoing.push({ command, text: view.state.doc.toString() });
    return true;
  }

  /** The steps since the last call, for the edit about to be sent. */
  take(doc: Text): EditStep[] {
    this.close(doc);
    const steps = this.outgoing;
    this.outgoing = [];
    return steps;
  }

  /** The two histories no longer match: leave undo and redo to VS Code. */
  forget(): void {
    this.undoSteps = [];
    this.redoSteps = [];
  }

  /** Ends the current step. Text typed and deleted again never reaches VS Code, so it is no step. */
  private close(doc: Text): void {
    const open = this.open;
    this.open = undefined;
    if (!open || open.before.eq(doc)) return;
    this.undoSteps.push({ changes: open.inverse, selection: open.selection });
    this.redoSteps = [];
    this.outgoing.push({ text: doc.toString() });
  }
}

/** The undo and redo shortcuts VS Code forwards from a Webview, by the key codes it uses itself. */
export function historyCommandOf(event: KeyInput, mac: boolean): HistoryCommand | undefined {
  if (event.altKey || !(mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)) return undefined;
  if (event.keyCode === 90) return event.shiftKey ? 'redo' : 'undo';
  if (event.keyCode === 89 && !mac && !event.shiftKey) return 'redo';
  return undefined;
}

/**
 * Takes the undo and redo keys before CodeMirror's own history and before VS Code, which listens on
 * the Webview's window and would undo the TextDocument a second time for the same key press.
 */
export function installHistoryKeys(options: {
  document: Document;
  mac: boolean;
  /** Undoes or redoes in the document. False where the key belongs to VS Code. */
  run(command: HistoryCommand): boolean;
  /** True when the event comes from the text of the document editor. */
  isDocumentEditor(target: EventTarget | null): boolean;
}): void {
  const isField = (target: EventTarget | null) => !options.isDocumentEditor(target) && isEditable(target);
  const claim = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  options.document.addEventListener('keydown', (event) => {
    const command = historyCommandOf(event, options.mac);
    if (command && !isField(event.target) && options.run(command)) claim(event);
  }, true);
  // Table cells and search fields: the browser's own history for that field, unless the field has
  // handled the key itself. VS Code cancels the key's default action, so ask for it explicitly.
  options.document.addEventListener('keydown', (event) => {
    const command = historyCommandOf(event, options.mac);
    if (!command || !isField(event.target)) return;
    if (!event.defaultPrevented) options.document.execCommand(command);
    claim(event);
  });
}

function isEditable(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(element?.isContentEditable || element?.matches?.('input, textarea'));
}
