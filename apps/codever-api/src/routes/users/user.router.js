const express = require('express');
const usersRouter = express.Router();

const personalBookmarksRouter = require('./bookmarks/personal-bookmarks.router');
const personalNotesRouter = require('./notes/personal-notes.router');
const personalCollectionsRouter = require('./collections/personal-collections.router');
const shareLinksRouter = require('./share-links.router');
const linkChecksRouter = require('./link-checks/link-checks.router');
const reports = require('../../common/moderation/report.service');
const notices = require('../../common/moderation/notice.service');

const Keycloak = require('keycloak-connect');

const browserBookmarksImportService = require('./browser-bookmarks-import.service');

const UserDataService = require('./user-data.service');
const UserNotificationsService = require('./user-notifications.service');
const PersonalSearchService = require('./personal-search.service');
const AiAssistantService = require('../ai/assistant.service');
const FeatureToggleService = require('../../common/feature-toggle.service');
const userIdTokenValidator = require('./userid.validator');
const TermsAcceptanceService = require('./terms-acceptance.service');
const createTermsAcceptanceGuard = require('./terms-acceptance.guard');
const PaginationQueryParamsHelper = require('../../common/pagination-query-params-helper');
const FileTypeValidationHelper = require('./file-type-validation.helper');

const common = require('../../common/config');
const config = common.config();

const HttpStatus = require('http-status-codes/index');

//add keycloak middleware
const keycloak = new Keycloak({ scope: 'openid' }, config.keycloak);
usersRouter.use(keycloak.middleware());

const { S3Client } = require('@aws-sdk/client-s3');
const awsCredentials =
  process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
    ? {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      }
    : undefined;
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: awsCredentials,
});
const multer = require('multer');
const multerS3 = require('multer-s3');
const path = require('path');

const upload = multer({
  limits: {
    fileSize: 1048576, // 1MB
  },
  fileFilter: FileTypeValidationHelper.imageFilter,
  storage: multerS3({
    s3: s3,
    bucket: 'bookmarks.dev',
    acl: 'public-read',
    cacheControl: 'max-age=31536000',
    contentType: multerS3.AUTO_CONTENT_TYPE,
    metadata: function (req, file, cb) {
      cb(null, { fieldName: file.fieldname });
    },
    key: function (req, file, cb) {
      const key = `user-profile-images/${process.env.NODE_ENV}/${
        req.params.userId
      }_${Date.now().toString()}${path.extname(file.originalname)}`;
      cb(null, key);
    },
  }),
});

const uploadBookmarks = multer({
  fileFilter: FileTypeValidationHelper.htmlFileFilter,
  storage: multer.memoryStorage(),
});

// refuse personal writes until the current Terms of Service are accepted
usersRouter.use('/:userId', createTermsAcceptanceGuard(keycloak));

usersRouter.use('/:userId/bookmarks', personalBookmarksRouter);
usersRouter.use('/:userId/notes', personalNotesRouter);
usersRouter.use('/:userId/collections', personalCollectionsRouter);
usersRouter.use('/:userId/share-links', shareLinksRouter);
usersRouter.use('/:userId/link-checks', linkChecksRouter);

usersRouter.post('/:userId/content-reports', keycloak.protect(), async (req, res) => {
  userIdTokenValidator.validateUserId(req);
  await reports.submit(req.kauth.grant.access_token.content.sub, req.body);
  res.sendStatus(HttpStatus.NO_CONTENT);
});

usersRouter.get('/:userId/moderation-notices/:type/:id', keycloak.protect(), async (req, res) => {
  userIdTokenValidator.validateUserId(req);
  const { userId, type, id } = req.params;
  const notice = await notices.notice(userId, type, id);
  if (!notice) return res.sendStatus(HttpStatus.NO_CONTENT);
  res.json(notice);
});

usersRouter.post('/:userId/moderation-notices/:type/:id/acknowledgment', keycloak.protect(), async (req, res) => {
  userIdTokenValidator.validateUserId(req);
  const { userId, type, id } = req.params;
  await notices.acknowledge(userId, type, id);
  res.sendStatus(HttpStatus.NO_CONTENT);
});

