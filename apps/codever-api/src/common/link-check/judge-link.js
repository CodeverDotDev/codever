const { RESULTS } = require('./link-rules');

/**
 * Turns the redirect chain of a link into its result. Pure function, so every
 * rule can be tested without a network. "dead" isn't decided here, because it
 * depends on earlier checks (see link-failures.js).
 */

const REFUSED_STATUS = [401, 403, 429];

const CERTIFICATE_ERROR =
  /CERT|SELF_SIGNED|UNABLE_TO_|^ERR_TLS|^ERR_SSL|^EPROTO$/;
const TIMEOUT_ERROR = /TIMEDOUT|TIMEOUT/;

const cantTell = (reason) => ({ result: RESULTS.CANT_TELL, reason });

const withoutWww = (url) => url.hostname.replace(/^www\./, '');
const withoutTrailingSlash = (url) => url.pathname.replace(/\/$/, '');

/** Only `https` instead of `http`, a leading `www.` or a trailing slash. */
const isSameAddress = (from, to) =>
  (from.protocol === to.protocol ||
    (from.protocol === 'http:' && to.protocol === 'https:')) &&
  from.port === to.port &&
  withoutWww(from) === withoutWww(to) &&
  withoutTrailingSlash(from) === withoutTrailingSlash(to) &&
  from.search === to.search;

const judgeError = (code) => {
  if (code === 'EBLOCKEDADDRESS') {
    return { result: RESULTS.INTERNAL, reason: 'private-network' };
  }
  if (CERTIFICATE_ERROR.test(code)) {
    return cantTell('certificate');
  }
  return cantTell(TIMEOUT_ERROR.test(code) ? 'timeout' : 'connection');
};

const judgeStatus = (status) => {
  if (status === 404 || status === 410) {
    return { result: RESULTS.SUSPECT, reason: 'page-gone' };
  }
  if (REFUSED_STATUS.includes(status)) {
    return cantTell('refused');
  }
  return cantTell(status >= 500 ? 'server-error' : 'unexpected-answer');
};

const judgeDomain = (domain) => {
  switch (domain) {
    case 'gone':
      return { result: RESULTS.SUSPECT, reason: 'domain-gone' };
    case 'exists':
      return cantTell('host-unknown');
    default:
      return cantTell('name-lookup');
  }
};

/**
 * @param {string} location the bookmark's link
 * @param {object} chain see check-link.js
 * @returns {{result: string, reason: string, newLocation?: string}}
 */
const judgeLink = (location, chain) => {
  if (chain.stopped) {
    return { result: chain.stopped.result, reason: chain.stopped.reason };
  }
  if (chain.domain) {
    return judgeDomain(chain.domain);
  }
  if (chain.error) {
    return judgeError(chain.error);
  }

  const last = chain.hops[chain.hops.length - 1];
  if (last.status < 200 || last.status > 299) {
    return judgeStatus(last.status);
  }
  const redirects = chain.hops.slice(0, -1);
  if (redirects.length === 0) {
    return { result: RESULTS.WORKS, reason: 'loads' };
  }
  if (redirects.some(({ status }) => status !== 301 && status !== 308)) {
    return { result: RESULTS.WORKS, reason: 'temporary-redirect' };
  }

  const from = new URL(location);
  const to = new URL(last.location);
  const same = isSameAddress(from, to);
  if (from.hash) {
    to.hash = from.hash;
  }
  return {
    result: same ? RESULTS.MOVED_SAME : RESULTS.MOVED_DIFFERENT,
    reason: 'permanent-redirect',
    newLocation: to.href,
  };
};

module.exports = { judgeLink, isSameAddress, REFUSED_STATUS };
