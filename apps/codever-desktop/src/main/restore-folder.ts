/*
 * Replaces the vault folder with a restored one, without a moment in which a
 * crash could cost notes:
 *
 *   1. vault.restoring    the new files are written here
 *   2. vault.restored     renamed once all of them are complete
 *   3. vault.previous-... the old vault is renamed to this
 *   4. vault              the restored one takes its place
 *
 * Renaming is a single step for the file system, writing many files is not. If
 * the app stops in between, finishRestore() sorts it out at the next start.
 * Without it, a crash between 3 and 4 would look like a first start, and the
 * app would create an empty vault.
 */
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { VaultError } from '../core/errors';
import { renameAndSync } from './atomic-file';
import { VaultStore } from './vault-store';

const incomplete = (folder: string) => `${folder}.restoring`;
const complete = (folder: string) => `${folder}.restored`;
const PREVIOUS = '.previous-';

export const exists = (file: string): Promise<boolean> =>
  stat(file).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  );

/**
 * Must run before finishRestore() when the app starts. A newer version of the
 * app may have left its own unfinished restore, which only that one may finish.
 */
export async function refuseNewerVault(folder: string): Promise<void> {
  for (const candidate of [folder, complete(folder), incomplete(folder)]) {
    try {
      await VaultStore.readHeader(candidate);
    } catch (error) {
      if (error instanceof VaultError && error.code === 'newer-format') {
        throw error;
      }
      // Missing or damaged. Opening the vault reports that, if it matters.
    }
  }
}

/**
 * Must run before the vault is opened. Deletes only copies made from a backup
 * that never took the place of the vault. The backup itself still exists.
 */
export async function finishRestore(folder: string): Promise<void> {
  if (await exists(complete(folder))) {
    if (await exists(folder)) {
      // Stopped before step 3, so the restore has not happened.
      await rm(complete(folder), { recursive: true });
    } else {
      await renameAndSync(complete(folder), folder);
    }
  }
  await rm(incomplete(folder), { recursive: true, force: true });
}

/**
 * `write` creates the new vault in the folder it gets. If this fails, the old
 * vault is in its place again, or there is none if not even that worked. The
 * caller has to check which.
 */
export async function replaceVaultFolder(
  folder: string,
  now: Date,
  write: (target: string) => Promise<void>
): Promise<void> {
  await finishRestore(folder);
  try {
    await write(incomplete(folder));
    await renameAndSync(incomplete(folder), complete(folder));
    if (await exists(folder)) {
      // ":" is not allowed in file names on Windows.
      const time = now.toISOString().replace(/[:.]/g, '-');
      const previous = `${folder}${PREVIOUS}${time}`;
      await renameAndSync(folder, previous);
      try {
        await renameAndSync(complete(folder), folder);
      } catch (error) {
        if (!(await exists(folder))) {
          await renameAndSync(previous, folder);
        }
        throw error;
      }
    } else {
      await renameAndSync(complete(folder), folder);
    }
  } catch (error) {
    // What is left otherwise is removed at the next start.
    await rm(incomplete(folder), { recursive: true, force: true }).catch(
      () => undefined
    );
    throw error;
  }
}

/** The replaced vaults, oldest first. Only the user deletes them. */
export async function findPreviousVaults(folder: string): Promise<string[]> {
  const parent = path.dirname(folder);
  const names = await readdir(parent);
  return names
    .filter((name) => name.startsWith(`${path.basename(folder)}${PREVIOUS}`))
    .sort()
    .map((name) => path.join(parent, name));
}
