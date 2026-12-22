/**
 * Thrown when a user who has not accepted the current Terms of Service
 * version tries to change data (mapped to HTTP 403 TERMS_NOT_ACCEPTED).
 */
class TermsNotAcceptedError extends Error {
  constructor(currentVersion) {
    super(
      `You need to accept the Terms of Service (version ${currentVersion}) ` +
        'at https://www.codever.dev before you can change your data.'
    );

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, TermsNotAcceptedError);
    }

    this.name = 'TermsNotAcceptedError';
    this.code = 'TERMS_NOT_ACCEPTED';
    this.currentVersion = currentVersion;
  }
}

module.exports = TermsNotAcceptedError;
