/*
 * The main process side of window.vault: one handler per function of VaultApi.
 *
 * The page is not trusted here. It displays note content, and if that ever
 * managed to run code, the code could call these functions with any values. So
 * each handler checks its arguments before the session sees them.
 */
import { isLockPeriod } from '../core/device-key';
import { VaultError } from '../core/errors';
import { isObject, isUuid } from '../core/json';
import { parseNoteInput } from '../core/note-input';
import type { Credential, Result, VaultApi } from '../preload/api';
import type { VaultSession } from './vault-session';

/** What copying and saving need from the system. */
export interface SystemActions {
  copy(text: string): void;
  /** Asks where to save. Returns undefined if the user cancels. */
  chooseFile(suggestedName: string): Promise<string | undefined>;
  writeFile(file: string, content: string): Promise<void>;
}

// Much longer than anyone types, but keeps huge texts away from Argon2id.
const SECRET_MAX_LENGTH = 1000;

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

/** The type of T's results without the Promise and Result around them. */
type Value<T> = T extends (...args: never[]) => Promise<Result<infer V>>
  ? V
  : never;

/** One handler for each function of VaultApi, or this does not compile. */
type Handlers = {
  [Name in keyof VaultApi]: (
    ...args: unknown[]
  ) => Promise<Value<VaultApi[Name]>>;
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
    turnOnAppLock: () => session.turnOnAppLock(),
    turnOffAppLock: async (passphrase) =>
      session.turnOffAppLock(parseSecret(passphrase)),
    setLockPeriod: async (minutes) => {
      if (!isLockPeriod(minutes)) {
        throw new VaultError('invalid-input');
      }
      return session.setLockPeriod(minutes);
    },

    listNotes: () => session.listNotes(),
    getNote: async (id) => {
      if (!isUuid(id)) {
        throw new VaultError('invalid-input');
      }
      return session.getNote(id);
    },
    saveNote: async (note) => session.saveNote(parseNoteInput(note)),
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
