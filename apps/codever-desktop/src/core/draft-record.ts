/*
 * Unsaved changes, saved as drafts/<id>.json. They are as sensitive as the
 * note itself, so they are encrypted in the same way. A draft has only one
 * part, since it is never synced.
 */
import sodium from 'libsodium-wrappers-sumo';
import { decrypt, encrypt } from './encryption';
import { VaultError } from './errors';
import { FORMAT_VERSION, isUuid, parseVersioned } from './json';
import type { NoteInput } from './note';

export interface DraftRecord {
  formatVersion: number;
  /** The ID of the note, also for a note that was never saved. */
  id: string;
  /**
   * The revision that was being edited, or 0 for a new note. If the note has a
   * higher one, the changes were saved after all and the draft is leftover.
   */
  noteRevision: number;
  draft: string;
}

export interface Draft {
  note: NoteInput;
  savedAt: string;
}

const draftContext = (
  vaultId: string,
  { formatVersion, id, noteRevision }: Omit<DraftRecord, 'draft'>
) => ['codever-vault/draft', formatVersion, vaultId, id, noteRevision];

export function encryptDraft(
  vaultKey: Uint8Array,
  vaultId: string,
  { id, noteRevision }: { id: string; noteRevision: number },
  draft: Draft
): DraftRecord {
  const info = { formatVersion: FORMAT_VERSION, id, noteRevision };
  return {
    ...info,
    draft: encrypt(
      vaultKey,
      JSON.stringify(draft),
      draftContext(vaultId, info)
    ),
  };
}

/** The cast is safe: drafts are in no backup, so only this app writes them. */
export const decryptDraft = (
  vaultKey: Uint8Array,
  vaultId: string,
  record: DraftRecord
): Draft =>
  JSON.parse(
    sodium.to_string(
      decrypt(vaultKey, record.draft, draftContext(vaultId, record))
    )
  ) as Draft;

/** Reads a draft file. The ID must be the one in the file's name. */
export function parseDraftRecord(
  text: string,
  expectedId: string
): DraftRecord {
  const value = parseVersioned(text);
  const { id, noteRevision, draft } = value;
  if (
    !isUuid(id) ||
    id !== expectedId ||
    !Number.isSafeInteger(noteRevision) ||
    (noteRevision as number) < 0 ||
    typeof draft !== 'string'
  ) {
    throw new VaultError('damaged');
  }
  return {
    formatVersion: value.formatVersion as number,
    id,
    noteRevision: noteRevision as number,
    draft,
  };
}
