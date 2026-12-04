const { z } = require('zod');
const ValidationError = require('../error/validation.error');
const { NoteValidationRules, NoteValidationErrorMessages } = require('../routes/users/notes/note-input.validator');
const { INVALID_TAGS, TOO_MANY_TAGS } = require('../common/validation/tag-policy');
const { isCopyableFieldsValidationMessage } = require('../common/validation/copyable-fields');

const nonblank = z.string().refine((value) => value.trim().length > 0, 'Must not be blank');
// Shape only; count, blank, line-break and length rules are applied by
// normalizeCopyableFields so UI, REST and MCP share one set of rules.
const copyableFields = z.array(z.object({ label: z.string(), value: z.string() }).strict());
// Existing collections only; assignment is add-only and partial-success.
const MAX_COLLECTION_IDS = 10;
const collectionIds = z.array(nonblank).max(MAX_COLLECTION_IDS);
const createNoteSchema = z.object({
  title: nonblank,
  content: z.string().max(NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_CONTENT)
    .refine((value) => value.trim().length > 0, 'Must not be blank'),
  // Count after normalization, not here: duplicates consume no extra slots.
  tags: z.array(nonblank).optional(),
  reference: z.string().optional(),
  origin: z.object({
    location: z.string().optional(),
    file: z.string().optional(),
    project: z.string().optional(),
    workspace: z.string().optional(),
  }).strict().optional(),
  copyableFields: copyableFields.optional(),
  collectionIds: collectionIds.optional(),
  public: z.boolean().optional(),
}).strict();

const updateNoteSchema = z.object({
  id: nonblank,
  title: nonblank.optional(),
  content: z.string().max(NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_CONTENT)
    .refine((value) => value.trim().length > 0, 'Must not be blank').optional(),
  // Count after normalization, not here: duplicates consume no extra slots.
  tags: z.array(nonblank).optional(),
  reference: z.string().optional(),
  copyableFields: copyableFields.optional(),
  addToCollectionIds: collectionIds.optional(),
  public: z.boolean().optional(),
}).strict().refine(
  (value) => ['title', 'content', 'tags', 'reference', 'copyableFields', 'public']
    .some((field) => value[field] !== undefined) ||
    (Array.isArray(value.addToCollectionIds) && value.addToCollectionIds.length > 0),
  'At least one editable field is required'
);

class McpNoteCreationError extends Error {}

const safeValidationMessages = new Set([
  ...Object.values(NoteValidationErrorMessages), INVALID_TAGS, TOO_MANY_TAGS,
]);
const isSafeValidationMessage = (text) =>
  safeValidationMessages.has(text) || isCopyableFieldsValidationMessage(text);

function creationErrorMessage(error) {
  if (error instanceof McpNoteCreationError) return error.message;
  if (error instanceof ValidationError) {
    const details = (error.validationErrors || []).filter(isSafeValidationMessage);
    return ['The note is not valid.', ...details].join(' ');
  }
  if (error instanceof z.ZodError) {
    return `Invalid create_note input. Use only title, content (1–${NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_CONTENT} characters), tags, reference, origin, copyableFields (array of {label, value} strings), collectionIds (at most ${MAX_COLLECTION_IDS} collection ids from list_collections) and public; text must not be blank.`;
  }
  return 'Could not create the note. Do not retry blindly: use search_entries/get_entry to check whether it was saved before trying again.';
}

function updateErrorMessage(error) {
  if (error instanceof McpNoteCreationError) return error.message;
  if (error instanceof ValidationError) {
    const details = (error.validationErrors || []).filter(isSafeValidationMessage);
    return ['The note update is not valid.', ...details].join(' ');
  }
  if (error instanceof z.ZodError) {
    return `Invalid update_note input. Use a nonblank id and at least one of title, content (1–${NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_CONTENT} characters), tags, reference, copyableFields (array of {label, value} strings), addToCollectionIds (1–${MAX_COLLECTION_IDS} collection ids from list_collections) or public; text must not be blank.`;
  }
  return 'Could not update the note. Check that the note exists and belongs to the authenticated user, then retry.';
}

/** Validate before persistence; never derive a link from request headers. */
function noteUrlBuilder(frontendBaseUrl) {
  try {
    if (typeof frontendBaseUrl !== 'string' || !frontendBaseUrl || /\s/.test(frontendBaseUrl)) throw new Error();
    const base = new URL(frontendBaseUrl);
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw new Error();
    const prefix = base.href.replace(/\/+$/, '');
    return (id) => `${prefix}/my-notes/${encodeURIComponent(id)}/details`;
  } catch (_) {
    throw new McpNoteCreationError('Note creation is unavailable: configure a valid mcp.frontendBaseUrl. No note was saved.');
  }
}

module.exports = {
  createNoteSchema,
  updateNoteSchema,
  MAX_COLLECTION_IDS,
  McpNoteCreationError,
  creationErrorMessage,
  updateErrorMessage,
  noteUrlBuilder,
};
