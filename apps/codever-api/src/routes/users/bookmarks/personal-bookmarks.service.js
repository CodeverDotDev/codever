const Bookmark = require('../../../model/bookmark');
const moderation = require('../../../common/moderation/lifecycle.service');
const User = require('../../../model/user');

const NotFoundError = require('../../../error/not-found.error');
const EntryNotPublicError = require('../../../error/entry-not-public.error');
const { saveCopyableFieldsOrder } = require('../../../common/copyable-fields-order.service');

const BookmarkInputValidator = require('../../../common/validation/bookmark-input.validator');
const {
  removeBookmarkFavoriteReferences,
} = require('../../../common/user-favorite-cleanup.service');
const { Types } = require('mongoose');
const {
  validateNoShareLinkFields,
} = require('../../../common/validation/share-link-input.validator');
const ShareLinkService = require('../share-link.service');
const {
  cleanupDeletedBookmarks,
} = require('../../../common/resource-cleanup.service');
const {
  deleteLinkCheckResults,
  forgetChangedLink,
} = require('../../../common/link-check/link-check-cleanup.service');

/**
 * CREATE bookmark for user
 */
let createBookmark = async function (userId, bookmark) {
  validateNoShareLinkFields(bookmark);
  BookmarkInputValidator.validateBookmarkInput(userId, bookmark);
  // Remove the _id field to ensure Mongoose generates a new _id (might happen when cloning)
  bookmark._id = new Types.ObjectId();

  await BookmarkInputValidator.verifyPublicBookmarkExistenceOnCreation(
    bookmark
  );

  let newBookmark = await bookmark.save();

  return newBookmark;
};

/* GET suggested tags used for user */
let getSuggestedTagsForUser = async (userId) => {
  const tags = await Bookmark.distinct('tags', {
    $or: [{ userId: userId }, { public: true }],
  }); // sort does not work with distinct in mongoose - https://mongoosejs.com/docs/api.html#query_Query-sort

  return tags;
};

