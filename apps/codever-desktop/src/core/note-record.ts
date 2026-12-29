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
  isObject,
  isPositiveInteger,
  isUuid,
  parseVersioned,
} from './json';
import type { NoteBody, NoteMeta } from './note';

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

// Decrypting proves that whoever wrote a part had the vault key. That is not
// always this app: a backup can come from someone else, together with its
// passphrase. One wrong value, such as a missing date, could then make the
// whole list of notes fail. So the content is checked as well.
//
// The limits of note-rules.ts are left out on purpose. A note above them can
// still be read and shortened, and refusing it would make a whole backup
// useless, also if a later version of the app has lower limits.

const isText = (value: unknown): value is string => typeof value === 'string';
const isOptionalText = (value: unknown): boolean =>
  value === undefined || isText(value);
export const isDate = (value: unknown): boolean =>
  isText(value) && !Number.isNaN(Date.parse(value));

const isMeta = (value: unknown): value is NoteMeta =>
  isObject(value) &&
  isText(value.title) &&
  Array.isArray(value.tags) &&
  value.tags.every(isText) &&
  isDate(value.createdAt) &&
  isDate(value.updatedAt);

const isBody = (value: unknown): value is NoteBody =>
  isObject(value) &&
  isText(value.content) &&
  (value.contentType === 'markdown' || value.contentType === 'notebook') &&
  isOptionalText(value.reference) &&
  isOptionalText(value.sourceFileName) &&
  (value.copyableFields === undefined ||
    (Array.isArray(value.copyableFields) &&
      value.copyableFields.every(
        (field) => isObject(field) && isText(field.label) && isText(field.value)
      )));

/** Reads decrypted JSON. Anything unexpected in it counts as damaged. */
export function parsePart<T>(
  bytes: Uint8Array,
  isValid: (value: unknown) => value is T
): T {
  let value: unknown;
  try {
    value = JSON.parse(sodium.to_string(bytes));
  } catch {
    throw new VaultError('damaged');
  }
  if (!isValid(value)) {
    throw new VaultError('damaged');
  }
  return value;
}

export const decryptMeta = (
  vaultKey: Uint8Array,
  vaultId: string,
  record: SavedNoteRecord
): NoteMeta =>
  parsePart(
    decrypt(vaultKey, record.meta, partContext(vaultId, record, 'meta')),
    isMeta
  );

export const decryptBody = (
  vaultKey: Uint8Array,
  vaultId: string,
  record: SavedNoteRecord
): NoteBody =>
  parsePart(
    decrypt(vaultKey, record.body, partContext(vaultId, record, 'body')),
    isBody
  );

/** Reads a note file. The ID must be the one in the file's name. */
export function parseNoteRecord(text: string, expectedId: string): NoteRecord {
  const record = toNoteRecord(parseVersioned(text));
  if (record.id !== expectedId) {
    throw new VaultError('damaged');
  }
  return record;
}

/** Checks the readable part of a record, from a note file or a backup. */
export function toNoteRecord(value: Record<string, unknown>): NoteRecord {
  const { id, revision, deleted, meta, body } = value;
  if (!isUuid(id) || !isPositiveInteger(revision)) {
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
