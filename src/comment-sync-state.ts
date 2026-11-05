export class CommentSyncState {
  private generation = 0;
  private acknowledgedGeneration = 0;
  private readonly pending = new Map<number, number>();

  get isClean(): boolean {
    return this.generation === this.acknowledgedGeneration && this.pending.size === 0;
  }

  markLocalChange(): void {
    this.generation++;
  }

  beginSync(clientRevision: number): void {
    this.pending.set(clientRevision, this.generation);
  }

  acknowledge(clientRevision: number): void {
    const generation = this.pending.get(clientRevision);
    if (generation === undefined) return;
    this.pending.delete(clientRevision);
    if (generation === this.generation && this.pending.size === 0) {
      this.acknowledgedGeneration = generation;
    }
  }
}

export function isCurrentDocumentRevision(baseRevision: number, documentRevision: number): boolean {
  return baseRevision === documentRevision;
}