usersRouter.post('/:userId/moderation-notices/badges', keycloak.protect(), async (req, res) => {
  userIdTokenValidator.validateUserId(req);
  res.json(await notices.badges(req.params.userId, req.body));
});

/* GET the user's Terms of Service acceptance status */
usersRouter.get(
  '/:userId/terms-acceptance',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const status = await TermsAcceptanceService.getStatus(
      request.params.userId
    );

    return response.status(HttpStatus.OK).json(status);
  }
);

/* accept the current Terms of Service version */
usersRouter.post(
  '/:userId/terms-acceptance',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { created, status } = await TermsAcceptanceService.accept(
      request.params.userId,
      request.body.version
    );

    return response
      .status(created ? HttpStatus.CREATED : HttpStatus.OK)
      .json(status);
  }
);

usersRouter.get('/:userId', keycloak.protect(), async (request, response) => {
  userIdTokenValidator.validateUserId(request);
  const userData = await UserDataService.getUserData(request.params.userId);

  return response.status(HttpStatus.OK).json(userData);
});

/* save profile picture */
usersRouter.post(
  '/:userId/profile-picture',
  keycloak.protect(),
  upload.single('image' /* name attribute of <file> element in your form */),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);

    return response.status(HttpStatus.OK).send({
      url: request.file.location,
    });
  }
);

/* upload bookmarks */
usersRouter.post(
  '/:userId/bookmarks/upload',
  keycloak.protect(),
  uploadBookmarks.single(
    'bookmarks' /* name attribute of <file> element in your form */
  ),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);

    const userDisplayName = request.body.userDisplayName;
    const importResponse =
      await browserBookmarksImportService.importBrowserBookmarks(
        request.params.userId,
        request.file.buffer,
        userDisplayName
      );

    return response.status(HttpStatus.OK).send(importResponse);
  }
);

/* GET list of bookmarks to be read later for the user */
usersRouter.get(
  '/:userId/read-later',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    const bookmarks = await UserDataService.getReadLater(
      request.params.userId,
      page,
      limit
    );

    response.status(HttpStatus.OK).send(bookmarks);
  }
);

/* GET list of liked bookmarks by the user */
usersRouter.get(
  '/:userId/likes',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const likedBookmarks = await UserDataService.getLikedBookmarks(
      request.params.userId
    );

    response.send(likedBookmarks);
  }
);

/* GET list of bookmarks for the user's feed */
usersRouter.get(
  '/:userId/feed',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    const bookmarks = await UserDataService.getFeedBookmarks(
      request.params.userId,
      page,
      limit
    );

    response.send(bookmarks);
  }
);

/* GET list of used tag for the user */
usersRouter.get(
  '/:userId/used-tags',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const usedTagsForPublicBookmarks =
      await UserDataService.getUsedTagsForPublicBookmarks(
        request.params.userId
      );
    const usedTagsForPrivateBookmarks =
      await UserDataService.getUsedTagsForPrivateBookmarks(
        request.params.userId
      );

    const usedTags = {
      public: usedTagsForPublicBookmarks,
      private: usedTagsForPrivateBookmarks,
    };

    response.send(usedTags);
  }
);

/* GET list of user's pinned resources */
usersRouter.get(
  '/:userId/pinned',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    const pinnedResources = await UserDataService.getPinnedResources(
      request.params.userId,
      page,
      limit
    );

    response.send(pinnedResources);
  }
);

/*
/**
 * Deprecated - might get reactivated if community decides for it
 *
 * GET list of user's favorite bookmarks
 */
usersRouter.get(
  '/:userId/favorites',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    const favoriteBookmarks = await UserDataService.getFavoriteBookmarks(
      request.params.userId,
      page,
      limit
    );

    response.send(favoriteBookmarks);
  }
);

/* PATCH a user's private favorite state for an accessible bookmark or note */
usersRouter.patch(
  '/:userId/favorites',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const favoriteState = await UserDataService.updateUserFavorite(
      request.params.userId,
      request.body
    );

    return response.status(HttpStatus.OK).send(favoriteState);
  }
);

