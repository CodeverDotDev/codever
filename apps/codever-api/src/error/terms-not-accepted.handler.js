const HttpStatus = require('http-status-codes/index');
const TermsNotAcceptedError = require('./terms-not-accepted.error');

/**
 * Express error handler mapping TermsNotAcceptedError to HTTP 403.
 */
module.exports = function handleTermsNotAcceptedError(error, req, res, next) {
  if (error instanceof TermsNotAcceptedError) {
    return res.status(HttpStatus.FORBIDDEN).json({
      httpStatus: HttpStatus.FORBIDDEN,
      code: error.code,
      message: error.message,
      currentVersion: error.currentVersion,
    });
  }
  next(error);
};
