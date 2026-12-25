const constants = require('../../common/constants');
const { Types } = require('mongoose');

const User = require('../../model/user');
const Bookmark = require('../../model/bookmark');
const Note = require('../../model/note');
const Collection = require('../../model/collection');

const ValidationError = require('../../error/validation.error');
const NotFoundError = require('../../error/not-found.error');
const {
  deleteUserLinkCheckData,
} = require('../../common/link-check/link-check-cleanup.service');
const PublicBookmarksService = require('../public/public-bookmarks.service');

let createUserData = async function (userData, userId) {
  validateUserData(userData, userId);

  const newUserData = new User({
    userId: userId,
    profile: userData.profile,
    searches: userData.searches,
    recentSearches: userData.recentSearches,
    readLater: userData.readLater,
    likes: userData.likes,
    watchedTags: userData.watchedTags,
    ignoredTags: userData.ignoredTags,
    pinned: userData.pinned,
    favorites: userData.favorites,
    favoriteNotes: userData.favoriteNotes,
    history: userData.history,
  });

  const createdUserData = await newUserData.save();

  return createdUserData;
};

let updateUserData = async function (userData, userId) {
  validateUserData(userData, userId);

  delete userData._id; //once we proved it's present we delete it to avoid the following MOngoError by findOneAndUpdate
  // MongoError: After applying the update to the document {_id: ObjectId('5c513150e13cda73420a9602') , ...}, the (immutable) field '_id' was found to have been altered to _id: "5c513150e13cda73420a9602"
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userData.userId },
    userData,
    { upsert: true, returnDocument: 'after' } // options
  );

  return updatedUserData;
};

let updateUserFavorite = async function (userId, favoriteMutation) {
  const { resourceType, resourceId, favorite } = favoriteMutation || {};
  const isValidResourceType =
    resourceType === 'bookmark' || resourceType === 'note';
  const isValidResourceId =
    typeof resourceId === 'string' && Types.ObjectId.isValid(resourceId);
  const isValidFavorite = typeof favorite === 'boolean';

  if (!isValidResourceType || !isValidResourceId || !isValidFavorite) {
    throw new ValidationError('Invalid favorite mutation', [
      'resourceType must be bookmark or note',
      'resourceId must be a valid resource ID',
      'favorite must be a boolean',
    ]);
  }

  const Resource = resourceType === 'bookmark' ? Bookmark : Note;
  const resource = await Resource.findById(resourceId);
  if (!resource || (!resource.public && resource.userId !== userId)) {
    throw new NotFoundError('Resource NOT_FOUND');
  }

  const favoriteField =
    resourceType === 'bookmark' ? 'favorites' : 'favoriteNotes';
  const update = favorite
    ? { $addToSet: { [favoriteField]: resourceId } }
    : { $pull: { [favoriteField]: resourceId } };
  const updatedUserData = await User.findOneAndUpdate(
    { userId },
    update,
    { returnDocument: 'after' }
  );

  if (!updatedUserData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  }

  return {
    resourceType,
    resourceId: resource._id.toString(),
    favorite,
  };
};

let updateUserDataHistory = async function (history, userId) {
  history = trimMaxAllowedStoreLength(
    history,
    constants.MAX_NUMBER_STORED_BOOKMARKS_FOR_PERSONAL_STORE
  );
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $set: { history: history },
    }
  );

  return updatedUserData;
};

let updateUserDataFeedToggle = async function (showAllPublicInFeed, userId) {
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $set: { showAllPublicInFeed: showAllPublicInFeed },
    }
  );

  return updatedUserData;
};

let updateHomeTabs = async function (homeTabs, userId) {
  const isValidHomeTabs =
    Array.isArray(homeTabs) &&
    homeTabs.length === constants.ALLOWED_HOME_TABS.length &&
    new Set(homeTabs).size === constants.ALLOWED_HOME_TABS.length &&
    homeTabs.every((tab) => constants.ALLOWED_HOME_TABS.includes(tab));

  if (!isValidHomeTabs) {
    throw new ValidationError('Invalid home tabs order', [
      `homeTabs must contain each of: ${constants.ALLOWED_HOME_TABS.join(', ')}`,
    ]);
  }

  const updatedUserData = await User.findOneAndUpdate(
    { userId },
    { $set: { homeTabs } },
    { returnDocument: 'after' }
  );

  if (!updatedUserData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  }

  return updatedUserData.homeTabs;
};

