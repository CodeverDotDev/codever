import type { VaultErrorCode } from '../core/errors';
import type { LockPeriod } from '../core/limits';
import type {
  BackupSummary,
  NoteBody,
  NoteInput,
  NoteMeta,
} from '../core/note';
import type { NoteFilter } from '../core/search';

/**
 * What the main process offers to the vault screens as `window.vault`. This is
 * the contract between both sides, and everything a page could ever call.
 *
 * All functions return promises, because each call is a message to another
 * process. None of them returns the vault key or a file path.
 */
export interface VaultApi extends VaultCalls {
  /**
   * The only message in the other direction. The main process sends it before
   * the vault locks or the app quits, and waits shortly until `done` is called.
   * `saved` is false if there are changes that could not be saved.
   *
   * With a callback, because a promise of the page would not arrive: Angular's
   * zone.js replaces the browser's Promise by its own, and contextBridge passes
   * only real ones on.
   */
  onSaveDrafts(save: (done: (saved: boolean) => void) => void): void;
}

export interface VaultCalls {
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
  /** With the existing passphrase, to be sure that the user knows it. */
  /** The user has to confirm it in a dialog. If not, nothing changes. */
  turnOnAppLock(passphrase: string): Reply<VaultState>;
  turnOffAppLock(passphrase: string): Reply<VaultState>;
  setLockPeriod(minutes: LockPeriod): Reply<VaultState>;

  /** Searches in memory. The filter never reaches a file. */
  listNotes(filter?: NoteFilter): Reply<NoteList>;
  getNote(id: string): Reply<NoteDetails>;
  /** Returns the ID of the saved note, and removes its draft. */
  saveNote(note: NoteInput): Reply<string>;
  deleteNote(id: string): Reply<void>;

  /** Returns the ID to use for a new note when saving it again. */
  saveDraft(note: NoteInput): Reply<string>;
  listDrafts(): Reply<DraftList>;
  getDraft(id: string): Reply<NoteInput>;
  discardDraft(id: string): Reply<void>;

  /** Copies, and clears the clipboard again after a while. */
  copyText(text: string): Reply<void>;

  getBackupInfo(): Reply<BackupInfo>;
  /** Hides the reminder for some days. */
  dismissBackupReminder(): Reply<void>;
  /** Asks for a file. Returns undefined if the user cancels. */
  createBackup(): Reply<CopyResult | undefined>;

  /**
   * Restoring takes three steps: choosing the file, checking it, and replacing
   * the vault. chooseBackup() returns the file's name without its folder, or
   * undefined if the user cancels.
   */
  chooseBackup(): Reply<string | undefined>;
  checkBackup(credential: Credential): Reply<BackupSummary>;
  /** Replaces the vault with the checked backup. Keeps the old files. */
  restoreBackup(): Reply<VaultState>;
  cancelRestore(): Reply<void>;
  /** Shows the replaced vaults in the Finder. */
  showPreviousVaults(): Reply<void>;

  /**
   * Saves readable copies in a folder that the user chooses. The passphrase is
   * needed while the app lock is on.
   */
  exportNotes(passphrase?: string): Reply<CopyResult | undefined>;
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
  | {
      kind: 'locked';
      /** device.json is not usable, so the app lock counts as on. */
      settingsLost?: boolean;
    }
  /** The app lock is off, but the key store does not have the key. */
  | { kind: 'key-missing'; canUnlock: boolean }
  /** Opened with the recovery key. Notes stay closed until a passphrase is set. */
  | { kind: 'new-passphrase'; lockAfterMinutes: LockPeriod }
  | { kind: 'failed'; code: VaultErrorCode };

export interface BackupInfo {
  /** Missing until the first backup. */
  lastBackupAt?: string;
  /** Whether to remind the user of a backup now. */
  due: boolean;
  /** How many vaults were replaced by a restore and are still there. */
  previousVaults: number;
}

/** How many notes a backup or export contains. */
export interface CopyResult {
  notes: number;
  /** Damaged notes, which were left out. */
  skipped: number;
}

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
  /** All tags in the vault, not only those of the notes found. */
  tags: string[];
  /** Notes whose files cannot be used. */
  unreadable: { id: string; code: VaultErrorCode }[];
}

export interface DraftList {
  drafts: {
    id: string;
    title: string;
    savedAt: string;
    /** The note itself was never saved. */
    isNew: boolean;
  }[];
  /** How many drafts cannot be read. Their files are kept. */
  unreadable: number;
}
