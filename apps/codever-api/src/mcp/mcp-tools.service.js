const personalBookmarksSearchService = require('../common/searching/bookmarks-search.service');
const notesSearchService = require('../routes/users/notes/notes-search.service');
const personalBookmarksService = require('../routes/users/bookmarks/personal-bookmarks.service');
const personalNotesService = require('../routes/users/notes/personal-notes.service');
const personalCollectionsService = require('../routes/users/collections/personal-collections.service');
const NotFoundError = require('../error/not-found.error');
const common = require('../common/config');
const mcpAuth = require('./mcp.auth');
const { normalizeTags } = require('../common/validation/tag-policy');
const {
  createNoteSchema,
  updateNoteSchema,
  McpNoteCreationError,
  noteUrlBuilder,
} = require('./mcp-note-creation');

/**
 * User-scoped tool layer backing the Codever MCP server.
 *
 * Every function is scoped to a single authenticated `userId` (derived from
 * the token, never from tool arguments). Reads remain available independently
 * of opt-in creation, which rechecks both scopes and both per-user toggles.
 */

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const EXCERPT_LENGTH = 300;
const SUPPORTED_TYPES = ['bookmark', 'note'];

function clampLimit(limit) {
  const n = parseInt(limit, 10);
  if (Number.isNaN(n) || n < 1) {
    return DEFAULT_LIMIT;
  }
  return Math.min(n, MAX_LIMIT);
}

function normalizePage(page) {
  const n = parseInt(page, 10);
  return Number.isNaN(n) || n < 1 ? 1 : n;
}

function toExcerpt(text) {
  if (!text) {
    return '';
  }
  const trimmed = String(text).trim();
  return trimmed.length > EXCERPT_LENGTH
    ? `${trimmed.substring(0, EXCERPT_LENGTH)}…`
    : trimmed;
}

function idToString(id) {
  if (id === undefined || id === null) {
    return undefined;
  }
  return typeof id.toString === 'function' ? id.toString() : String(id);
}

/**
 * Build a Codever search query string from structured arguments.
 * Tags are encoded with the `[tag]` convention understood by search.utils.
 */
function buildQueryString(text, tags) {
  const parts = [];
  if (text && String(text).trim()) {
    parts.push(String(text).trim());
  }
  (tags || []).forEach((tag) => {
    const clean = String(tag).trim();
    if (clean) {
      parts.push(`[${clean}]`);
    }
  });
  return parts.join(' ');
}

function normalizeBookmark(bookmark) {
  return {
    type: 'bookmark',
    id: idToString(bookmark._id),
    title: bookmark.name,
    url: bookmark.location,
    tags: bookmark.tags || [],
    excerpt: toExcerpt(bookmark.description),
    public: !!bookmark.public,
    createdAt: bookmark.createdAt,
    updatedAt: bookmark.updatedAt,
  };
}

