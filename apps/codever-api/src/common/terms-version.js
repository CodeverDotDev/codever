/**
 * The current version of the Terms of Service.
 *
 * Change both values in the same commit as the Terms text
 * (documentation/legal/terms-of-service.md and the UI page). The UI mirrors
 * them in apps/codever-ui/src/app/core/legal/terms-version.ts; a test fails
 * if the two differ.
 */
module.exports = Object.freeze({
  version: '2.0',
  effectiveDate: '2027-01-01',
});
