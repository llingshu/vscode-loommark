export type QueuedEdit = { text: string; baseRevision: number; clientRevision: number };

/**
 * Sends Webview edits to the host one at a time.
 *
 * Every edit is a full snapshot based on a document revision. A second edit sent before the first is
 * acknowledged still names the revision the first one has already replaced, so the host would refuse
 * it as stale. The newest edit therefore waits here and leaves with the revision its predecessor
 * produced.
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
    if (this.inFlight) this.waiting = edit;
    else this.dispatch(edit);
  }

  /**
   * Records an acknowledgement and sends the waiting edit. Returns the client revisions it settles
   * (snapshots are cumulative, so earlier ones that were never sent or failed are included) and the
   * document revision the editor may base its next edit on.
   *
   * When the host's text is not what was sent, something else changed the document meanwhile. An
   * editor that already holds newer typing cannot take that text in, so it keeps the old base and
   * the host's stale check goes on protecting the other change.
   */
  acknowledge(
    ack: { clientRevision: number; documentRevision: number; text: string },
    editorText: string,
  ): { settled: number[]; baseRevision: number } {
    const settled = this.unsettled.filter((revision) => revision <= ack.clientRevision);
    this.unsettled = this.unsettled.filter((revision) => revision > ack.clientRevision);
    const sent = this.inFlight;
    if (sent?.clientRevision !== ack.clientRevision) return { settled, baseRevision: ack.documentRevision };
    const diverged = ack.text !== sent.text && editorText !== sent.text;
    const baseRevision = diverged ? sent.baseRevision : ack.documentRevision;
    this.sendWaiting(baseRevision);
    return { settled, baseRevision };
  }

  /** The host refused this edit or never answered: stop waiting for it. */
  release(clientRevision: number): void {
    if (this.inFlight?.clientRevision === clientRevision) this.sendWaiting(this.inFlight.baseRevision);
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
