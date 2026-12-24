const Bookmark = require('../../model/bookmark');
const LinkCheckResult = require('../../model/link-check-result');
const LinkCheckExcludedSites = require('../../model/link-check-excluded-sites');
const ValidationError = require('../../error/validation.error');
const { hostOf, isHostWithin, parseUrl } = require('./link-rules');
const { removeDeadFlag } = require('./link-check-cleanup.service');

const MAX_EXCLUDED_SITES = 500;

// what a check found; dismissed links stay, so they are never suggested again
const FORGET_FINDINGS = {
  $unset: {
    result: 1,
    reason: 1,
    newLocation: 1,
    clash: 1,
    failures: 1,
    checkedAt: 1,
    previousLocation: 1,
    admin: 1,
  },
};

const isOnSite = (location, hosts) => {
  const url = parseUrl(location);
  return Boolean(url) && hosts.some((host) => isHostWithin(hostOf(url), host));
};

/** @throws {ValidationError} when it is anything else than a host name */
const parseHost = (value) => {
  const text = typeof value === 'string' ? value.trim() : '';
  const url = parseUrl(`http://${text.includes('::') ? `[${text}]` : text}/`);
  const isOnlyHost =
    url &&
    !/[/\\?#@\s%[\]]/.test(text) &&
    !url.port &&
    (text.includes('::') || !text.includes(':'));
  const host = isOnlyHost ? hostOf(url) : '';
  if (!host || host.split('.').some((label) => !label)) {
    throw new ValidationError('Invalid site', [
      'host must be a host name such as wiki.example.com',
    ]);
  }
  return host;
};

const getExcludedSites = async (userId) => {
  const document = await LinkCheckExcludedSites.findOne({ userId }).lean();
  return document ? document.hosts : [];
};

/** @returns {Promise<Map<string, string[]>>} excluded sites by owner */
const getExcludedSitesByUser = async (userIds) => {
  const documents = await LinkCheckExcludedSites.find({
    userId: { $in: userIds },
  }).lean();
  return new Map(documents.map(({ userId, hosts }) => [userId, hosts]));
};

/** @param result the stored result for the bookmark's current link, if any */
const isExcluded = async (bookmark, result) =>
  Boolean(result?.excluded) ||
  isOnSite(bookmark.location, await getExcludedSites(bookmark.userId));

/**
 * Whether a check may request a link for a bookmark right now: the bookmark
 * still has to be public, with the same link, and not excluded.
 *
 * @param link the bookmark's link or a redirect target
 * @returns {Promise<{isObsolete?: boolean, refusal?: string}>}
 */
const verifyRequestAllowed = async (bookmark, link) => {
  const { _id, location, userId } = bookmark;
  const [isCurrent, exclusion, sites] = await Promise.all([
    Bookmark.exists({ _id, location, public: true }),
    LinkCheckResult.exists({ bookmarkId: _id, location, excluded: true }),
    getExcludedSites(userId),
  ]);
  if (!isCurrent || exclusion || isOnSite(location, sites)) {
    return { isObsolete: true };
  }
  return isOnSite(link, sites) ? { refusal: 'excluded-site' } : {};
};

/** Excludes a site; what checks found on it disappears. */
const excludeSite = async (userId, value) => {
  const host = parseHost(value);
  const sites = await getExcludedSites(userId);
  if (!sites.includes(host)) {
    if (sites.length >= MAX_EXCLUDED_SITES) {
      throw new ValidationError('Too many excluded sites', [
        `no more than ${MAX_EXCLUDED_SITES} sites can be excluded`,
      ]);
    }
    await LinkCheckExcludedSites.updateOne(
      { userId },
      { $addToSet: { hosts: host } },
      { upsert: true }
    );
  }

  const results = await LinkCheckResult.find({
    userId,
    excluded: { $ne: true },
  })
    .select('bookmarkId location')
    .lean();
  const resultIds = results
    .filter(({ location }) => isOnSite(location, [host]))
    .map(({ _id }) => _id);
  await LinkCheckResult.updateMany({ _id: { $in: resultIds } }, FORGET_FINDINGS);

  const flagged = await Bookmark.find({ userId, linkMayBeDead: true })
    .select('location')
    .lean();
  await removeDeadFlag({
    _id: {
      $in: flagged
        .filter(({ location }) => isOnSite(location, [host]))
        .map(({ _id }) => _id),
    },
  });
  return host;
};

const includeSite = async (userId, value) => {
  await LinkCheckExcludedSites.updateOne(
    { userId },
    { $pull: { hosts: parseHost(value) } }
  );
};

/** Excludes one bookmark as long as it keeps its link. */
const excludeBookmark = async (bookmark) => {
  await LinkCheckResult.updateOne(
    { bookmarkId: bookmark._id },
    {
      $set: {
        userId: bookmark.userId,
        location: bookmark.location,
        excluded: true,
      },
      ...FORGET_FINDINGS,
    },
    { upsert: true }
  );
  await removeDeadFlag({ _id: bookmark._id });
};

const includeBookmark = async (bookmark) => {
  await LinkCheckResult.updateOne(
    { bookmarkId: bookmark._id },
    { $unset: { excluded: 1 } }
  );
};

module.exports = {
  isExcluded,
  verifyRequestAllowed,
  isOnSite,
  getExcludedSites,
  getExcludedSitesByUser,
  excludeSite,
  includeSite,
  excludeBookmark,
  includeBookmark,
};
