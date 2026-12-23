const express = require('express');
const Keycloak = require('keycloak-connect');
const HttpStatus = require('http-status-codes/index');

const common = require('../../../common/config');
const config = common.config();
const UserIdValidator = require('../userid.validator');
const PaginationQueryParamsHelper = require('../../../common/pagination-query-params-helper');
const LinkCheckRuns = require('../../../common/link-check/link-check-runs.service');
const LinkExclusions = require('../../../common/link-check/link-exclusions.service');
const ResultsService = require('./link-check-results.service');

const MAX_PAGE_SIZE = 100;

const router = express.Router({ mergeParams: true });
const keycloak = new Keycloak({ scope: 'openid' }, config.keycloak);

router.use((request, response, next) => {
  response.set('Cache-Control', 'no-store');
  next();
});
router.use(keycloak.middleware());

// per route and not with router.use, which would also refuse the browser's
// preflight requests, because they carry no token
const ownerOnly = [
  keycloak.protect(),
  (request, response, next) => {
    UserIdValidator.validateUserId(request);
    next();
  },
];

const toRunState = (run) => ({
  run: run || null,
  nextStartAt: LinkCheckRuns.getNextStartAt(run) || null,
});

const getPageAndLimit = (request) => {
  const { page, limit } = PaginationQueryParamsHelper.getPageAndLimit(request);
  return {
    page: page > 0 ? page : 1,
    limit: limit > 0 ? Math.min(limit, MAX_PAGE_SIZE) : MAX_PAGE_SIZE,
  };
};

/* POST start a check of the user's own public bookmarks */
router.post('/runs', ownerOnly, async (request, response) => {
  const run = await LinkCheckRuns.startUserRun(request.params.userId);
  return response.status(HttpStatus.ACCEPTED).json(toRunState(run));
});

/* GET state of the latest check */
router.get('/runs/latest', ownerOnly, async (request, response) => {
  const run = await LinkCheckRuns.getLatestRun(request.params.userId);
  return response.status(HttpStatus.OK).json(toRunState(run));
});

/* POST stop the running check */
router.post('/runs/latest/stop', ownerOnly, async (request, response) => {
  const run = await LinkCheckRuns.stopLatestRun(request.params.userId);
  return response.status(HttpStatus.OK).json(toRunState(run));
});

/* GET results of the user's own public bookmarks */
router.get('/results', ownerOnly, async (request, response) => {
  const { result, group } = request.query;
  const results = await ResultsService.getResults(request.params.userId, {
    result,
    group,
    ...getPageAndLimit(request),
  });
  return response.status(HttpStatus.OK).json(results);
});

/* PATCH replace the link of a bookmark */
router.patch('/results/:bookmarkId/link', ownerOnly, async (request, response) => {
  const { userId, bookmarkId } = request.params;
  const bookmark = await ResultsService.replaceLink(
    userId,
    bookmarkId,
    request.body?.location
  );
  return response.status(HttpStatus.OK).json(bookmark);
});

/* POST dismiss the suggested link */
router.post('/results/:bookmarkId/dismiss', ownerOnly, async (request, response) => {
  const { userId, bookmarkId } = request.params;
  await ResultsService.dismissSuggestion(userId, bookmarkId);
  return response.status(HttpStatus.NO_CONTENT).send();
});

/* POST undo the last replacement or automatic update */
router.post('/results/:bookmarkId/undo', ownerOnly, async (request, response) => {
  const { userId, bookmarkId } = request.params;
  const bookmark = await ResultsService.undoLinkChange(userId, bookmarkId);
  return response.status(HttpStatus.OK).json(bookmark);
});

/* PUT exclude a bookmark from checks, as long as it keeps its link */
router.put('/results/:bookmarkId/exclusion', ownerOnly, async (request, response) => {
  const { userId, bookmarkId } = request.params;
  await ResultsService.excludeBookmark(userId, bookmarkId);
  return response.status(HttpStatus.NO_CONTENT).send();
});

/* DELETE the exclusion of a bookmark */
router.delete('/results/:bookmarkId/exclusion', ownerOnly, async (request, response) => {
  const { userId, bookmarkId } = request.params;
  await ResultsService.includeBookmark(userId, bookmarkId);
  return response.status(HttpStatus.NO_CONTENT).send();
});

/* GET excluded sites and bookmarks */
router.get('/exclusions', ownerOnly, async (request, response) => {
  const exclusions = await ResultsService.getExclusions(request.params.userId);
  return response.status(HttpStatus.OK).json(exclusions);
});

/* POST exclude a site with its subdomains */
router.post('/excluded-sites', ownerOnly, async (request, response) => {
  const host = await LinkExclusions.excludeSite(
    request.params.userId,
    request.body?.host
  );
  return response.status(HttpStatus.OK).json({ host });
});

/* DELETE an excluded site */
router.delete('/excluded-sites/:host', ownerOnly, async (request, response) => {
  const { userId, host } = request.params;
  await LinkExclusions.includeSite(userId, host);
  return response.status(HttpStatus.NO_CONTENT).send();
});

module.exports = router;
