/*
 * Reads and writes the files of a vault. It sees only encrypted data and has
 * no key. What the files contain is defined in src/core.
 *
 *   vault.json          vault ID and, if set up, passphrase and recovery key
 *   device.json         this computer's copy of the vault key
 *   notes/<id>.json     one file per note
 */
import { mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DeviceFile } from '../core/device-key';
import { parseDeviceFile } from '../core/device-key';
import type { VaultErrorCode } from '../core/errors';
import { VaultError } from '../core/errors';
import { isUuid } from '../core/json';
import type { VaultHeader } from '../core/keys';
import { parseVaultHeader } from '../core/keys';
import type { NoteRecord } from '../core/note-record';
import { parseNoteRecord } from '../core/note-record';
import { removeTemporaryFiles, writeFileAtomically } from './atomic-file';

const HEADER = 'vault.json';
const DEVICE = 'device.json';
const NOTES = 'notes';
/** The system limits how many files an app may have open at a time. */
const FILES_AT_ONCE = 16;

export interface NoteRecords {
  records: NoteRecord[];
  /** Notes whose files cannot be used. The files stay as they are. */
  unreadable: { id: string; code: VaultErrorCode }[];
}

/** Returns undefined if the file does not exist. Other errors are real. */
async function readIfExists(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

const writeJson = (file: string, value: unknown): Promise<void> =>
  writeFileAtomically(file, `${JSON.stringify(value, null, 2)}\n`);

/**
 * An open vault folder. The constructor is private, so there is no way to
 * write into a folder that create() or open() has not checked.
 */
export class VaultStore {
  private constructor(private readonly folder: string) {}

  static async exists(folder: string): Promise<boolean> {
    return (await readIfExists(path.join(folder, HEADER))) !== undefined;
  }

  /**
   * Creates the files of a new vault. vault.json comes last, because it is
   * what makes the folder a vault. If the app stops before that, the next
   * start simply creates the vault again.
   */
  static async create(
    folder: string,
    header: VaultHeader,
    device: DeviceFile
  ): Promise<VaultStore> {
    if (await VaultStore.exists(folder)) {
      throw new VaultError('vault-exists');
    }
    // 0o700: only the user's own account may look into the folder.
    await mkdir(path.join(folder, NOTES), { recursive: true, mode: 0o700 });
    // Notes without vault.json mean that it got lost. Going on would replace
    // device.json, perhaps the last copy of their key.
    const names = await readdir(path.join(folder, NOTES));
    if (names.some((name) => name.endsWith('.json'))) {
      throw new VaultError('damaged');
    }
    const store = new VaultStore(folder);
    await store.writeDevice(device);
    await store.writeHeader(header);
    return store;
  }

  /** Opens an existing folder. Changes nothing if its format is newer. */
  static async open(
    folder: string
  ): Promise<{ store: VaultStore; header: VaultHeader }> {
    const text = await readIfExists(path.join(folder, HEADER));
    if (text === undefined) {
      throw new VaultError('vault-missing');
    }
    const header = parseVaultHeader(text);
    await mkdir(path.join(folder, NOTES), { recursive: true, mode: 0o700 });
    await Promise.all([
      removeTemporaryFiles(folder),
      removeTemporaryFiles(path.join(folder, NOTES)),
    ]);
    return { store: new VaultStore(folder), header };
  }

  writeHeader(header: VaultHeader): Promise<void> {
    return writeJson(path.join(this.folder, HEADER), header);
  }

  /** Returns undefined if there is no such file. */
  async readDevice(): Promise<DeviceFile | undefined> {
    const text = await readIfExists(path.join(this.folder, DEVICE));
    return text === undefined ? undefined : parseDeviceFile(text);
  }

  writeDevice(device: DeviceFile): Promise<void> {
    return writeJson(path.join(this.folder, DEVICE), device);
  }

  /** Reads all notes. A file that cannot be used does not stop the others. */
  async readNotes(): Promise<NoteRecords> {
    const result: NoteRecords = { records: [], unreadable: [] };
    const ids = (await readdir(path.join(this.folder, NOTES)))
      .filter((name) => name.endsWith('.json'))
      .map((name) => path.basename(name, '.json'))
      // Skips files that are not from the app.
      .filter(isUuid);
    // Several workers take the next ID from the same list until it is empty.
    const readNext = async (): Promise<void> => {
      for (let id = ids.pop(); id !== undefined; id = ids.pop()) {
        try {
          const text = await readFile(this.notePath(id), 'utf8');
          result.records.push(parseNoteRecord(text, id));
        } catch (error) {
          const code =
            error instanceof VaultError ? error.code : 'file-unreadable';
          result.unreadable.push({ id, code });
        }
      }
    };
    await Promise.all(Array.from({ length: FILES_AT_ONCE }, readNext));
    return result;
  }

  /** Reads one note. Returns undefined if there is no such file. */
  async readNote(id: string): Promise<NoteRecord | undefined> {
    const text = await readIfExists(this.notePath(id));
    return text === undefined ? undefined : parseNoteRecord(text, id);
  }

  /**
   * Saves a note, or replaces it with the marker of a deleted note. Nothing of
   * the old text is left in the file then.
   */
  writeNote(record: NoteRecord): Promise<void> {
    return writeJson(this.notePath(record.id), record);
  }

  /** The ID becomes part of a path, so it must not contain "../". */
  private notePath(id: string): string {
    if (!isUuid(id)) {
      throw new Error('Invalid note ID');
    }
    return path.join(this.folder, NOTES, `${id}.json`);
  }
}
