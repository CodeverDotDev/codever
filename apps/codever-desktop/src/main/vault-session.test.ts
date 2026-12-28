import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyStore } from '../core/device-key';
import type { NoteInput } from '../core/note';
import type { VaultState } from '../preload/api';
import { VaultSession } from './vault-session';

const PASSPHRASE = 'a long passphrase';
const OTHER = 'another passphrase';
const note: NoteInput = {
  title: 'Secret title',
  tags: ['secret-tag'],
  content: 'Secret content',
  contentType: 'markdown',
};

// The real key derivation takes a third of a second each time, which is its
// purpose. The tests of keys.ts use it, and here a cheap one is enough.
vi.mock('../core/keys', async (importOriginal) => {
  const keys = await importOriginal<typeof import('../core/keys')>();
  const cheap = { passes: 2, memoryMiB: 64 };
  return {
    ...keys,
    setPassphrase: (
      ...[header, key, text]: Parameters<typeof keys.setPassphrase>
    ) => keys.setPassphrase(header, key, text, cheap),
  };
});

/** Stands in for the Keychain. Its settings can change during a test. */
class FakeKeyStore implements KeyStore {
  available = true;
  readable = true;
  outdated = false;
  protectedCount = 0;

  isAvailable = async () => this.available;
  protect = async (text: string) => {
    this.protectedCount += 1;
    return Buffer.from(text).toString('base64');
  };
  unprotect = async (text: string) => {
    if (!this.readable) {
      throw new Error('Cannot decrypt');
    }
    return {
      text: Buffer.from(text, 'base64').toString(),
      outdated: this.outdated,
    };
  };
}

let work: string;
let folder: string;
let keyStore: FakeKeyStore;
let onLock: ReturnType<typeof vi.fn<() => void>>;
let session: VaultSession;

const createSession = () => new VaultSession({ folder, keyStore, onLock });
const file = (name: string) => readFile(path.join(folder, name), 'utf8');
const device = async () => JSON.parse(await file('device.json'));

/** Quits and starts the app again, as far as the vault can tell. */
async function restart(): Promise<VaultState> {
  await session.close();
  session = createSession();
  return session.start();
}

/** Sets up passphrase and recovery key, and returns the recovery key. */
async function setUp(): Promise<string> {
  const { recoveryKey, requestedGroup } = await session.beginSetup(PASSPHRASE);
  await session.confirmRecoveryKey(recoveryKey.split('-')[requestedGroup - 1]);
  return recoveryKey;
}

beforeEach(async () => {
  work = await mkdtemp(path.join(tmpdir(), 'codever-vault-session-'));
  folder = path.join(work, 'vault');
  keyStore = new FakeKeyStore();
  onLock = vi.fn<() => void>();
  session = createSession();
});

afterEach(() => rm(work, { recursive: true, force: true }));

const open = {
  kind: 'open',
  hasPassphrase: false,
  appLock: false,
  lockAfterMinutes: 5,
  keyNotSaved: false,
};

describe('start', () => {
  it('creates a vault and opens it again without a passphrase', async () => {
    expect(await session.start()).toEqual(open);
    const id = await session.saveNote(note);
    expect(await restart()).toEqual(open);
    expect(await session.getNote(id)).toMatchObject(note);
  });

  it('writes nothing if the key store is unavailable', async () => {
    keyStore.available = false;
    const failed = { kind: 'failed', code: 'key-store-unavailable' };
    expect(await session.start()).toEqual(failed);
    expect(await readdir(work)).toEqual([]);

    keyStore.available = true;
    expect(await session.start()).toEqual(open);
  });

  it('saves a new copy of the key when the old one is outdated', async () => {
    await session.start();
    expect(keyStore.protectedCount).toBe(1);
    await restart();
    expect(keyStore.protectedCount).toBe(1);

    keyStore.outdated = true;
    expect(await restart()).toEqual(open);
    expect(keyStore.protectedCount).toBe(2);
  });

  it('opens with an outdated copy that cannot be replaced', async () => {
    await session.start();
    const before = await file('device.json');
    keyStore.outdated = true;
    keyStore.available = false;
    expect(await restart()).toEqual(open);
    expect(await file('device.json')).toBe(before);
  });

  it('changes nothing in a vault of a newer version', async () => {
    await session.start();
    const newer = JSON.stringify({ formatVersion: 2 });
    for (const name of ['vault.json', 'device.json']) {
      const before = await file(name);
      await writeFile(path.join(folder, name), newer);
      expect(await restart()).toEqual({ kind: 'failed', code: 'newer-format' });
      expect(await file(name)).toBe(newer);
      await writeFile(path.join(folder, name), before);
    }
  });
});

