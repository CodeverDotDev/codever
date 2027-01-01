const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const AUDIENCES = ['existing', 'all', 'visitors'];

/**
 * A message from the administrators to users or visitors. Its status follows
 * from the dates: it is never stored, so an end needs no scheduled job.
 */
const notificationSchema = new Schema(
  {
    title: { type: String, required: true },
    text: { type: String, required: true }, // Markdown
    // 'existing': only users whose account is older than the publication
    // 'all': every user with an account
    // 'visitors': only people who are not signed in
    audience: { type: String, enum: AUDIENCES, required: true },
    endsAt: Date,
    publishedAt: Date,
    withdrawnAt: Date,
    __v: { type: Number, select: false },
  },
  { timestamps: true, collection: 'notifications' }
);

const getStatus = ({ publishedAt, withdrawnAt, endsAt }, now = new Date()) => {
  if (!publishedAt) {
    return 'draft';
  }
  if (withdrawnAt) {
    return 'withdrawn';
  }
  return endsAt && endsAt <= now ? 'ended' : 'published';
};

/** Query for the notifications with status 'published'. */
const publishedFilter = (now = new Date()) => ({
  publishedAt: { $ne: null },
  withdrawnAt: null,
  $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
});

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.AUDIENCES = AUDIENCES;
module.exports.getStatus = getStatus;
module.exports.publishedFilter = publishedFilter;