/* GET list of user's last visited bookmarks */
usersRouter.get(
  '/:userId/history',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    let bookmarksFromHistory;
    if (page) {
      bookmarksFromHistory = await UserDataService.getBookmarksFromHistory(
        request.params.userId,
        page,
        limit
      );
    } else {
      bookmarksFromHistory = await UserDataService.getAllBookmarksFromHistory(
        request.params.userId,
        page,
        limit
      );
    }

    response.send(bookmarksFromHistory);
  }
);

/* GET search results from user's bookmarks and notes */
usersRouter.get(
  '/:userId/search-results',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    const searchText = request.query.q;
    const searchInclude = request.query.include || 'all';
    const domain = request.query.domain || 'personal';
    const personalSearchResults =
      await PersonalSearchService.getPersonalSearchResults(
        request.params.userId,
        searchText,
        page,
        limit,
        searchInclude,
        domain
      );

    response.send(personalSearchResults);
  }
);

/**
 * "Ask Codever" — in-app AI assistant chat over the user's own bookmarks/notes.
 * Level 1 RAG: retrieve with existing search, synthesize with one DeepSeek call.
 * Gated per-user by the `aiAssistant` feature toggle.
 */
usersRouter.post(
  '/:userId/assistant/chat',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { userId } = request.params;

    if (!FeatureToggleService.isAiAssistantEnabled(userId)) {
      return response.status(HttpStatus.FORBIDDEN).json({
        message: 'The AI assistant feature is not enabled for this user.',
      });
    }

    const { message, history } = request.body;
    if (!message || !String(message).trim()) {
      return response.status(HttpStatus.BAD_REQUEST).json({
        message: 'A non-empty "message" is required.',
      });
    }

    try {
      const result = await AiAssistantService.askAssistant(userId, {
        message,
        history,
      });
      return response.status(HttpStatus.OK).json(result);
    } catch (err) {
      if (err.isUnreachable) {
        return response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
          message: err.message,
          unreachable: true,
        });
      }
      if (err.isAuthError) {
        return response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
          message: err.message,
          authError: true,
        });
      }
      if (err.isRateLimit) {
        return response.status(HttpStatus.TOO_MANY_REQUESTS).json({
          message: err.message,
          rateLimit: true,
        });
      }
      console.error('AI assistant error:', err.message);
      return response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        message: err.message,
      });
    }
  }
);

/*
 * create user details
 * */
usersRouter.post('/:userId', keycloak.protect(), async (request, response) => {
  userIdTokenValidator.validateUserId(request);
  const newUserData = await UserDataService.createUserData(
    request.body,
    request.params.userId
  );

  return response.status(HttpStatus.CREATED).send(newUserData);
});

/* UPDATE user details
 * If users data is not present it will be created (upsert=true)
 *
 * */
usersRouter.put('/:userId', keycloak.protect(), async (request, response) => {
  userIdTokenValidator.validateUserId(request);
  const userData = request.body;
  const updatedUserData = await UserDataService.updateUserData(
    userData,
    request.params.userId
  );
  return response.status(HttpStatus.OK).send(updatedUserData);
});

/*
 * UPDATE user history
 */
usersRouter.patch(
  '/:userId/history',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    await UserDataService.updateUserDataHistory(
      request.body,
      request.params.userId
    );
    return response.status(HttpStatus.OK).send({ historyUpdated: true });
  }
);

/*
 * UPDATE user pinned
 */
usersRouter.patch(
  '/:userId/pinned',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const pinned = request.body.pinned;
    await UserDataService.updateUserDataPinned(
      pinned,
      request.params.userId
    );
    return response.status(HttpStatus.OK).send({ userDataPinnedUpdated: true });
  }
);

/*
 * UPDATE user data read later
 */
usersRouter.patch(
  '/:userId/read-later',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const readLaterBookmarkIds = request.body.readLaterBookmarkIds;
    await UserDataService.updateUserDataReadLater(
      readLaterBookmarkIds,
      request.params.userId
    );
    return response
      .status(HttpStatus.OK)
      .send({ userDataReadLaterUpdated: true });
  }
);

