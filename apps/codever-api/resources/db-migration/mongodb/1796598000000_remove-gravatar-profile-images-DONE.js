// Migration: remove Gravatar profile picture URLs from user data.
//
// Users whose `profile.imageUrl` points to gravatar.com lose that field, so the
// UI shows its local default avatar instead. Every other URL (uploaded pictures
// on S3) is left untouched. Before removing anything, the old values are copied
// to the `migration_remove_gravatar_backup` collection so they can be restored.
//
// Modes (set ONE of these before the script, default is a dry run):
//   (none)                          dry run: report how many users would change
//   REMOVE_GRAVATAR_APPLY = true    back up and remove the Gravatar URLs
//   REMOVE_GRAVATAR_ROLLBACK = true restore the backed-up URLs for users that
//                                   still have no picture
//
// Run against the intended database with mongosh, e.g. a dry run:
//   docker exec -i codever-mongo \
//     mongosh --quiet --username mongoadmin --password secret \
//     --authenticationDatabase admin dev-bookmarks \
//     < apps/codever-api/resources/db-migration/mongodb/1796598000000_remove-gravatar-profile-images-DONE.js
//
// and to apply, prepend the flag to the script on stdin:
//   (echo 'REMOVE_GRAVATAR_APPLY = true;'; \
//    cat apps/codever-api/resources/db-migration/mongodb/1796598000000_remove-gravatar-profile-images-DONE.js) \
//   | docker exec -i codever-mongo \
//     mongosh --quiet --username mongoadmin --password secret \
//     --authenticationDatabase admin dev-bookmarks
//
// Running the apply mode again changes nothing. Drop the backup collection by
// hand once it is no longer needed.

const GRAVATAR_IMAGE_URL_PATTERN = /^https?:\/\/(www\.)?gravatar\.com\//i;
const REMOVE_GRAVATAR_BACKUP_COLLECTION = 'migration_remove_gravatar_backup';

function getCollection(database, collectionName) {
  if (typeof database.collection === 'function') {
    return database.collection(collectionName);
  }
  if (typeof database.getCollection === 'function') {
    return database.getCollection(collectionName);
  }
  throw new TypeError('Unsupported MongoDB database object');
}

/**
 * @param database Node.js driver Db (`mongoose.connection.db`) or mongosh `db`
 * @param {{ mode?: 'dry-run' | 'apply' | 'rollback' }} [options]
 */
async function removeGravatarProfileImages(database, options = {}) {
  const mode = options.mode || 'dry-run';
  const users = getCollection(database, 'users');
  const backup = getCollection(database, REMOVE_GRAVATAR_BACKUP_COLLECTION);
  const gravatarFilter = {
    'profile.imageUrl': { $regex: GRAVATAR_IMAGE_URL_PATTERN },
  };

  if (mode === 'dry-run') {
    return { mode, usersToChange: await users.countDocuments(gravatarFilter) };
  }

  if (mode === 'apply') {
    // No projection: mongosh and the Node.js driver take it in different shapes.
    const matches = await users.find(gravatarFilter).toArray();
    if (matches.length === 0) {
      return { mode, usersChanged: 0 };
    }
    const removedAt = new Date();
    await backup.insertMany(
      matches.map((user) => ({
        userId: user.userId,
        imageUrl: user.profile.imageUrl,
        removedAt,
      }))
    );
    const result = await users.updateMany(
      { _id: { $in: matches.map((user) => user._id) }, ...gravatarFilter },
      { $unset: { 'profile.imageUrl': '' } }
    );
    return { mode, usersChanged: result.modifiedCount };
  }

  if (mode === 'rollback') {
    const entries = await backup.find({}).sort({ removedAt: 1 }).toArray();
    let usersRestored = 0;
    for (const entry of entries) {
      const result = await users.updateOne(
        { userId: entry.userId, 'profile.imageUrl': { $exists: false } },
        { $set: { 'profile.imageUrl': entry.imageUrl } }
      );
      usersRestored += result.modifiedCount;
    }
    return { mode, usersRestored };
  }

  throw new Error(`Unknown mode: ${mode}`);
}

if (typeof module !== 'undefined') {
  module.exports = {
    removeGravatarProfileImages,
    REMOVE_GRAVATAR_BACKUP_COLLECTION,
  };
}
if (typeof db !== 'undefined') {
  const apply =
    typeof REMOVE_GRAVATAR_APPLY !== 'undefined' && REMOVE_GRAVATAR_APPLY;
  const rollback =
    typeof REMOVE_GRAVATAR_ROLLBACK !== 'undefined' && REMOVE_GRAVATAR_ROLLBACK;
  if (apply && rollback) {
    throw new Error('Set REMOVE_GRAVATAR_APPLY or REMOVE_GRAVATAR_ROLLBACK, not both');
  }
  const mode = apply ? 'apply' : rollback ? 'rollback' : 'dry-run';
  removeGravatarProfileImages(db, { mode })
    .then((result) => {
      print('remove-gravatar-profile-images completed successfully');
      printjson(result);
    })
    .catch((error) => {
      print('remove-gravatar-profile-images FAILED');
      printjson(error);
      throw error;
    });
}
