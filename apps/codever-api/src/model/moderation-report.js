const mongoose = require('mongoose');
const { Schema } = mongoose;
const reasons = ['spam', 'misleading', 'inappropriate', 'off_topic', 'other'];

const schema = new Schema(
  {
    caseId: { type: Schema.Types.ObjectId, required: true },
    subject: { type: String, required: true },
    revision: { type: String, required: true },
    reason: { type: String, enum: reasons, required: true },
    details: { type: String, maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
    expiresAt: Date,
  },
  { collection: 'moderation_reports' }
);
schema.index({ caseId: 1, subject: 1, revision: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('ModerationReport', schema);
module.exports.reasons = reasons;
