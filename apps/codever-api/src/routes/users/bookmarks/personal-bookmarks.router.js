const express = require('express');
const personalBookmarksRouter = express.Router({ mergeParams: true });
const Keycloak = require('keycloak-connect');

const bookmarkRequestMapper = require('../../../common/mappers/bookmark-request.mapper');
const personalBookmarksSearchService = require('../../../common/searching/bookmarks-search.service');
const PersonalBookmarksService = require('./personal-bookmarks.service');
const CodeverJsonBookmarksImportService = require('./codever-json-bookmarks-import.service');
const UserIdValidator = require('../userid.validator');
const PaginationQueryParamsHelper = require('../../../common/pagination-query-params-helper');
const AiRefineBookmarkService = require('../../ai/ai-refine-bookmark.service');
const FeatureToggleService = require('../../../common/feature-toggle.service');

const ValidationError = require('../../../error/validation.error');

const common = require('../../../common/config');
const config = common.config();

const HttpStatus = require('http-status-codes/index');

const NodeCache = require('../../../cache-middleware');

//add keycloak middleware
const keycloak = new Keycloak({ scope: 'openid' }, config.keycloak);
personalBookmarksRouter.use(keycloak.middleware());

/**
 * CREATE bookmark for user
 */
personalBookmarksRouter.post(
  '/',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);
    const bookmark = bookmarkRequestMapper.toBookmark(request);
    let newBookmark = await PersonalBookmarksService.createBookmark(
      request.params.userId,
      bookmark
    );

    response
      .set(
        'Location',
        `${config.basicApiUrl}/personal/users/${request.params.userId}/bookmarks/${newBookmark.id}`
      )
      .status(HttpStatus.CREATED)
      .send({
        response: 'Bookmark created for userId ' + request.params.userId,
      });
  }
);

/**
 * AI-refine bookmark name, description, and tags via DeepSeek API.
 * Tries to scrape the URL first; falls back to refining existing fields.
 */
personalBookmarksRouter.post(
  '/ai-refine',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);
    if (!FeatureToggleService.isAiNoteRefineEnabled(request.params.userId)) {
      return response.status(HttpStatus.FORBIDDEN).json({
        message: 'The AI refine feature is not enabled for this user.',
      });
    }
    const { name, location, tags, description, customPrompt } = request.body;

    try {
      const result = await AiRefineBookmarkService.refineBookmark(
        request.params.userId,
        { name, location, tags, description, customPrompt }
      );
      response.status(HttpStatus.OK).json(result);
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
      console.error('AI refine bookmark error:', err.message);
      return response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        message: err.message,
      });
    }
  }
);

/* GET bookmarks of user */
personalBookmarksRouter.get(
  '/',
  keycloak.protect(),
  async (request, response, next) => {
    UserIdValidator.validateUserId(request);

    const searchText = request.query.q;
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    const searchInclude = request.query.include;
    if (searchText) {
      const bookmarks =
        await personalBookmarksSearchService.findPersonalBookmarks(
          request.params.userId,
          searchText,
          page,
          limit,
          searchInclude
        );
      return response.send(bookmarks);
    } else {
      next();
    }
  }
);

/* GET bookmark of user by location*/
personalBookmarksRouter.get(
  '/',
  keycloak.protect(),
  async (request, response, next) => {
    if (request.query.location) {
      const decodedUrl = decodeURIComponent(request.query.location);
      const bookmark =
        await PersonalBookmarksService.getPersonalBookmarkByLocation(
          request.params.userId,
          decodedUrl
        );
      return response.send(bookmark);
    } else {
      next();
    }
  }
);

/* GET bookmark of user */
personalBookmarksRouter.get(
  '/',
  keycloak.protect(),
  async (request, response) => {
    let bookmarks;
    const orderBy = request.query.orderBy;
    const { page, limit } =
      PaginationQueryParamsHelper.getPageAndLimit(request);
    switch (orderBy) {
      case 'MOST_LIKES':
        bookmarks = await PersonalBookmarksService.getMostLikedBookmarks(
          request.params.userId,
          page,
          limit
        );
        break;
      case 'LAST_CREATED':
        bookmarks = await PersonalBookmarksService.getLastCreatedBookmarks(
          request.params.userId,
          page,
          limit
        );
        break;
      case 'MOST_USED':
        bookmarks = await PersonalBookmarksService.getMostUsedBookmarks(
          request.params.userId,
          page,
          limit
        );
        break;
      default:
        bookmarks = await PersonalBookmarksService.getAllMyBookmarks(
          request.params.userId
        );
    }

    return response.send(bookmarks);
  }
);

/* GET suggested tags used by user */
personalBookmarksRouter.get(
  '/suggested-tags',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);
    const tags = await PersonalBookmarksService.getSuggestedTagsForUser(
      request.params.userId
    );

    response.send(tags);
  }
);

