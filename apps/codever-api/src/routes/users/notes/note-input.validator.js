const ValidationError = require('../../../error/validation.error');
const { MAX_TAGS, normalizeTags } = require('../../../common/validation/tag-policy');
const { normalizeCopyableFields } = require('../../../common/validation/copyable-fields');

let validateNoteInput = function (userId, note) {
  note.copyableFields = normalizeCopyableFields(note.copyableFields);
  let validationErrorMessages = [];
  let normalizedTags;
  try {
    normalizedTags = normalizeTags(note.tags);
  } catch (error) {
    if (!(error instanceof ValidationError)) {
      throw error;
    }
    validationErrorMessages.push(...error.validationErrors);
  }

  if (!note.userId) {
    validationErrorMessages.push(NoteValidationErrorMessages.MISSING_USER_ID);
  }

  if (note.userId !== userId) {
    validationErrorMessages.push(NoteValidationErrorMessages.MISSING_USER_ID);
  }

  if (!note.title) {
    validationErrorMessages.push(NoteValidationErrorMessages.MISSING_TITLE);
  }

  // For notebook notes, content holds the extracted searchable text;
  // the raw .ipynb JSON is in notebookContent
  if (note.contentType === 'notebook') {
    if (!note.notebookContent) {
      validationErrorMessages.push(
        NoteValidationErrorMessages.MISSING_NOTEBOOK_CONTENT
      );
    }
    if (
      note.notebookContent &&
      note.notebookContent.length >
        NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_NOTEBOOK_CONTENT
    ) {
      validationErrorMessages.push(
        NoteValidationErrorMessages.NOTEBOOK_CONTENT_TOO_LONG
      );
    }
  } else {
    // Standard markdown note — content is required
    if (!note.content) {
      validationErrorMessages.push(NoteValidationErrorMessages.MISSING_CONTENT);
    }
  }

  // Notebook searchable text is extracted from notebookContent, which has its
  // own size cap, so the markdown content limit does not apply to it
  if (note.content && note.contentType !== 'notebook') {
    const descriptionIsTooLong =
      note.content.length > NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_CONTENT;
    if (descriptionIsTooLong) {
      validationErrorMessages.push(
        NoteValidationErrorMessages.CONTENT_TOO_LONG
      );
    }
  }

  // null or '' clears the source file name; anything else must be a short string
  const sourceFileName = note.sourceFileName;
  if (
    sourceFileName !== undefined &&
    sourceFileName !== null &&
    sourceFileName !== '' &&
    (typeof sourceFileName !== 'string' ||
      sourceFileName.length >
        NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_SOURCE_FILE_NAME)
  ) {
    validationErrorMessages.push(
      NoteValidationErrorMessages.SOURCE_FILE_NAME_NOT_VALID
    );
  }

  if (validationErrorMessages.length > 0) {
    throw new ValidationError(
      NoteValidationErrorMessages.NOTE_NOT_VALID,
      validationErrorMessages
    );
  }
  note.tags = normalizedTags;
};

const NoteValidationRules = {
  MAX_NUMBER_OF_CHARS_FOR_CONTENT: 100_000,
  // Notebook raw JSON can be up to 5 MB (well within MongoDB's 16 MB BSON limit)
  MAX_NUMBER_OF_CHARS_FOR_NOTEBOOK_CONTENT: 5_000_000,
  MAX_NUMBER_OF_TAGS: MAX_TAGS,
  MAX_NUMBER_OF_CHARS_FOR_SOURCE_FILE_NAME: 255,
};

const NoteValidationErrorMessages = {
  NOTE_NOT_VALID: 'The note you submitted is not valid',
  MISSING_USER_ID: 'Missing required attribute - userId',
  USER_ID_NOT_MATCHING:
    'The userId of the bookmark does not match the userId parameter',
  MISSING_TITLE: 'Missing required attribute - title',
  MISSING_CONTENT: 'Missing required attribute - content',
  CONTENT_TOO_LONG: `The content is too long. Only ${NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_CONTENT} allowed`,
  MISSING_NOTEBOOK_CONTENT:
    'Missing required attribute - notebookContent for notebook notes',
  NOTEBOOK_CONTENT_TOO_LONG: `The notebook content is too long. Only ${NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_NOTEBOOK_CONTENT} characters allowed`,
  SOURCE_FILE_NAME_NOT_VALID: `The source file name must be a text of at most ${NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_SOURCE_FILE_NAME} characters`,
};

module.exports = {
  validateNoteInput: validateNoteInput,
  NoteValidationRules: NoteValidationRules,
  NoteValidationErrorMessages: NoteValidationErrorMessages,
};