describe('note calls', () => {
  const calls = () => [
    session.listNotes(),
    session.getNote('ba1b5710-25b3-4308-88c8-6a667ba238cf'),
    session.saveNote(note),
  ];
  const expectClosed = async () => {
    for (const call of calls()) {
      await expect(call).rejects.toMatchObject({ code: 'vault-closed' });
    }
  };

  it('fail before the start, while locked and after closing', async () => {
    await expectClosed();
    await session.start();
    await setUp();
    await session.turnOnAppLock();
    await session.lock();
    await expectClosed();
    await session.unlock({ passphrase: PASSPHRASE });
    await session.close();
    await expectClosed();
  });

  it('fail while the key is missing or a new passphrase is due', async () => {
    await session.start();
    const recoveryKey = await setUp();
    keyStore.readable = false;
    expect(await restart()).toEqual({ kind: 'key-missing', canUnlock: true });
    await expectClosed();
    await session.unlock({ recoveryKey });
    expect(await session.getState()).toEqual({ kind: 'new-passphrase' });
    await expectClosed();
  });

  it('list, change and keep the dates of notes', async () => {
    let now = new Date('2026-12-27T10:00:00.000Z');
    session = new VaultSession({ folder, keyStore, now: () => now });
    await session.start();
    const id = await session.saveNote(note);
    now = new Date('2026-12-28T10:00:00.000Z');
    expect(await session.saveNote({ ...note, id, title: 'New' })).toBe(id);
    expect(await session.listNotes()).toEqual({
      notes: [
        {
          id,
          title: 'New',
          tags: ['secret-tag'],
          createdAt: '2026-12-27T10:00:00.000Z',
          updatedAt: '2026-12-28T10:00:00.000Z',
        },
      ],
      unreadable: [],
    });
    expect(JSON.parse(await file(`notes/${id}.json`)).revision).toBe(2);
  });

  it('do not create a note under an unknown ID', async () => {
    await session.start();
    const id = 'ba1b5710-25b3-4308-88c8-6a667ba238cf';
    await expect(session.saveNote({ ...note, id })).rejects.toMatchObject({
      code: 'note-missing',
    });
  });

  it('finish before the vault locks', async () => {
    await session.start();
    await setUp();
    await session.turnOnAppLock();
    const saving = session.saveNote(note);
    const locking = session.lock();
    const id = await saving;
    expect(await locking).toEqual({ kind: 'locked' });
    await session.unlock({ passphrase: PASSPHRASE });
    expect(await session.getNote(id)).toMatchObject(note);
  });
});

describe('setup of passphrase and recovery key', () => {
  it('changes nothing until the recovery key is confirmed', async () => {
    await session.start();
    const before = await file('vault.json');
    const { recoveryKey, requestedGroup } = await session.beginSetup(
      PASSPHRASE
    );
    expect(session.pendingRecoveryKey()).toBe(recoveryKey);
    await expect(session.confirmRecoveryKey('????')).rejects.toMatchObject({
      code: 'wrong-recovery-key-part',
    });
    expect(await file('vault.json')).toBe(before);
    expect(await session.getState()).toEqual(open);

    // After a wrong entry, the same setup can still be finished.
    const group = recoveryKey.split('-')[requestedGroup - 1];
    expect(
      await session.confirmRecoveryKey(` ${group.toLowerCase()} `)
    ).toEqual({ ...open, hasPassphrase: true });
    expect(() => session.pendingRecoveryKey()).toThrow('setup-missing');
    const after = await file('vault.json');
    expect(after).not.toContain(recoveryKey);
    expect(after).not.toContain(PASSPHRASE);
  });

  it('can be cancelled', async () => {
    await session.start();
    const before = await file('vault.json');
    const { recoveryKey, requestedGroup } = await session.beginSetup(
      PASSPHRASE
    );
    expect(await session.cancelRecoveryKey()).toEqual(open);
    await expect(
      session.confirmRecoveryKey(recoveryKey.split('-')[requestedGroup - 1])
    ).rejects.toMatchObject({ code: 'setup-missing' });
    expect(await file('vault.json')).toBe(before);
    await expect(session.turnOnAppLock()).rejects.toMatchObject({
      code: 'setup-needed',
    });
  });

  it('refuses short passphrases, counted in characters', async () => {
    await session.start();
    for (const short of ['', '11 letters.', '🔑🔑🔑🔑🔑🔑']) {
      await expect(session.beginSetup(short)).rejects.toMatchObject({
        code: 'passphrase-too-short',
      });
    }
    await expect(session.beginSetup('12 letters..')).resolves.toBeDefined();
  });

  it('is no way around an existing passphrase', async () => {
    await session.start();
    await setUp();
    await expect(session.beginSetup(OTHER)).rejects.toMatchObject({
      code: 'invalid-input',
    });
  });
});

