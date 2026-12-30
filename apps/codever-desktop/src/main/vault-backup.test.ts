import {
  chmod,
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteInput } from '../core/note';
import { FakeKeyStore } from '../../test/fake-key-store';
import { VaultSession } from './vault-session';

// Backup, restore and export with real files. See vault-session.test.ts for
// the cheap key derivation.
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

const PASSPHRASE = 'a long passphrase';
const OTHER = 'another passphrase';
const START = new Date('2026-12-28T10:00:00.000Z');
const note: NoteInput = {
  title: 'Secret title',
  tags: ['secret-tag'],
  content: 'Secret content',
  contentType: 'markdown',
  copyableFields: [{ label: 'Secret label', value: 'Secret value' }],
  reference: 'https://secret.example',
};

let work: string;
let backup: string;
let now: Date;
let sessions: VaultSession[];
/** The computer on which the backups are made. */
let session: VaultSession;

/** Each name is a computer of its own, with its own Keychain and folder. */
function computer(name: string, keyStore = new FakeKeyStore()): VaultSession {
  const created = new VaultSession({
    folder: path.join(work, name, 'vault'),
    keyStore,
    now: () => now,
  });
  sessions.push(created);
  return created;
}

async function setUp(target = session, passphrase = PASSPHRASE) {
  const { recoveryKey, requestedGroup } = await target.beginSetup(passphrase);
  await target.confirmRecoveryKey(recoveryKey.split('-')[requestedGroup - 1]);
  return recoveryKey;
}

const titles = async (target: VaultSession) =>
  (await target.listNotes()).notes.map(({ title }) => title).sort();
const files = async (name: string) =>
  (await readdir(path.join(work, name))).sort();
const readJson = async (...names: string[]) =>
  JSON.parse(await readFile(path.join(work, ...names), 'utf8'));
const readLines = async () =>
  (await readFile(backup, 'utf8')).trimEnd().split('\n');
const writeLines = (lines: string[]) =>
  writeFile(backup, lines.map((line) => `${line}\n`).join(''));

async function restore(
  target: VaultSession,
  credential: Parameters<VaultSession['checkBackup']>[0] = {
    passphrase: PASSPHRASE,
  }
) {
  await target.readBackup(backup);
  await target.checkBackup(credential);
  return target.restoreBackup();
}

beforeEach(async () => {
  work = await mkdtemp(path.join(tmpdir(), 'codever-vault-backup-'));
  backup = path.join(work, 'my.codever-backup');
  now = START;
  sessions = [];
  session = computer('old');
  await session.start();
});

afterEach(async () => {
  await Promise.all(sessions.map((each) => each.close()));
  await rm(work, { recursive: true, force: true });
});

