const Note = require('../../../model/note');

const searchUtils = require('../../../common/searching/utils/search.utils');
const SearchScopeHelper = require('../../../common/searching/search-scope.helper');
const {
  SearchScope,
} = require('../../../common/searching/constant/specialSearchTerm.constant');

/**
 * `options.scopedIds` lets callers that already resolved the `in:` scope ids
 * pass them in, so the user's lists are not loaded again.
 * `options.isPublic` searches public notes of everyone instead of the user's
 * own notes; `in:` scopes still use the user's lists.
 */
let findPersonalNotes = async function (
  userId,
  query,
  page,
  limit,
  searchInclude,
  options = {}
) {
  const search = await buildNotesSearch(userId, query, searchInclude, options);
  if (!search) {
    return [];
  }
  const { filter, fulltextSearchTerms } = search;

  // Tags narrow the result set but do not create MongoDB text-score metadata.
  // Only project textScore and rank by it when actual full-text terms exist.
  const projection = fulltextSearchTerms.length > 0
    ? { score: { $meta: 'textScore' } }
    : {};

  let notes = await Note.find(filter, projection)
    // Tag-only searches use newest-first ordering because no text score exists.
    .sort(
      fulltextSearchTerms.length > 0
        ? { score: { $meta: 'textScore' } }
        : { createdAt: -1 }
    )
    .skip((page - 1) * limit)
    .limit(limit)
    .lean()
    .exec();

  return notes;
};

let findPersonalNoteIds = async function (
  userId,
  query,
  searchInclude,
  options = {}
) {
  const search = await buildNotesSearch(userId, query, searchInclude, options);
  if (!search) {
    return [];
  }

  const notes = await Note.find(search.filter, { _id: 1 }).lean().exec();

  return notes.map((note) => String(note._id));
};

// Returns null when `in:` scopes leave nothing to search.
let buildNotesSearch = async function (userId, query, searchInclude, options) {
  //split in text and tags
  const [searchTerms, searchTags] = searchUtils.parseQueryString(query);
  const { fulltextSearchTerms, specialSearchTerms } =
    searchUtils.extractFulltextAndSpecialSearchTerms(searchTerms);

  let filter = {};
  if (options.isPublic) {
    filter['public'] = true;
  } else {
    filter['userId'] = userId;
  }
  filter = searchUtils.setTagsToFilter(searchTags, filter);
  filter = searchUtils.setFulltextSearchTermsFilter(
    fulltextSearchTerms,
    filter,
    searchInclude
  );

  const scopes = specialSearchTerms.scopes || [];
  if (scopes.includes(SearchScope.READ_LATER)) {
    // The read-later list holds bookmarks only.
    return null;
  }
  if (scopes.length > 0) {
    const scopedIds =
      options.scopedIds ||
      (await SearchScopeHelper.getScopedIds(userId, scopes));
    if (scopedIds.length === 0) {
      return null;
    }
    filter._id = { $in: scopedIds };
  }

  return { filter, fulltextSearchTerms };
};

module.exports = {
  findPersonalNotes: findPersonalNotes,
  findPersonalNoteIds: findPersonalNoteIds,
};
