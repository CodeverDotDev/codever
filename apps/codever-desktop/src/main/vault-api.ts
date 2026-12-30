/*
 * The main process side of window.vault: one handler per function of VaultCalls.
 *
 * The page is not trusted here. It displays note content, and if that ever
 * managed to run code, the code could call these functions with any values. So
 * each handler checks its arguments before the session sees them.
 */
import path from 'node:path';
import { isLockPeriod } from '../core/device-key';
import { VaultError } from '../core/errors';
import { isObject, isUuid } from '../core/json';
import { NOTE_LIMITS } from '../core/limits';
import { parseDraftInput, parseNoteInput } from '../core/note-input';
import type { NoteFilter } from '../core/search';
import type { Credential, Result, VaultCalls } from '../preload/api';
import type { VaultSession } from './vault-session';

/** What copying, saving and opening files need from the system. */
export interface SystemActions {
  /** The clipboard is cleared again after a while. */
  copy(text: string): Promise<void>;
  /** Asks where to save. Returns undefined if the user cancels. */
  chooseFile(suggestedName: string): Promise<string | undefined>;
  writeFile(file: string, content: string): Promise<void>;
  /** Both ask for something that exists, and return undefined like above. */
  chooseExistingFile(): Promise<string | undefined>;
  chooseFolder(): Promise<string | undefined>;
  showInFolder(file: string): void;
  /**
   * Asks whether to turn on the app lock. `otherVaults` is how many replaced
   * vaults will still open without a passphrase.
   */
  confirmAppLock(otherVaults: number): Promise<boolean>;
}

// Much longer than anyone types, but keeps huge texts away from Argon2id.
const SECRET_MAX_LENGTH = 1000;
const SEARCH_MAX_LENGTH = 1000;

function parseSecret(value: unknown): string {
  if (typeof value !== 'string' || value.length > SECRET_MAX_LENGTH) {
    throw new VaultError('invalid-input');
  }
  return value;
}

const parseOptionalSecret = (value: unknown): string | undefined =>
  value === undefined ? undefined : parseSecret(value);

function parseCredential(value: unknown): Credential {
  if (isObject(value) && Object.keys(value).length === 1) {
    if ('passphrase' in value) {
      return { passphrase: parseSecret(value.passphrase) };
    }
    if ('recoveryKey' in value) {
      return { recoveryKey: parseSecret(value.recoveryKey) };
    }
  }
  throw new VaultError('invalid-input');
}

function parseId(value: unknown): string {
  if (!isUuid(value)) {
    throw new VaultError('invalid-input');
  }
  return value;
}

const isOptionalText = (
  value: unknown,
  limit: number
): value is string | undefined =>
  value === undefined || (typeof value === 'string' && value.length <= limit);

function parseFilter(value: unknown = {}): NoteFilter {
  if (
    !isObject(value) ||
    !isOptionalText(value.text, SEARCH_MAX_LENGTH) ||
    !isOptionalText(value.tag, NOTE_LIMITS.content)
  ) {
    throw new VaultError('invalid-input');
  }
  return { text: value.text, tag: value.tag };
}

/** What can be copied is part of a note, so nothing is longer than that. */
function parseCopiedText(value: unknown): string {
  if (typeof value !== 'string' || value.length > NOTE_LIMITS.content) {
    throw new VaultError('invalid-input');
  }
  return value;
}

/** The type of T's results without the Promise and Result around them. */
type Value<T> = T extends (...args: never[]) => Promise<Result<infer V>>
  ? V
  : never;

/** One handler for each function of VaultCalls, or this does not compile. */
type Handlers = {
  [Name in keyof VaultCalls]: (
    ...args: unknown[]
  ) => Promise<Value<VaultCalls[Name]>>;
};