describe('backup', () => {
  it('contains all saved notes and nothing readable', async () => {
    await setUp();
    await session.saveNote(note);
    const deleted = await session.saveNote({ ...note, title: 'Deleted' });
    await session.deleteNote(deleted);
    const draft = await session.saveDraft({ ...note, title: 'Draft' });

    expect(await session.createBackup(backup)).toEqual({
      notes: 1,
      skipped: 0,
    });
    const text = await readFile(backup, 'utf8');
    expect(text).not.toMatch(/secret/i);
    expect(text).not.toContain(draft);
    // The deletion is kept, for a later sync.
    expect(text).toContain(deleted);
    expect((await stat(backup)).mode & 0o777).toBe(0o600);
    // Only this computer could use its own copy of the key.
    const device = JSON.parse(
      await readFile(path.join(work, 'old/vault/device.json'), 'utf8')
    );
    expect(device.vaultKey).toBeTruthy();
    expect(text).not.toContain(device.vaultKey);
    expect(text).not.toContain('appLock');
    expect((await session.getBackupInfo()).lastBackupAt).toBe(
      START.toISOString()
    );
  });

  it('needs a passphrase and an open vault', async () => {
    await expect(session.createBackup(backup)).rejects.toThrow('setup-needed');
    await setUp();
    await session.turnOnAppLock(PASSPHRASE);
    await session.lock();
    await expect(session.createBackup(backup)).rejects.toThrow('vault-closed');
    expect(await files('.')).toEqual(['old']);
  });

  it('leaves out damaged notes, so that it can still be restored', async () => {
    await setUp();
    await session.saveNote(note);
    const [broken, swapped] = [
      await session.saveNote({ ...note, title: 'Broken' }),
      await session.saveNote({ ...note, title: 'Swapped' }),
    ];
    const file = (id: string) => path.join(work, `old/vault/notes/${id}.json`);
    await writeFile(file(broken), 'broken');
    const record = JSON.parse(await readFile(file(swapped), 'utf8'));
    await writeFile(
      file(swapped),
      JSON.stringify({ ...record, meta: record.body })
    );
    expect(await session.createBackup(backup)).toEqual({
      notes: 1,
      skipped: 2,
    });
    const other = computer('new');
    await other.readBackup(backup);
    expect(await other.checkBackup({ passphrase: PASSPHRASE })).toMatchObject({
      notes: 1,
      skipped: 2,
    });
    expect(await other.restoreBackup()).toMatchObject({ kind: 'open' });
    expect(await titles(other)).toEqual(['Secret title']);
    // It is not a backup of all notes, so the user should make a new one.
    expect(await other.getBackupInfo()).toMatchObject({
      due: true,
      lastBackupAt: undefined,
    });
  });

  it('leaves no key in a replaced vault once the app lock is on', async () => {
    await setUp();
    await session.saveNote(note);
    await session.createBackup(backup);
    await restore(session);
    const previous = (await files('old')).find((name) => name !== 'vault')!;
    const oldDevice = path.join(work, 'old', previous, 'device.json');
    const readOld = async () => JSON.parse(await readFile(oldDevice, 'utf8'));
    // Until then, it is a complete vault that opens like before.
    expect((await readOld()).vaultKey).toBeDefined();

    await session.turnOnAppLock(PASSPHRASE);
    expect(await readOld()).toEqual({ formatVersion: 1, appLock: true });
    // It still opens with its passphrase.
    const old = new VaultSession({
      folder: path.join(work, 'old', previous),
      keyStore: new FakeKeyStore(),
    });
    sessions.push(old);
    expect(await old.start()).toEqual({ kind: 'locked' });
    await old.unlock({ passphrase: PASSPHRASE });
    expect(await titles(old)).toEqual(['Secret title']);
  });

  it('finds the key of a replaced vault although vault.json is damaged', async () => {
    await setUp();
    await session.createBackup(backup);
    await session.close();
    await writeFile(path.join(work, 'old/vault/vault.json'), 'damaged');
    const again = computer('old');
    await again.start();
    await restore(again);
    // The settings could be read, so the app lock is still off.
    expect(await again.getState()).toMatchObject({ appLock: false });
    const previous = (await files('old')).find((name) => name !== 'vault')!;
    expect(await again.checkAppLock(PASSPHRASE)).toBe(0);
    await again.turnOnAppLock(PASSPHRASE);
    expect(await readJson('old', previous, 'device.json')).toEqual({
      formatVersion: 1,
      appLock: true,
    });
  });

  it('leaves a replaced vault without a passphrase usable', async () => {
    await session.saveNote(note);
    const vault = path.join(work, 'old/vault');
    const previous = `${vault}.previous-2026-01-01`;
    await cp(vault, previous, { recursive: true });
    await setUp();
    await session.turnOnAppLock(PASSPHRASE);
    const old = new VaultSession({
      folder: previous,
      keyStore: new FakeKeyStore(),
    });
    sessions.push(old);
    expect(await old.start()).toEqual({ kind: 'locked' });
    await old.unlock({ passphrase: PASSPHRASE });
    expect(await titles(old)).toEqual(['Secret title']);
  });

  it('counts replaced vaults of another origin, and keeps their key', async () => {
    await setUp();
    await session.createBackup(backup);
    const other = computer('new');
    await other.start();
    await restore(other);
    const previous = (await files('new')).find((name) => name !== 'vault')!;
    const before = await readJson('new', previous, 'device.json');
    expect(await other.checkAppLock(PASSPHRASE)).toBe(1);
    await other.turnOnAppLock(PASSPHRASE);
    expect(before.vaultKey).toBeDefined();
    expect(await readJson('new', previous, 'device.json')).toEqual(before);
  });

  it('never replaces a file with a backup that lacks notes', async () => {
    await setUp();
    const id = await session.saveNote(note);
    await session.createBackup(backup);
    const complete = await readFile(backup, 'utf8');
    await writeFile(path.join(work, `old/vault/notes/${id}.json`), 'broken');
    now = new Date('2026-12-29T10:00:00.000Z');
    await expect(session.createBackup(backup)).rejects.toThrow(
      'backup-incomplete'
    );
    expect(await readFile(backup, 'utf8')).toBe(complete);
    // Under another name it works, but is not the last complete backup.
    expect(await session.createBackup(`${backup}2`)).toEqual({
      notes: 0,
      skipped: 1,
    });
    expect((await session.getBackupInfo()).lastBackupAt).toBe(
      START.toISOString()
    );
  });

  it('keeps the older backup if writing fails', async () => {
    await setUp();
    const folder = path.join(work, 'old');
    await writeFile(path.join(folder, 'earlier'), 'earlier backup');
    await chmod(folder, 0o500);
    try {
      await expect(
        session.createBackup(path.join(folder, 'earlier'))
      ).rejects.toThrow();
    } finally {
      await chmod(folder, 0o700);
    }
    expect(await files('old')).toEqual(['earlier', 'vault']);
    expect(await readFile(path.join(folder, 'earlier'), 'utf8')).toBe(
      'earlier backup'
    );
    expect((await session.getBackupInfo()).lastBackupAt).toBeUndefined();
  });

  it('is asked for once there are notes, and again after 30 days', async () => {
    const due = async () => (await session.getBackupInfo()).due;
    const wait = (days: number) => {
      now = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    };
    expect(await due()).toBe(false);
    await session.saveNote(note);
    expect(await due()).toBe(true);
    await session.dismissBackupReminder();
    expect(await due()).toBe(false);
    wait(8);
    expect(await due()).toBe(true);

    await setUp();
    await session.createBackup(backup);
    wait(31);
    expect(await due()).toBe(false);
    await session.saveNote(note);
    expect(await due()).toBe(true);
  });
});

