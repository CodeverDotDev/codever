const Case = require('../../model/moderation-case');
const Report = require('../../model/moderation-report');
const ValidationError = require('../../error/validation.error');
const ReportRateLimitError = require('../../error/report-rate-limit.error');
const ModerationConflictError = require('../../error/moderation-conflict.error');
const NotFoundError = require('../../error/not-found.error');
const { hit } = require('../rate-window.service');
const { validateKeys, target, text, readPublic, models } = require('./target');
const { closeOpen } = require('./lifecycle.service');

async function openCase(ref, revision) {
  const filter = { ...ref, state: 'open' };
  try {
    return await Case.findOneAndUpdate(
      filter,
      {
        $setOnInsert: { firstRevision: revision },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();
  } catch (error) {
    if (error.code !== 11000 || !error.keyPattern?.targetId) throw error;
    // Join a concurrent reporter's case, but never attach to a pending decision.
    return Case.findOne(filter).lean();
  }
}

async function submit(subject, body) {
  // Count attempts, including malformed submissions and duplicate reports.
  const limit = await hit('content-reports', subject, 10);
  if (!limit.allowed) throw new ReportRateLimitError(limit.retryAfterSeconds);
  validateKeys(body, ['id', 'type', 'reason', 'details']);
  const ref = target(body.type, body.id);
  if (!Report.reasons.includes(body.reason))
    throw new ValidationError('Invalid report reason');
  const details = text(body.details);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { revision } = await readPublic(ref);
    const item = await openCase(ref, revision);
    if (!item) continue;
    const key = { caseId: item._id, subject, revision };
    let inserted;
    try {
      const result = await Report.updateOne(
        key,
        {
          $setOnInsert: { reason: body.reason, details },
        },
        { upsert: true }
      );
      inserted = result.upsertedId;
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.subject) throw error;
    }
    // The entry or case can close between the two upserts. Undo only our
    // insert, never the original report that a duplicate request matched.
    if (!(await models[ref.type].exists({ _id: ref.targetId, public: true }))) {
      await closeOpen({ _id: item._id }, 'unavailable');
      if (inserted) await Report.deleteOne({ _id: inserted });
      throw new NotFoundError('Public entry not found');
    }
    if (await Case.exists({ _id: item._id, state: 'open' })) return;
    if (inserted) await Report.deleteOne({ _id: inserted });
  }
  throw new ModerationConflictError();
}

module.exports = { submit };
