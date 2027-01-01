const mongoose = require('mongoose');
const { Schema } = mongoose;

const decision = new Schema(
  {
    classification: { type: String, required: true },
    action: {
      type: String,
      enum: ['keep', 'unpublish', 'delete'],
      required: true,
    },
    rationale: { type: String, required: true, maxlength: 500 },
    ownerMessage: { type: String, maxlength: 500 },
    revision: { type: String, required: true },
    adminId: { type: String, required: true },
    decidedAt: { type: Date, required: true },
  },
  { _id: false }
);

const schema = new Schema(
  {
    type: { type: String, enum: ['bookmark', 'note'], required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    source: {
      type: String,
      enum: ['reported', 'admin_initiated'],
      default: 'reported',
    },
    firstRevision: { type: String, required: true },
    openedAt: { type: Date, default: Date.now },
    state: {
      type: String,
      enum: [
        'open',
        'resolving',
        'decided',
        'unavailable',
        'handled_elsewhere',
      ],
      default: 'open',
    },
    operationId: Schema.Types.ObjectId,
    decision,
    noticeEnded: Boolean,
    // The owner chose "Got it"; only the edit form shows the notice after this.
    noticeAcknowledgedAt: Date,
    closedAt: Date,
    expiresAt: Date,
    reportsExpiredAt: Date,
  },
  { collection: 'moderation_cases' }
);

// A claim still occupies the entry's one active slot. Once closed, the case
// stays available for retention without blocking a later, independent report.
schema.index(
  { type: 1, targetId: 1 },
  {
    unique: true,
    partialFilterExpression: { state: { $in: ['open', 'resolving'] } },
  }
);
schema.index({ state: 1, openedAt: 1, _id: 1 });
schema.index({ type: 1, targetId: 1, closedAt: -1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('ModerationCase', schema);
