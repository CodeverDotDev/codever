const LinkCheckRuns = require('../../common/link-check/link-check-runs.service');
const {
  listWithBookmarks,
  validateResultFilter,
} = require('../../common/link-check/link-check-listing');
const LinkCheckRun = require('../../model/link-check-run');
const ValidationError = require('../../error/validation.error');

/** Adds whether a complete check exists, so the first one is report-only. */
const toRunState = async (run) => ({
  run: run || null,
  hasFinishedRun: Boolean(
    await LinkCheckRun.exists({ scope: 'all', state: 'finished' })
  ),
});

const startRun = async (admin, reportOnly = false) => {
  if (typeof reportOnly !== 'boolean') {
    throw new ValidationError('Invalid link check', [
      'reportOnly must be true or false',
    ]);
  }
  return toRunState(await LinkCheckRuns.startAdminRun(admin, reportOnly));
};

const getLatestRun = async () => toRunState(await LinkCheckRuns.getLatestRun());

const stopLatestRun = async () =>
  toRunState(await LinkCheckRuns.stopLatestRun());

/**
 * What the latest administrator's check found. Checks started by users are
 * never part of it, and a clash is only mentioned, because the other
 * bookmark can be private.
 */
const getResults = async ({ result, page, limit }) => {
  validateResultFilter(result);
  const run = await LinkCheckRuns.getLatestRun();
  if (!run) {
    return { results: [], total: 0 };
  }
  return listWithBookmarks({
    match: { 'admin.runId': run._id, ...(result && { 'admin.result': result }) },
    locationField: 'admin.location',
    projection: {
      bookmarkId: 1,
      name: '$bookmark.name',
      ownerId: '$bookmark.userId',
      ownerName: '$bookmark.userDisplayName',
      location: '$admin.location',
      result: '$admin.result',
      reason: '$admin.reason',
      newLocation: '$admin.newLocation',
      previousLocation: '$admin.previousLocation',
      clash: '$admin.clash',
      checkedAt: '$admin.checkedAt',
    },
    page,
    limit,
  });
};

module.exports = { startRun, getLatestRun, stopLatestRun, getResults };