function normalizeNote(note) {
  return {
    type: 'note',
    id: idToString(note._id),
    title: note.title,
    tags: note.tags || [],
    excerpt: toExcerpt(note.content),
    contentType: note.contentType,
    reference: note.reference,
    public: !!note.public,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

function resolveTypes(types) {
  if (!Array.isArray(types) || types.length === 0) {
    return [...SUPPORTED_TYPES];
  }
  const filtered = types.filter((t) => SUPPORTED_TYPES.includes(t));
  return filtered.length > 0 ? filtered : [...SUPPORTED_TYPES];
}

/**
 * search_entries — search a user's own bookmarks and/or notes.
 *
 * @param {string} userId
 * @param {object} args
 * @param {string} [args.text]   Free-text terms
 * @param {string[]} [args.tags] Tags (ALL must match)
 * @param {string[]} [args.types] Subset of ['bookmark','note']
 * @param {number} [args.page]
 * @param {number} [args.limit]
 * @param {'any'|'all'} [args.searchInclude] Match ANY term (OR) or ALL terms (AND, default)
 * @returns {Promise<{page:number, limit:number, count:number, results:object[]}>}
 */
async function searchEntries(userId, args = {}) {
  const { text = '', tags = [], types, page, limit, searchInclude } = args;
  const query = buildQueryString(text, tags);
  const resolvedPage = normalizePage(page);
  const resolvedLimit = clampLimit(limit);
  const resolvedTypes = resolveTypes(types);
  // Default preserves the historic AND behavior; callers may opt into OR (recall).
  const include = searchInclude === 'any' ? 'any' : false;

  const results = [];

  if (resolvedTypes.includes('bookmark')) {
    const bookmarks = await personalBookmarksSearchService.findPersonalBookmarks(
      userId,
      query,
      resolvedPage,
      resolvedLimit,
      include
    );
    results.push(...bookmarks.map(normalizeBookmark));
  }

  if (resolvedTypes.includes('note')) {
    const notes = await notesSearchService.findPersonalNotes(
      userId,
      query,
      resolvedPage,
      resolvedLimit,
      include
    );
    results.push(...notes.map(normalizeNote));
  }

  return {
    page: resolvedPage,
    limit: resolvedLimit,
    count: results.length,
    results,
  };
}

/**
 * get_entry — fetch a single authorized entry (full content).
 *
 * @param {string} userId
 * @param {object} args
 * @param {string} args.id
 * @param {'bookmark'|'note'} args.type
 */
async function getEntry(userId, args = {}) {
  const { id, type } = args;

  if (!id || !type) {
    throw new Error('get_entry requires both "id" and "type"');
  }

  if (type === 'bookmark') {
    const bookmark = await personalBookmarksService.getBookmarkById(userId, id);
    const plain = bookmark.toObject ? bookmark.toObject() : bookmark;
    return {
      ...normalizeBookmark(plain),
      description: bookmark.description,
      ...optionalCopyableFields(plain),
    };
  }

  if (type === 'note') {
    const note = await personalNotesService.getNoteById(userId, id);
    const plain = note.toObject ? note.toObject() : note;
    return {
      ...normalizeNote(plain),
      content: plain.content,
      ...optionalNoteMetadata(plain),
      ...optionalCopyableFields(plain),
    };
  }

  throw new Error(`Unsupported entry type: ${type}`);
}

/**
 * list_tags — list the user's tags (with counts) to help the agent
 * discover vocabulary before searching.
 *
 * @param {string} userId
 * @param {object} args
 * @param {'bookmark'|'note'} [args.type] Restrict to one resource type
 */
async function listTags(userId, args = {}) {
  const { type } = args;

  const wantsBookmarks = !type || type === 'bookmark';
  const wantsNotes = !type || type === 'note';

  const counts = new Map();

  const addTags = (tags) => {
    tags.forEach(({ name, count }) => {
      counts.set(name, (counts.get(name) || 0) + count);
    });
  };

  if (wantsBookmarks) {
    addTags(await personalBookmarksService.getUserTagsAggregated(userId));
  }
  if (wantsNotes) {
    addTags(await personalNotesService.getUserNoteTags(userId));
  }

  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * list_collections — the user's collections as concise { id, name, description? }
 * entries, so the agent can match collections the user names when saving a note.
 *
 * @param {string} userId
 */
async function listCollections(userId) {
  const collections = await personalCollectionsService.getUserCollectionSummaries(userId);
  return collections.map((collection) => ({
    id: idToString(collection._id),
    name: collection.name,
    ...(collection.description && { description: collection.description }),
  }));
}

function isNotFoundAssignmentError(error) {
  return error instanceof NotFoundError || (error && error.name === 'CastError');
}

/**
 * Add a note to each listed collection of the user, one id at a time.
 * Never throws: missing, malformed and foreign collections are reported as
 * `not-found` (without disclosing their data), anything else as `error`.
 *
 * @param {string} userId
 * @param {string} noteId
 * @param {string[]} ids
 * @returns {Promise<{assigned: {id: string, name: string}[], failed: {id: string, reason: string}[]}>}
 */
async function assignToCollections(userId, noteId, ids) {
  const assigned = [];
  const failed = [];
  for (const id of [...new Set(ids)]) {
    try {
      const collection = await personalCollectionsService.addItemToCollection(userId, id, noteId, 'note');
      assigned.push({ id, name: collection.name });
    } catch (error) {
      if (isNotFoundAssignmentError(error)) {
        failed.push({ id, reason: 'not-found' });
      } else {
        console.error(`MCP collection assignment failed for collection ${id}:`, error);
        failed.push({ id, reason: 'error' });
      }
    }
  }
  return { assigned, failed };
}

function optionalNoteMetadata(note) {
  const metadata = {};
  if (note.reference !== undefined) metadata.reference = note.reference;
  if (note.origin) {
    const origin = {};
    for (const key of ['location', 'file', 'project', 'workspace']) {
      if (note.origin[key] !== undefined) origin[key] = note.origin[key];
    }
    if (Object.keys(origin).length) metadata.origin = origin;
  }
  return metadata;
}

/**
 * Copyable fields as plain { label, value } pairs in stored order, or nothing
 * when the entry has none. Not used for search results, which stay concise.
 */
function optionalCopyableFields(entry) {
  const fields = entry && entry.copyableFields;
  if (!Array.isArray(fields) || fields.length === 0) return {};
  return {
    copyableFields: fields.map(({ label, value }) => ({ label, value })),
  };
}

async function createNote(userId, args, scopes = []) {
  if (!mcpAuth.canCreateNotes(userId, scopes)) {
    throw new McpNoteCreationError('Note creation requires mcpServer and mcpCreateNotes access and both mcp:read and mcp:write scopes. No note was saved.');
  }
  const input = createNoteSchema.parse(args);
  const config = common.config();
  const buildUrl = noteUrlBuilder(config.mcp && config.mcp.frontendBaseUrl);
  // A fresh allowlisted object prevents mass assignment; never modify args.
  const payload = {
    title: input.title,
    content: input.content,
    tags: normalizeTags(input.tags),
    public: input.public === true,
    type: 'note',
    contentType: 'markdown',
    userId,
    ...optionalNoteMetadata(input),
    ...(input.copyableFields !== undefined && { copyableFields: input.copyableFields }),
  };
  const saved = await personalNotesService.createNote(userId, payload);
  const id = idToString(saved._id);
  const collections = input.collectionIds !== undefined
    ? await assignToCollections(userId, id, input.collectionIds)
    : undefined;
  return {
    id,
    type: 'note',
    title: saved.title,
    tags: saved.tags,
    contentType: saved.contentType,
    public: !!saved.public,
    createdAt: saved.createdAt,
    updatedAt: saved.updatedAt,
    ...optionalNoteMetadata(saved),
    ...optionalCopyableFields(saved),
    url: buildUrl(id),
    ...(collections && { collections }),
  };
}

async function updateNote(userId, args, scopes = []) {
  if (!mcpAuth.canCreateNotes(userId, scopes)) {
    throw new McpNoteCreationError('Note updates requires mcpServer and mcpCreateNotes access and both mcp:read and mcp:write scopes. No note was changed.');
  }
  const input = updateNoteSchema.parse(args);
  const config = common.config();
  const buildUrl = noteUrlBuilder(config.mcp && config.mcp.frontendBaseUrl);
  const { id, addToCollectionIds, ...patch } = input;
  // An empty update would still bump updatedAt; a collection-only change reads
  // the note instead, with the same user scope and not-found behavior.
  const updated = Object.keys(patch).length > 0
    ? await personalNotesService.updateNotePartially(userId, id, patch)
    : await personalNotesService.getNoteById(userId, id);
  const plain = updated.toObject ? updated.toObject() : updated;
  const collections = addToCollectionIds !== undefined
    ? await assignToCollections(userId, idToString(plain._id), addToCollectionIds)
    : undefined;
  return {
    id: idToString(plain._id),
    type: 'note',
    title: plain.title,
    tags: plain.tags || [],
    contentType: plain.contentType,
    public: !!plain.public,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    ...optionalNoteMetadata(plain),
    ...optionalCopyableFields(plain),
    url: buildUrl(idToString(plain._id)),
    ...(collections && { collections }),
  };
}

module.exports = {
  createNote,
  updateNote,
  searchEntries,
  getEntry,
  listTags,
  listCollections,
  // exported for unit testing
  assignToCollections,
  buildQueryString,
  clampLimit,
  normalizePage,
  toExcerpt,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  EXCERPT_LENGTH,
};

