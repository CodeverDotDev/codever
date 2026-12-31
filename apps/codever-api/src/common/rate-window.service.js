const RateWindow = require('../model/rate-window');

// All API workers increment the same UTC-minute bucket. The next minute
// gets a new key, so rate limits reset independently of TTL cleanup.
async function hit(scope, userId, limit, now = Date.now()) {
  const start = now - (now % 60000);
  const window = await RateWindow.findOneAndUpdate(
    { scope, userId, windowStart: new Date(start) },
    {
      $inc: { count: 1 },
      $setOnInsert: { expiresAt: new Date(start + 120000) },
    },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  return {
    allowed: window.count <= limit,
    retryAfterSeconds: Math.ceil((start + 60000 - now) / 1000),
  };
}

module.exports = { hit };
