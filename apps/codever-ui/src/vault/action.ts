import { signal } from '@angular/core';
import { errorMessage } from './messages';
import { VaultFailure } from './vault.service';

/**
 * Something the user started, such as a button or form: whether it is still
 * running, and what went wrong. The passphrase alone takes a moment on purpose,
 * so the screens have to show that something is happening.
 */
export class Action {
  readonly busy = signal(false);
  readonly error = signal('');

  /** Ignores a second click while the first one is still running. */
  async run(task: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await task();
    } catch (error) {
      this.error.set(
        errorMessage(error instanceof VaultFailure ? error.code : undefined)
      );
    } finally {
      this.busy.set(false);
    }
  }
}
