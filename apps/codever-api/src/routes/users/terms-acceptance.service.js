const TermsAcceptance = require('../../model/terms-acceptance');
const User = require('../../model/user');
const ValidationError = require('../../error/validation.error');
const termsVersion = require('../../common/terms-version');

/*
 * Acceptances are recorded from this time on. Users whose account data is
 * older were using Codever before, so they are asked to accept *updated*
 * Terms rather than welcomed as new users. Set it to the day the
 * acceptance feature is deployed, at the latest the effective date of the
 * first recorded version.
 */
const ACCEPTANCE_INTRODUCED_AT = new Date('2027-01-01T00:00:00Z');

/*
 * User IDs that accepted the current version. Records are never deleted and
 * the version only changes with a deploy (new process), so a positive entry
 * never becomes stale.
 */
const acceptedCurrent = new Set();

const toStatus = (latest, existingUser) => ({
  currentVersion: termsVersion.version,
  effectiveDate: termsVersion.effectiveDate,
  accepted: !!latest && latest.version === termsVersion.version,
  acceptedVersion: latest ? latest.version : null,
  acceptedAt: latest ? latest.acceptedAt : null,
  existingUser,
});

const findLatest = (userId) =>
  TermsAcceptance.findOne({ userId: userId }).sort({ acceptedAt: -1 }).lean();

/*
 * Whether the user used Codever before: they accepted an earlier version,
 * or their account data predates acceptances. Account data without
 * createdAt was created before timestamps were added, so it is older.
 */
const isExistingUser = async (userId, latest) => {
  if (latest) {
    return true;
  }
  const userData = await User.findOne({ userId: userId })
    .select('createdAt')
    .lean();
  return (
    !!userData &&
    (!userData.createdAt || userData.createdAt < ACCEPTANCE_INTRODUCED_AT)
  );
};

const statusOf = async (userId) => {
  const latest = await findLatest(userId);
  return toStatus(latest, await isExistingUser(userId, latest));
};

/**
 * The user's acceptance status for the current Terms of Service version.
 */
const getStatus = async (userId) => {
  const status = await statusOf(userId);
  if (status.accepted) {
    acceptedCurrent.add(userId);
  }
  return status;
};

/**
 * Records that the user accepted the given (current) version.
 *
 * @returns {{created: boolean, status: object}} created is false when the
 * user had already accepted this version; nothing is recorded then.
 */
const accept = async (userId, version) => {
  if (!version || version !== termsVersion.version) {
    throw new ValidationError('The Terms of Service version is not current', [
      `Accept the current version ${termsVersion.version}`,
    ]);
  }

  let created = false;
  const alreadyAccepted = await TermsAcceptance.exists({ userId, version });
  if (!alreadyAccepted) {
    const existingUser = await isExistingUser(userId, await findLatest(userId));
    try {
      await TermsAcceptance.create({
        userId,
        version,
        acceptedAt: new Date(),
        kind: existingUser ? 'update' : 'first',
      });
      created = true;
    } catch (error) {
      // accepted at the same time from another tab: keep the first record
      if (error.code !== 11000) {
        throw error;
      }
    }
  }

  acceptedCurrent.add(userId);
  return { created, status: await statusOf(userId) };
};

/**
 * Whether the user accepted the current version (cached when true).
 */
const hasAcceptedCurrent = async (userId) => {
  if (acceptedCurrent.has(userId)) {
    return true;
  }
  const accepted = await TermsAcceptance.exists({
    userId,
    version: termsVersion.version,
  });
  if (accepted) {
    acceptedCurrent.add(userId);
  }
  return !!accepted;
};

/* for tests */
const clearCache = () => acceptedCurrent.clear();

module.exports = {
  ACCEPTANCE_INTRODUCED_AT,
  getStatus,
  accept,
  hasAcceptedCurrent,
  clearCache,
};
