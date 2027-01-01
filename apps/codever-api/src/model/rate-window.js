const mongoose = require('mongoose');
const schema = new mongoose.Schema(
  {
    scope: { type: String, required: true },
    userId: { type: String, required: true },
    windowStart: { type: Date, required: true },
    count: Number,
    expiresAt: Date,
  },
  { collection: 'rate_windows' }
);
schema.index({ scope: 1, userId: 1, windowStart: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('RateWindow', schema);
