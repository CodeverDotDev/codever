const Case = require('../../model/moderation-case');
const Report = require('../../model/moderation-report');
const ValidationError = require('../../error/validation.error');
const NotFoundError = require('../../error/not-found.error');
const ModerationConflictError = require('../../error/moderation-conflict.error');
const {
  digest,
  models,
  validId,
  readPublic,
  snapshot,
  fields,
} = require('./target');

function summary({ type, targetId }, item, current, countsByReason) {
  return {
    caseId: item ? String(item._id) : null,
    type,
    id: String(targetId),
    title: current.entry.name ?? current.entry.title,
    openedAt: item?.openedAt ?? null,
    reportCount: Object.values(countsByReason).reduce(
      (sum, count) => sum + count,
      0
    ),
    countsByReason,
    changed: !!item && current.revision !== item.firstRevision,
  };
}

async function list({ page, limit }) {
  // Filter before paging, but never put notebook bodies in a facet document.
  const lookups = Object.entries(models).map(([type, model]) => ({
    $lookup: {
      from: model.collection.name,
      localField: 'targetId',
      foreignField: '_id',
      pipeline: [{ $match: { public: true } }, { $project: { _id: 1 } }],
      as: type,
    },
  }));
  const [result] = await Case.aggregate([
    { $match: { state: 'open' } },
    { $sort: { openedAt: 1, _id: 1 } },
    ...lookups,
    {
      $match: {
        $or: [
          { type: 'bookmark', 'bookmark.0': { $exists: true } },
          { type: 'note', 'note.0': { $exists: true } },
        ],
      },
    },
    {
      $lookup: {
        from: Report.collection.name,
        localField: '_id',
        foreignField: 'caseId',
        pipeline: [{ $group: { _id: '$reason', count: { $sum: 1 } } }],
        as: 'counts',
      },
    },
    { $match: { 'counts.0': { $exists: true } } },
    {
      $facet: {
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        totals: [{ $count: 'total' }],
      },
    },
  ]);
  const rows = new Map();
  for (const [type, model] of Object.entries(models)) {
    const targets = new Map(
      result.items
        .filter((item) => item.type === type)
        .map((item) => [String(item.targetId), item])
    );
    if (!targets.size) continue;
    const query = model
      .find({ public: true, _id: { $in: [...targets.keys()] } })
      .select(fields[type].join(' '))
      .lean();
    for await (const doc of query.cursor({ batchSize: 5 })) {
      const item = targets.get(String(doc._id));
      const counts = Object.fromEntries(
        item.counts.map((c) => [c._id, c.count])
      );
      rows.set(item, summary(item, item, snapshot(type, doc), counts));
    }
  }
  return {
    items: result.items.map((item) => rows.get(item)).filter(Boolean),
    page,
    limit,
    total: result.totals[0]?.total ?? 0,
  };
}

async function latestDecision(ref) {
  const last = await Case.findOne({
    ...ref,
    state: 'decided',
    expiresAt: { $gt: new Date() },
  })
    .sort({ closedAt: -1, _id: -1 })
    .select('_id')
    .lean();
  return last ? String(last._id) : null;
}

// A new report invalidates the review even if the content hasn't changed.
// With no open case, the last decision distinguishes two otherwise identical
// reviews before and after another admin chose Keep public.
function reviewRevision(contentRevision, caseId, previous, reports) {
  return digest([
    contentRevision,
    caseId,
    previous,
    reports.map((report) => report._id),
  ]);
}

async function load(ref, item) {
  const current = await readPublic(ref);
  if (item && item.state !== 'open') throw new ModerationConflictError();
  const reports = item
    ? await Report.find({ caseId: item._id })
        .select('reason details createdAt revision')
        .sort({ _id: 1 })
        .lean()
    : [];
  const counts = {};
  for (const { reason } of reports) counts[reason] = (counts[reason] || 0) + 1;
  const row = summary(ref, item, current, counts);
  const previous = item ? null : await latestDecision(ref);
  const revision = reviewRevision(
    current.revision,
    row.caseId,
    previous,
    reports
  );
  return {
    current,
    previous,
    ref,
    item,
    review: {
      ...row,
      entry: current.entry,
      revision,
      reports: reports.map(({ reason, details, createdAt, revision }) => ({
        reason,
        details,
        createdAt,
        current: revision === current.revision,
      })),
    },
  };
}

async function byCase(caseId, deciding = false) {
  if (!validId(caseId)) throw new ValidationError('Invalid case ID');
  const item = await Case.findById(caseId).lean();
  if (
    !item ||
    (!deciding && item.state !== 'open') ||
    (item.expiresAt && item.expiresAt <= new Date())
  ) {
    throw new NotFoundError('Review not found');
  }
  return load({ type: item.type, targetId: item.targetId }, item);
}

async function byEntry(ref) {
  const item = await Case.findOne({
    ...ref,
    state: { $in: ['open', 'resolving'] },
  }).lean();
  return load(ref, item);
}

// A report could have been accepted between the review read and the claim.
async function verifyClaim({ ref, item, current, previous, review }) {
  if (!item) {
    if ((await latestDecision(ref)) !== previous)
      throw new ModerationConflictError();
    return;
  }
  const reports = await Report.find({ caseId: item._id })
    .select('_id')
    .sort({ _id: 1 })
    .lean();
  if (
    reviewRevision(current.revision, review.caseId, null, reports) !==
    review.revision
  ) {
    throw new ModerationConflictError();
  }
}

module.exports = { list, byCase, byEntry, verifyClaim };
