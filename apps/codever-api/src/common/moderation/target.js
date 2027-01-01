const { createHash } = require('node:crypto');
const { Types } = require('mongoose');
const Bookmark = require('../../model/bookmark');
const Note = require('../../model/note');
const ValidationError = require('../../error/validation.error');
const NotFoundError = require('../../error/not-found.error');

const models = { bookmark: Bookmark, note: Note };
// One allowlist defines what admins see and which edits invalidate a review.
// Likes, visits and other activity must not make unchanged content look new.
const fields = {
  bookmark: [
    'name',
    'location',
    'description',
    'descriptionHtml',
    'tags',
    'copyableFields',
    'publishedOn',
    'sourceCodeURL',
    'language',
    'youtubeVideoId',
    'stackoverflowQuestionId',
  ],
  note: [
    'title',
    'content',
    'contentType',
    'notebookContent',
    'reference',
    'tags',
    'copyableFields',
    'sourceFileName',
  ],
};
const validId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

function target(type, id) {
  if (!['bookmark', 'note'].includes(type) || !validId(id)) {
    throw new ValidationError('Invalid entry type or ID');
  }
  return { type, targetId: new Types.ObjectId(id) };
}

function validateKeys(data, allowed) {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).some((key) => !allowed.includes(key))
  ) {
    throw new ValidationError('Invalid request fields');
  }
}

function text(value, required = false) {
  if (value === undefined && !required) return;
  if (
    typeof value !== 'string' ||
    value.trim().length > 500 ||
    (required && !value.trim())
  ) {
    throw new ValidationError('Expected plain text of at most 500 characters');
  }
  return value.trim() || undefined;
}

// The digest identifies the content in the dialog. The final database write
// also matches the fields themselves, including fields absent at review time,
// so an edit after the last read cannot be removed by a stale decision.
function snapshot(type, document) {
  const entry = { _id: document._id, type };
  const match = {};
  for (const field of fields[type]) {
    const value = document[field];
    if (value !== undefined) entry[field] = value;
    match[field] = value === undefined ? { $exists: false } : { $eq: value };
  }
  return { entry, match, revision: digest(entry) };
}

async function readPublic({ type, targetId }) {
  const document = await models[type]
    .findOne({ _id: targetId, public: true })
    .select(fields[type].join(' '))
    .lean();
  if (!document) throw new NotFoundError('Public entry not found');
  return snapshot(type, document);
}

module.exports = {
  models,
  fields,
  validId,
  digest,
  target,
  validateKeys,
  text,
  snapshot,
  readPublic,
};
