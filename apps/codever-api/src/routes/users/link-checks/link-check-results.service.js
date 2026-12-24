const mongoose = require('mongoose');

const Bookmark = require('../../../model/bookmark');
const LinkCheckResult = require('../../../model/link-check-result');
const LinkCheckConflictError = require('../../../error/link-check-conflict.error');
const NotFoundError = require('../../../error/not-found.error');
const ValidationError = require('../../../error/validation.error');
const { parseUrl } = require('../../../common/link-check/link-rules');
const { updateLink } = require('../../../common/link-check/link-update.service');
const {
  listWithBookmarks,
  validateOneOf,
  validateResultFilter,
} = require('../../../common/link-check/link-check-listing');
const LinkExclusions = require('../../../common/link-check/link-exclusions.service');

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

const FAILED = ['dead', 'suspect'];
const hasNo = (field) => ({ [field]: { $exists: false } });
const has = (field) => ({ [field]: { $exists: true } });

/**
 * What needs attention first; a result is in at most one group. Links that
 * work and dismissed suggestions are in none, they would only be noise.
 */
const GROUPS = {
  dead: { result: 'dead' },
  suspect: { result: 'suspect' },
  suggestions: has('newLocation'),
  updated: {
    ...has('previousLocation'),
    ...hasNo('newLocation'),
    result: { $nin: FAILED },
  },
  unclear: {
    ...hasNo('previousLocation'),
    ...hasNo('newLocation'),
    result: { $in: ['cant-tell', 'internal'] },
  },
};

const CLASH_MESSAGES = {
  own: 'You already have a bookmark with this link',
  public: 'Another public bookmark already has this link',
};

/** The user's own public bookmark; everything else is "not found". */
const getOwnPublicBookmark = async (userId, bookmarkId) => {
  const bookmark = OBJECT_ID_PATTERN.test(bookmarkId)
    ? await Bookmark.findOne({
        _id: new mongoose.Types.ObjectId(bookmarkId),
        userId,
        public: true,
      }).lean()
    : null;
  if (!bookmark) {
    throw new NotFoundError(`Public bookmark NOT_FOUND with id: ${bookmarkId}`);
  }
  return bookmark;
};

const getResults = async (userId, { result, group, page, limit }) => {
  validateResultFilter(result);
  validateOneOf('group', group, Object.keys(GROUPS));

  // Site exclusions clear findings, but an undo-only row must stay hidden
  // until all applicable site exclusions have been removed.
  const sites = await LinkExclusions.getExcludedSites(userId);
  const hidden = sites.length
    ? (await LinkCheckResult.find({ userId, ...has('previousLocation') })
        .select('location')
        .lean())
        .filter(({ location }) => LinkExclusions.isOnSite(location, sites))
        .map(({ _id }) => _id)
    : [];
  return listWithBookmarks({
    match: {
      $and: [
        { userId, ...(hidden.length && { _id: { $nin: hidden } }) },
        // nothing to show for links that were not checked since a change
        { $or: [has('result'), has('previousLocation')] },
        result ? { result } : {},
        group ? GROUPS[group] : {},
      ],
    },
    locationField: 'location',
    projection: {
      bookmarkId: 1,
      name: '$bookmark.name',
      location: 1,
      result: 1,
      reason: 1,
      newLocation: 1,
      clash: 1,
      previousLocation: 1,
      checkedAt: 1,
    },
    page,
    limit,
  });
};

const parseLocation = (value) => {
  const location = typeof value === 'string' ? value.trim() : '';
  const url = parseUrl(location);
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    throw new ValidationError('Invalid link', [
      'location must be a link that starts with http:// or https://',
    ]);
  }
  return location;
};

/**
 * Changes the link and starts a new result for it: the link counts as not
 * checked until the next check.
 */
const changeLink = async (bookmark, location, stored, editedByOwner) => {
  const { clash, changed } = await updateLink(bookmark, location, {
    editedByOwner,
  });
  if (clash) {
    throw new LinkCheckConflictError(CLASH_MESSAGES[clash]);
  }
  if (changed) {
    throw new LinkCheckConflictError('The bookmark was changed meanwhile');
  }
  await LinkCheckResult.replaceOne(
    { bookmarkId: bookmark._id },
    {
      bookmarkId: bookmark._id,
      userId: bookmark.userId,
      location,
      ...stored,
    },
    { upsert: true }
  );
  return Bookmark.findById(bookmark._id);
};

/** Replaces the link, with a suggested one or any other. */
const replaceLink = async (userId, bookmarkId, value) => {
  const location = parseLocation(value);
  const bookmark = await getOwnPublicBookmark(userId, bookmarkId);
  if (location === bookmark.location) {
    return Bookmark.findById(bookmark._id);
  }
  const result = await LinkCheckResult.findOne({
    bookmarkId: bookmark._id,
  }).lean();
  return changeLink(
    bookmark,
    location,
    {
      previousLocation: bookmark.location,
      rejectedLocations: result?.rejectedLocations,
    },
    true
  );
};

/** Dismisses the suggested link; doing it again changes nothing. */
const dismissSuggestion = async (userId, bookmarkId) => {
  const bookmark = await getOwnPublicBookmark(userId, bookmarkId);
  const result = await LinkCheckResult.findOne({
    bookmarkId: bookmark._id,
    ...has('newLocation'),
  }).lean();
  if (result) {
    await LinkCheckResult.updateOne(
      { _id: result._id, newLocation: result.newLocation },
      {
        $addToSet: { rejectedLocations: result.newLocation },
        $unset: { newLocation: 1, clash: 1 },
      }
    );
  }
};

/** Brings back the link from before the last replacement or update. */
const undoLinkChange = async (userId, bookmarkId) => {
  const bookmark = await getOwnPublicBookmark(userId, bookmarkId);
  const result = await LinkCheckResult.findOne({
    bookmarkId: bookmark._id,
    location: bookmark.location,
    ...has('previousLocation'),
  }).lean();
  if (!result || (await LinkExclusions.isExcluded(bookmark, result))) {
    throw new LinkCheckConflictError(
      'There is nothing to undo, or the link was changed since'
    );
  }
  return changeLink(
    bookmark,
    result.previousLocation,
    {
      rejectedLocations: [
        ...new Set([...(result.rejectedLocations || []), bookmark.location]),
      ],
    },
    false
  );
};

const excludeBookmark = async (userId, bookmarkId) =>
  LinkExclusions.excludeBookmark(await getOwnPublicBookmark(userId, bookmarkId));

const includeBookmark = async (userId, bookmarkId) =>
  LinkExclusions.includeBookmark(await getOwnPublicBookmark(userId, bookmarkId));

/** Everything the user excluded, to be able to reverse it. */
const getExclusions = async (userId) => {
  const results = await LinkCheckResult.find({ userId, excluded: true })
    .select('bookmarkId')
    .lean();
  const bookmarks = await Bookmark.find({
    _id: { $in: results.map(({ bookmarkId }) => bookmarkId) },
    userId,
    public: true,
  })
    .select('name location')
    .sort({ name: 1 })
    .lean();
  return {
    sites: (await LinkExclusions.getExcludedSites(userId)).sort(),
    bookmarks: bookmarks.map(({ _id, name, location }) => ({
      bookmarkId: _id,
      name,
      location,
    })),
  };
};

module.exports = {
  getResults,
  replaceLink,
  dismissSuggestion,
  undoLinkChange,
  excludeBookmark,
  includeBookmark,
  getExclusions,
};
