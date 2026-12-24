const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const SCOPES = ['all', 'user'];
const STATES = ['running', 'paused', 'finished', 'stopped', 'failed'];

/** One check, started by a user (own bookmarks) or an administrator (all). */
const linkCheckRunSchema = new Schema(
  {
    scope: { type: String, enum: SCOPES, required: true },
    // user checks only
    userId: String,
    reportOnly: { type: Boolean, default: false },
    startedBy: { id: String, name: String },
    state: { type: String, enum: STATES, default: 'running', required: true },
    // running or paused; unique per user and for administrators
    active: { type: Boolean, default: true },
    startedAt: { type: Date, default: Date.now, required: true },
    finishedAt: Date,
    lookupDeadline: { type: Date, select: false },
    total: { type: Number, default: 0 },
    done: { type: Number, default: 0 },
    counts: { type: Map, of: Number, default: {} },
    // domains that answered with a refusal during this check
    refusedDomains: [String],
    // what to check, in order; removed when the check ends
    bookmarkIds: { type: [Schema.Types.ObjectId], select: false },
    cursor: { type: Number, default: 0 },
    // the process working on it, until it stops renewing the lease
    leaseOwner: String,
    leaseUntil: Date,
    __v: { type: Number, select: false },
  },
  { collection: 'link_check_runs' }
);

linkCheckRunSchema.index(
  { scope: 1, userId: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);
linkCheckRunSchema.index({ scope: 1, userId: 1, startedAt: -1 });

module.exports = mongoose.model('LinkCheckRun', linkCheckRunSchema);
