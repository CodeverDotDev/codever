const mongoose = require('mongoose');
const User = require('../../model/user');
const { SearchScope } = require('./constant/specialSearchTerm.constant');
const { DocType } = require('../constants');

const idsForScope = (user, scope) => {
  switch (scope) {
    case SearchScope.HISTORY:
      return (user.history || []).map(String);
    case SearchScope.READ_LATER:
      return (user.readLater || []).map(String);
    case SearchScope.PINNED:
      return (user.pinned || [])
        .filter(
          (entry) => entry.type === DocType.BOOKMARK || entry.type === DocType.NOTE
        )
        .map((entry) => String(entry.id));
    case SearchScope.FAVORITES:
      // Newest favorites last in storage and no timestamps: newest first per
      // type, bookmarks before notes.
      return [
        ...[...(user.favorites || [])].reverse(),
        ...[...(user.favoriteNotes || [])].reverse(),
      ].map(String);
    default:
      return [];
  }
};

/**
 * Returns the ids of the bookmarks and notes that are in every list named by
 * `scopes`, deduplicated and in the order of the first scope's list. Ids that
 * are not valid ObjectIds are dropped so they cannot break the `$in` query.
 */
const getScopedIds = async (userId, scopes) => {
  if (!scopes || scopes.length === 0) {
    return [];
  }

  const user = await User.findOne(
    { userId: userId },
    { history: 1, pinned: 1, readLater: 1, favorites: 1, favoriteNotes: 1 }
  )
    .lean()
    .exec();
  if (!user) {
    return [];
  }

  const [firstList, ...otherLists] = scopes.map((scope) =>
    idsForScope(user, scope)
  );
  const otherSets = otherLists.map((list) => new Set(list));
  const seen = new Set();
  const scopedIds = [];
  for (const id of firstList) {
    if (
      !seen.has(id) &&
      mongoose.Types.ObjectId.isValid(id) &&
      otherSets.every((set) => set.has(id))
    ) {
      seen.add(id);
      scopedIds.push(id);
    }
  }

  return scopedIds;
};

module.exports = {
  getScopedIds: getScopedIds,
};
