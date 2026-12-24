const { RESULTS } = require('./link-rules');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const MIN_GAP_MS = DAY_MS;
const DEAD_AFTER_FAILURES = 3;
const DEAD_AFTER_MS = 14 * DAY_MS;
const MAX_KEPT_FAILURES = 10;

const isDead = (failures) =>
  failures.length >= DEAD_AFTER_FAILURES &&
  failures[failures.length - 1] - failures[0] >= DEAD_AFTER_MS;

const addFailure = (failures, now) => {
  const last = failures[failures.length - 1];
  if (last && now - last < MIN_GAP_MS) {
    return failures;
  }
  const all = [...failures, now];
  // the first one decides how long the link has been failing
  return all.length > MAX_KEPT_FAILURES ? [all[0], ...all.slice(2)] : all;
};

/**
 * Combines the result of one check with earlier failures of the same link.
 * A link that is dead stays dead while checks can't tell.
 *
 * @param {Date[]} failures earlier dates, oldest first
 * @returns {{result: string, failures: Date[]}}
 */
const applyFailures = (result, failures, now) => {
  if (result === RESULTS.SUSPECT) {
    const all = addFailure(failures, now);
    return { result: isDead(all) ? RESULTS.DEAD : result, failures: all };
  }
  if (result === RESULTS.CANT_TELL) {
    return { result: isDead(failures) ? RESULTS.DEAD : result, failures };
  }
  return { result, failures: [] };
};

module.exports = { applyFailures, DAY_MS };