describe('app lock', () => {
  beforeEach(async () => {
    await session.start();
    await setUp();
  });

  it('removes this computer’s copy of the key while it is on', async () => {
    expect((await device()).vaultKey).toBeDefined();
    expect(await session.turnOnAppLock()).toMatchObject({ appLock: true });
    expect(await device()).toEqual({ formatVersion: 1, appLock: true });

    expect(await restart()).toEqual({ kind: 'locked' });
    await expect(
      session.unlock({ passphrase: 'wrong passphrase' })
    ).rejects.toMatchObject({ code: 'wrong-passphrase' });
    expect(await session.getState()).toEqual({ kind: 'locked' });
    expect(await session.unlock({ passphrase: PASSPHRASE })).toMatchObject({
      kind: 'open',
      appLock: true,
    });
    expect((await device()).vaultKey).toBeUndefined();
  });

  it('ignores a key that is still in the file', async () => {
    const { vaultKey } = await device();
    await session.turnOnAppLock();
    await writeFile(
      path.join(folder, 'device.json'),
      JSON.stringify({ formatVersion: 1, appLock: true, vaultKey })
    );
    expect(await restart()).toEqual({ kind: 'locked' });
  });

  it('is turned off only with the passphrase', async () => {
    await session.turnOnAppLock();
    await session.setLockPeriod(15);
    await expect(session.turnOffAppLock(OTHER)).rejects.toMatchObject({
      code: 'wrong-passphrase',
    });
    expect((await device()).appLock).toBe(true);

    await session.turnOffAppLock(PASSPHRASE);
    expect(await restart()).toMatchObject({
      kind: 'open',
      appLock: false,
      lockAfterMinutes: 15,
    });
  });

  it('stays on if the key store fails while turning it off', async () => {
    await session.turnOnAppLock();
    keyStore.available = false;
    await expect(session.turnOffAppLock(PASSPHRASE)).rejects.toMatchObject({
      code: 'key-store-unavailable',
    });
    expect(await session.getState()).toMatchObject({ appLock: true });
    expect((await device()).appLock).toBe(true);
  });

  it('is what makes lock() do something', async () => {
    expect(await session.lock()).toMatchObject({ kind: 'open' });
    expect(onLock).not.toHaveBeenCalled();
    await session.turnOnAppLock();
    expect(await session.lock()).toEqual({ kind: 'locked' });
    await session.lock();
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it('ends an unfinished change of the recovery key when locking', async () => {
    await session.turnOnAppLock();
    await session.beginRecoveryKey(PASSPHRASE);
    await session.lock();
    expect(() => session.pendingRecoveryKey()).toThrow('setup-missing');
  });
});

describe('missing key', () => {
  it('cannot be replaced without a passphrase', async () => {
    await session.start();
    const before = [await file('vault.json'), await file('device.json')];
    keyStore.readable = false;
    expect(await restart()).toEqual({ kind: 'key-missing', canUnlock: false });
    expect([await file('vault.json'), await file('device.json')]).toEqual(
      before
    );
    // Trying again, for example after allowing access to the Keychain.
    keyStore.readable = true;
    expect(await session.start()).toEqual(open);
  });

  it('is saved again after entering the passphrase', async () => {
    await session.start();
    await setUp();
    for (const content of [undefined, 'not JSON']) {
      const target = path.join(folder, 'device.json');
      await (content === undefined ? rm(target) : writeFile(target, content));
      expect(await restart()).toEqual({ kind: 'key-missing', canUnlock: true });
      await session.unlock({ passphrase: PASSPHRASE });
      expect(await restart()).toMatchObject({ kind: 'open' });
    }
  });

  it('does not keep the vault closed if saving it fails', async () => {
    await session.start();
    await setUp();
    keyStore.readable = false;
    await restart();
    keyStore.available = false;
    expect(await session.unlock({ passphrase: PASSPHRASE })).toMatchObject({
      kind: 'open',
      keyNotSaved: true,
    });
  });
});

describe('recovery', () => {
  it.each([false, true])(
    'sets a new passphrase and keeps the notes (app lock: %s)',
    async (appLock) => {
      await session.start();
      const recoveryKey = await setUp();
      const id = await session.saveNote(note);
      if (appLock) {
        await session.turnOnAppLock();
      } else {
        await rm(path.join(folder, 'device.json'));
      }
      await restart();
      await session.unlock({ recoveryKey });
      await expect(session.changePassphrase('short')).rejects.toMatchObject({
        code: 'passphrase-too-short',
      });
      expect(await session.changePassphrase(OTHER)).toMatchObject({
        kind: 'open',
        appLock,
      });
      expect(await session.getNote(id)).toMatchObject(note);

      if (!appLock) {
        expect(await restart()).toMatchObject({ kind: 'open' });
        await session.turnOnAppLock();
      }
      await session.lock();
      await expect(
        session.unlock({ passphrase: PASSPHRASE })
      ).rejects.toMatchObject({ code: 'wrong-passphrase' });
      await session.unlock({ recoveryKey });
      expect(await session.getState()).toEqual({ kind: 'new-passphrase' });
      // Without a new passphrase, the one from before stays valid.
      await restart();
      await rm(path.join(folder, 'device.json'));
      await restart();
      expect(await session.unlock({ passphrase: OTHER })).toMatchObject({
        kind: 'open',
      });
    }
  );

  it('refuses invalid and foreign recovery keys', async () => {
    await session.start();
    await setUp();
    await session.turnOnAppLock();
    await session.lock();
    for (const [recoveryKey, code] of [
      ['ABCD', 'invalid-recovery-key'],
      [
        '5FH4-Q6P0-DEEG-5BZT-K1D5-3X10-MA4N-2V42-TC1Y-TKX0-V1F3-1C06-NQHX-07SF',
        'wrong-recovery-key',
      ],
    ]) {
      await expect(session.unlock({ recoveryKey })).rejects.toMatchObject({
        code,
      });
      await expect(session.changePassphrase(OTHER)).rejects.toMatchObject({
        code: 'vault-closed',
      });
    }
  });
});

describe('changing passphrase and recovery key', () => {
  let recoveryKey: string;

  beforeEach(async () => {
    await session.start();
    recoveryKey = await setUp();
  });

  it('replaces only the passphrase', async () => {
    await session.turnOnAppLock();
    await session.changePassphrase(OTHER, PASSPHRASE);
    await session.lock();
    await expect(
      session.unlock({ passphrase: PASSPHRASE })
    ).rejects.toMatchObject({ code: 'wrong-passphrase' });
    expect(await session.unlock({ passphrase: OTHER })).toMatchObject({
      kind: 'open',
    });
    await session.lock();
    expect(await session.unlock({ recoveryKey })).toEqual({
      kind: 'new-passphrase',
    });
  });

  it('replaces only the recovery key, once it is confirmed', async () => {
    await session.turnOnAppLock();
    const next = await session.beginRecoveryKey(PASSPHRASE);
    await session.confirmRecoveryKey(
      next.recoveryKey.split('-')[next.requestedGroup - 1]
    );
    await session.lock();
    await expect(session.unlock({ recoveryKey })).rejects.toMatchObject({
      code: 'wrong-recovery-key',
    });
    expect(await session.unlock({ passphrase: PASSPHRASE })).toMatchObject({
      kind: 'open',
    });
    await session.lock();
    expect(await session.unlock({ recoveryKey: next.recoveryKey })).toEqual({
      kind: 'new-passphrase',
    });
  });

  it('needs no current passphrase while the app lock is off', async () => {
    await session.changePassphrase(OTHER);
    await session.turnOnAppLock();
    await session.lock();
    expect(await session.unlock({ passphrase: OTHER })).toMatchObject({
      kind: 'open',
    });
  });

  it('needs the current passphrase while the app lock is on', async () => {
    await session.turnOnAppLock();
    const before = await file('vault.json');
    for (const current of [undefined, OTHER]) {
      await expect(
        session.changePassphrase(OTHER, current)
      ).rejects.toMatchObject({ code: 'wrong-passphrase' });
      await expect(session.beginRecoveryKey(current)).rejects.toMatchObject({
        code: 'wrong-passphrase',
      });
    }
    expect(await file('vault.json')).toBe(before);
  });

  it('drops a recovery key made before the passphrase changed', async () => {
    const next = await session.beginRecoveryKey();
    await session.changePassphrase(OTHER);
    await expect(
      session.confirmRecoveryKey(
        next.recoveryKey.split('-')[next.requestedGroup - 1]
      )
    ).rejects.toMatchObject({ code: 'setup-missing' });
  });
});
