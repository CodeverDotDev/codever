import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteInput } from '../core/note';
import { FakeKeyStore } from '../../test/fake-key-store';
import { VaultSession } from './vault-session';

// What happens if the disk fails in the middle of something. Real disks do this
// too rarely to wait for it, so these functions of Node are replaced by ones
// that work normally until a test sets one of the faults.
const faults = vi.hoisted(() => ({
  /** Before a rename. Throws to make it fail. */
  rename: undefined as ((from: string, to: string) => void) | undefined,
  /** Before a file is removed. */
  remove: undefined as ((file: string) => void) | undefined,
  /** Whether waiting for a changed folder fails. */
  syncFolder: false,
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...fs,
    rename: async (from: string, to: string) => {
      faults.rename?.(from, to);
      return fs.rename(from, to);
    },
    rm: async (file: string, options: object) => {
      faults.remove?.(file);
      return fs.rm(file, options);
    },
    open: async (file: string, flags: string, mode?: number) => {
      // Only folders are opened for reading this way, in syncFolder().
      if (faults.syncFolder && flags === 'r') {
        throw diskError();
      }
      return fs.open(file, flags, mode);
    },
  };
});
const diskError = () => Object.assign(new Error('disk error'), { code: 'EIO' });

// See vault-session.test.ts.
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
const note: NoteInput = {
  title: 'Mine',
  tags: [],
  content: 'Content',
  contentType: 'markdown',
};

let work: string;
let keyStore: FakeKeyStore;
let session: VaultSession;

const createSession = (name: string, keys: FakeKeyStore) =>
  new VaultSession({ folder: path.join(work, name), keyStore: keys });
const titles = async () => {
  const { notes, unreadable } = await session.listNotes();
  expect(unreadable).toEqual([]);
  return notes.map(({ title }) => title).sort();
};
async function restart() {
  await session.close();
  session = createSession('vault', keyStore);
  return session.start();
}

beforeEach(async () => {
  work = await mkdtemp(path.join(tmpdir(), 'codever-vault-disk-'));
  keyStore = new FakeKeyStore();
  session = createSession('vault', keyStore);
  await session.start();
});

afterEach(async () => {
  faults.rename = undefined;
  faults.remove = undefined;
  faults.syncFolder = false;
  await session.close();
  await rm(work, { recursive: true, force: true });
});

describe('restore', () => {
  /** Prepares restoring a backup of another vault, with another key. */
  beforeEach(async () => {
    const other = createSession('other', new FakeKeyStore());
    await other.start();
    const { recoveryKey, requestedGroup } = await other.beginSetup(PASSPHRASE);
    await other.confirmRecoveryKey(recoveryKey.split('-')[requestedGroup - 1]);
    await other.saveNote({ ...note, title: 'Restored' });
    const backup = path.join(work, 'backup');
    await other.createBackup(backup);
    await other.close();
    await session.saveNote(note);
    await session.readBackup(backup);
    await session.checkBackup({ passphrase: PASSPHRASE });
  });

  it('uses the restored vault if only waiting for the disk fails', async () => {
    faults.rename = (_from, to) => {
      // From the moment on in which the old vault is moved away.
      faults.syncFolder ||= to.includes('.previous-');
    };
    expect(await session.restoreBackup()).toMatchObject({ kind: 'open' });
    faults.syncFolder = false;
    await session.saveNote({ ...note, title: 'Added' });
    await restart();
    expect(await titles()).toEqual(['Added', 'Restored']);
  });

  it('goes on with the old vault if the new one cannot be moved', async () => {
    faults.rename = (from) => {
      if (from.endsWith('.restored')) {
        throw diskError();
      }
    };
    await expect(session.restoreBackup()).rejects.toThrow('disk error');
    faults.rename = undefined;
    await session.saveNote({ ...note, title: 'Added' });
    await restart();
    expect(await titles()).toEqual(['Added', 'Mine']);
  });

  it('closes the old vault if it cannot be moved back', async () => {
    faults.rename = (_from, to) => {
      if (to.endsWith('/vault')) {
        throw diskError();
      }
    };
    expect(await session.restoreBackup()).toEqual({
      kind: 'failed',
      code: 'file-unreadable',
    });
    await expect(session.saveNote(note)).rejects.toThrow('vault-closed');
    faults.rename = undefined;
    // "Try again" on the screen.
    expect(await session.start()).toMatchObject({ kind: 'open' });
    expect(await titles()).toEqual(['Restored']);
  });
});

it('saves a note once if only waiting for the disk fails', async () => {
  faults.syncFolder = true;
  await session.saveNote(note);
  expect(await titles()).toEqual(['Mine']);
  expect(await readdir(path.join(work, 'vault/notes'))).toHaveLength(1);
});

it('has deleted a note although its draft could not be removed', async () => {
  const id = await session.saveNote(note);
  await session.saveDraft({ ...note, id });
  faults.remove = (file) => {
    if (file.includes('drafts')) {
      throw diskError();
    }
  };
  await session.deleteNote(id);
  expect(await titles()).toEqual([]);
  expect(await session.listDrafts()).toEqual({ drafts: [], unreadable: 0 });
  faults.remove = undefined;
  await session.listDrafts();
  expect(await readdir(path.join(work, 'vault/drafts'))).toEqual([]);
});

it('does not touch files of a newer version of the app', async () => {
  const id = await session.saveNote(note);
  await session.saveDraft({ ...note, id });
  const file = path.join(work, `vault/drafts/${id}.json`);
  const newer = (await readFile(file, 'utf8')).replace(
    '"formatVersion": 1',
    '"formatVersion": 2'
  );
  const status = '{"formatVersion":2}';
  await writeFile(path.join(work, 'vault/backup.json'), status);
  await session.dismissBackupReminder();
  expect(await readFile(path.join(work, 'vault/backup.json'), 'utf8')).toBe(
    status
  );
  // Saving the note, and saving another draft of it.
  for (const save of [
    () => session.saveNote({ ...note, id }),
    () => session.saveDraft({ ...note, id }),
  ]) {
    await writeFile(file, newer);
    await save();
    const folder = path.join(work, 'vault/drafts');
    const kept = (await readdir(folder)).filter((name) =>
      name.includes('unreadable')
    );
    expect(kept).toHaveLength(1);
    expect(await readFile(path.join(folder, kept[0]), 'utf8')).toBe(newer);
    await rm(path.join(folder, kept[0]));
  }
  expect((await session.listDrafts()).drafts).toMatchObject([{ id }]);
});