let updateUserDataWelcomeAck = async function (userId) {
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $set: { welcomeAck: true },
    }
  );

  return updatedUserData;
};

let acknowledgeNotification = async function (userId, notificationKey) {
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $addToSet: { acknowledgedNotifications: notificationKey },
    },
    { returnDocument: 'after' }
  );

  return updatedUserData;
};

let updateLocalStorageOption = async function (enableLocalStorage, userId) {
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $set: { enableLocalStorage: enableLocalStorage },
    }
  );

  return updatedUserData;
};

//hold max number of bookmarks in history or pinned
let trimMaxAllowedStoreLength = function (storeItems, limit) {
  if (storeItems.length > limit) {
    return storeItems.slice(0, limit);
  }
  return storeItems;
};

const PINNED_ENTRY_TYPES = ['bookmark', 'note', 'collection'];

function validatePinnedEntries(pinned) {
  const hasInvalidEntry = (pinned || []).some(
    (entry) => !entry || !PINNED_ENTRY_TYPES.includes(entry.type)
  );

  if (hasInvalidEntry) {
    throw new ValidationError('Pinned entries are not valid', [
      'Each pinned entry must have a type of bookmark, note, or collection',
    ]);
  }
}

let updateUserDataPinned = async function (pinned, userId) {
  validatePinnedEntries(pinned);
  pinned = trimMaxAllowedStoreLength(
    pinned,
    constants.MAX_NUMBER_STORED_BOOKMARKS_FOR_PERSONAL_STORE
  );
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $set: { pinned: pinned },
    }
  );

  return updatedUserData;
};

let updateUserDataReadLater = async function (readLater, userId) {
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $set: { readLater: readLater },
    }
  );

  return updatedUserData;
};

let updateUserDataHistoryReadLaterPinned = async function (input, userId) {
  let { history, readLater, pinned } = input;

  history = trimMaxAllowedStoreLength(history, constants.MA);
  let updateInput = { history: history };

  if (Array.isArray(readLater) && readLater.length) {
    updateInput.readLater = readLater;
  }

  if (Array.isArray(pinned) && pinned.length) {
    validatePinnedEntries(pinned);
    pinned = trimMaxAllowedStoreLength(
      pinned,
      constants.MAX_NUMBER_STORED_BOOKMARKS_FOR_PERSONAL_STORE
    );
    updateInput.pinned = pinned;
  }

  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    {
      $set: updateInput,
    }
  );

  return updatedUserData;
};

function validateUserData(userData, userId) {
  let validationErrorMessages = [];

  const invalidUserIdInUserData =
    !userData.userId || userData.userId !== userId;
  if (invalidUserIdInUserData) {
    validationErrorMessages.push(
      'Missing or invalid userId in provided user data'
    );
  }

  if (!userSearchesAreValid(userData)) {
    validationErrorMessages.push(
      'Searches are not valid - search text is required'
    );
  }

  if (validationErrorMessages.length > 0) {
    throw new ValidationError(
      'Submitted user data is not valid',
      validationErrorMessages
    );
  }
}

function userSearchesAreValid(userData) {
  const searches = userData.searches;
  if (searches && searches.length > 0) {
    for (let i = 0; i < searches.length; i++) {
      if (!searches[i].text) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Returns user data
 *  - with only latest 50 recentSearches
 *  - the followers are added to response (default deactivated)
 */
let getUserData = async function (userId) {
  const userData = await User.findOne(
    {
      userId: userId,
    },
    { recentSearches: { $slice: 50 } }
  ).select('+followers');

  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    return userData;
  }
};

let deleteUserData = async function (userId) {
  const userData = await User.findOneAndDelete({
    userId: userId,
  });

  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    await deleteUserLinkCheckData(userId);
    return 'user deleted';
  }
};

let getReadLater = async function (userId, page, limit) {
  const userData = await User.findOne({
    userId: userId,
  });
  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    const readLaterRangeIds = userData.readLater.slice(
      (page - 1) * limit,
      (page - 1) * limit + limit
    );
    const bookmarks = await Bookmark.find({ _id: { $in: readLaterRangeIds } });

    return bookmarks;
  }
};