personalBookmarksRouter.get(
  '/tags',
  keycloak.protect(),
  NodeCache.cacheMiddleware(240),
  async (request, response) => {
    UserIdValidator.validateUserId(request);
    const tags = await PersonalBookmarksService.getUserTagsAggregated(
      request.params.userId
    );

    response.send(tags);
  }
);

/* GET bookmark of user */
personalBookmarksRouter.get(
  '/:bookmarkId',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);

    const { userId, bookmarkId } = request.params;
    const bookmark = await PersonalBookmarksService.getBookmarkById(
      userId,
      bookmarkId
    );

    return response.status(HttpStatus.OK).send(bookmark);
  }
);

/**
 * Saves a new order of the copyable fields only. The body must contain the
 * stored fields in their new order; anything else is rejected with 409.
 */
personalBookmarksRouter.put(
  '/:bookmarkId/copyable-fields/order',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);

    const { userId, bookmarkId } = request.params;
    const updated = await PersonalBookmarksService.updateCopyableFieldsOrder(
      userId,
      bookmarkId,
      request.body?.copyableFields
    );

    return response.status(HttpStatus.OK).send(updated);
  }
);

/**
 * full UPDATE via PUT - that is the whole document is required and will be updated
 * the descriptionHtml parameter is only set in backend, if only does not come front-end (might be an API call)
 */
personalBookmarksRouter.put(
  '/:bookmarkId',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);

    const bookmark = bookmarkRequestMapper.toBookmark(request);

    const { userId, bookmarkId } = request.params;
    const updatedBookmark = await PersonalBookmarksService.updateBookmark(
      userId,
      bookmarkId,
      bookmark,
      { ifPublic: request.query.ifPublic === 'true' }
    );

    return response.status(HttpStatus.OK).send(updatedBookmark);
  }
);


/**
 * full UPDATE via PUT - that is the whole document is required and will be updated
 * the descriptionHtml parameter is only set in backend, if only does not come front-end (might be an API call)
 */
personalBookmarksRouter.post(
  '/:bookmarkId/owner-visits/inc',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);

    const { userId, bookmarkId } = request.params;
    await PersonalBookmarksService.increaseOwnerVisitCount(userId, bookmarkId);

    return response.status(HttpStatus.OK).send();
  }
);

/**
 * Restore bookmarks from a Codever JSON export into the user's account.
 * Ownership always comes from the path userId, never from the file.
 */
personalBookmarksRouter.post(
  '/import',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);

    const { bookmarks, keepPublic, userDisplayName } = request.body || {};
    const result = await CodeverJsonBookmarksImportService.importCodeverJsonBookmarks(
      request.params.userId,
      bookmarks,
      {
        keepPublic: keepPublic === true,
        userDisplayName:
          typeof userDisplayName === 'string' ? userDisplayName : undefined,
      }
    );

    return response.status(HttpStatus.OK).send(result);
  }
);

/*
 * DELETE bookmark for user
 */
personalBookmarksRouter.delete(
  '/:bookmarkId',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);
    const { userId, bookmarkId } = request.params;
    await PersonalBookmarksService.deleteBookmarkById(userId, bookmarkId);
    return response.status(HttpStatus.NO_CONTENT).send();
  }
);

/*
 * DELETE bookmark for user by location
 */
personalBookmarksRouter.delete(
  '/',
  keycloak.protect(),
  async (request, response, next) => {
    UserIdValidator.validateUserId(request);

    const location = request.query.location;
    if (location) {
      await PersonalBookmarksService.deleteBookmarkByLocation(
        request.params.userId,
        location
      );
      return response.status(HttpStatus.NO_CONTENT).send();
    } else {
      next();
    }
  }
);

/*
 * DELETE private bookmarks for user and tag
 */
personalBookmarksRouter.delete(
  '/',
  keycloak.protect(),
  async (request, response, next) => {
    UserIdValidator.validateUserId(request);

    const { tag, type } = request.query;
    if (tag && type === 'private') {
      const deletedCount =
        await PersonalBookmarksService.deletePrivateBookmarksByTag(
          request.params.userId,
          tag
        );
      return response
        .status(HttpStatus.OK)
        .send({ deletedCount: deletedCount });
    } else {
      next();
    }
  }
);

personalBookmarksRouter.delete('/', keycloak.protect(), async () => {
  throw new ValidationError('Missing parameters', [
    'You need to provide location or tag to delete personal bookmarks',
  ]);
});

personalBookmarksRouter.patch(
  '/display-name',
  keycloak.protect(),
  async (request, response) => {
    UserIdValidator.validateUserId(request);
    const userId = request.params.userId;
    const displayName = request.body.displayName;

    await PersonalBookmarksService.updateDisplayNameInBookmarks(
      userId,
      displayName
    );

    return response.status(HttpStatus.OK).send();
  }
);

module.exports = personalBookmarksRouter;
