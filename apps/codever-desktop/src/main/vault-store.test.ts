import { spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DeviceFile } from '../core/device-key';
import { prepareEncryption } from '../core/encryption';
import type { VaultHeader } from '../core/keys';
import { createUuid, createVaultHeader, createVaultKey } from '../core/keys';
import { createDeletedRecord, encryptNote } from '../core/note-record';
import { writeFileAtomically } from './atomic-file';
import { VaultStore } from './vault-store';

const device: DeviceFile = {
  formatVersion: 1,
  appLock: false,
  vaultKey: 'protected',
};

let work: string;
let folder: string;
let header: VaultHeader;
let vaultKey: Uint8Array;

const note = (id: string, revision = 1) =>
  encryptNote(
    vaultKey,
    header.vaultId,
    { id, revision },
    {
      meta: { title: 'Title', tags: [], createdAt: '', updatedAt: '' },
      body: { content: 'Content', contentType: 'markdown' },
    }
  );
const notePath = (id: string) => path.join(folder, 'notes', `${id}.json`);

beforeAll(async () => {
  await prepareEncryption();
  header = createVaultHeader();
  vaultKey = createVaultKey();
});

beforeEach(async () => {
  work = await mkdtemp(path.join(tmpdir(), 'codever-vault-store-'));
  folder = path.join(work, 'vault');
});

afterEach(() => rm(work, { recursive: true, force: true }));

describe('vault folder', () => {
  it('is created and opened again', async () => {
    expect(await VaultStore.exists(folder)).toBe(false);
    await VaultStore.create(folder, header, device);
    expect(await VaultStore.exists(folder)).toBe(true);

    const { store, header: read } = await VaultStore.open(folder);
    expect(read).toEqual(header);
    expect(await store.readDevice()).toEqual(device);
    expect(await store.readNotes()).toEqual({ records: [], unreadable: [] });
  });

  it('is only accessible to the user', async () => {
    await VaultStore.create(folder, header, device);
    const rights = async (name: string) =>
      (await stat(path.join(folder, name))).mode & 0o777;
    expect(await rights('')).toBe(0o700);
    expect(await rights('notes')).toBe(0o700);
    expect(await rights('vault.json')).toBe(0o600);
    expect(await rights('device.json')).toBe(0o600);
  });

  it('is never replaced by a new vault', async () => {
    await VaultStore.create(folder, header, device);
    await expect(
      VaultStore.create(folder, createVaultHeader(), device)
    ).rejects.toThrow('vault-exists');
    expect((await VaultStore.open(folder)).header).toEqual(header);
  });

  it.each([
    ['notes', (store: VaultStore) => store.writeNote(note(createUuid()))],
    [
      'drafts',
      (store: VaultStore) =>
        store.writeDraft({
          formatVersion: 1,
          id: createUuid(),
          noteRevision: 0,
          draft: 'x',
        }),
    ],
  ])('keeps its key if vault.json is lost but %s exist', async (_, write) => {
    const store = await VaultStore.create(folder, header, device);
    await write(store);
    await rm(path.join(folder, 'vault.json'));
    await expect(
      VaultStore.create(folder, header, { ...device, vaultKey: 'other' })
    ).rejects.toThrow('damaged');
    expect(await store.readDevice()).toEqual(device);
  });

  it('can be created again if creating it was interrupted', async () => {
    await VaultStore.create(folder, header, device);
    await rm(path.join(folder, 'vault.json'));
    await VaultStore.create(folder, header, { ...device, vaultKey: 'new' });
    const { store } = await VaultStore.open(folder);
    expect((await store.readDevice())?.vaultKey).toBe('new');
  });

  it('reports a missing vault and a missing device file', async () => {
    await expect(VaultStore.open(folder)).rejects.toThrow('vault-missing');
    const store = await VaultStore.create(folder, header, device);
    await rm(path.join(folder, 'device.json'));
    expect(await store.readDevice()).toBeUndefined();
  });

  it('stays unchanged if its format is newer', async () => {
    await mkdir(folder);
    const text = '{"formatVersion":2,"other":true}';
    await writeFile(path.join(folder, 'vault.json'), text);
    await writeFile(path.join(folder, '.vault.json.x.tmp'), 'new');
    await expect(VaultStore.open(folder)).rejects.toThrow('newer-format');
    await expect(VaultStore.create(folder, header, device)).rejects.toThrow(
      'vault-exists'
    );
    expect(await readFile(path.join(folder, 'vault.json'), 'utf8')).toBe(text);
    expect((await readdir(folder)).sort()).toEqual([
      '.vault.json.x.tmp',
      'vault.json',
    ]);
  });
});

