import type { VaultErrorCode } from '../../../codever-desktop/src/core/errors';
import {
  NOTE_LIMITS,
  PASSPHRASE_MIN_LENGTH,
} from '../../../codever-desktop/src/core/limits';
import type { NoteProblem } from '../../../codever-desktop/src/core/note-rules';

export type Messages = Partial<Record<VaultErrorCode, string>>;

const UNEXPECTED =
  'Something went wrong, and the change may not be saved. Check that there is free disk space, then try again.';

/** What the user reads for an error code of the main process. */
const MESSAGES: Messages = {
  'wrong-passphrase': 'This passphrase is wrong.',
  'wrong-recovery-key':
    'This recovery key does not belong to this vault, or was replaced by a newer one.',
  'invalid-recovery-key':
    'This recovery key has a typing error or is incomplete.',
  'unsupported-key-derivation':
    'The passphrase settings in the vault file were changed outside the app. Use the recovery key instead.',
  'key-store-unavailable':
    'The Keychain of this Mac cannot be used. Unlock it or allow access, then try again.',
  'newer-format':
    'This vault was saved by a newer version of Codever Vault. Update the app to open it. Nothing was changed.',
  damaged:
    'The vault file is damaged or missing, so the vault cannot be opened. Nothing was changed.',
  'file-unreadable':
    'The files of the vault cannot be read or created. Check that you have access to them and that there is free disk space.',
  'passphrase-too-short': `Use at least ${PASSPHRASE_MIN_LENGTH} characters.`,
  'setup-missing': 'The setup was interrupted. Start it again.',
  'wrong-recovery-key-part':
    'This is not the requested part of your recovery key.',
};

export const errorMessage = (code: VaultErrorCode | undefined): string =>
  (code && MESSAGES[code]) || UNEXPECTED;

/** The same codes, where they are about a single note. */
export const NOTE_MESSAGES: Messages = {
  damaged:
    'This note cannot be read. Its file was damaged or changed outside the app, and is kept as it is.',
  'newer-format':
    'This note was saved by a newer version of Codever Vault. Update the app to open it.',
  'file-unreadable': 'The file of this note cannot be read.',
  'note-missing': 'This note does not exist anymore.',
};

const count = (value: number): string => value.toLocaleString('en-US');

const PROBLEMS: Record<NoteProblem['code'], string> = {
  'title-missing': 'Enter a title.',
  'content-missing': 'Enter some content.',
  'content-too-long': `The content is too long. It can have at most ${count(NOTE_LIMITS.content)} characters.`,
  'notebook-invalid': 'The notebook is not valid.',
  'notebook-too-long': `The notebook is too large. It can have at most ${count(NOTE_LIMITS.notebookContent)} characters.`,
  'too-many-tags': `Use at most ${NOTE_LIMITS.tags} tags.`,
  'too-many-fields': `Use at most ${NOTE_LIMITS.copyableFields} copyable fields.`,
  'field-invalid': `needs a label of up to ${NOTE_LIMITS.fieldLabel} characters and a value of up to ${count(NOTE_LIMITS.fieldValue)} characters, each on one line.`,
  'file-name-too-long': `The name of the imported file is longer than ${NOTE_LIMITS.sourceFileName} characters. Rename the file and import it again.`,
};

export const noteProblemMessage = ({ code, position }: NoteProblem): string =>
  position ? `Copyable field ${position} ${PROBLEMS[code]}` : PROBLEMS[code];
