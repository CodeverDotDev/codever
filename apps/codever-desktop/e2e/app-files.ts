import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

/** macOS keeps settings, caches and window states of apps in these folders. */
const SYSTEM_FOLDERS = [
  'Application Support',
  'Caches',
  'HTTPStorages',
  'Logs',
  'Preferences',
  'Saved Application State',
  'WebKit',
].map((name) => path.join(homedir(), 'Library', name));
/** The names under which macOS knows the test build. */
const APP_NAME = /electron|codever vault test/i;

async function filesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
    // macOS closes some folders to other programs, and not every one exists.
  }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/**
 * All files the app may have written: everything in its own folder, and what
 * macOS has saved for it elsewhere since the given time.
 */
export async function findAppFiles(
  folder: string,
  since: Date
): Promise<string[]> {
  const files = await filesIn(folder);
  for (const parent of SYSTEM_FOLDERS) {
    const names = await readdir(parent).catch(() => []);
    for (const name of names.filter((name) => APP_NAME.test(name))) {
      const entry = path.join(parent, name);
      for (const file of [entry, ...(await filesIn(entry))]) {
        const info = await stat(file).catch(() => undefined);
        if (info?.isFile() && info.mtime >= since) {
          files.push(file);
        }
      }
    }
  }
  return files;
}

/**
 * The forms in which a program could save some bytes without encrypting them.
 *
 * Base64 turns every 3 bytes into 4 characters. So the same text looks
 * different depending on whether it starts at the first, second or third byte
 * of such a group. The characters at both ends also depend on the bytes next
 * to it, and are left out.
 */
function formsOf(value: string | Uint8Array): Buffer[] {
  const bytes = Buffer.from(value as string);
  const base64 = [0, 1, 2].map((offset) =>
    Buffer.concat([Buffer.alloc(offset), bytes])
      .toString('base64')
      .replace(/=+$/, '')
      .slice(offset === 0 ? 0 : 4, -4)
  );
  return [
    bytes,
    // Chromium and macOS save some texts with two bytes per character.
    ...(typeof value === 'string' ? [Buffer.from(value, 'utf16le')] : []),
    Buffer.from(bytes.toString('hex')),
    ...base64.map((text) => Buffer.from(text)),
    // The variant for URLs, which the vault files use as well.
    ...base64.map((text) =>
      Buffer.from(text.replaceAll('+', '-').replaceAll('/', '_'))
    ),
  ];
}

/**
 * Searches the files and their names. Returns what was found, by the names of
 * the values, and where. Text inside compressed data is not found.
 */
export async function findInFiles(
  files: string[],
  values: Record<string, string | Uint8Array>
): Promise<string[]> {
  const wanted = Object.entries(values).map(
    ([name, value]) => [name, formsOf(value)] as const
  );
  const found: string[] = [];
  for (const file of files) {
    // A file may disappear in between, such as a temporary one.
    const content = await readFile(file).catch(() => Buffer.alloc(0));
    const searched = Buffer.concat([Buffer.from(`${file}\n`), content]);
    for (const [name, forms] of wanted) {
      if (forms.some((form) => searched.includes(form))) {
        found.push(`${name} in ${file}`);
      }
    }
  }
  return found;
}
