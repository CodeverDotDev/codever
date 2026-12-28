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
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly save: () => Promise<void>) {}

  changed(): void {
    const now = performance.now();
    this.waitingSince ??= now;
    const longest = this.waitingSince + LONGEST_WAIT_MS - now;
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => void this.flush(),
      Math.max(0, Math.min(PAUSE_MS, longest))
    );
  }

  /** Saves changes that are still waiting. Also called before locking. */
  flush(): Promise<void> {
    if (this.waitingSince !== undefined) {
      this.cancelTimer();
      // One after the other: the first one returns the ID of a new note, and
      // without it, the second one would create another draft.
      this.saving = this.saving.then(async () => {
        try {
          await this.save();
          this.failed.set(false);
        } catch {
          this.failed.set(true);
        }
      });
    }
    return this.saving;
  }

  /** Drops waiting changes. Wait for it before saving the note itself. */
  stop(): Promise<void> {
    this.cancelTimer();
    return this.saving;
  }

  private cancelTimer(): void {
    clearTimeout(this.timer);
    this.waitingSince = undefined;
  }
}
