import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  findPreviousVaults,
  finishRestore,
  replaceVaultFolder,
} from './restore-folder';

const now = new Date('2026-12-28T10:00:00.000Z');
const PREVIOUS = 'vault.previous-2026-12-28T10-00-00-000Z';

let work: string;
let folder: string;

/** A folder with one file stands in for a vault. */
async function create(name: string, content = name): Promise<void> {
  await mkdir(path.join(work, name));
  await writeFile(path.join(work, name, 'vault.json'), content);
}
const read = (name: string) =>
  readFile(path.join(work, name, 'vault.json'), 'utf8');
const names = async () => (await readdir(work)).sort();
const write = async (target: string) =>
  create(path.basename(target), 'restored');

beforeEach(async () => {
  work = await mkdtemp(path.join(tmpdir(), 'codever-vault-restore-'));
  folder = path.join(work, 'vault');
});
afterEach(() => rm(work, { recursive: true, force: true }));

it('keeps the replaced vault', async () => {
  await create('vault', 'old');
  await replaceVaultFolder(folder, now, write);
  expect(await names()).toEqual(['vault', PREVIOUS]);
  expect(await read('vault')).toBe('restored');
  expect(await read(PREVIOUS)).toBe('old');
  expect(await findPreviousVaults(folder)).toEqual([path.join(work, PREVIOUS)]);
});

it('works without a vault', async () => {
  await replaceVaultFolder(folder, now, write);
  expect(await names()).toEqual(['vault']);
  expect(await findPreviousVaults(folder)).toEqual([]);
});

it('changes nothing if writing fails', async () => {
  await create('vault', 'old');
  await expect(
    replaceVaultFolder(folder, now, async (target) => {
      await write(target);
      throw new Error('disk full');
    })
  ).rejects.toThrow('disk full');
  expect(await names()).toEqual(['vault']);
  expect(await read('vault')).toBe('old');
});

it('puts the old vault back if the new one cannot take its place', async () => {
  await create('vault', 'old');
  await expect(
    replaceVaultFolder(folder, now, async (target) => {
      await write(target);
      // Makes moving the old vault away fail.
      await create(PREVIOUS, 'other');
    })
  ).rejects.toThrow();
  expect(await read('vault')).toBe('old');
  expect(await read(PREVIOUS)).toBe('other');
  await finishRestore(folder);
  expect(await names()).toEqual(['vault', PREVIOUS]);
});

// What a crash can leave behind, by the steps in restore-folder.ts.
it.each([
  ['1', ['vault', 'vault.restoring'], 'vault'],
  ['2', ['vault', 'vault.restored'], 'vault'],
  ['3', [PREVIOUS, 'vault.restored'], 'vault.restored'],
  ['4', [PREVIOUS, 'vault'], 'vault'],
])('sorts out a crash after step %s', async (_step, left, expected) => {
  for (const name of left) {
    await create(name);
  }
  await finishRestore(folder);
  expect(await read('vault')).toBe(expected);
  expect(await names()).toEqual(
    left.includes(PREVIOUS) ? ['vault', PREVIOUS] : ['vault']
  );
});
