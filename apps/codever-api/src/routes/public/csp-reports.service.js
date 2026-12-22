/**
 * Turns Content Security Policy violation reports, as browsers send them,
 * into short log lines. Two formats exist: the legacy `report-uri` body
 * ({"csp-report": {...}}) and the Reporting API body used by `report-to`
 * ([{type: "csp-violation", body: {...}}]).
 *
 * URLs are cut to origin and path, and share-link tokens are redacted, like
 * the nginx access log does, so the logs never hold secrets from shared URLs.
 */

const MAX_REPORTS = 20;
const MAX_FIELD_LENGTH = 300;

const SHARE_TOKEN_PATHS = [
  /^(\/(?:api\/)?(?:public\/)?(?:bookmarks|notes|snippets)\/shared\/)[^/]+/,
  /^(\/api\/personal\/users\/[^/]+\/(?:bookmarks|notes)\/shareable\/)[^/]+/,
];

function truncate(value) {
  const text = String(value);
  return text.length > MAX_FIELD_LENGTH
    ? `${text.substring(0, MAX_FIELD_LENGTH)}…`
    : text;
}

/** Origin and path of a URL, with share tokens redacted. */
function safeUrl(value) {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  let url;
  try {
    url = new URL(String(value));
  } catch (_error) {
    // keywords such as "inline" or "eval"
    return truncate(value);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return url.protocol.replace(/:$/, '');
  }
  let path = url.pathname;
  for (const pattern of SHARE_TOKEN_PATHS) {
    path = path.replace(pattern, '$1[REDACTED]');
  }
  return truncate(url.origin + path);
}

function fromLegacyReport(report) {
  return {
    documentUrl: safeUrl(report['document-uri']),
    directive: report['effective-directive'] || report['violated-directive'],
    blockedUrl: safeUrl(report['blocked-uri']),
    sourceFile: safeUrl(report['source-file']),
    lineNumber: report['line-number'],
    disposition: report.disposition,
  };
}

function fromReportingApi(report) {
  const body = report.body || {};
  return {
    documentUrl: safeUrl(body.documentURL),
    directive: body.effectiveDirective,
    blockedUrl: safeUrl(body.blockedURL),
    sourceFile: safeUrl(body.sourceFile),
    lineNumber: body.lineNumber,
    disposition: body.disposition,
  };
}

function withoutEmptyFields(summary) {
  return Object.fromEntries(
    Object.entries(summary)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [
        key,
        typeof value === 'number' ? value : truncate(value),
      ])
  );
}

/**
 * @param {unknown} body the parsed request body
 * @returns {object[]} one summary per violation, at most MAX_REPORTS
 */
function summarizeCspReports(body) {
  let summaries = [];
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    if (body['csp-report'] && typeof body['csp-report'] === 'object') {
      summaries = [fromLegacyReport(body['csp-report'])];
    }
  } else if (Array.isArray(body)) {
    summaries = body
      .filter((report) => report && report.type === 'csp-violation')
      .slice(0, MAX_REPORTS)
      .map(fromReportingApi);
  }
  return summaries.map(withoutEmptyFields);
}

module.exports = { summarizeCspReports };
