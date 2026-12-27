import { DEFAULT_LOCK_PERIOD } from '../core/limits';
import type { VaultState } from '../preload/api';

const MINUTE = 60_000;

/**
 * Locks the vault after a period without input in the app.
 *
 * It listens to nothing itself. main.ts reports input and new states to it,
 * which lets the unit tests simulate them. Sleep and the screen lock need no
 * timer: main.ts locks the vault directly then.
 */
export class AutoLock {
  private timer?: ReturnType<typeof setTimeout>;
  private lastInput = 0;
  private period?: number;

  constructor(private readonly lock: () => void) {}

  /** Starts or stops waiting. Must be called with every new state. */
  update(state: VaultState): void {
    // With the recovery key entered, the key is in memory as well.
    // session.lock() ignores the call if the app lock is off.
    if (state.kind === 'open' && state.appLock) {
      this.period = state.lockAfterMinutes * MINUTE;
    } else if (state.kind === 'new-passphrase') {
      this.period = DEFAULT_LOCK_PERIOD * MINUTE;
    } else {
      this.period = undefined;
    }
    this.inputReceived();
    this.wait();
  }

  /**
   * Called for every key press and mouse movement, so it only notes the time.
   * Restarting the timer each time would be wasteful.
   */
  inputReceived(): void {
    // Not Date.now(): setting the computer's clock back would delay the lock.
    // This clock only counts forward.
    this.lastInput = performance.now();
  }

  private wait(): void {
    clearTimeout(this.timer);
    if (this.period === undefined) {
      return;
    }
    const passed = performance.now() - this.lastInput;
    if (passed >= this.period) {
      this.period = undefined;
      this.lock();
      return;
    }
    // When the time is over, there may have been input. Then wait for the rest.
    this.timer = setTimeout(() => this.wait(), this.period - passed);
  }
}