describe('restore', () => {
  let recoveryKey: string;
  let id: string;

  beforeEach(async () => {
    recoveryKey = await setUp();
    id = await session.saveNote(note);
    await session.createBackup(backup);
  });

  it('brings all notes to a new computer', async () => {
    const keyStore = new FakeKeyStore();
    const other = computer('new', keyStore);
    await other.start();
    await other.readBackup(backup);
    expect(await other.checkBackup({ passphrase: PASSPHRASE })).toEqual({
      createdAt: START.toISOString(),
      notes: 1,
      skipped: 0,
    });
    expect(await other.restoreBackup()).toMatchObject({
      kind: 'open',
      hasPassphrase: true,
      appLock: false,
    });
    expect(await other.getNote(id)).toMatchObject(note);
    expect((await other.getBackupInfo()).lastBackupAt).toBe(
      START.toISOString()
    );
    // The next start needs no passphrase.
    await other.close();
    const again = computer('new', keyStore);
    expect(await again.start()).toMatchObject({ kind: 'open' });
    expect(await titles(again)).toEqual(['Secret title']);
  });

  it('asks for a new passphrase after the recovery key', async () => {
    const other = computer('new');
    expect(await restore(other, { recoveryKey })).toMatchObject({
      kind: 'new-passphrase',
    });
    await expect(other.listNotes()).rejects.toThrow('vault-closed');
    expect(await other.changePassphrase(OTHER)).toMatchObject({ kind: 'open' });
    expect(await titles(other)).toEqual(['Secret title']);
  });

  it('replaces a vault and keeps its files', async () => {
    const later = await session.saveNote({ ...note, title: 'Later' });
    await session.saveDraft({ ...note, title: 'Draft' });
    await restore(session);
    expect(await titles(session)).toEqual(['Secret title']);
    expect((await session.listDrafts()).drafts).toEqual([]);
    expect((await session.getBackupInfo()).previousVaults).toBe(1);
    const [previous] = await session.previousVaults();
    expect(await readdir(path.join(previous, 'notes'))).toContain(
      `${later}.json`
    );
    // Changes go to the restored vault only.
    const added = await session.saveNote({ ...note, title: 'Added' });
    expect(await readdir(path.join(previous, 'notes'))).not.toContain(
      `${added}.json`
    );
  });

  it('works for a vault of its own key', async () => {
    const other = computer('new');
    await other.start();
    await setUp(other, OTHER);
    await other.saveNote({ ...note, title: 'Other' });
    await restore(other);
    await other.saveNote({ ...note, title: 'Added' });
    expect(await titles(other)).toEqual(['Added', 'Secret title']);
  });

  it('keeps the app lock on, also when it is locked', async () => {
    const other = computer('new');
    await other.start();
    await setUp(other, OTHER);
    await other.turnOnAppLock(OTHER);
    await other.setLockPeriod(15);
    await other.lock();
    expect(await restore(other)).toMatchObject({
      kind: 'open',
      appLock: true,
      lockAfterMinutes: 15,
    });
    const device = await readFile(
      path.join(work, 'new/vault/device.json'),
      'utf8'
    );
    expect(JSON.parse(device).vaultKey).toBeUndefined();
    expect(await other.lock()).toEqual({ kind: 'locked' });
    await expect(other.unlock({ passphrase: OTHER })).rejects.toThrow(
      'wrong-passphrase'
    );
    expect(await other.unlock({ passphrase: PASSPHRASE })).toMatchObject({
      kind: 'open',
    });
  });

  it.each([
    ['can be opened', false],
    ['is damaged as well', true],
  ])(
    'keeps the app lock on if its setting is lost and the vault %s',
    async (_name, damaged) => {
      const other = computer('new');
      await other.start();
      await setUp(other, OTHER);
      await other.turnOnAppLock(OTHER);
      await other.close();
      await rm(path.join(work, 'new/vault/device.json'));
      if (damaged) {
        await writeFile(path.join(work, 'new/vault/vault.json'), 'damaged');
      }
      const again = computer('new');
      await again.start();
      expect(await restore(again)).toMatchObject({
        kind: 'open',
        appLock: true,
      });
      const device = await readJson('new', 'vault', 'device.json');
      expect(device.vaultKey).toBeUndefined();
    }
  );

  it('helps when the vault cannot be opened', async () => {
    const other = computer('new');
    await other.start();
    await other.close();
    await writeFile(path.join(work, 'new/vault/vault.json'), 'damaged');
    const again = computer('new');
    expect(await again.start()).toEqual({ kind: 'failed', code: 'damaged' });
    expect(await restore(again)).toMatchObject({ kind: 'open' });
    expect(await titles(again)).toEqual(['Secret title']);
  });

  it.each<[string, Parameters<VaultSession['checkBackup']>[0], string]>([
    ['passphrase', { passphrase: OTHER }, 'wrong-passphrase'],
    ['recovery key', { recoveryKey: 'AAAA' }, 'invalid-recovery-key'],
  ])('changes nothing with a wrong %s', async (_name, credential, code) => {
    await session.saveNote({ ...note, title: 'Later' });
    await session.readBackup(backup);
    await expect(session.checkBackup(credential)).rejects.toThrow(code);
    await expect(session.restoreBackup()).rejects.toThrow('restore-missing');
    expect(await titles(session)).toEqual(['Later', 'Secret title']);
    expect(await files('old')).toEqual(['vault']);
    // The file does not have to be chosen again.
    await session.checkBackup({ passphrase: PASSPHRASE });
  });

  it('uses the credentials from the time of the backup', async () => {
    await session.changePassphrase(OTHER);
    await session.readBackup(backup);
    await expect(session.checkBackup({ passphrase: OTHER })).rejects.toThrow(
      'wrong-passphrase'
    );
    await session.checkBackup({ passphrase: PASSPHRASE });
  });

  it('refuses files that are cut off or something else', async () => {
    const lines = await readLines();
    expect(lines).toHaveLength(3);
    const attempts: [string, string][] = [
      ['', 'damaged'],
      ['{}\n', 'damaged'],
      [
        await readFile(path.join(work, 'old/vault/vault.json'), 'utf8'),
        'damaged',
      ],
      [`${lines[0]}\n${lines[1]}\n`, 'damaged'],
      [`${lines[0]}\n${lines[1].slice(0, 50)}`, 'damaged'],
      [`${lines.join('\n')}\n${lines[1]}\n`, 'damaged'],
      [
        lines.join('\n').replace('"formatVersion":1', '"formatVersion":2'),
        'newer-format',
      ],
    ];
    for (const [text, code] of attempts) {
      await writeFile(backup, text);
      await expect(session.readBackup(backup)).rejects.toThrow(code);
    }
    await expect(session.readBackup(work)).rejects.toThrow('file-unreadable');
    await expect(session.readBackup(`${backup}x`)).rejects.toThrow(
      'file-unreadable'
    );
  });

  it('notices missing, replaced and changed notes', async () => {
    const [first, old, last] = await readLines();
    await session.saveNote({ ...note, id, content: 'Changed' });
    await session.createBackup(backup);
    const [, current, newLast] = await readLines();
    const record = JSON.parse(current);
    const changed = [
      [first, newLast],
      [first, old, newLast],
      [first, current, last],
      [first, current, current, newLast],
      [first, JSON.stringify({ ...record, body: record.meta }), newLast],
      // A note cannot be made to look deleted either.
      [
        first,
        JSON.stringify({
          ...record,
          deleted: true,
          meta: undefined,
          body: undefined,
        }),
        newLast,
      ],
    ];
    for (const lines of changed) {
      await writeLines(lines);
      await session.readBackup(backup);
      await expect(
        session.checkBackup({ passphrase: PASSPHRASE })
      ).rejects.toThrow('damaged');
    }
    expect(await titles(session)).toEqual(['Secret title']);
    await writeLines([first, current, newLast]);
    await session.readBackup(backup);
    await session.checkBackup({ passphrase: PASSPHRASE });
  });

  it('changes nothing if the Keychain cannot be used', async () => {
    const keyStore = new FakeKeyStore();
    const other = computer('new', keyStore);
    await other.start();
    await other.saveNote({ ...note, title: 'Kept' });
    keyStore.available = false;
    await expect(restore(other)).rejects.toThrow('key-store-unavailable');
    expect(await titles(other)).toEqual(['Kept']);
    expect(await files('new')).toEqual(['vault']);
  });

  it('is forgotten when cancelled or when the vault locks', async () => {
    await session.turnOnAppLock(PASSPHRASE);
    for (const end of [() => session.cancelRestore(), () => session.lock()]) {
      await session.readBackup(backup);
      await session.checkBackup({ passphrase: PASSPHRASE });
      await end();
      await expect(session.restoreBackup()).rejects.toThrow('restore-missing');
    }
    // Also a second time, while it is locked already.
    await session.readBackup(backup);
    await session.lock();
    await expect(
      session.checkBackup({ passphrase: PASSPHRASE })
    ).rejects.toThrow('restore-missing');
  });
});

