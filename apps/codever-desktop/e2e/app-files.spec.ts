import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { findAppFiles, findInFiles, SYSTEM_FOLDERS } from './app-files';

// The search behind plaintext.spec.ts. If it missed something, that test would
// pass without a reason, so this one hides texts and lets it find them.

const SECRET = 'a text to find';
const start = new Date(Date.now() - 2000);

let work: string;
let folder: string;
let library: string;
const search = async () =>
  findInFiles(await findAppFiles(folder, start, library), { SECRET });

test.beforeEach(async () => {
  work = await mkdtemp(path.join(tmpdir(), 'codever-vault-search-'));
  folder = path.join(work, 'app');
  library = path.join(work, 'Library');
  await mkdir(path.join(folder, 'deep/er'), { recursive: true });
});
test.afterEach(() => rm(work, { recursive: true, force: true }));

test('finds a text in every place where the app could write', async () => {
  const files = [
    path.join(folder, 'deep/er/file'),
    ...SYSTEM_FOLDERS.flatMap((name) => [
      path.join(library, name, 'com.github.Electron.plist'),
      path.join(library, name, 'Codever Vault Test/deep/file'),
    ]),
  ];
  for (const file of files) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `before ${SECRET} after`);
  }
  expect((await search()).sort()).toEqual(
    files.map((file) => `SECRET in ${file}`).sort()
  );
});

test('fails if it cannot open a file or folder', async () => {
  const systemFolder = path.join(library, 'Caches/Electron');
  await mkdir(systemFolder, { recursive: true });
  const file = path.join(systemFolder, 'file');
  await writeFile(file, SECRET);
  expect(await search()).toHaveLength(1);
  for (const closed of [
    file,
    systemFolder,
    path.dirname(systemFolder),
    path.join(folder, 'deep'),
  ]) {
    await chmod(closed, 0);
    await expect(search()).rejects.toThrow('EACCES');
    await chmod(closed, 0o700);
  }
  await rm(folder, { recursive: true });
  await expect(search()).rejects.toThrow('ENOENT');
});
