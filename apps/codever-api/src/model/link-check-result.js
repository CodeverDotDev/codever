const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const { RESULTS } = require('../common/link-check/link-rules');

const RESULT_VALUES = Object.values(RESULTS);
const CLASHES = ['own', 'public'];

/** What an administrator's check found, unchanged by checks of the owner. */
const adminResultSchema = new Schema(
  {
    runId: { type: Schema.Types.ObjectId, required: true },
    location: { type: String, required: true },
    result: { type: String, enum: RESULT_VALUES, required: true },
    reason: String,
    newLocation: String,
    previousLocation: String,
    clash: Boolean,
    checkedAt: Date,
  },
  { _id: false }
);

/**
 * The latest link check of one bookmark. `location` is the link it is about:
 * when the bookmark has another link, it counts as not checked.
 */
const linkCheckResultSchema = new Schema(
  {
    bookmarkId: { type: Schema.Types.ObjectId, required: true },
    userId: { type: String, required: true },
    location: { type: String, required: true },
    // missing when the link was replaced or excluded and not checked since
    result: { type: String, enum: RESULT_VALUES },
    reason: String,
    // suggested link, and which kind of bookmark already has it
    newLocation: String,
    clash: { type: String, enum: CLASHES },
    // dates of the checks that count towards "dead"
    failures: { type: [Date], default: undefined },
    runId: { type: Schema.Types.ObjectId },
    repairRunId: Schema.Types.ObjectId,
    checkedAt: Date,
    // when the link was really opened; decides who is next
    openedAt: Date,
    // for undo
    previousLocation: String,
    // dismissed or undone links, never suggested or applied again
    rejectedLocations: { type: [String], default: undefined },
    excluded: Boolean,
    admin: adminResultSchema,
    __v: { type: Number, select: false },
  },
  { collection: 'link_check_results' }
);

linkCheckResultSchema.index({ bookmarkId: 1 }, { unique: true });
linkCheckResultSchema.index({ userId: 1, result: 1 });
linkCheckResultSchema.index({ 'admin.runId': 1, 'admin.result': 1 });

module.exports = mongoose.model('LinkCheckResult', linkCheckResultSchema);
module.exports.RESULT_VALUES = RESULT_VALUES;
