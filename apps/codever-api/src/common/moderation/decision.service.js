const { Types } = require('mongoose');
const Case = require('../../model/moderation-case');
const Audit = require('../../model/admin-audit-entry');
const ValidationError = require('../../error/validation.error');
const NotFoundError = require('../../error/not-found.error');
const ModerationConflictError = require('../../error/moderation-conflict.error');
const enforcement = require('../../routes/admin/admin-moderation.service');
const reviews = require('./review.service');
const lifecycle = require('./lifecycle.service');
const { models, validId, validateKeys, text, readPublic } = require('./target');

const actions = new Map([
  ['legitimate', ['keep']],
  ['off_topic', ['unpublish']],
  ...['spam', 'misleading', 'inappropriate', 'other_violation'].map(
    (reason) => [reason, ['unpublish', 'delete']]
  ),
]);

function validate(data, direct) {
  const keys = [
    'classification',
    'action',
    'revision',
    'rationale',
    'ownerMessage',
  ];
  if (direct) keys.push('caseId');
  validateKeys(data, keys);
  const { classification, action, revision, caseId } = data;
  if (
    !actions.get(classification)?.includes(action) ||
    typeof revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(revision) ||
    (direct && caseId !== null && !validId(caseId)) ||
    (action !== 'unpublish' && data.ownerMessage !== undefined)
  ) {
    throw new ValidationError('Invalid moderation decision');
  }
  return {
    classification,
    action,
    rationale: text(data.rationale, true),
    ownerMessage: text(data.ownerMessage),
  };
}

// Both the queue and direct review must win this claim before enforcement.
// A direct review without reports creates its case here, not on dialog open.
async function claim({ ref, item, current }, decision) {
  const pending = {
    state: 'resolving',
    decision,
    operationId: new Types.ObjectId(),
  };
  if (item) {
    const claimed = await Case.findOneAndUpdate(
      { _id: item._id, state: 'open' },
      { $set: pending },
      { returnDocument: 'after' }
    ).lean();
    if (!claimed) throw new ModerationConflictError();
    return claimed;
  }
  try {
    return await Case.create({
      ...ref,
      ...pending,
      firstRevision: current.revision,
      source: 'admin_initiated',
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.targetId)
      throw new ModerationConflictError();
    throw error;
  }
}

const claimFilter = (item) => ({
  _id: item._id,
  operationId: item.operationId,
  state: 'resolving',
});

async function release(item, unavailable) {
  const filter = claimFilter(item);
  // Only a direct review can be discarded without losing a reader's report.
  if (item.source === 'admin_initiated') {
    await Case.deleteOne(filter);
    return;
  }
  const updated = await Case.findOneAndUpdate(
    filter,
    {
      $set: unavailable
        ? lifecycle.closeFields('unavailable')
        : { state: 'open' },
      $unset: { decision: 1, operationId: 1 },
    },
    { returnDocument: 'after' }
  ).lean();
  if (updated && unavailable) await lifecycle.expireReports(updated);
}

async function finalize(item, when) {
  const closed = await Case.findOneAndUpdate(
    claimFilter(item),
    {
      $set: lifecycle.closeFields('decided', when),
    },
    { returnDocument: 'after' }
  ).lean();
  if (closed) await lifecycle.expireReports(closed);
}

async function decide({ ref, caseId }, data, admin) {
  const input = validate(data, !!ref);
  const context = ref
    ? await reviews.byEntry(ref)
    : await reviews.byCase(caseId, true);
  const { review, current } = context;
  if (
    data.revision !== review.revision ||
    (ref && data.caseId !== review.caseId)
  ) {
    throw new ModerationConflictError();
  }
  const decision = {
    ...input,
    revision: current.revision,
    adminId: admin.id,
    decidedAt: new Date(),
  };
  const item = await claim(context, decision);
  let attempted = false;
  try {
    await reviews.verifyClaim(context);
    if (input.action === 'keep') {
      const latest = await readPublic(context.ref);
      if (latest.revision !== current.revision)
        throw new ModerationConflictError();
    } else {
      const apply =
        input.action === 'delete'
          ? enforcement.deleteEntry
          : enforcement.unpublishEntry;
      await apply(review.type, review.id, admin, {
        match: current.match,
        operationId: item.operationId,
        beforeMutation: () => {
          attempted = true;
        },
      });
    }
  } catch (error) {
    // A conditional miss is safe to release; an ambiguous write is not.
    if (error instanceof NotFoundError) {
      try {
        await readPublic(context.ref);
      } catch (lookupError) {
        if (lookupError instanceof NotFoundError) await release(item, true);
        throw lookupError;
      }
      await release(item, false);
      throw new ModerationConflictError();
    }
    if (!attempted) await release(item, false);
    throw error;
  }
  await finalize(item, new Date());
  const { classification, action, rationale, adminId, decidedAt } = decision;
  return {
    caseId: String(item._id),
    classification,
    action,
    rationale,
    adminId,
    decidedAt,
  };
}

// Another worker may still be handling a younger claim.
const ABANDONED_AFTER_MS = 5 * 60 * 1000;
const RECOVERY_INTERVAL_MS = 5 * 60 * 1000;
const reportedOperations = new Set();

// The entry, audit and case are separate writes on standalone MongoDB.
// A matching audit record proves the action finished, so the case is closed.
// Without one, an abandoned claim must not block reports and reviews forever:
// - Keep public changes no entry, so it can always be given up.
// - An entry that is public now needs a review, whatever happened before.
// - Otherwise the owner could also have made the entry private or deleted it.
//   That stays with an operator until the entry is public again.
// Enforcement is never replayed.
async function recoverClaim(item) {
  const { action, adminId, decidedAt } = item.decision;
  const audit = await Audit.findOne({
    operationId: item.operationId,
    targetType: item.type,
    targetId: String(item.targetId),
    action,
    adminId,
  }).lean();
  if (audit) return finalize(item, audit.createdAt);
  if (Date.now() - decidedAt.getTime() < ABANDONED_AFTER_MS) return;

  const isPublic = await models[item.type].exists({
    _id: item.targetId,
    public: true,
  });
  if (isPublic || action === 'keep') return release(item, !isPublic);

  const operation = String(item.operationId);
  if (reportedOperations.has(operation)) return;
  reportedOperations.add(operation);
  console.error('Moderation operation requires reconciliation:', operation);
}

async function recover() {
  for await (const item of Case.find({ state: 'resolving' }).lean().cursor()) {
    await recoverClaim(item);
  }
  await lifecycle.reconcileReports();
}

// Repeats, because a claim can be interrupted long before the next restart.
async function startRecovery() {
  try {
    await recover();
  } catch (error) {
    console.error('Moderation recovery failed:', error.name, error.code);
  }
  setTimeout(startRecovery, RECOVERY_INTERVAL_MS).unref();
}

module.exports = { decide, recover, startRecovery, validate };
