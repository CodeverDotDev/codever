const TermsAcceptanceService = require('./terms-acceptance.service');
const TermsNotAcceptedError = require('../../error/terms-not-accepted.error');
const termsVersion = require('../../common/terms-version');

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/*
 * Writes allowed before acceptance, as paths relative to /:userId:
 * creating the initial user data, deleting it, and accepting the Terms.
 */
const isExemptWrite = (method, path) =>
  ((method === 'POST' || method === 'DELETE') && (path === '/' || path === '')) ||
  (method === 'POST' && /^\/terms-acceptance\/?$/.test(path));

/**
 * Refuses personal writes until the caller accepted the current Terms of
 * Service. Mount with usersRouter.use('/:userId', createGuard(keycloak)).
 *
 * Reads, CORS preflights and the exempt writes pass untouched. Other writes
 * run keycloak.protect() (as every personal write route does) and check
 * the token subject, so an admin acting for another user needs their own
 * acceptance.
 */
const createTermsAcceptanceGuard = (keycloak) => {
  const protect = keycloak.protect();

  return (request, response, next) => {
    if (
      READ_METHODS.includes(request.method) ||
      isExemptWrite(request.method, request.path)
    ) {
      return next();
    }

    protect(request, response, async () => {
      try {
        const subject = request.kauth.grant.access_token.content.sub;
        if (await TermsAcceptanceService.hasAcceptedCurrent(subject)) {
          return next();
        }
        next(new TermsNotAcceptedError(termsVersion.version));
      } catch (error) {
        next(error);
      }
    });
  };
};

module.exports = createTermsAcceptanceGuard;
