const Note = require('../../../model/note');
const moderation = require('../../../common/moderation/lifecycle.service');

const NotFoundError = require('../../../error/not-found.error');
const EntryNotPublicError = require('../../../error/entry-not-public.error');
const { saveCopyableFieldsOrder } = require('../../../common/copyable-fields-order.service');

const NoteInputValidator = require('./note-input.validator');
const { normalizeTags } = require('../../../common/validation/tag-policy');
const { normalizeCopyableFields } = require('../../../common/validation/copyable-fields');
const {
  validateNoShareLinkFields,
} = require('../../../common/validation/share-link-input.validator');
const {
  cleanupDeletedNotes,
} = require('../../../common/resource-cleanup.service');

// The client sends null or '' to remove a recorded source file name.
const isClearedSourceFileName = (noteData) =>
  noteData.sourceFileName === null || noteData.sourceFileName === '';

/**
 * CREATE note for user
 */
let createNote = async function (userId, noteData) {
  validateNoShareLinkFields(noteData);
  NoteInputValidator.validateNoteInput(userId, noteData);

  // Remove the _id field to ensure Mongoose generates a new _id (might happen when cloning)
  delete noteData._id;
  if (isClearedSourceFileName(noteData)) {
    delete noteData.sourceFileName;
  }

  const note = new Note(noteData);
  let newNote = await note.save();

  return newNote;
};

/* GET bookmark of user by bookmarkId */
let getNoteById = async (userId, noteId) => {
  const note = await Note.findOne({
    _id: noteId,
    userId: userId,
  });

  if (!note) {
    throw new NotFoundError(
      `Note NOT_FOUND the userId: ${userId} AND id: ${noteId}`
    );
  } else {
    return note;
  }
};

/* GET latest notes of the user with pagination */
let getLatestNotes = async (userId, page, limit) => {
  const notes = await Note.find({ userId: userId })
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  return notes;
};

/* GET last created notes of the user.
   The raw notebook JSON is deliberately left out of the export: one notebook
   can reach several megabytes, and contentType plus the extracted content
   already keep a notebook note identifiable and searchable in the export. */
let getAllMyNotes = async (userId) => {
  const notes = await Note.find({ userId: userId }, { notebookContent: 0 }).sort(
    { createdAt: -1 }
  );

  return notes;
};

/**
 * full UPDATE via PUT - that is the whole document is required and will be updated
 * the descriptionHtml parameter is only set in backend, if only does not come front-end (might be an API call)
 *
 * With `ifPublic`, the update applies only while the stored note is public;
 * see updateBookmark.
 */
let updateNote = async (userId, noteId, noteData, { ifPublic = false } = {}) => {
  validateNoShareLinkFields(noteData);
  NoteInputValidator.validateNoteInput(userId, noteData);

  let update = noteData;
  if (isClearedSourceFileName(noteData)) {
    const { sourceFileName, ...rest } = noteData;
    update = { ...rest, $unset: { sourceFileName: 1 } };
  }

  const updatedNote = await Note.findOneAndUpdate(
    {
      _id: noteId,
      userId: userId,
      ...(ifPublic && { public: true }),
    },
    update,
    { returnDocument: 'after', runValidators: true }
  );

  const noteNotFound = !updatedNote;
  if (noteNotFound) {
    if (ifPublic && (await Note.exists({ _id: noteId, userId }))) {
      throw new EntryNotPublicError();
    }
    throw new NotFoundError(
      'Note NOT_FOUND with id: ' + noteId + ' AND title: ' + noteData.title
    );
  } else {
    await moderation.visibilityChanged('note', updatedNote);
    return updatedNote;
  }
};

/**
 * PATCH note for an MCP caller. Only fields explicitly supplied in the patch
 * are written, and the query keeps the update scoped to the owning user.
 */
let updateNotePartially = async (userId, noteId, patch) => {
  validateNoShareLinkFields(patch);
  const update = {};
  for (const field of ['title', 'content', 'reference', 'public']) {
    if (Object.prototype.hasOwnProperty.call(patch, field)) {
      update[field] = patch[field];
    }
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'tags')) {
    update.tags = normalizeTags(patch.tags);
  }
  // A supplied list replaces the stored one completely; [] removes all fields.
  if (Object.prototype.hasOwnProperty.call(patch, 'copyableFields')) {
    update.copyableFields = normalizeCopyableFields(patch.copyableFields);
  }

  const updatedNote = await Note.findOneAndUpdate(
    { _id: noteId, userId: userId },
    update,
    { returnDocument: 'after' }
  );

  if (!updatedNote) {
    throw new NotFoundError(`Note NOT_FOUND the userId: ${userId} AND id: ${noteId}`);
  }
  if ('public' in update) await moderation.visibilityChanged('note', updatedNote);
  return updatedNote;
};

/*
 * DELETE note for user
 */
let deleteNoteById = async (userId, noteId) => {
  const note = await Note.findOneAndDelete({
    _id: noteId,
    userId: userId,
  });

  if (!note) {
    throw new NotFoundError('Note NOT_FOUND with id: ' + noteId);
  }

  // share links, favorites, and users' pinned and history entries
  await moderation.removed('note', [note._id]);
  await cleanupDeletedNotes([note._id], userId);
};

/* GET suggested tags used for user */
let getSuggestedNoteTags = async (userId) => {
  const tags = await Note.distinct('tags', { userId: userId }); // sort does not work with distinct in mongoose - https://mongoosejs.com/docs/api.html#query_Query-sort

  return tags;
};

let getUserNoteTags = async (userId) => {
  const aggregatedTags = await Note.aggregate([
    //first stage - filter
    {
      $match: {
        userId: userId,
      },
    },

    //second stage - unwind tags
    { $unwind: '$tags' },

    //third stage - group
    {
      $group: {
        _id: {
          tag: '$tags',
        },
        count: {
          $sum: 1,
        },
      },
    },

    //fourth stage - order by count desc
    {
      $sort: { count: -1 },
    },
  ]);

  const userTags = aggregatedTags.map((aggregatedTag) => {
    return {
      name: aggregatedTag._id.tag,
      count: aggregatedTag.count,
    };
  });

  return userTags;
};

/**
 * Saves a new order of the note's copyable fields; nothing else changes.
 */
let updateCopyableFieldsOrder = async (userId, noteId, copyableFields) =>
  saveCopyableFieldsOrder(Note, 'Note', userId, noteId, copyableFields);

module.exports = {
  updateCopyableFieldsOrder,
  createNote: createNote,
  getSuggestedNoteTags: getSuggestedNoteTags,
  getUserNoteTags: getUserNoteTags,
  getNoteById: getNoteById,
  getLatestNotes: getLatestNotes,
  getAllMyNotes: getAllMyNotes,
  updateNote: updateNote,
  updateNotePartially: updateNotePartially,
  deleteNoteById: deleteNoteById,
};