function createHandlers(
  session: VaultSession,
  system: SystemActions
): Handlers {
  return {
    getState: () => session.getState(),
    retry: () => session.start(),
    unlock: async (credential) => session.unlock(parseCredential(credential)),
    lock: () => session.lock(),

    beginSetup: async (passphrase) =>
      session.beginSetup(parseSecret(passphrase)),
    beginRecoveryKey: async (current) =>
      session.beginRecoveryKey(parseOptionalSecret(current)),
    confirmRecoveryKey: async (group) =>
      session.confirmRecoveryKey(parseSecret(group)),
    cancelRecoveryKey: () => session.cancelRecoveryKey(),
    copyRecoveryKey: async () => system.copy(session.pendingRecoveryKey()),
    saveRecoveryKey: async () => {
      const recoveryKey = session.pendingRecoveryKey();
      const file = await system.chooseFile('Codever Vault recovery key.txt');
      if (file === undefined) {
        return false;
      }
      // The vault may have locked while the dialog was open. The key would
      // then never become valid, and the file would be worthless.
      if (session.pendingRecoveryKey() !== recoveryKey) {
        throw new VaultError('setup-missing');
      }
      await system.writeFile(
        file,
        `Recovery key of Codever Vault\n\n${recoveryKey}\n\n` +
          'It opens your vault without the passphrase. Keep it secret, and\n' +
          'not on the same computer as the vault.\n'
      );
      return true;
    },

    changePassphrase: async (passphrase, current) =>
      session.changePassphrase(
        parseSecret(passphrase),
        parseOptionalSecret(current)
      ),
    // The only call that can lock the user out: until then, the Keychain opens
    // the vault, and a passphrase set by code in the page can be replaced. So
    // the question comes from this process, where the page cannot answer it.
    turnOnAppLock: async (value) => {
      const passphrase = parseSecret(value);
      const otherVaults = await session.checkAppLock(passphrase);
      return (await system.confirmAppLock(otherVaults))
        ? session.turnOnAppLock(passphrase)
        : session.getState();
    },
    turnOffAppLock: async (passphrase) =>
      session.turnOffAppLock(parseSecret(passphrase)),
    setLockPeriod: async (minutes) => {
      if (!isLockPeriod(minutes)) {
        throw new VaultError('invalid-input');
      }
      return session.setLockPeriod(minutes);
    },

    listNotes: async (filter) => session.listNotes(parseFilter(filter)),
    getNote: async (id) => session.getNote(parseId(id)),
    saveNote: async (note) => session.saveNote(parseNoteInput(note)),
    deleteNote: async (id) => session.deleteNote(parseId(id)),

    saveDraft: async (note) => session.saveDraft(parseDraftInput(note)),
    listDrafts: () => session.listDrafts(),
    getDraft: async (id) => session.getDraft(parseId(id)),
    discardDraft: async (id) => session.discardDraft(parseId(id)),

    copyText: async (text) => system.copy(parseCopiedText(text)),

    // The dialogs are open outside the session, which could not lock while it
    // waits for them. The page never learns or chooses a path.
    getBackupInfo: () => session.getBackupInfo(),
    dismissBackupReminder: () => session.dismissBackupReminder(),
    createBackup: async () => {
      // Sweden writes dates like ISO 8601, but this is the local date.
      const date = new Date().toLocaleDateString('sv-SE');
      const file = await system.chooseFile(
        `Codever Vault ${date}.codever-backup`
      );
      return file === undefined ? undefined : session.createBackup(file);
    },
    chooseBackup: async () => {
      const file = await system.chooseExistingFile();
      if (file === undefined) {
        return undefined;
      }
      await session.readBackup(file);
      return path.basename(file);
    },
    checkBackup: async (credential) =>
      session.checkBackup(parseCredential(credential)),
    restoreBackup: () => session.restoreBackup(),
    cancelRestore: () => session.cancelRestore(),
    showPreviousVaults: async () => {
      const newest = (await session.previousVaults()).at(-1);
      if (newest !== undefined) {
        system.showInFolder(newest);
      }
    },
    exportNotes: async (value) => {
      const passphrase = parseOptionalSecret(value);
      await session.checkExportAllowed(passphrase);
      const folder = await system.chooseFolder();
      return folder === undefined
        ? undefined
        : session.exportNotes(folder, passphrase);
    },
  };
}

/**
 * Turns errors into results with a code. The details of unexpected errors are
 * not passed on, since they can contain file paths.
 */
async function toResult<T>(call: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await call() };
  } catch (error) {
    if (error instanceof VaultError) {
      return { ok: false, code: error.code };
    }
    const systemCode = (error as NodeJS.ErrnoException).code;
    console.error(`[vault] unexpected error ${systemCode ?? ''}`);
    return { ok: false, code: 'unexpected' };
  }
}

export type Call = (...args: unknown[]) => Promise<Result<unknown>>;

/** All handlers by name, ready to be connected to messages in main.ts. */
export function createVaultCalls(
  session: VaultSession,
  system: SystemActions
): Map<string, Call> {
  const handlers = Object.entries(createHandlers(session, system));
  return new Map(
    handlers.map(([name, handler]): [string, Call] => [
      name,
      (...args) => toResult<unknown>(() => handler(...args)),
    ])
  );
}
