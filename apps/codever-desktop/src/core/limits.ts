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

/**
 * The same limits as for online notes (note-input.validator.js in
 * apps/codever-api), so that every note can be synced later. Texts are counted
 * in JavaScript characters (UTF-16), as there.
 */
export const NOTE_LIMITS = {
  content: 100_000,
  notebookContent: 5_000_000,
  tags: 13,
  copyableFields: 10,
  fieldLabel: 100,
  fieldValue: 1_000,
  sourceFileName: 255,
} as const;
