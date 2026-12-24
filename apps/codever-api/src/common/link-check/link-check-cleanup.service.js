const Bookmark = require('../../model/bookmark');
const LinkCheckResult = require('../../model/link-check-result');
const LinkCheckRun = require('../../model/link-check-run');
const LinkCheckExcludedSites = require('../../model/link-check-excluded-sites');

const deleteLinkCheckResults = async (bookmarkIds) => {
  await LinkCheckResult.deleteMany({ bookmarkId: { $in: bookmarkIds } });
};

/** Takes the "link may be dead" badge off, without touching `updatedAt`. */
const removeDeadFlag = async (filter) => {
  await Bookmark.updateMany(
    { ...filter, linkMayBeDead: true },
    { $unset: { linkMayBeDead: 1 } },
    { timestamps: false }
  );
};

/**
 * To call after a bookmark was updated: when it became private or has another
 * link, its check result, exclusion and badge no longer apply.
 *
 * @param bookmark the bookmark after the update
 * @returns the same bookmark, without the flag when it was removed
 */
const forgetChangedLink = async (bookmark) => {
  const { deletedCount } = await LinkCheckResult.deleteOne({
    bookmarkId: bookmark._id,
    ...(bookmark.public && { location: { $ne: bookmark.location } }),
  });
  if (bookmark.linkMayBeDead && (deletedCount > 0 || !bookmark.public)) {
    await removeDeadFlag({ _id: bookmark._id });
    bookmark.linkMayBeDead = undefined;
  }
  return bookmark;
};

/** Everything checks stored about a user and the user's bookmarks. */
const deleteUserLinkCheckData = async (userId) => {
  await Promise.all([
    LinkCheckResult.deleteMany({ userId }),
    LinkCheckRun.deleteMany({ scope: 'user', userId }),
    LinkCheckExcludedSites.deleteMany({ userId }),
    removeDeadFlag({ userId }),
  ]);
};

module.exports = {
  deleteLinkCheckResults,
  removeDeadFlag,
  forgetChangedLink,
  deleteUserLinkCheckData,
};
