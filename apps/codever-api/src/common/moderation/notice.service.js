const Case = require('../../model/moderation-case');
const NotFoundError = require('../../error/not-found.error');
const ValidationError = require('../../error/validation.error');
const { models, target, validateKeys } = require('./target');

// MongoDB removes expired documents asynchronously. Enforce the cutoff on
// reads too, so neither the badge nor the message outlives the notice.
function eligible() {
  return {
    state: 'decided',
    'decision.action': 'unpublish',
    noticeEnded: { $ne: true },
    expiresAt: { $gt: new Date() },
  };
}

async function currentCase(userId, type, id) {
  const ref = target(type, id);
  const entry = await models[type]
    .findOne({ _id: ref.targetId, userId })
    .select('public')
    .lean();
  if (!entry) throw new NotFoundError('Entry not found');
  if (entry.public !== false) return null;
  return Case.findOne({ ...ref, ...eligible() })
    .sort({ closedAt: -1 })
    .select('decision.classification decision.ownerMessage noticeAcknowledgedAt')
    .lean();
}

async function notice(userId, type, id) {
  const item = await currentCase(userId, type, id);
  if (!item) return null;
  // Never fall back to the admin's internal rationale for an empty message.
  const { classification, ownerMessage } = item.decision;
  return {
    reason: classification,
    ownerMessage,
    ...(item.noticeAcknowledgedAt && { acknowledged: true }),
  };
}

// Belongs to the case, so a later decision on the same entry shows its own
// notice. Repeating it, or acknowledging without a notice, changes nothing.
async function acknowledge(userId, type, id) {
  const item = await currentCase(userId, type, id);
  if (!item || item.noticeAcknowledgedAt) return;
  await Case.updateOne(
    { _id: item._id, noticeAcknowledgedAt: { $exists: false } },
    { $set: { noticeAcknowledgedAt: new Date() } }
  );
}

async function badges(userId, body) {
  validateKeys(body, ['entries']);
  if (
    !Array.isArray(body.entries) ||
    !body.entries.length ||
    body.entries.length > 100
  ) {
    throw new ValidationError('Expected 1 to 100 entries');
  }
  const refs = body.entries.map((entry) => {
    validateKeys(entry, ['type', 'id']);
    return target(entry.type, entry.id);
  });
  const entries = [];
  for (const [type, model] of Object.entries(models)) {
    const ids = refs
      .filter((ref) => ref.type === type)
      .map((ref) => ref.targetId);
    if (!ids.length) continue;
    const owned = await model.distinct('_id', {
      userId,
      public: false,
      _id: { $in: ids },
    });
    if (!owned.length) continue;
    const visible = await Case.distinct('targetId', {
      ...eligible(),
      noticeAcknowledgedAt: { $exists: false },
      type,
      targetId: { $in: owned },
    });
    for (const id of visible) entries.push({ type, id: String(id) });
  }
  return { entries };
}

module.exports = { notice, acknowledge, badges };
