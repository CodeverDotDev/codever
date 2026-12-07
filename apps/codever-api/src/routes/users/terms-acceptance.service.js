const TermsAcceptance = require('../../model/terms-acceptance');
const ValidationError = require('../../error/validation.error');
const termsVersion = require('../../common/terms-version');

/*
 * User IDs that accepted the current version. Records are never deleted and
 * the version only changes with a deploy (new process), so a positive entry
 * never becomes stale.
 */
const acceptedCurrent = new Set();

const toStatus = (latest) => ({
  currentVersion: termsVersion.version,
  effectiveDate: termsVersion.effectiveDate,
  accepted: !!latest && latest.version === termsVersion.version,
  acceptedVersion: latest ? latest.version : null,
  acceptedAt: latest ? latest.acceptedAt : null,
});

const findLatest = (userId) =>
  TermsAcceptance.findOne({ userId: userId }).sort({ acceptedAt: -1 }).lean();

/**
 * The user's acceptance status for the current Terms of Service version.
 */
const getStatus = async (userId) => {
  const status = toStatus(await findLatest(userId));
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
    const hasEarlierRecords = await TermsAcceptance.exists({ userId });
    try {
      await TermsAcceptance.create({
        userId,
        version,
        acceptedAt: new Date(),
        kind: hasEarlierRecords ? 'update' : 'first',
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
  return { created, status: toStatus(await findLatest(userId)) };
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
  getStatus,
  accept,
  hasAcceptedCurrent,
  clearCache,
};
