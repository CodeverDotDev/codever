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
 *
 * Several texts are written one after the other, for files that are too large
 * to be one text in memory.
 */
export async function writeFileAtomically(
  file: string,
  content: string | Iterable<string>
): Promise<void> {
  const folder = path.dirname(file);
  const temporary = path.join(
    folder,
    `.${path.basename(file)}.${randomUUID()}.tmp`
  );
  try {
    // On the disk first, so that the rename cannot get there before it.
    await writeNewFile(temporary, content, { sync: true });
    await renameAndSync(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/**
 * Creates a file. The system keeps written data in memory for a while. With
 * `sync`, this waits until it is on the disk, which takes much longer.
 */
export async function writeNewFile(
  file: string,
  content: string | Iterable<string>,
  { sync }: { sync: boolean }
): Promise<void> {
  // "wx" fails if the file exists. 0o600 means that only the user's own
  // account may read and write it.
  const handle = await open(file, 'wx', 0o600);
  try {
    await handle.writeFile(content);
    if (sync) {
      await handle.sync();
    }
  } finally {
    await handle.close();
  }
}

/** Some network drives and folders do not allow syncFolder(). */
const NOT_SUPPORTED = ['EINVAL', 'ENOTSUP', 'EACCES', 'EPERM'];

/**
 * Renames, and then waits until the new name is on the disk.
 *
 * Only the rename itself can fail here. Once it has happened, every program
 * sees the new name, so reporting an error would be wrong: the caller would go
 * on as if nothing had changed. If only the waiting fails, the one risk is that
 * a power failure in the next moments brings back the old name.
 */
export async function renameAndSync(from: string, to: string): Promise<void> {
  await rename(from, to);
  await syncFolder(path.dirname(to)).catch(() => undefined);
}

/**
 * Waits until changed names in a folder are on the disk. The system saves them
 * separately from the content of the files.
 */
export async function syncFolder(folder: string): Promise<void> {
  try {
    const handle = await open(folder, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    // The file itself is complete and has its name, so this is no failure.
    if (!NOT_SUPPORTED.includes((error as NodeJS.ErrnoException).code ?? '')) {
      throw error;
    }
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
