const { EventEmitter } = require('events');

const Bookmark = require('../../model/bookmark');
const LinkCheckResult = require('../../model/link-check-result');
const LinkCheckRun = require('../../model/link-check-run');
const LinkCheckConflictError = require('../../error/link-check-conflict.error');
const NotFoundError = require('../../error/not-found.error');
const { DAY_MS } = require('./link-failures');
const { getExcludedSitesByUser, isOnSite } = require('./link-exclusions.service');

const HIDDEN_FIELDS = '-bookmarkIds -cursor -leaseOwner -leaseUntil -active';

/** Emits `started`, so the worker doesn't have to wait for its next look. */
const events = new EventEmitter();

/**
 * Public bookmarks to check, those not opened for the longest time first,
 * without the ones their owners excluded.
 */
const findBookmarkIds = async (userId) => {
  const bookmarks = await Bookmark.find({
    public: true,
    ...(userId && { userId }),
  })
    .select('location userId')
    .sort({ _id: 1 })
    .lean();
  const results = await LinkCheckResult.find(userId ? { userId } : {})
    .select('bookmarkId location excluded openedAt')
    .lean();
  const resultOf = new Map(
    results.map((result) => [String(result.bookmarkId), result])
  );
  const sitesOf = await getExcludedSitesByUser(
    userId ? [userId] : [...new Set(bookmarks.map((item) => item.userId))]
  );

  return bookmarks
    .map((bookmark) => {
      const result = resultOf.get(String(bookmark._id));
      return {
        ...bookmark,
        result: result?.location === bookmark.location ? result : undefined,
      };
    })
    .filter(
      ({ result, location, userId: ownerId }) =>
        !result?.excluded && !isOnSite(location, sitesOf.get(ownerId) || [])
    )
    .sort((a, b) => (a.result?.openedAt || 0) - (b.result?.openedAt || 0))
    .map(({ _id }) => _id);
};

const scopeFilter = (userId) =>
  userId ? { scope: 'user', userId } : { scope: 'all' };

/**
 * @param {string} [userId] whose latest check, or the administrators' one
 */
const getLatestRun = async (userId) =>
  LinkCheckRun.findOne(scopeFilter(userId))
    .sort({ startedAt: -1 })
    .select(HIDDEN_FIELDS)
    .lean();

const startRun = async ({ userId, reportOnly = false, startedBy }) => {
  const alreadyRunning = () =>
    new LinkCheckConflictError('A link check is already running');
  const filter = scopeFilter(userId);
  if (await LinkCheckRun.exists({ ...filter, active: true })) {
    throw alreadyRunning();
  }
  const bookmarkIds = await findBookmarkIds(userId);
  let run;
  try {
    run = await LinkCheckRun.create({
      ...filter,
      reportOnly,
      startedBy,
      bookmarkIds,
      total: bookmarkIds.length,
    });
  } catch (error) {
    throw error.code === 11000 ? alreadyRunning() : error;
  }
  events.emit('started');
  return LinkCheckRun.findById(run._id).select(HIDDEN_FIELDS).lean();
};

/** When a user may start the next check; undefined when it is possible now. */
const getNextStartAt = (latestRun, now = new Date()) => {
  const next = latestRun && new Date(+latestRun.startedAt + DAY_MS);
  return next > now ? next : undefined;
};

const startUserRun = async (userId) => {
  const nextStartAt = getNextStartAt(await getLatestRun(userId));
  if (nextStartAt) {
    throw new LinkCheckConflictError(
      `The next link check is possible at ${nextStartAt.toISOString()}`
    );
  }
  return startRun({ userId, startedBy: { id: userId } });
};

const startAdminRun = async (admin, reportOnly) =>
  startRun({ reportOnly, startedBy: admin });

const endedAs = (state, now = new Date()) => ({
  $set: { state, active: false, finishedAt: now },
  $unset: { bookmarkIds: 1, leaseOwner: 1, leaseUntil: 1 },
});

/** Stops a running check; stopping one that has ended changes nothing. */
const stopLatestRun = async (userId) => {
  await LinkCheckRun.updateOne(
    { ...scopeFilter(userId), active: true },
    endedAs('stopped')
  );
  const run = await getLatestRun(userId);
  if (!run) {
    throw new NotFoundError('No link check found');
  }
  return run;
};

module.exports = {
  events,
  endedAs,
  getLatestRun,
  getNextStartAt,
  startUserRun,
  startAdminRun,
  stopLatestRun,
};