let getLikedBookmarks = async function (userId) {
  const userData = await User.findOne({
    userId: userId,
  });
  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    const bookmarks = await Bookmark.find({ _id: { $in: userData.likes } });

    return bookmarks;
  }
};

let getUsedTagsForPublicBookmarks = async function (userId) {
  const aggregatedTags = await Bookmark.aggregate([
    //first stage - filter
    {
      $match: {
        userId: userId,
        public: true,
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

  const usedTags = aggregatedTags.map((aggregatedTag) => {
    return {
      name: aggregatedTag._id.tag,
      count: aggregatedTag.count,
    };
  });

  return usedTags;
};

let getUsedTagsForPrivateBookmarks = async function (userId) {
  const aggregatedTags = await Bookmark.aggregate([
    //first stage - filter
    {
      $match: {
        userId: userId,
        public: false,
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

  const usedTags = aggregatedTags.map((aggregatedTag) => {
    return {
      name: aggregatedTag._id.tag,
      count: aggregatedTag.count,
    };
  });

  return usedTags;
};

let getPinnedResources = async function (userId, page, limit) {
  const userData = await User.findOne({
    userId: userId,
  });
  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    const pinnedRangeEntries = userData.pinned.slice(
      (page - 1) * limit,
      (page - 1) * limit + limit
    );

    const idsOfType = (type) =>
      pinnedRangeEntries
        .filter((entry) => entry.type === type)
        .map((entry) => entry.id);

    // Pinned entries are typed; resolve each type against its own collection.
    const [bookmarks, notes, collections] = await Promise.all([
      Bookmark.find({ _id: { $in: idsOfType('bookmark') } }),
      Note.find({ _id: { $in: idsOfType('note') } }),
      Collection.find({ _id: { $in: idsOfType('collection') } }),
    ]);

    // Index resolved resources by `type:id` so the user's pinned order can be
    // replayed and entries whose resource was deleted are dropped.
    const resourcesByKey = new Map();
    bookmarks.forEach((bookmark) => {
      resourcesByKey.set(`bookmark:${bookmark._id.toString()}`, bookmark);
    });
    notes.forEach((note) => {
      resourcesByKey.set(`note:${note._id.toString()}`, note);
    });
    collections.forEach((collection) => {
      // Pinned resources feed the sidebar and popup, which only need the
      // collection's name/id, so return a light object without its items.
      resourcesByKey.set(`collection:${collection._id.toString()}`, {
        _id: collection._id,
        type: 'collection',
        name: collection.name,
        color: collection.color,
        userId: collection.userId,
      });
    });

    return pinnedRangeEntries
      .map((entry) => resourcesByKey.get(`${entry.type}:${entry.id}`))
      .filter((resource) => resource !== undefined);
  }
};

/**
 * Deprecated - might get reactivated if community decides for it
 *
 */
let getFavoriteBookmarks = async function (userId, page, limit) {
  const userData = await User.findOne({
    userId: userId,
  });
  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    const favoritesRangeIds = userData.favorites.slice(
      (page - 1) * limit,
      (page - 1) * limit + limit
    );
    const bookmarks = await Bookmark.find({ _id: { $in: favoritesRangeIds } });
    //we need to order the bookmarks to correspond the one in the userData.favorites array
    const orderedBookmarksAsInFavorites = bookmarks.sort(function (a, b) {
      return (
        favoritesRangeIds.indexOf(a._id) - favoritesRangeIds.indexOf(b._id)
      );
    });

    return orderedBookmarksAsInFavorites;
  }
};

let getBookmarksFromHistory = async function (userId, page, limit) {
  const userData = await User.findOne({
    userId: userId,
  });
  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    const historyRangeIds = userData.history.slice(
      (page - 1) * limit,
      (page - 1) * limit + limit
    );
    // History entries can be either bookmarks or notes; look both collections up
    const [bookmarks, notes] = await Promise.all([
      Bookmark.find({ _id: { $in: historyRangeIds } }),
      Note.find({ _id: { $in: historyRangeIds } }),
    ]);
    const historyResources = [...bookmarks, ...notes];

    //we need to order the resources to correspond the one in the userData.history array
    const orderedResourcesAsInHistory = historyResources.sort(function (a, b) {
      return (
        historyRangeIds.indexOf(a._id.toString()) -
        historyRangeIds.indexOf(b._id.toString())
      );
    });

    return orderedResourcesAsInHistory;
  }
};

let getAllBookmarksFromHistory = async function (userId) {
  const userData = await User.findOne({
    userId: userId,
  });
  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    // History entries can be either bookmarks or notes; look both collections up
    const [bookmarks, notes] = await Promise.all([
      Bookmark.find({ _id: { $in: userData.history } }),
      Note.find({ _id: { $in: userData.history } }),
    ]);
    const historyResources = [...bookmarks, ...notes];

    //we need to order the resources to correspond the one in the userData.history array
    const allResourcesOrderedFromHistory = historyResources.sort(function (
      a,
      b
    ) {
      return (
        userData.history.indexOf(a._id.toString()) -
        userData.history.indexOf(b._id.toString())
      );
    });

    return allResourcesOrderedFromHistory;
  }
};

let rateBookmark = async function (receivedUserData, userId, bookmarkId) {
  validateInputForBookmarkRating(receivedUserData, userId);

  const userData = await User.findOne({
    userId: userId,
  });

  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    if (receivedUserData.action === 'LIKE') {
      return await likeBookmark(userData, userId, bookmarkId);
    } else if (receivedUserData.action === 'UNLIKE') {
      return await unlikeBookmark(userData, userId, bookmarkId);
    }
  }
};

let validateInputForBookmarkRating = function (userData, userId) {
  let validationErrorMessages = [];
  if (userId !== userData.ratingUserId) {
    validationErrorMessages.push(
      'The ratingUserId in the request.body must be the same as the userId request parameter'
    );
  }
  if (!userData.action) {
    validationErrorMessages.push('Missing required attributes - action');
  }
  if (!(userData.action === 'LIKE' || userData.action === 'UNLIKE')) {
    validationErrorMessages.push(
      'Invalid value - rating action should be LIKE or UNLIKE'
    );
  }
  if (validationErrorMessages.length > 0) {
    throw new ValidationError(
      'Rating bookmark input is not valid',
      validationErrorMessages
    );
  }
};

let likeBookmark = async function (userData, userId, bookmarkId) {
  if (userData.likes.includes(bookmarkId)) {
    throw new ValidationError('You already starred this bookmark', [
      'You already starred this bookmark',
    ]);
  } else {
    await User.updateOne({ userId: userId }, { $push: { likes: bookmarkId } });

    const bookmark = await Bookmark.findOneAndUpdate(
      { _id: bookmarkId },
      { $inc: { likeCount: 1 } }
    );

    const bookmarkNotFound = !bookmark;
    if (bookmarkNotFound) {
      throw new NotFoundError(
        'Bookmark with bookmark id ' + bookmarkId + ' not found'
      );
    } else {
      return bookmark;
    }
  }
};

let unlikeBookmark = async function (userData, userId, bookmarkId) {
  if (!userData.likes.includes(bookmarkId)) {
    throw new ValidationError('You did not like this bookmark', [
      'You did not like this bookmark',
    ]);
  } else {
    await User.updateOne({ userId: userId }, { $pull: { likes: bookmarkId } });

    const bookmark = await Bookmark.findOneAndUpdate(
      { _id: bookmarkId },
      { $inc: { likeCount: -1 } }
    );
    const bookmarkNotFound = !bookmark;
    if (bookmarkNotFound) {
      throw new NotFoundError(
        'Bookmark with bookmark id ' + bookmarkId + ' not found'
      );
    } else {
      return bookmark;
    }
  }
};

let followUser = async function (userId, followedUserId) {
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    { $push: { 'following.users': followedUserId } },
    { returnDocument: 'after' }
  );

  await User.findOneAndUpdate(
    { userId: followedUserId },
    { $push: { followers: userId } }
  );

  return updatedUserData;
};

let unfollowUser = async function (userId, followedUserId) {
  const updatedUserData = await User.findOneAndUpdate(
    { userId: userId },
    { $pull: { 'following.users': followedUserId } },
    { returnDocument: 'after' }
  );

  await User.findOneAndUpdate(
    { userId: followedUserId },
    { $pull: { followers: userId } }
  );

  return updatedUserData;
};

/**
 * Return the user data for users, the user identified by @param userId
 * is following
 */
let getFollowedUsersData = async function (userId) {
  const userData = await User.findOne({
    userId: userId,
  });

  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    let followedUsers = [];
    if (userData.following) {
      followedUsers = await User.find({
        userId: { $in: userData.following.users },
      }).select('userId profile');
    }

    return followedUsers;
  }
};
let getFollowers = async function (userId) {
  const userData = await User.findOne({
    userId: userId,
  }).select('+followers');

  if (!userData) {
    throw new NotFoundError(`User data NOT_FOUND for userId: ${userId}`);
  } else {
    const followers = await User.find({
      userId: { $in: userData.followers },
    }).select('userId profile');

    return followers;
  }
};

/**
 * Return a list of bookmarks to display in the user's feed with pagination.
 * At the top are displayed recent bookmarks tagged with user's watched tags.
 *
 * If the user navigates to further pages and all bookmarks for watched tags
 * have been exhausted then return the recent public bookmarks except ones tagged with tags
 * marked as ignored by the user.
 *
 * @param userId
 * @param page
 * @param limit
 * @returns {Promise<void>}
 */
let getFeedBookmarks = async function (userId, page, limit) {
  const userData = await User.findOne({
    userId: userId,
  });
  if (!userData) {
    // falls back to getting the public bookmarks - the case happens when the user register for the first time via Keycloak
    return PublicBookmarksService.getLatestPublicBookmarks(page, limit);
  } else {
    const filterFeedBookmarks = {
      public: true,
      $and: [
        {
          tags: {
            $elemMatch: { $in: userData.watchedTags },
          },
        },
        {
          tags: {
            $not: { $elemMatch: { $in: userData.ignoredTags } },
          },
        },
      ],
    };

    let bookmarks = await Bookmark.find(filterFeedBookmarks)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
      .exec();

    if (bookmarks.length < limit) {
      const count = await Bookmark.countDocuments(filterFeedBookmarks);

      const intervalRight = page * limit;
      const pageOtherPublicBookmarks =
        count === 0 ? page - 1 : Math.floor((intervalRight - count) / limit);
      const limitOtherPublicBookmarks =
        intervalRight - count < limit ? intervalRight - count : limit;

      const otherPublicBookmarks = await Bookmark.find({
        public: true,
        $and: [
          {
            tags: {
              $not: { $elemMatch: { $in: userData.watchedTags } },
            },
          },
          {
            tags: {
              $not: { $elemMatch: { $in: userData.ignoredTags } },
            },
          },
        ],
      })
        .sort({ createdAt: -1 })
        .skip(pageOtherPublicBookmarks * limit)
        .limit(limitOtherPublicBookmarks)
        .lean()
        .exec();

      bookmarks = bookmarks.concat(otherPublicBookmarks);
    }

    return bookmarks;
  }
};

module.exports = {
  updateUserData: updateUserData,
  updateUserFavorite: updateUserFavorite,
  updateUserDataHistory: updateUserDataHistory,
  updateUserDataPinned: updateUserDataPinned,
  updateUserDataReadLater: updateUserDataReadLater,
  updateUserDataHistoryReadLaterPinned: updateUserDataHistoryReadLaterPinned,
  updateUserDataFeedToggle: updateUserDataFeedToggle,
  updateHomeTabs: updateHomeTabs,
  updateLocalStorageOption: updateLocalStorageOption,
  updateUserDataWelcomeAck: updateUserDataWelcomeAck,
  acknowledgeNotification: acknowledgeNotification,
  createUserData: createUserData,
  getUserData: getUserData,
  deleteUserData: deleteUserData,
  getReadLater: getReadLater,
  getLikedBookmarks: getLikedBookmarks,
  getUsedTagsForPublicBookmarks: getUsedTagsForPublicBookmarks,
  getUsedTagsForPrivateBookmarks: getUsedTagsForPrivateBookmarks,
  getPinnedResources: getPinnedResources,
  getFavoriteBookmarks: getFavoriteBookmarks,
  getBookmarksFromHistory: getBookmarksFromHistory,
  getAllBookmarksFromHistory: getAllBookmarksFromHistory,
  rateBookmark: rateBookmark,
  followUser: followUser,
  unfollowUser: unfollowUser,
  getFollowedUsersData: getFollowedUsersData,
  getFollowers: getFollowers,
  getFeedBookmarks: getFeedBookmarks,
};
