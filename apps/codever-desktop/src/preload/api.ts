import type { VaultErrorCode } from '../core/errors';
import type { LockPeriod } from '../core/limits';
import type { NoteBody, NoteInput, NoteMeta } from '../core/note';

/**
 * What the main process offers to the vault screens as `window.vault`. This is
 * the contract between both sides, and everything a page could ever call.
 *
 * All functions return promises, because each call is a message to another
 * process. None of them returns the vault key or a file path.
 */
export interface VaultApi {
  getState(): Reply<VaultState>;
  /** Tries again to create or open the vault after a problem. */
  retry(): Reply<VaultState>;
  unlock(credential: Credential): Reply<VaultState>;
  /** Does nothing while the app lock is off. */
  lock(): Reply<VaultState>;

  /**
   * Setting up a passphrase and recovery key takes two steps: this one creates
   * the recovery key, and confirmRecoveryKey() makes both valid. Until then,
   * nothing is saved.
   */
  beginSetup(passphrase: string): Reply<NewRecoveryKey>;
  /** Replaces only the recovery key, with the same second step. */
  beginRecoveryKey(currentPassphrase?: string): Reply<NewRecoveryKey>;
  confirmRecoveryKey(group: string): Reply<VaultState>;
  cancelRecoveryKey(): Reply<VaultState>;
  /** Both work on the new recovery key only until it is confirmed. */
  copyRecoveryKey(): Reply<void>;
  /** Asks for a file. Returns false if the user cancels. */
  saveRecoveryKey(): Reply<boolean>;

  /** The current passphrase is needed while the app lock is on. */
  changePassphrase(
    passphrase: string,
    currentPassphrase?: string
  ): Reply<VaultState>;
  turnOnAppLock(): Reply<VaultState>;
  turnOffAppLock(passphrase: string): Reply<VaultState>;
  setLockPeriod(minutes: LockPeriod): Reply<VaultState>;

  listNotes(): Reply<NoteList>;
  getNote(id: string): Reply<NoteDetails>;
  /** Returns the ID of the saved note. */
  saveNote(note: NoteInput): Reply<string>;
}

/**
 * Electron passes only the text of an error from one process to the other, and
 * adds its own words to it. So errors are returned as values with a code.
 */
export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; code: VaultErrorCode };
export type Reply<T> = Promise<Result<T>>;

export type Credential = { passphrase: string } | { recoveryKey: string };

/** Everything the page needs to know to show the right screen. */
export type VaultState =
  | {
      kind: 'open';
      /** The passphrase and recovery key are set up. */
      hasPassphrase: boolean;
      appLock: boolean;
      lockAfterMinutes: LockPeriod;
      /** The key could not be saved in the key store. */
      keyNotSaved: boolean;
    }
  /** The app lock is on. Says nothing about the notes, not even how many. */
  | { kind: 'locked' }
  /** The app lock is off, but the key store does not have the key. */
  | { kind: 'key-missing'; canUnlock: boolean }
  /** Opened with the recovery key. Notes stay closed until a passphrase is set. */
  | { kind: 'new-passphrase' }
  | { kind: 'failed'; code: VaultErrorCode };

export interface NewRecoveryKey {
  recoveryKey: string;
  /** Which group of 4 characters to enter again, counted from 1. */
  requestedGroup: number;
}

export interface NoteDetails extends NoteMeta, NoteBody {
  id: string;
}

export interface NoteList {
  notes: ({ id: string } & NoteMeta)[];
  /** Notes whose files cannot be used. */
  unreadable: { id: string; code: VaultErrorCode }[];
}
