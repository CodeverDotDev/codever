import { signal } from '@angular/core';

/** Wait until typing pauses... */
const PAUSE_MS = 2000;
/** ...but not longer than this, or continuous typing would never be saved. */
const LONGEST_WAIT_MS = 5000;

/**
 * Decides when unsaved changes are kept as a draft. The editor reports every
 * change, and `save` sends the current text to the main process.
 */
export class DraftSaver {
  /** True if the last attempt failed, for example because the disk is full. */
  readonly failed = signal(false);

  private timer?: ReturnType<typeof setTimeout>;
  private waitingSince?: number;
  /** The last attempt, and whether it worked. */
  private saving: Promise<boolean> = Promise.resolve(true);
  private stopped = false;

  constructor(private readonly save: () => Promise<void>) {}

  changed(): void {
    this.stopped = false;
    const now = performance.now();
    this.waitingSince ??= now;
    const longest = this.waitingSince + LONGEST_WAIT_MS - now;
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => void this.flush(),
      Math.max(0, Math.min(PAUSE_MS, longest))
    );
  }

  /**
   * Saves changes that are still waiting. Also called before locking and
   * quitting. Returns false if there are changes that could not be saved.
   */
  flush(): Promise<boolean> {
    if (this.waitingSince !== undefined) {
      this.cancelTimer();
      // One after the other: the first one returns the ID of a new note, and
      // without it, the second one would create another draft.
      this.saving = this.saving.then(() => this.trySaving());
    }
    return this.saving;
  }

  private async trySaving(): Promise<boolean> {
    try {
      await this.save();
      this.failed.set(false);
      return true;
    } catch {
      this.failed.set(true);
      // The changes still exist only in the editor. This tries again after the
      // usual pause, or at once if flush() is called before.
      if (!this.stopped) {
        this.changed();
      }
      return false;
    }
  }

  /** Drops waiting changes. Wait for it before saving the note itself. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.cancelTimer();
    await this.saving;
  }

  private cancelTimer(): void {
    clearTimeout(this.timer);
    this.waitingSince = undefined;
  }
}