/* GET tags used by user */
let getUserTagsAggregated = async (userId) => {
  const aggregatedTags = await Bookmark.aggregate([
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

/* GET bookmark of user by bookmarkId */
let getBookmarkById = async (userId, bookmarkId) => {
  const bookmark = await Bookmark.findOne({
    _id: bookmarkId,
    userId: userId,
  });

  if (!bookmark) {
    throw new NotFoundError(
      `Bookmark NOT_FOUND the userId: ${userId} AND id: ${bookmarkId}`
    );
  } else {
    return bookmark;
  }
};

/* GET bookmark of user by location*/
let getPersonalBookmarkByLocation = async (userId, location) => {
  const bookmark = await Bookmark.findOne({
    userId: userId,
    location: location,
  })
    .lean()
    .exec();

  if (!bookmark) {
    return [];
  } else {
    return [bookmark];
  }
};

/* GET last accessed bookmarks of the - currently there is a limit set to 100 */
let getLastAccessedBookmarks = async (userId) => {
  const bookmarks = await Bookmark.find({ userId: userId })
    .sort({ lastAccessedAt: -1 })
    .limit(100);

  return bookmarks;
};

/* GET all the bookmarks of the user*/
let getAllMyBookmarks = async (userId) => {
  const bookmarks = await Bookmark.find({ userId: userId })
    .select('-descriptionHtml')
    .sort({ createdAt: -1 });

  return bookmarks;
};

/* GET last created bookmarks of the user with pagination */
let getLastCreatedBookmarks = async (userId, page, limit) => {
  const bookmarks = await Bookmark.find({ userId: userId })
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  return bookmarks;
};

/* GET most liked bookmarks of the user with pagination */
let getMostLikedBookmarks = async (userId, page, limit) => {
  const bookmarks = await Bookmark.find({ userId: userId })
    .sort({ likeCount: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  return bookmarks;
};

/* GET most used bookmarks of the user with pagination */
let getMostUsedBookmarks = async (userId, page, limit) => {
  const bookmarks = await Bookmark.find({
    userId: userId,
    ownerVisitCount: { $exists: true },
  })
    .select('+ownerVisitCount')
    .sort({ ownerVisitCount: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  return bookmarks;
};

/**
 * full UPDATE via PUT - that is the whole document is required and will be updated
 * the descriptionHtml parameter is only set in backend, if only does not come front-end (might be an API call)
 *
 * With `ifPublic`, the update applies only while the stored bookmark is public.
 * Editors use it so a page loaded earlier can't republish a bookmark that a
 * moderator, or the owner elsewhere, has made private since.
 */
let updateBookmark = async (userId, bookmarkId, bookmark, { ifPublic = false } = {}) => {
  validateNoShareLinkFields(bookmark);
  BookmarkInputValidator.validateBookmarkInput(userId, bookmark);

  await BookmarkInputValidator.verifyPublicBookmarkExistenceOnUpdate(
    bookmark,
    userId
  );

  const updatedBookmark = await Bookmark.findOneAndUpdate(
    {
      _id: bookmarkId,
      userId: userId,
      ...(ifPublic && { public: true }),
    },
    bookmark,
    { returnDocument: 'after', runValidators: true }
  );

  const bookmarkNotFound = !updatedBookmark;
  if (bookmarkNotFound) {
    if (ifPublic && (await Bookmark.exists({ _id: bookmarkId, userId }))) {
      throw new EntryNotPublicError();
    }
    throw new NotFoundError(
      'Bookmark NOT_FOUND with id: ' +
        bookmarkId +
        ' AND location: ' +
        bookmark.location
    );
  } else {
    await moderation.visibilityChanged('bookmark', updatedBookmark);
    return forgetChangedLink(updatedBookmark);
  }
};

let increaseOwnerVisitCount = async (userId, bookmarkId) => {
  await Bookmark.findOneAndUpdate(
    {
      _id: bookmarkId,
      userId: userId,
    },
    {
      $inc: { ownerVisitCount: 1 },
    }
  );
};

/*
 * DELETE bookmark for user
 */
let deleteBookmarkById = async (userId, bookmarkId) => {
  const response = await Bookmark.deleteOne({
    _id: bookmarkId,
    userId: userId,
  });

  if (response.deletedCount !== 1) {
    throw new NotFoundError('Bookmark NOT_FOUND with id: ' + bookmarkId);
  } else {
    await moderation.removed('bookmark', [bookmarkId]);
    await cleanupDeletedBookmarks([bookmarkId], userId);

    return true;
  }
};

/*
 * DELETE bookmark for user by "location"
 */
let deleteBookmarkByLocation = async (userId, location) => {
  const bookmark = await Bookmark.findOneAndDelete({
    location: location,
    userId: userId,
  });

  if (!bookmark) {
    throw new NotFoundError(
      `Bookmark NOT_FOUND the userId: ${userId} AND location: ${location}`
    );
  }

  await moderation.removed('bookmark', [bookmark._id]);
  await ShareLinkService.revokeResourceLinks(userId, 'bookmark', [
    bookmark._id,
  ]);
  await removeBookmarkFavoriteReferences([bookmark._id]);
  await deleteLinkCheckResults([bookmark._id]);
  return true;
};

/*
 * DELETE private bookmarks for user by "tag"
 */
let deletePrivateBookmarksByTag = async (userId, tag) => {
  const bookmarksToBeDeleted = await Bookmark.find({
    userId: userId,
    public: false,
    tags: tag,
  });

  const bookmarksToBeDeleteIds = bookmarksToBeDeleted.map((bookmark) =>
    bookmark._id.toString()
  );

  const deletedResponse = await Bookmark.deleteMany({
    userId: userId,
    public: false,
    tags: tag,
  });

  await moderation.removed('bookmark', bookmarksToBeDeleteIds);
  await ShareLinkService.revokeResourceLinks(
    userId,
    'bookmark',
    bookmarksToBeDeleted.map((bookmark) => bookmark._id)
  );
  await removeBookmarkFavoriteReferences(bookmarksToBeDeleteIds);
  await deleteLinkCheckResults(bookmarksToBeDeleteIds);
  await User.updateOne(
    { userId: userId },
    {
      $pull: {
        history: { $in: bookmarksToBeDeleteIds },
        pinned: { $in: bookmarksToBeDeleteIds },
        readLater: { $in: bookmarksToBeDeleteIds },
      },
    }
  );

  return deletedResponse.deletedCount;
};

/*
 * Update displayName in all bookmarks of user
 */
let updateDisplayNameInBookmarks = async (userId, displayName) => {
  await Bookmark.updateMany(
    { userId: userId },
    { $set: { userDisplayName: displayName } }
  );

  return true;
};

/**
 * Saves a new order of the bookmark's copyable fields; nothing else changes.
 */
let updateCopyableFieldsOrder = async (userId, bookmarkId, copyableFields) =>
  saveCopyableFieldsOrder(Bookmark, 'Bookmark', userId, bookmarkId, copyableFields);

module.exports = {
  updateCopyableFieldsOrder,
  createBookmark: createBookmark,
  getSuggestedTagsForUser: getSuggestedTagsForUser,
  getBookmarkById: getBookmarkById,
  getPersonalBookmarkByLocation: getPersonalBookmarkByLocation,
  getLastAccessedBookmarks: getLastAccessedBookmarks,
  getAllMyBookmarks: getAllMyBookmarks,
  getLastCreatedBookmarks: getLastCreatedBookmarks,
  getMostUsedBookmarks: getMostUsedBookmarks,
  getMostLikedBookmarks: getMostLikedBookmarks,
  updateBookmark: updateBookmark,
  increaseOwnerVisitCount: increaseOwnerVisitCount,
  deleteBookmarkById: deleteBookmarkById,
  deleteBookmarkByLocation: deleteBookmarkByLocation,
  deletePrivateBookmarksByTag: deletePrivateBookmarksByTag,
  getUserTagsAggregated: getUserTagsAggregated,
  updateDisplayNameInBookmarks: updateDisplayNameInBookmarks,
};
