const personalBookmarksSearchService = require('../../common/searching/bookmarks-search.service');
const personalNotesSearchService = require('./notes/notes-search.service');
const searchUtils = require('../../common/searching/utils/search.utils');
const SearchScopeHelper = require('../../common/searching/search-scope.helper');
const Bookmark = require('../../model/bookmark');
const Note = require('../../model/note');

let getPersonalSearchResults = async function (
  userId,
  query,
  page,
  limit,
  searchInclude
) {
  const [searchTerms] = searchUtils.parseQueryString(query);
  const { specialSearchTerms, fulltextSearchTerms } =
    searchUtils.extractFulltextAndSpecialSearchTerms(searchTerms);
  const scopes = specialSearchTerms.scopes || [];

  let options = {};
  if (scopes.length > 0) {
    const scopedIds = await SearchScopeHelper.getScopedIds(userId, scopes);
    if (scopedIds.length === 0) {
      return [];
    }
    options = { scopedIds };

    if (fulltextSearchTerms.length === 0) {
      return getResultsInListOrder(
        userId,
        query,
        page,
        limit,
        searchInclude,
        scopedIds
      );
    }
  }

  const foundBookmarks =
    await personalBookmarksSearchService.findPersonalBookmarks(
      userId,
      query,
      page,
      limit,
      searchInclude,
      options
    );
  const foundNotes = await personalNotesSearchService.findPersonalNotes(
    userId,
    query,
    page,
    limit,
    searchInclude,
    options
  );

  return merge([foundBookmarks, foundNotes], scoreDescending);
};

/*
  Token-only scoped queries (no full-text terms) list the matching entries in
  the order of the user's list: match the ids, order them by list position,
  page, then load only the documents of the requested page.
 */
async function getResultsInListOrder(
  userId,
  query,
  page,
  limit,
  searchInclude,
  scopedIds
) {
  const options = { scopedIds };
  const bookmarkIds = new Set(
    await personalBookmarksSearchService.findPersonalBookmarkIds(
      userId,
      query,
      searchInclude,
      options
    )
  );
  const noteIds = new Set(
    await personalNotesSearchService.findPersonalNoteIds(
      userId,
      query,
      searchInclude,
      options
    )
  );

  const pageIds = scopedIds
    .filter((id) => bookmarkIds.has(id) || noteIds.has(id))
    .slice((page - 1) * limit, page * limit);
  if (pageIds.length === 0) {
    return [];
  }

  const pageBookmarkIds = pageIds.filter((id) => bookmarkIds.has(id));
  const pageNoteIds = pageIds.filter((id) => noteIds.has(id));
  const [bookmarks, notes] = await Promise.all([
    pageBookmarkIds.length > 0
      ? Bookmark.find({ _id: { $in: pageBookmarkIds }, userId: userId })
          .lean()
          .exec()
      : [],
    pageNoteIds.length > 0
      ? Note.find({ _id: { $in: pageNoteIds }, userId: userId }).lean().exec()
      : [],
  ]);

  const documentsById = new Map(
    [...bookmarks, ...notes].map((document) => [String(document._id), document])
  );

  return pageIds.map((id) => documentsById.get(id)).filter(Boolean);
}

function merge(arrays, sortFunc) {
  let result = [],
    next;

  // Add an 'index' property to each array to keep track of where we are in it.
  arrays.forEach((array) => (array.index = 0));

  // Find the next array to pull from.
  // Just sort the list of arrays by their current value and take the first one.
  function findNext() {
    return arrays
      .filter((array) => array.index < array.length)
      .sort((a, b) => sortFunc(a[a.index], b[b.index]))[0];
  }

  // This is the heart of the algorithm.
  // eslint-disable-next-line no-cond-assign
  while ((next = findNext())) result.push(next[next.index++]);

  return result;
}

function scoreDescending(a, b) {
  return b.score - a.score;
}

module.exports = {
  getPersonalSearchResults: getPersonalSearchResults,
};
