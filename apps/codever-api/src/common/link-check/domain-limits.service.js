const LinkCheckDomain = require('../../model/link-check-domain');
const { NAME_LOOKUP_ERRORS } = require('../outbound/check-link');
const { REFUSED_STATUS } = require('./judge-link');
const { DAY_MS } = require('./link-failures');

/**
 * Keeps requests to a domain slow and rare, over all checks, processes and
 * restarts, so that no firewall takes Codever for an attacker.
 */

const PAUSE_MS = 5000;
const REQUESTS_PER_DAY = 300;
const MAX_REFUSALS = 3;
const BLOCKED_MS = 30 * DAY_MS;
// how long a request may take before others stop waiting for its end
const REQUEST_LOCK_MS = 20000;

// a firewall that doesn't want us resets, refuses or silently drops
const DROPPED_ERRORS = ['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT'];

const isDuplicateKey = (error) => error.code === 11000;

const ensureDomain = async (domain, now) => {
  try {
    await LinkCheckDomain.updateOne(
      { _id: domain },
      { $setOnInsert: { nextRequestAt: now, refusals: 0, requests: [] } },
      { upsert: true }
    );
  } catch (error) {
    if (!isDuplicateKey(error)) {
      throw error;
    }
  }
};

/**
 * Reserves the next request to a domain. After it, finishRequest() has to be
 * called.
 *
 * @returns {Promise<{reserved: true, reservedAt: Date} | {waitMs: number} | {refusal: string}>}
 */
const reserveRequest = async (domain, now = new Date()) => {
  await ensureDomain(domain, now);
  const reserved = await LinkCheckDomain.findOneAndUpdate(
    {
      _id: domain,
      nextRequestAt: { $lte: now },
      $and: [
        { $or: [{ blockedUntil: null }, { blockedUntil: { $lte: now } }] },
        {
          $or: [
            { [`requests.${REQUESTS_PER_DAY - 1}`]: { $exists: false } },
            { 'requests.0': { $lte: new Date(now - DAY_MS) } },
          ],
        },
      ],
    },
    {
      $set: { nextRequestAt: new Date(+now + REQUEST_LOCK_MS) },
      $push: { requests: { $each: [now], $slice: -REQUESTS_PER_DAY } },
    }
  )
    .select('_id')
    .lean();
  if (reserved) {
    return { reserved: true, reservedAt: now };
  }

  const current = await LinkCheckDomain.findById(domain).lean();
  if (current.blockedUntil && current.blockedUntil > now) {
    return { refusal: 'domain-paused' };
  }
  if (
    current.requests.length >= REQUESTS_PER_DAY &&
    current.requests[0] > now - DAY_MS
  ) {
    return { refusal: 'domain-limit' };
  }
  return { waitMs: Math.max(current.nextRequestAt - now, 1) };
};

// A DNS pause started during reservation. Don't count an unsent request.
const cancelRequest = async (domain, reservedAt) =>
  LinkCheckDomain.updateOne(
    { _id: domain, nextRequestAt: new Date(+reservedAt + REQUEST_LOCK_MS) },
    { $pull: { requests: reservedAt }, $set: { nextRequestAt: reservedAt } }
  );

const isRefusal = ({ status, error }) =>
  REFUSED_STATUS.includes(status) || DROPPED_ERRORS.includes(error);

/**
 * Starts the pause after a request and counts refusals in a row.
 *
 * @param {{status?: number, error?: string}} answer see check-link.js
 */
const finishRequest = async (domain, answer, now = new Date()) => {
  const nextRequestAt = new Date(+now + PAUSE_MS);
  const blocked = {
    $set: {
      nextRequestAt,
      refusals: 0,
      blockedUntil: new Date(+now + BLOCKED_MS),
    },
  };

  if (answer.status === 429) {
    await LinkCheckDomain.updateOne({ _id: domain }, blocked);
  } else if (isRefusal(answer)) {
    const { refusals } = await LinkCheckDomain.findOneAndUpdate(
      { _id: domain },
      { $set: { nextRequestAt }, $inc: { refusals: 1 } },
      { returnDocument: 'after' }
    ).lean();
    if (refusals >= MAX_REFUSALS) {
      await LinkCheckDomain.updateOne({ _id: domain }, blocked);
    }
  } else if (NAME_LOOKUP_ERRORS.includes(answer.error)) {
    // the domain wasn't contacted
    await LinkCheckDomain.updateOne({ _id: domain }, { $set: { nextRequestAt } });
  } else {
    await LinkCheckDomain.updateOne(
      { _id: domain },
      { $set: { nextRequestAt, refusals: 0 } }
    );
  }
};

module.exports = {
  reserveRequest,
  cancelRequest,
  finishRequest,
  isRefusal,
  REQUESTS_PER_DAY,
};
