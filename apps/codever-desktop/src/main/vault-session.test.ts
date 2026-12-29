import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteInput } from '../core/note';
import type { VaultState } from '../preload/api';
import { FakeKeyStore } from '../../test/fake-key-store';
import type { DraftAnswer } from './draft-request';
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

let work: string;
let folder: string;
let keyStore: FakeKeyStore;
let onLock: ReturnType<typeof vi.fn<(answer: DraftAnswer) => void>>;
let saveDrafts: () => Promise<DraftAnswer>;
let onDraftLost: ReturnType<typeof vi.fn<() => void>>;
let session: VaultSession;

const createSession = () =>
  new VaultSession({
    folder,
    keyStore,
    onLock,
    saveDrafts: () => saveDrafts(),
    onDraftLost,
  });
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
  onLock = vi.fn<(answer: DraftAnswer) => void>();
  saveDrafts = async () => 'saved';
  onDraftLost = vi.fn();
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

  it('leaves an unfinished restore to the newer version', async () => {
    const newer = JSON.stringify({ formatVersion: 2 });
    const others = ['vault.restoring', 'vault.restored'];
    for (const name of ['vault', ...others]) {
      await mkdir(path.join(work, name));
      await writeFile(path.join(work, name, 'vault.json'), newer);
    }
    const failed = { kind: 'failed', code: 'newer-format' };
    expect(await session.start()).toEqual(failed);
    expect((await readdir(work)).sort()).toEqual(['vault', ...others].sort());
    // After a crash between the last two steps, there is no vault.
    await rm(folder, { recursive: true });
    expect(await session.start()).toEqual(failed);
    expect((await readdir(work)).sort()).toEqual([...others].sort());
  });
});