describe('export', () => {
  const target = async () => {
    const [name] = (await files('.')).filter((each) => each !== 'old');
    return path.join(work, name);
  };

  it('contains every note with all fields', async () => {
    const imported = {
      title: 'Secret title',
      tags: [],
      content: 'Text',
      contentType: 'markdown' as const,
      sourceFileName: 'my.md',
    };
    await session.saveNote(note);
    await session.saveNote({ ...note, title: 'secret title', content: 'B' });
    await session.saveNote({ ...note, title: '../a/b' });
    await session.saveNote(imported);
    await session.deleteNote(await session.saveNote(note));
    expect(await session.exportNotes(work)).toEqual({ notes: 4, skipped: 0 });

    const folder = await target();
    expect(path.basename(folder)).toMatch(
      /^Codever Vault export \d{4}-\d\d-\d\d \d\d-\d\d-\d\d$/
    );
    expect((await stat(folder)).mode & 0o777).toBe(0o700);
    const names = await readdir(folder);
    expect(names).toHaveLength(5);
    const list = JSON.parse(
      await readFile(path.join(folder, 'notes.json'), 'utf8')
    ) as (NoteInput & { file: string })[];
    expect(list).toHaveLength(4);
    expect(names.sort()).toEqual(
      ['notes.json', ...list.map(({ file }) => file)].sort()
    );
    expect(list).toContainEqual(expect.objectContaining(note));
    expect(list).toContainEqual(expect.objectContaining(imported));
    expect(list[0]).toHaveProperty('createdAt');
    for (const { file, content } of list) {
      expect(await readFile(path.join(folder, file), 'utf8')).toBe(content);
      expect((await stat(path.join(folder, file))).mode & 0o777).toBe(0o600);
    }
  });

  it('works without notes', async () => {
    await session.exportNotes(work);
    expect(
      JSON.parse(
        await readFile(path.join(await target(), 'notes.json'), 'utf8')
      )
    ).toEqual([]);
  });

  it('needs the passphrase while the app lock is on', async () => {
    await session.saveNote(note);
    await setUp();
    await session.turnOnAppLock(PASSPHRASE);
    for (const passphrase of [undefined, OTHER]) {
      await expect(session.checkExportAllowed(passphrase)).rejects.toThrow(
        'wrong-passphrase'
      );
      await expect(session.exportNotes(work, passphrase)).rejects.toThrow(
        'wrong-passphrase'
      );
    }
    expect(await files('.')).toEqual(['old']);
    await session.checkExportAllowed(PASSPHRASE);
    expect(await session.exportNotes(work, PASSPHRASE)).toMatchObject({
      notes: 1,
    });
  });
});
