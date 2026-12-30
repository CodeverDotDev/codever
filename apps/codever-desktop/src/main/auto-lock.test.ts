import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LockPeriod } from '../core/limits';
import type { VaultState } from '../preload/api';
import { AutoLock } from './auto-lock';

const MINUTE = 60_000;
const open = (appLock: boolean, lockAfterMinutes: LockPeriod): VaultState => ({
  kind: 'open',
  hasPassphrase: true,
  appLock,
  lockAfterMinutes,
  keyNotSaved: false,
});

let lock: ReturnType<typeof vi.fn<() => void>>;
let autoLock: AutoLock;

// With fake timers, the tests move the clock themselves and need not wait.
beforeEach(() => {
  vi.useFakeTimers();
  lock = vi.fn<() => void>();
  autoLock = new AutoLock(lock);
});
afterEach(() => vi.useRealTimers());

it.each([1, 5, 15, 60] as const)('locks after %i minutes', (minutes) => {
  autoLock.update(open(true, minutes));
  vi.advanceTimersByTime(minutes * MINUTE - 1);
  expect(lock).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(lock).toHaveBeenCalledTimes(1);
});

it('starts over with every input', () => {
  autoLock.update(open(true, 5));
  for (let i = 0; i < 4; i++) {
    vi.advanceTimersByTime(4 * MINUTE);
    autoLock.inputReceived();
  }
  expect(lock).not.toHaveBeenCalled();
  vi.advanceTimersByTime(5 * MINUTE - 1);
  expect(lock).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(lock).toHaveBeenCalledTimes(1);
});

it('uses a new period at once', () => {
  autoLock.update(open(true, 60));
  vi.advanceTimersByTime(10 * MINUTE);
  autoLock.update(open(true, 1));
  vi.advanceTimersByTime(MINUTE);
  expect(lock).toHaveBeenCalledTimes(1);
});

it('does nothing while the app lock is off or the vault is locked', () => {
  autoLock.update(open(true, 1));
  autoLock.update(open(false, 1));
  vi.advanceTimersByTime(120 * MINUTE);
  autoLock.update(open(true, 1));
  autoLock.update({ kind: 'locked' });
  vi.advanceTimersByTime(120 * MINUTE);
  expect(lock).not.toHaveBeenCalled();
});

it('also locks a vault opened with the recovery key', () => {
  autoLock.update({ kind: 'new-passphrase', lockAfterMinutes: 1 });
  vi.advanceTimersByTime(MINUTE);
  expect(lock).toHaveBeenCalledTimes(1);
});

it('locks on time even if the clock was set back', () => {
  autoLock.update(open(true, 5));
  vi.setSystemTime(Date.now() - 24 * 60 * MINUTE);
  vi.advanceTimersByTime(5 * MINUTE);
  expect(lock).toHaveBeenCalledTimes(1);
});
