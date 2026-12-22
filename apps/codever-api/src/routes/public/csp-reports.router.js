const express = require('express');
const router = express.Router();

const HttpStatus = require('http-status-codes/index');
const { summarizeCspReports } = require('./csp-reports.service');

const CSP_REPORT_TYPES = [
  'application/csp-report',
  'application/reports+json',
  'application/json',
];

/**
 * Receives Content Security Policy violation reports from browsers and logs
 * a short, redacted line per violation. No sign-in; nginx rate-limits it with
 * the rest of /api/.
 */
router.post(
  '/',
  express.json({ type: CSP_REPORT_TYPES, limit: '16kb' }),
  (request, response) => {
    for (const summary of summarizeCspReports(request.body)) {
      console.warn(`CSP violation ${JSON.stringify(summary)}`);
    }
    return response.status(HttpStatus.NO_CONTENT).send();
  }
);

module.exports = router;