/*
 * UPDATE user history, readLater and pinned
 */
usersRouter.patch(
  '/:userId/history-readlater-pinned',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    await UserDataService.updateUserDataHistoryReadLaterPinned(
      request.body,
      request.params.userId
    );
    return response.status(HttpStatus.OK).send({ historyUpdated: true });
  }
);

/*
 * Update toggle to display in landing page
 */
usersRouter.patch(
  '/:userId/feed-toggle',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    await UserDataService.updateUserDataFeedToggle(
      request.body.showAllPublicInFeed,
      request.params.userId
    );

    return response.status(HttpStatus.OK).send({ dataFeedToggleUpdated: true });
  }
);

/*
 * Update the order of the landing page tabs
 */
usersRouter.patch(
  '/:userId/home-tabs',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const homeTabs = await UserDataService.updateHomeTabs(
      request.body.homeTabs,
      request.params.userId
    );

    return response.status(HttpStatus.OK).send({ homeTabs });
  }
);

/*
 * Update local storage setup
 */
usersRouter.patch(
  '/:userId/local-storage',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    await UserDataService.updateLocalStorageOption(
      request.body.enableLocalStorage,
      request.params.userId
    );

    return response
      .status(HttpStatus.OK)
      .send({ localStorageOptionUpdated: true });
  }
);

/*
 * Update welcomeAck flag
 */
usersRouter.patch(
  '/:userId/welcome-acknowledge',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    await UserDataService.updateUserDataWelcomeAck(request.params.userId);

    return response.status(HttpStatus.OK).send({ welcomeAck: true });
  }
);

/* GET the published notifications the user has not dismissed */
usersRouter.get(
  '/:userId/notifications',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const items = await UserNotificationsService.getNotifications(
      request.params.userId
    );

    response.set('Cache-Control', 'no-store');
    return response.status(HttpStatus.OK).json({ items });
  }
);

/*
 * Acknowledge (dismiss) a notification; the key is its id
 */
usersRouter.patch(
  '/:userId/acknowledge-notification/:notificationKey',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    await UserDataService.acknowledgeNotification(
      request.params.userId,
      request.params.notificationKey
    );

    return response
      .status(HttpStatus.OK)
      .send({ acknowledgedNotification: request.params.notificationKey });
  }
);

/*
 * DELETE user
 */
usersRouter.delete(
  '/:userId',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    await UserDataService.deleteUserData(request.params.userId);

    return response.status(HttpStatus.NO_CONTENT).send();
  }
);

/*
 * rate bookmark
 */
usersRouter.patch(
  '/:userId/bookmarks/likes/:bookmarkId',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const bookmark = await UserDataService.rateBookmark(
      request.body,
      request.params.userId,
      request.params.bookmarkId
    );

    return response.status(HttpStatus.OK).send(bookmark);
  }
);

usersRouter.patch(
  '/:userId/following/users/:followedUserId',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { userId, followedUserId } = request.params;
    const updatedUserData = await UserDataService.followUser(
      userId,
      followedUserId
    );

    return response.status(HttpStatus.OK).send(updatedUserData);
  }
);

usersRouter.patch(
  '/:userId/unfollowing/users/:followedUserId',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const { userId, followedUserId } = request.params;
    const updatedUserData = await UserDataService.unfollowUser(
      userId,
      followedUserId
    );

    return response.status(HttpStatus.OK).send(updatedUserData);
  }
);

usersRouter.get(
  '/:userId/following/users',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const followedUsersData = await UserDataService.getFollowedUsersData(
      request.params.userId
    );

    return response.status(HttpStatus.OK).send(followedUsersData);
  }
);

usersRouter.get(
  '/:userId/followers',
  keycloak.protect(),
  async (request, response) => {
    userIdTokenValidator.validateUserId(request);
    const followers = await UserDataService.getFollowers(request.params.userId);

    return response.status(HttpStatus.OK).send(followers);
  }
);

module.exports = usersRouter;
