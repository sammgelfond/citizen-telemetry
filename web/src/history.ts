/**
 * Undo and redo for an editor that keeps its whole document as one JSON string.
 * Self-contained: the Node tests load it directly.
 */
export class EditHistory {
  private past: string[] = [];
  private future: string[] = [];
  private current: string | null = null;
  private lastKey = "";
  private lastAt = 0;
  private readonly limit: number;
  private readonly mergeMs: number;

  constructor(limit = 100, mergeMs = 1000) {
    this.limit = limit;
    this.mergeMs = mergeMs;
  }

  /** Start again from this document, forgetting every step (after loading or saving). */
  reset(snapshot: string): void {
    this.past = [];
    this.future = [];
    this.current = snapshot;
    this.lastKey = "";
  }

  /**
   * Call after every change. Changes with the same non-empty key that follow each other quickly
   * (typing in one field) count as one step. A document equal to the current one is ignored,
   * which also covers the change made by undo and redo themselves.
   */
  record(snapshot: string, now: number, key = ""): void {
    if (this.current === null) {
      this.current = snapshot;
      return;
    }
    if (snapshot === this.current) return;
    const merge = key !== "" && key === this.lastKey && now - this.lastAt < this.mergeMs;
    if (!merge) {
      this.past.push(this.current);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.current = snapshot;
    this.future = [];
    this.lastKey = key;
    this.lastAt = now;
  }

  undo(): string | null {
    const previous = this.past.pop();
    if (previous === undefined || this.current === null) return null;
    this.future.push(this.current);
    this.current = previous;
    this.lastKey = "";
    return previous;
  }

  redo(): string | null {
    const next = this.future.pop();
    if (next === undefined || this.current === null) return null;
    this.past.push(this.current);
    this.current = next;
    this.lastKey = "";
    return next;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
