const Bookmark = require('../../model/bookmark');

/**
 * The bookmark that keeps `bookmark` from getting the link: another one of
 * the same owner, or a public one of somebody else.
 *
 * @returns {Promise<'own' | 'public' | undefined>}
 */
const findClash = async (bookmark, location) => {
  const others = await Bookmark.find({
    _id: { $ne: bookmark._id },
    location,
    $or: [{ userId: bookmark.userId }, { public: true }],
  })
    .select('userId')
    .lean();
  if (others.some(({ userId }) => userId === bookmark.userId)) {
    return 'own';
  }
  return others.length > 0 ? 'public' : undefined;
};

/** Ids of embedded content belong to the old link. */
const outdatedIds = (bookmark, location) =>
  Object.fromEntries(
    ['youtubeVideoId', 'stackoverflowQuestionId']
      .filter((field) => bookmark[field] && !location.includes(bookmark[field]))
      .map((field) => [field, 1])
  );

/**
 * Gives a public bookmark another link, unless it clashes or was changed
 * meanwhile. All ways to repair a link end here.
 *
 * @param bookmark with _id, userId and the link it is expected to have
 * @param {{editedByOwner?: boolean}} options whether `updatedAt` changes
 * @returns {Promise<{updated: true} | {clash: 'own' | 'public'} | {changed: true}>}
 */
const updateLink = async (
  bookmark,
  location,
  { editedByOwner = false } = {}
) => {
  const clash = await findClash(bookmark, location);
  if (clash) {
    return { clash };
  }
  try {
    const { matchedCount } = await Bookmark.updateOne(
      {
        _id: bookmark._id,
        userId: bookmark.userId,
        location: bookmark.location,
        public: true,
      },
      {
        $set: { location },
        $unset: { linkMayBeDead: 1, ...outdatedIds(bookmark, location) },
      },
      { timestamps: editedByOwner }
    );
    return matchedCount === 1 ? { updated: true } : { changed: true };
  } catch (error) {
    if (error.code === 11000) {
      return { clash: 'own' };
    }
    throw error;
  }
};

module.exports = { findClash, updateLink };
