/* global LINK_CHECK_ROLLBACK */
// Creates the indexes of the link check collections. Safe to run repeatedly.
// Run against the intended database with mongosh (see mongodb/README.md).
//
// Rollback: LINK_CHECK_ROLLBACK = true; in front of the script on stdin drops
// these indexes again. The collections and their data stay.
const LINK_CHECK_INDEXES = [
  {
    collection: 'link_check_results',
    key: { bookmarkId: 1 },
    options: { name: 'bookmarkId_1', unique: true },
  },
  {
    collection: 'link_check_results',
    key: { userId: 1, result: 1 },
    options: { name: 'userId_1_result_1' },
  },
  {
    collection: 'link_check_results',
    key: { 'admin.runId': 1, 'admin.result': 1 },
    options: { name: 'admin.runId_1_admin.result_1' },
  },
  {
    collection: 'link_check_runs',
    key: { scope: 1, userId: 1 },
    options: {
      name: 'scope_1_userId_1',
      unique: true,
      partialFilterExpression: { active: true },
    },
  },
  {
    collection: 'link_check_runs',
    key: { scope: 1, userId: 1, startedAt: -1 },
    options: { name: 'scope_1_userId_1_startedAt_-1' },
  },
  {
    collection: 'link_check_excluded_sites',
    key: { userId: 1 },
    options: { name: 'userId_1', unique: true },
  },
];

function getLinkCheckCollection(database, collectionName) {
  if (typeof database.collection === 'function') {
    return database.collection(collectionName);
  }
  if (typeof database.getCollection === 'function') {
    return database.getCollection(collectionName);
  }
  throw new TypeError('Unsupported MongoDB database object');
}

async function migrateLinkCheckIndexes(database, rollback = false) {
  for (const { collection, key, options } of LINK_CHECK_INDEXES) {
    const target = getLinkCheckCollection(database, collection);
    if (rollback) {
      await target.dropIndex(options.name);
    } else {
      await target.createIndex(key, options);
    }
  }
  console.log(
    rollback
      ? 'Link check indexes dropped successfully.'
      : 'Link check indexes created successfully.'
  );
}

if (typeof module !== 'undefined') {
  module.exports = { migrateLinkCheckIndexes };
}
if (typeof db !== 'undefined') {
  migrateLinkCheckIndexes(
    db,
    typeof LINK_CHECK_ROLLBACK !== 'undefined' && LINK_CHECK_ROLLBACK === true
  );
}
