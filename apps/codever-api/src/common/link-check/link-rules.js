const net = require('net');

const { isBlockedAddress } = require('../outbound/public-url.guard');

/**
 * What can be said about a link from its text alone, without a request or a
 * name lookup.
 */

const RESULTS = {
  WORKS: 'works',
  MOVED_SAME: 'moved-same-address',
  MOVED_DIFFERENT: 'moved-different-address',
  SUSPECT: 'suspect',
  DEAD: 'dead',
  CANT_TELL: 'cant-tell',
  INTERNAL: 'internal',
};

// reserved or commonly used for private networks
const PRIVATE_ENDINGS = [
  'corp',
  'home',
  'home.arpa',
  'internal',
  'intranet',
  'lan',
  'local',
  'localdomain',
  'localhost',
  'private',
];

// endings below which everybody can register a name, so the "domain" has one
// label more; not complete on purpose, a missing one only makes checks slower
const SHARED_ENDINGS = new Set([
  'ac.uk',
  'co.at',
  'co.il',
  'co.in',
  'co.jp',
  'co.kr',
  'co.nz',
  'co.uk',
  'co.za',
  'com.ar',
  'com.au',
  'com.br',
  'com.cn',
  'com.mx',
  'com.tr',
  'com.ua',
  'gov.uk',
  'net.au',
  'org.au',
  'org.uk',
  'azurewebsites.net',
  'blogspot.com',
  'github.io',
  'gitlab.io',
  'herokuapp.com',
  'netlify.app',
  'pages.dev',
  'readthedocs.io',
  'vercel.app',
  'web.app',
  'wordpress.com',
]);

const ALLOWED_PORTS = ['', '80', '443'];

/** Host name without IPv6 brackets and trailing dot, in lower case. */
const hostOf = (url) =>
  url.hostname
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/\.$/, '')
    .toLowerCase();

const isHostWithin = (host, domain) =>
  host === domain || host.endsWith(`.${domain}`);

const isPrivateHost = (host) =>
  net.isIP(host)
    ? isBlockedAddress(host)
    : !host.includes('.') ||
      PRIVATE_ENDINGS.some((ending) => isHostWithin(host, ending));

/** The domain all limits count for: a host name together with its siblings. */
const domainOf = (host) => {
  if (net.isIP(host)) {
    return host;
  }
  const labels = host.split('.');
  const size = SHARED_ENDINGS.has(labels.slice(-2).join('.')) ? 3 : 2;
  return labels.slice(-size).join('.');
};

const parseDomains = (value) =>
  (value || '')
    .split(',')
    .map((domain) => domain.trim().toLowerCase().replace(/\.$/, ''))
    .filter(Boolean);

/** Domains that are never requested (LINK_CHECK_BLOCKED_DOMAINS). */
const getBlockedDomains = () =>
  parseDomains(process.env.LINK_CHECK_BLOCKED_DOMAINS);

const parseUrl = (location) => {
  try {
    return new URL(location);
  } catch (_error) {
    return null;
  }
};

/**
 * @returns {{url: URL, host: string, domain: string}
 *   | {result: string, reason: string}} the parts needed for a request, or
 *   the final result when the link must not be requested
 */
const applyTextRules = (
  location,
  { blockedDomains = getBlockedDomains() } = {}
) => {
  const url = parseUrl(location);
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    return { result: RESULTS.CANT_TELL, reason: 'unsupported-link' };
  }
  const host = hostOf(url);
  if (isPrivateHost(host)) {
    return { result: RESULTS.INTERNAL, reason: 'private-network' };
  }
  if (url.username || url.password) {
    return { result: RESULTS.CANT_TELL, reason: 'unsupported-link' };
  }
  if (!ALLOWED_PORTS.includes(url.port)) {
    return { result: RESULTS.CANT_TELL, reason: 'unusual-port' };
  }
  if (blockedDomains.some((domain) => isHostWithin(host, domain))) {
    return { result: RESULTS.CANT_TELL, reason: 'blocked-domain' };
  }
  return { url, host, domain: domainOf(host) };
};

module.exports = {
  RESULTS,
  applyTextRules,
  domainOf,
  hostOf,
  isHostWithin,
  parseDomains,
  parseUrl,
};
