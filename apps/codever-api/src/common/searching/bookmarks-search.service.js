const Bookmark = require('../../model/bookmark');
const searchUtils = require('./utils/search.utils');
const SearchScopeHelper = require('./search-scope.helper');
const { OrderBy } = require('./constant/orderby.constant');
const { DocType } = require('../constants');

let findPublicBookmarks = async function (
  query,
  page,
  limit,
  searchInclude,
  sort
) {
  return findBookmarks(true, null, query, page, limit, searchInclude, sort);
};

/**
 * `options.scopedIds` lets callers that already resolved the `in:` scope ids
 * pass them in, so the user's lists are not loaded again.
 * `options.isPublic` searches public entries of everyone instead of the
 * user's own entries; `in:` scopes still use the user's lists.
 */
let findPersonalBookmarks = async function (
  userId,
  query,
  page,
  limit,
  searchInclude,
  options = {}
) {
  return findBookmarks(
    Boolean(options.isPublic),
    userId,
    query,
    page,
    limit,
    searchInclude,
    undefined,
    options
  );
};

let findPersonalBookmarkIds = async function (
  userId,
  query,
  searchInclude,
  options = {}
) {
  const search = await buildBookmarksSearch(
    Boolean(options.isPublic),
    userId,
    query,
    searchInclude,
    undefined,
    options
  );
  if (!search) {
    return [];
  }

  const bookmarks = await Bookmark.find(search.filter, { _id: 1 })
    .lean()
    .exec();

  return bookmarks.map((bookmark) => String(bookmark._id));
};

// Returns null when `in:` scopes leave nothing to search.
let buildBookmarksSearch = async function (
  isPublic,
  userId,
  query,
  searchInclude,
  sort = 'textScore',
  options = {}
) {
  const { filter, sortBy, scopes } = searchUtils.generateSearchFilterAndSortBy(
    DocType.BOOKMARK,
    isPublic,
    userId,
    query,
    searchInclude,
    sort
  );
  if (scopes.length === 0) {
    return { filter, sortBy };
  }

  const scopedIds =
    options.scopedIds || (await SearchScopeHelper.getScopedIds(userId, scopes));
  if (scopedIds.length === 0) {
    return null;
  }

  return { filter: { ...filter, _id: { $in: scopedIds } }, sortBy };
};

let findBookmarks = async function (
  isPublic,
  userId,
  query,
  page,
  limit,
  searchInclude,
  sort = 'textScore',
  options = {}
) {
  const search = await buildBookmarksSearch(
    isPublic,
    userId,
    query,
    searchInclude,
    sort,
    options
  );
  if (!search) {
    return [];
  }
  const { filter, sortBy } = search;
  // MongoDB only provides textScore metadata when the filter contains $text.
  // Tag-only searches must not request that metadata or MongoDB returns a 503.
  const projection = filter.$text
    ? { score: { $meta: OrderBy.TEXT_SCORE } }
    : {};

  const bookmarks = await Bookmark.find(filter, projection)
    .sort(sortBy)
    .skip((page - 1) * limit)
    .limit(limit)
    .lean()
    .exec();

  return bookmarks;
};

module.exports = {
  findPublicBookmarks: findPublicBookmarks,
  findPersonalBookmarks: findPersonalBookmarks,
  findPersonalBookmarkIds: findPersonalBookmarkIds,
};