describe('notes', () => {
  it('are saved and replaced', async () => {
    const store = await VaultStore.create(folder, header, device);
    const [first, second] = [createUuid(), createUuid()];
    await store.writeNote(note(first));
    await store.writeNote(note(second));
    const changed = note(first, 2);
    await store.writeNote(changed);

    const { records, unreadable } = await store.readNotes();
    expect(unreadable).toEqual([]);
    expect(records).toHaveLength(2);
    expect(records).toContainEqual(changed);
  });

  it('leave only a marker when deleted', async () => {
    const store = await VaultStore.create(folder, header, device);
    const id = createUuid();
    await store.writeNote(note(id));
    await store.writeNote(createDeletedRecord(id, 2));
    expect(JSON.parse(await readFile(notePath(id), 'utf8'))).toEqual({
      formatVersion: 1,
      id,
      revision: 2,
      deleted: true,
    });
  });

  it('that cannot be used are reported and kept', async () => {
    const store = await VaultStore.create(folder, header, device);
    const [good, damaged, newer, noRights] = Array.from(
      { length: 4 },
      createUuid
    );
    await store.writeNote(note(good));
    await writeFile(notePath(damaged), '{"formatVersion":1');
    await writeFile(notePath(newer), '{"formatVersion":2}');
    await store.writeNote(note(noRights));
    await chmod(notePath(noRights), 0o000);
    await writeFile(path.join(folder, 'notes/.DS_Store'), '');
    await writeFile(path.join(folder, 'notes/other.json'), '{}');

    const { records, unreadable } = await store.readNotes();
    expect(records.map(({ id }) => id)).toEqual([good]);
    expect(unreadable).toHaveLength(3);
    expect(unreadable).toEqual(
      expect.arrayContaining([
        { id: damaged, code: 'damaged' },
        { id: newer, code: 'newer-format' },
        { id: noRights, code: 'file-unreadable' },
      ])
    );
    expect(await readFile(notePath(damaged), 'utf8')).toBe(
      '{"formatVersion":1'
    );
  });

  it('cannot be written outside the folder', async () => {
    const store = await VaultStore.create(folder, header, device);
    expect(() =>
      store.writeNote(createDeletedRecord('../../outside', 1))
    ).toThrow('Invalid note ID');
  });

  it('can be many', async () => {
    const store = await VaultStore.create(folder, header, device);
    const text = (id: string) => JSON.stringify(createDeletedRecord(id, 1));
    const ids = Array.from({ length: 2000 }, createUuid);
    await Promise.all(ids.map((id) => writeFile(notePath(id), text(id))));
    const { records, unreadable } = await store.readNotes();
    expect(unreadable).toEqual([]);
    expect(new Set(records.map(({ id }) => id)).size).toBe(2000);
  });
});

describe('interrupted write', () => {
  it('keeps the old file and removes what is left over', async () => {
    const store = await VaultStore.create(folder, header, device);
    const saved = note(createUuid());
    await store.writeNote(saved);
    const leftover = path.join(folder, 'notes', `.${saved.id}.json.x.tmp`);
    await writeFile(leftover, '{"formatVer');

    const { store: opened } = await VaultStore.open(folder);
    expect(await opened.readNotes()).toEqual({
      records: [saved],
      unreadable: [],
    });
    await expect(stat(leftover)).rejects.toThrow('ENOENT');
  });

  it('leaves no temporary file if writing fails', async () => {
    // A folder in the place of the file makes the last step fail.
    const target = path.join(work, 'target');
    await mkdir(path.join(target, 'content'), { recursive: true });
    await expect(writeFileAtomically(target, 'text')).rejects.toThrow();
    expect(await readdir(work)).toEqual(['target']);
  });

  // Ends another process with SIGKILL, which it cannot notice, at different
  // moments while it keeps replacing a file.
  it('never leaves half a file when the process is killed', async () => {
    const script = path.join(work, 'writer.mjs');
    await build({
      stdin: {
        contents: `
          import { writeFileAtomically } from './atomic-file';
          for (let count = 1; ; count++) {
            const text = String(count % 10).repeat(2_000_000);
            await writeFileAtomically(process.argv[2], text);
            if (count === 1) console.log('started');
          }`,
        resolveDir: import.meta.dirname,
        loader: 'ts',
      },
      outfile: script,
      bundle: true,
      platform: 'node',
      format: 'esm',
      logLevel: 'silent',
    });
    const results = await Promise.all(
      [0, 3, 7, 12, 18, 25, 33, 42].map(async (delay) => {
        const target = path.join(work, `run-${delay}`, 'file');
        await mkdir(path.dirname(target));
        const child = spawn(process.execPath, [script, target]);
        const closed = new Promise((done) => child.on('close', done));
        await new Promise((done) => child.stdout.once('data', done));
        await new Promise((done) => setTimeout(done, delay));
        child.kill('SIGKILL');
        await closed;
        const text = await readFile(target, 'utf8');
        return {
          complete: text === text[0].repeat(2_000_000),
          leftovers: (await readdir(path.dirname(target))).length - 1,
        };
      })
    );
    expect(results.every(({ complete }) => complete)).toBe(true);
    // Shows that at least one was really stopped in the middle of a write.
    expect(results.some(({ leftovers }) => leftovers > 0)).toBe(true);
  }, 20_000);
});
