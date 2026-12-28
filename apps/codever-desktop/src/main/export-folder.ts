import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { FileNames } from '../core/file-names';
import type { NoteDetails } from '../preload/api';
import { writeNewFile } from './atomic-file';

/**
 * Writes readable copies of all notes into a new folder: a .md or .ipynb file
 * per note, and notes.json with everything, for other programs. `readNotes`
 * decrypts one note after the other, so that they are not all in memory.
 */
export async function writeExport(
  parent: string,
  now: Date,
  readNotes: () => Iterable<NoteDetails>
): Promise<void> {
  // Sweden writes dates like ISO 8601, but this is the local time.
  const time = now.toLocaleString('sv-SE');
  const folder = path.join(
    parent,
    `Codever Vault export ${time.replaceAll(':', '-')}`
  );
  // Fails if the folder exists. So everything in it is from this export, and
  // can be deleted again if something goes wrong.
  await mkdir(folder, { mode: 0o700 });
  try {
    const names = new FileNames();
    const files = new Map<string, string>();
    for (const note of readNotes()) {
      const isNotebook = note.contentType === 'notebook';
      const file = names.create(note.title, isNotebook ? '.ipynb' : '.md');
      files.set(note.id, file);
      await writeNewFile(
        path.join(folder, file),
        (isNotebook && note.notebookContent) || note.content,
        { sync: false }
      );
    }
    await writeNewFile(
      path.join(folder, 'notes.json'),
      (function* () {
        let separator = '[\n';
        for (const note of readNotes()) {
          yield separator;
          yield JSON.stringify({ file: files.get(note.id), ...note }, null, 2);
          separator = ',\n';
        }
        yield separator === '[\n' ? '[]\n' : '\n]\n';
      })(),
      { sync: false }
    );
  } catch (error) {
    // Readable notes must not stay behind after a failure.
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
}
