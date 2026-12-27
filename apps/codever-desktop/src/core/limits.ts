/*
 * Values that the vault screens show as well. This file imports nothing, so
 * that the screens do not have to include the encryption library.
 */

/** Counted in characters. Length helps more than forced special characters. */
export const PASSPHRASE_MIN_LENGTH = 12;

/** Minutes without input after which the vault can lock. */
export const LOCK_PERIODS = [1, 5, 15, 60] as const;
export type LockPeriod = (typeof LOCK_PERIODS)[number];
export const DEFAULT_LOCK_PERIOD: LockPeriod = 5;
