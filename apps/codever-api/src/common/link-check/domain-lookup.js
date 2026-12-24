const dns = require('dns');
const net = require('net');

const { parseDomains } = require('./link-rules');

/**
 * Decides whether the whole domain of an unknown host is gone, or only the
 * host itself is unknown, for example because it exists only inside a company.
 */

const DEFAULT_CONTROL_DOMAINS = ['wikipedia.org', 'iana.org'];

// the name server knows for sure: this name doesn't exist
const NOT_EXISTING = 'ENOTFOUND';
// the name exists, but has no name server entry of its own
const NO_RECORD = 'ENODATA';

const createResolver = () =>
  new dns.promises.Resolver({ timeout: 5000, tries: 2 });

const getControlDomains = () => {
  const configured = parseDomains(process.env.LINK_CHECK_CONTROL_DOMAINS);
  return configured.length > 0 ? configured : DEFAULT_CONTROL_DOMAINS;
};

/** @returns {Promise<'exists' | 'missing' | 'unclear'>} */
const lookUpName = async (name, resolver) => {
  try {
    await resolver.resolveNs(name);
    return 'exists';
  } catch (error) {
    if (error.code === NOT_EXISTING) {
      return 'missing';
    }
    return error.code === NO_RECORD ? 'exists' : 'unclear';
  }
};

/** Whether the server can look up domains that surely exist. */
const isLookupWorking = async ({ resolver = createResolver() } = {}) => {
  const answers = await Promise.all(
    getControlDomains().map((domain) => lookUpName(domain, resolver))
  );
  return answers.every((answer) => answer === 'exists');
};

/** The host and its parents, down to two labels. */
const nameAndParents = (host) => {
  const labels = host.split('.');
  return labels.slice(0, -1).map((_label, index) => labels.slice(index).join('.'));
};

/**
 * @returns {Promise<'exists' | 'gone' | 'unclear' | 'broken'>} `exists` when
 *   the host or a parent exists, `broken` when the server's own name lookup
 *   doesn't work, so nothing can be said
 */
const lookUpDomain = async (host, { resolver = createResolver() } = {}) => {
  if (net.isIP(host)) {
    return 'exists';
  }
  let answer = 'gone';
  for (const name of nameAndParents(host)) {
    const nameAnswer = await lookUpName(name, resolver);
    if (nameAnswer === 'exists') {
      return 'exists';
    }
    if (nameAnswer === 'unclear') {
      answer = 'unclear';
    }
  }
  return (await isLookupWorking({ resolver })) ? answer : 'broken';
};

module.exports = { lookUpDomain, isLookupWorking };
