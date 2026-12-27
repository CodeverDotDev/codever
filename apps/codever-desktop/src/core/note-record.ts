/*
 * How a note is encrypted: one record per note, saved as notes/<id>.json.
 *
 * A record has two encrypted parts, because a later sync will send title and
 * tags in readable form, but never the rest. Everything in readable form in
 * the record is needed to compare versions without the key.
 */
import sodium from 'libsodium-wrappers-sumo';
import { decrypt, encrypt } from './encryption';
import { VaultError } from './errors';
import {
  FORMAT_VERSION,
  isPositiveInteger,
  isUuid,
  parseVersioned,
} from './json';

/** What will be readable online after syncing. */
export interface NoteMeta {
  title: string;
  tags: string[];
  /** Dates as ISO 8601 text, such as 2026-12-27T10:00:00.000Z. */
  createdAt: string;
  updatedAt: string;
}

/** What stays encrypted everywhere. */
export interface NoteBody {
  content: string;
  contentType: 'markdown' | 'notebook';
  /** The raw .ipynb file of a notebook note. */
  notebookContent?: string;
  copyableFields?: { label: string; value: string }[];
  reference?: string;
  sourceFileName?: string;
}

interface RecordInfo {
  formatVersion: number;
  id: string;
  /** Goes up by one with every change, starting at 1. */
  revision: number;
}

export interface SavedNoteRecord extends RecordInfo {
  deleted: false;
  meta: string;
  body: string;
}

/**
 * What is left of a deleted note. It tells a later sync that the note was
 * deleted, and is not just missing.
 */
export interface DeletedNoteRecord extends RecordInfo {
  deleted: true;
}

export type NoteRecord = SavedNoteRecord | DeletedNoteRecord;

/**
 * Binds a part to its place. Moving it to another note, vault or part, or
 * changing the readable revision, makes decrypting fail.
 */
const partContext = (
  vaultId: string,
  { formatVersion, id, revision }: RecordInfo,
  part: 'meta' | 'body'
) => ['codever-vault/note', formatVersion, vaultId, id, revision, part];

/** Encrypts a note. Both parts are always written together. */
export function encryptNote(
  vaultKey: Uint8Array,
  vaultId: string,
  { id, revision }: { id: string; revision: number },
  { meta, body }: { meta: NoteMeta; body: NoteBody }
): SavedNoteRecord {
  const info = { formatVersion: FORMAT_VERSION, id, revision };
  return {
    ...info,
    deleted: false,
    meta: encrypt(
      vaultKey,
      JSON.stringify(meta),
      partContext(vaultId, info, 'meta')
    ),
    body: encrypt(
      vaultKey,
      JSON.stringify(body),
      partContext(vaultId, info, 'body')
    ),
  };
}

export const createDeletedRecord = (
  id: string,
  revision: number
): DeletedNoteRecord => ({
  formatVersion: FORMAT_VERSION,
  id,
  revision,
  deleted: true,
});

// The two casts below are safe: a part that decrypts was written by this app
// with this format version, so its content needs no further checks.

export const decryptMeta = (
  vaultKey: Uint8Array,
  vaultId: string,
  record: SavedNoteRecord
): NoteMeta =>
  JSON.parse(
    sodium.to_string(
      decrypt(vaultKey, record.meta, partContext(vaultId, record, 'meta'))
    )
  ) as NoteMeta;

export const decryptBody = (
  vaultKey: Uint8Array,
  vaultId: string,
  record: SavedNoteRecord
): NoteBody =>
  JSON.parse(
    sodium.to_string(
      decrypt(vaultKey, record.body, partContext(vaultId, record, 'body'))
    )
  ) as NoteBody;

/** Reads a note file. The ID must be the one in the file's name. */
export function parseNoteRecord(text: string, expectedId: string): NoteRecord {
  const value = parseVersioned(text);
  const { id, revision, deleted, meta, body } = value;
  if (!isUuid(id) || id !== expectedId || !isPositiveInteger(revision)) {
    throw new VaultError('damaged');
  }
  const info = { formatVersion: value.formatVersion as number, id, revision };
  if (deleted === true && meta === undefined && body === undefined) {
    return { ...info, deleted };
  }
  if (
    deleted === false &&
    typeof meta === 'string' &&
    typeof body === 'string'
  ) {
    return { ...info, deleted, meta, body };
  }
  throw new VaultError('damaged');
}
