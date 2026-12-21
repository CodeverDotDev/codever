/**
 * The current Terms of Service version shown on /terms-and-conditions.
 *
 * Mirrors apps/codever-api/src/common/terms-version.js; a codever-api test
 * fails if the two differ. The acceptance dialog always uses the version
 * returned by the API.
 */
export const TERMS_VERSION = {
  version: '2.0',
  effectiveDate: '2027-01-01',
} as const;

/** Contact address for account deletion requests (see the Privacy Policy). */
export const LEGAL_CONTACT_EMAIL = 'contact@codever.dev';

/** The current Privacy Policy version shown on /privacy-policy. */
export const PRIVACY_POLICY_VERSION = {
  version: '2.0',
  effectiveDate: '2027-01-01',
} as const;