describe('note calls', () => {
  const calls = () => [
    session.listNotes(),
    session.getNote('ba1b5710-25b3-4308-88c8-6a667ba238cf'),
    session.saveNote(note),
    session.deleteNote('ba1b5710-25b3-4308-88c8-6a667ba238cf'),
    session.saveDraft(note),
    session.listDrafts(),
    session.getDraft('ba1b5710-25b3-4308-88c8-6a667ba238cf'),
    session.discardDraft('ba1b5710-25b3-4308-88c8-6a667ba238cf'),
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
    await session.turnOnAppLock(PASSPHRASE);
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
    expect(await session.getState()).toMatchObject({
      kind: 'new-passphrase',
    });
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
      tags: ['secret-tag'],
      unreadable: [],
    });
    expect(JSON.parse(await file(`notes/${id}.json`)).revision).toBe(2);
  });

  it('do not change a note of the reserved type "notebook"', async () => {
    const sample = path.resolve(import.meta.dirname, '../../docs/sample-vault');
    await cp(sample, folder, { recursive: true });
    await session.start();
    await session.unlock({ passphrase: 'sample passphrase' });
    const { notes } = await session.listNotes({ text: 'Sample notebook' });
    const [{ id }] = notes;
    const before = await file(`notes/${id}.json`);
    await expect(session.saveNote({ ...note, id })).rejects.toMatchObject({
      code: 'invalid-input',
    });
    expect(await file(`notes/${id}.json`)).toBe(before);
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
    await session.turnOnAppLock(PASSPHRASE);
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
    await expect(session.turnOnAppLock(PASSPHRASE)).rejects.toMatchObject({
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
    expect(await session.turnOnAppLock(PASSPHRASE)).toMatchObject({
      appLock: true,
    });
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

  it('stays off if the passphrase is wrong', async () => {
    const before = await device();
    await expect(session.turnOnAppLock(OTHER)).rejects.toMatchObject({
      code: 'wrong-passphrase',
    });
    expect(await session.getState()).toMatchObject({ appLock: false });
    expect(await device()).toEqual(before);
    expect(await restart()).toMatchObject({ kind: 'open' });
  });

  it('ignores a key that is still in the file', async () => {
    const { vaultKey } = await device();
    await session.turnOnAppLock(PASSPHRASE);
    await writeFile(
      path.join(folder, 'device.json'),
      JSON.stringify({ formatVersion: 1, appLock: true, vaultKey })
    );
    expect(await restart()).toEqual({ kind: 'locked' });
  });

  it('is turned off only with the passphrase', async () => {
    await session.turnOnAppLock(PASSPHRASE);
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
    await session.turnOnAppLock(PASSPHRASE);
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
    await session.turnOnAppLock(PASSPHRASE);
    expect(await session.lock()).toEqual({ kind: 'locked' });
    await session.lock();
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it('hides the notes before a running task has finished', async () => {
    await session.turnOnAppLock(PASSPHRASE);
    // A question of macOS that nobody answers for now.
    let answer!: () => void;
    const question = new Promise<void>((done) => (answer = done));
    keyStore.isAvailable = async () => {
      await question;
      return false;
    };
    const turningOff = session.turnOffAppLock(PASSPHRASE);
    saveDrafts = async () => 'no-answer';
    // Sleep and the screen lock come together.
    const locking = Promise.all([session.lock(), session.lock()]);
    await vi.waitFor(() => expect(onLock).toHaveBeenCalled());
    expect(onLock.mock.calls).toEqual([['no-answer']]);
    answer();
    await expect(turningOff).rejects.toThrow('key-store-unavailable');
    expect(await locking).toEqual([{ kind: 'locked' }, { kind: 'locked' }]);
  });

  it('ends an unfinished change of the recovery key when locking', async () => {
    await session.turnOnAppLock(PASSPHRASE);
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
    keyStore.readable = false;
    expect(await restart()).toEqual({ kind: 'key-missing', canUnlock: true });
    keyStore.readable = true;
    await session.unlock({ passphrase: PASSPHRASE });
    expect(keyStore.protectedCount).toBe(2);
    expect(await restart()).toMatchObject({ kind: 'open', appLock: false });
  });

  it.each([
    ['missing', undefined],
    ['damaged', () => 'not JSON'],
    // Still contains the key.
    ['cut off', (before: string) => before.trimEnd().slice(0, -1)],
  ])('counts as locked if device.json is %s', async (_name, damage) => {
    await session.start();
    await setUp();
    const target = path.join(folder, 'device.json');
    const before = await file('device.json');
    await (damage ? writeFile(target, damage(before)) : rm(target));
    const locked = { kind: 'locked', settingsLost: true };
    expect(await restart()).toEqual(locked);
    // Only the passphrase shows that it is the user.
    expect(await restart()).toEqual(locked);
    expect(await session.unlock({ passphrase: PASSPHRASE })).toMatchObject({
      kind: 'open',
      appLock: true,
    });
    expect(await device()).toEqual({ formatVersion: 1, appLock: true });
    expect(await restart()).toEqual({ kind: 'locked' });

    await session.unlock({ passphrase: PASSPHRASE });
    await session.turnOffAppLock(PASSPHRASE);
    expect(await restart()).toMatchObject({ kind: 'open', appLock: false });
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
        await session.turnOnAppLock(PASSPHRASE);
      } else {
        keyStore.readable = false;
      }
      await restart();
      keyStore.readable = true;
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
        await session.turnOnAppLock(OTHER);
      }
      await session.lock();
      await expect(
        session.unlock({ passphrase: PASSPHRASE })
      ).rejects.toMatchObject({ code: 'wrong-passphrase' });
      await session.unlock({ recoveryKey });
      expect(await session.getState()).toMatchObject({
      kind: 'new-passphrase',
    });
      // Without a new passphrase, the one from before stays valid.
      await restart();
      await rm(path.join(folder, 'device.json'));
      await restart();
      expect(await session.unlock({ passphrase: OTHER })).toMatchObject({
        kind: 'open',
      });
    }
  );

  it('locks after the chosen period as well', async () => {
    await session.start();
    const recoveryKey = await setUp();
    await session.turnOnAppLock(PASSPHRASE);
    await session.setLockPeriod(1);
    await session.lock();
    expect(await session.unlock({ recoveryKey })).toEqual({
      kind: 'new-passphrase',
      lockAfterMinutes: 1,
    });
  });

  it('refuses invalid and foreign recovery keys', async () => {
    await session.start();
    await setUp();
    await session.turnOnAppLock(PASSPHRASE);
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
    await session.turnOnAppLock(PASSPHRASE);
    await session.changePassphrase(OTHER, PASSPHRASE);
    await session.lock();
    await expect(
      session.unlock({ passphrase: PASSPHRASE })
    ).rejects.toMatchObject({ code: 'wrong-passphrase' });
    expect(await session.unlock({ passphrase: OTHER })).toMatchObject({
      kind: 'open',
    });
    await session.lock();
    expect(await session.unlock({ recoveryKey })).toMatchObject({
      kind: 'new-passphrase',
    });
  });

  it('replaces only the recovery key, once it is confirmed', async () => {
    await session.turnOnAppLock(PASSPHRASE);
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
    expect(await session.unlock({ recoveryKey: next.recoveryKey })).toMatchObject({
      kind: 'new-passphrase',
    });
  });

  it('needs no current passphrase while the app lock is off', async () => {
    await session.changePassphrase(OTHER);
    await session.turnOnAppLock(OTHER);
    await session.lock();
    expect(await session.unlock({ passphrase: OTHER })).toMatchObject({
      kind: 'open',
    });
  });

  it('needs the current passphrase while the app lock is on', async () => {
    await session.turnOnAppLock(PASSPHRASE);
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

describe('deleting', () => {
  it('leaves nothing of the text in the vault', async () => {
    await session.start();
    const id = await session.saveNote(note);
    await session.listNotes();
    await session.saveDraft({ ...note, id, content: 'Secret draft' });
    await session.deleteNote(id);

    expect(JSON.parse(await file(`notes/${id}.json`))).toEqual({
      formatVersion: 1,
      id,
      revision: 2,
      deleted: true,
    });
    expect(await readdir(path.join(folder, 'drafts'))).toEqual([]);
    for (const list of [await session.listNotes(), await relist()]) {
      expect(list).toEqual({ notes: [], tags: [], unreadable: [] });
    }
    const missing = { code: 'note-missing' };
    await expect(session.getNote(id)).rejects.toMatchObject(missing);
    await expect(session.deleteNote(id)).rejects.toMatchObject(missing);
    // Otherwise, an editor that is still open could bring the note back.
    await expect(session.saveNote({ ...note, id })).rejects.toMatchObject(
      missing
    );
    await expect(session.saveDraft({ ...note, id })).rejects.toMatchObject(
      missing
    );
  });
});

/** The list as it is after starting the app again. */
async function relist() {
  await restart();
  return session.listNotes();
}

describe('search', () => {
  it('follows changes while the vault is open', async () => {
    await session.start();
    const id = await session.saveNote(note);
    const find = async (text: string) =>
      (await session.listNotes({ text })).notes.map((found) => found.id);
    expect(await find('secret')).toEqual([id]);

    await session.saveNote({ ...note, id, content: 'Changed', tags: ['new'] });
    expect(await find('changed')).toEqual([id]);
    expect(await find('content')).toEqual([]);
    expect((await session.listNotes({ tag: 'secret-tag' })).notes).toEqual([]);
    expect((await session.listNotes()).tags).toEqual(['new']);

    const other = await session.saveNote({ ...note, title: 'Changed' });
    expect(new Set(await find('changed'))).toEqual(new Set([id, other]));
  });

  it('forgets everything when the vault locks', async () => {
    await session.start();
    await setUp();
    await session.turnOnAppLock(PASSPHRASE);
    await session.saveNote(note);
    await session.listNotes({ text: 'secret' });
    // JSON shows no Map, so this looks at every value the session holds.
    const inMemory = () =>
      inspect(session, { depth: Infinity, showHidden: true });
    expect(inMemory()).toContain('secret content');
    await session.lock();
    expect(inMemory()).not.toMatch(/secret[ -](content|title|tag)/i);
  });
});

describe('damaged notes', () => {
  it('are reported and kept, and do not affect the others', async () => {
    await session.start();
    const good = await session.saveNote(note);
    const damage = async (change: (record: NoteFile) => void) => {
      const id = await session.saveNote({ ...note, title: 'Damaged' });
      const record = JSON.parse(await file(`notes/${id}.json`)) as NoteFile;
      change(record);
      const text = JSON.stringify(record);
      await writeFile(path.join(folder, `notes/${id}.json`), text);
      return { id, text };
    };
    const flip = (value: string) =>
      value.slice(0, 50) + (value[50] === 'A' ? 'B' : 'A') + value.slice(51);
    const damaged = [
      await damage((record) => (record.meta = flip(record.meta))),
      await damage((record) => (record.body = flip(record.body))),
      await damage((record) => (record.revision += 1)),
    ];

    const list = await relist();
    expect(list.notes.map(({ id }) => id)).toEqual([good]);
    expect(new Set(list.unreadable)).toEqual(
      new Set(damaged.map(({ id }) => ({ id, code: 'damaged' })))
    );
    expect(await session.getNote(good)).toMatchObject(note);
    for (const { id, text } of damaged) {
      const error = { code: 'damaged' };
      await expect(session.getNote(id)).rejects.toMatchObject(error);
      await expect(session.saveNote({ ...note, id })).rejects.toMatchObject(
        error
      );
      expect(await file(`notes/${id}.json`)).toBe(text);
    }
  });
});

interface NoteFile {
  revision: number;
  meta: string;
  body: string;
}

describe('drafts', () => {
  const changed = { ...note, content: 'Secret draft' };

  it('of a new note become that note', async () => {
    await session.start();
    // Incomplete, as while typing.
    const id = await session.saveDraft({ ...changed, title: '' });
    expect(await session.saveDraft({ ...changed, id })).toBe(id);
    expect(await file(`drafts/${id}.json`)).not.toContain('Secret');
    expect((await session.listNotes()).notes).toEqual([]);

    await restart();
    expect(await session.listDrafts()).toMatchObject({
      drafts: [{ id, title: 'Secret title', isNew: true }],
      unreadable: 0,
    });
    const draft = await session.getDraft(id);
    expect(draft).toEqual({ ...changed, id });
    expect(await session.saveNote(draft)).toBe(id);
    expect((await session.listDrafts()).drafts).toEqual([]);
    expect(await session.getNote(id)).toMatchObject(changed);
  });

  it('of a saved note leave it as it is until they are saved', async () => {
    await session.start();
    const id = await session.saveNote(note);
    await session.saveDraft({ ...changed, id });
    expect(await session.getNote(id)).toMatchObject(note);
    expect((await session.listDrafts()).drafts).toMatchObject([
      { id, isNew: false },
    ]);
    await session.discardDraft(id);
    expect((await session.listDrafts()).drafts).toEqual([]);
    await expect(session.getDraft(id)).rejects.toMatchObject({
      code: 'note-missing',
    });
    expect(await session.getNote(id)).toMatchObject(note);
  });

  it('left over after saving are not offered', async () => {
    await session.start();
    const id = await session.saveNote(note);
    await session.saveDraft({ ...changed, id });
    const leftover = await file(`drafts/${id}.json`);
    await session.saveNote({ ...changed, id });
    // As if the app had stopped between saving and removing the draft.
    await writeFile(path.join(folder, `drafts/${id}.json`), leftover);
    expect(await session.listDrafts()).toEqual({ drafts: [], unreadable: 0 });
    expect(await readdir(path.join(folder, 'drafts'))).toEqual([]);
  });

  it('that are damaged are counted and kept', async () => {
    await session.start();
    const good = await session.saveDraft(changed);
    const moved = await session.saveDraft(changed);
    const record = JSON.parse(await file(`drafts/${good}.json`));
    // The draft of another note under this ID.
    const text = JSON.stringify({ ...record, id: moved });
    await writeFile(path.join(folder, `drafts/${moved}.json`), text);
    expect(await session.listDrafts()).toMatchObject({
      drafts: [{ id: good }],
      unreadable: 1,
    });
    expect(await file(`drafts/${moved}.json`)).toBe(text);
  });

  it('are requested before the vault locks or closes', async () => {
    await session.start();
    await setUp();
    let id: string | undefined;
    // What the page does when it is asked.
    saveDrafts = async () => {
      id = await session.saveDraft({ ...changed, id });
      return 'saved';
    };
    await session.lock();
    // Nothing to do while the app lock is off.
    expect(id).toBeUndefined();

    await session.turnOnAppLock(PASSPHRASE);
    expect(await session.lock()).toEqual({ kind: 'locked' });
    await session.unlock({ passphrase: PASSPHRASE });
    expect((await session.listDrafts()).drafts).toMatchObject([{ id }]);

    await session.discardDraft(id!);
    id = undefined;
    // Before quitting.
    expect(await session.saveDrafts()).toBe('saved');
    await restart();
    saveDrafts = () => Promise.reject(new Error('must not be asked'));
    // Locked, so there is nothing to ask for.
    await session.lock();
    await session.unlock({ passphrase: PASSPHRASE });
    expect((await session.listDrafts()).drafts).toMatchObject([{ id }]);
  });

  it('that cannot be saved do not keep the vault open', async () => {
    await session.start();
    await setUp();
    await session.turnOnAppLock(PASSPHRASE);
    saveDrafts = async () => 'no-answer';
    await session.lock();
    expect(onDraftLost).toHaveBeenLastCalledWith('no-answer');
    await session.unlock({ passphrase: PASSPHRASE });
    saveDrafts = async () => 'saved';
    await session.lock();
    expect(onDraftLost).toHaveBeenCalledTimes(1);
    await session.unlock({ passphrase: PASSPHRASE });
    saveDrafts = async () => 'failed';
    expect(await session.lock()).toEqual({ kind: 'locked' });
    expect(onDraftLost).toHaveBeenLastCalledWith('failed');
  });

  it('that are damaged do not keep new text from being saved', async () => {
    await session.start();
    const id = await session.saveDraft(changed);
    await writeFile(path.join(folder, `drafts/${id}.json`), 'damaged');
    await session.saveDraft({ ...changed, id });
    expect((await session.getDraft(id)).content).toBe('Secret draft');
    await writeFile(path.join(folder, `drafts/${id}.json`), 'damaged');
    expect(await session.saveNote({ ...changed, id })).toBe(id);
  });
});
