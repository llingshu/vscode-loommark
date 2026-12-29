import type { EditStep } from './protocol';

export type QueuedEdit = { text: string; baseRevision: number; clientRevision: number; steps: EditStep[] };

/**
 * Sends Webview edits to the host one at a time.
 *
 * Every edit is based on a document revision. A second edit sent before the first is acknowledged
 * still names the revision the first one has already replaced, so the host would refuse it as stale.
 * Later edits therefore wait here, merged into one that keeps all their steps, and leave with the
 * revision their predecessor produced.
 */
export class EditQueue {
  private inFlight: QueuedEdit | undefined;
  private waiting: QueuedEdit | undefined;
  private unsettled: number[] = [];
  private readonly send: (edit: QueuedEdit) => void;

  constructor(send: (edit: QueuedEdit) => void) {
    this.send = send;
  }

  submit(edit: QueuedEdit): void {
    this.unsettled.push(edit.clientRevision);
    if (!this.inFlight) this.dispatch(edit);
    else this.waiting = this.waiting ? { ...edit, steps: [...this.waiting.steps, ...edit.steps] } : edit;
  }

  /**
   * Records an acknowledgement and sends the waiting edit. Returns the client revisions it settles
   * (texts are cumulative, so earlier ones that were merged or failed are included) and the document
   * revision the editor may base its next edit on.
   *
   * When something else changed the document meanwhile, an editor that already holds newer typing
   * cannot take that text in. It keeps the old base, and the host's stale check goes on protecting
   * the other change. The result of an undo VS Code ran is not such a change: `foreign` tells.
   */
  acknowledge(
    ack: { clientRevision: number; documentRevision: number; text: string; foreign?: boolean },
    editorText: string,
  ): { settled: number[]; baseRevision: number } {
    const settled = this.unsettled.splice(0, this.unsettled.indexOf(ack.clientRevision) + 1);
    const sent = this.inFlight;
    if (sent?.clientRevision !== ack.clientRevision) return { settled, baseRevision: ack.documentRevision };
    const changed = sent.steps.some((step) => step.command) ? ack.foreign : ack.text !== sent.text;
    const baseRevision = changed && editorText !== sent.text ? sent.baseRevision : ack.documentRevision;
    this.sendWaiting(baseRevision);
    return { settled, baseRevision };
  }

  /**
   * The host refused this edit or never answered: stop waiting for it. The steps of the next edit
   * counted on it, so that one carries only its text.
   */
  release(clientRevision: number): void {
    if (this.inFlight?.clientRevision !== clientRevision) return;
    if (this.waiting) this.waiting.steps = [{ text: this.waiting.text }];
    this.sendWaiting(this.inFlight.baseRevision);
  }

  private sendWaiting(baseRevision: number): void {
    const next = this.waiting;
    this.inFlight = undefined;
    this.waiting = undefined;
    if (next) this.dispatch({ ...next, baseRevision });
  }

  private dispatch(edit: QueuedEdit): void {
    this.inFlight = edit;
    this.send(edit);
  }
}
