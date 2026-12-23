const mongoose = require('mongoose');
const Schema = mongoose.Schema;

/** Host names, subdomains included, that checks skip for one owner. */
const linkCheckExcludedSitesSchema = new Schema(
  {
    userId: { type: String, required: true },
    hosts: [String],
    __v: { type: Number, select: false },
  },
  { collection: 'link_check_excluded_sites' }
);

linkCheckExcludedSitesSchema.index({ userId: 1 }, { unique: true });

module.exports = mongoose.model(
  'LinkCheckExcludedSites',
  linkCheckExcludedSitesSchema
);
