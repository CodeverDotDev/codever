import { randomUUID } from 'node:crypto';
import { open, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';

const TEMPORARY = /^\..+\.tmp$/;

/**
 * Replaces a file so that it always has either its old or its new content,
 * even if the app crashes or the power fails halfway.
 *
 * Writing directly into the file would first empty it. Instead, the new
 * content goes to a temporary file next to it. Renaming that file over the old
 * one is a single step for the file system: it happens completely or not.
 */
export async function writeFileAtomically(
  file: string,
  content: string
): Promise<void> {
  const folder = path.dirname(file);
  const temporary = path.join(
    folder,
    `.${path.basename(file)}.${randomUUID()}.tmp`
  );
  try {
    // "wx" creates the file and fails if it exists. 0o600 means that only the
    // user's own account may read and write it.
    const handle = await open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(content);
      // The system keeps written data in memory for a while. sync() waits
      // until it is on the disk, so that the rename cannot get there first.
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  // The rename itself is a change of the folder, which is saved separately.
  const handle = await open(folder, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/**
 * Deletes temporary files left behind by a crash. They are encrypted like the
 * files they were meant to replace. Must not run during a write.
 */
export async function removeTemporaryFiles(folder: string): Promise<void> {
  const names = await readdir(folder);
  await Promise.all(
    names
      .filter((name) => TEMPORARY.test(name))
      .map((name) => rm(path.join(folder, name), { force: true }))
  );
}
