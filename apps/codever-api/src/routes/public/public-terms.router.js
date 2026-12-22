const express = require('express');
const router = express.Router();

const HttpStatus = require('http-status-codes/index');
const termsVersion = require('../../common/terms-version');

/**
 * Returns the current Terms of Service version and its effective date.
 */
router.get('/', (request, response) => {
  return response.status(HttpStatus.OK).json({
    version: termsVersion.version,
    effectiveDate: termsVersion.effectiveDate,
  });
});

module.exports = router;
