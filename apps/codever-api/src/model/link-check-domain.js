const mongoose = require('mongoose');
const Schema = mongoose.Schema;

/** Limits for one domain, over all checks and restarts. */
const linkCheckDomainSchema = new Schema(
  {
    _id: String, // the domain
    nextRequestAt: { type: Date, required: true },
    // times of the latest requests, at most the daily limit
    requests: [Date],
    refusals: { type: Number, default: 0 },
    blockedUntil: Date,
    __v: { type: Number, select: false },
  },
  { collection: 'link_check_domains' }
);

module.exports = mongoose.model('LinkCheckDomain', linkCheckDomainSchema);
