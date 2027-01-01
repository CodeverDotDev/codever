const Case = require('../../model/moderation-case');
const Report = require('../../model/moderation-report');

const closeFields = (state, closedAt = new Date()) => ({
  state,
  closedAt,
  expiresAt: new Date(closedAt.getTime() + 90 * 24 * 60 * 60 * 1000),
});

async function expireReports({ _id, expiresAt }) {
  await Report.updateMany({ caseId: _id }, { $set: { expiresAt } });
  // Write the marker last so startup can retry interrupted expiry updates.
  await Case.updateOne({ _id }, { $set: { reportsExpiredAt: expiresAt } });
}

async function closeOpen(filter, state) {
  const closed = await Case.findOneAndUpdate(
    { ...filter, state: 'open' },
    { $set: closeFields(state) },
    { returnDocument: 'after' }
  ).lean();
  if (closed) await expireReports(closed);
}

async function closeTargets(type, ids, state) {
  if (!ids.length) return;
  // $eq keeps a caller's value from being read as a query operator.
  const filter = { type: { $eq: type }, targetId: { $in: ids }, state: 'open' };
  for await (const item of Case.find(filter).select('_id').lean().cursor()) {
    await closeOpen({ _id: item._id }, state);
  }
}

// A notice belongs to one private period. Republishing ends it permanently,
// even if the owner later makes the same entry private again.
async function endNotices(type, ids) {
  if (!ids.length) return;
  await Case.updateMany(
    {
      type: { $eq: type },
      targetId: { $in: ids },
      'decision.action': 'unpublish',
      noticeEnded: { $ne: true },
    },
    { $set: { noticeEnded: true } }
  );
}

async function visibilityChanged(type, entry, state = 'unavailable') {
  if (entry.public) await endNotices(type, [entry._id]);
  else await closeTargets(type, [entry._id], state);
}

async function removed(type, ids, state = 'unavailable') {
  await closeTargets(type, ids, state);
  await endNotices(type, ids);
}

async function reconcileReports() {
  const incomplete = {
    closedAt: { $exists: true },
    reportsExpiredAt: { $exists: false },
  };
  for await (const item of Case.find(incomplete).lean().cursor()) {
    await expireReports(item);
  }
  // Ignore recent shells while a reporter might still be inserting.
  const old = new Date(Date.now() - 60 * 60 * 1000);
  const shells = Case.aggregate([
    { $match: { state: 'open', openedAt: { $lt: old } } },
    {
      $lookup: {
        from: Report.collection.name,
        localField: '_id',
        foreignField: 'caseId',
        pipeline: [{ $limit: 1 }, { $project: { _id: 1 } }],
        as: 'reports',
      },
    },
    { $match: { reports: { $size: 0 } } },
  ]);
  for await (const item of shells.cursor()) {
    await closeOpen({ _id: item._id }, 'unavailable');
  }
}

module.exports = {
  closeFields,
  expireReports,
  closeOpen,
  closeTargets,
  endNotices,
  visibilityChanged,
  removed,
  reconcileReports,
};
