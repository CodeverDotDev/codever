const http = require('http');
const https = require('https');

const { publicOnlyAgentFor } = require('./public-url.guard');
const { RESULTS, applyTextRules } = require('../link-check/link-rules');
const { lookUpDomain } = require('../link-check/domain-lookup');

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10000;
const REDIRECT_STATUS = [301, 302, 303, 307, 308];
const NAME_LOOKUP_ERRORS = ['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL', 'ENODATA'];

const HEADERS = {
  'User-Agent': 'CodeverLinkCheck/1.0 (+https://www.codever.dev/link-check)',
  Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
};

/**
 * One ordinary GET that ends as soon as the headers are there, so no page is
 * downloaded. HEAD isn't used, because some sites answer it wrongly.
 *
 * @returns {Promise<{status: number, redirect?: string} | {error: string}>}
 */
const requestHeaders = (url, { agentFor, timeoutMs }) =>
  new Promise((resolve) => {
    let timer;
    let request;
    const finish = (answer) => {
      clearTimeout(timer);
      resolve(answer);
      if (request) {
        request.destroy();
      }
    };
    try {
      request = (url.protocol === 'https:' ? https : http).get(url, {
        agent: agentFor(url),
        headers: HEADERS,
      });
    } catch (error) {
      return finish({ error: error.code || 'UNKNOWN' });
    }
    timer = setTimeout(() => finish({ error: 'ETIMEDOUT' }), timeoutMs);
    // stays registered: destroying the request can emit another error
    request.on('error', (error) => finish({ error: error.code || 'UNKNOWN' }));
    request.on('response', (response) =>
      finish({
        status: response.statusCode,
        redirect: response.headers.location,
      })
    );
  });

const stopped = (hops, result, reason) => ({
  hops,
  stopped: { result, reason },
});

/**
 * Opens a link like a browser would, one GET per redirect step, and reports
 * the whole chain. Only public addresses are reached (see public-url.guard).
 *
 * @param {string} location
 * @param {object} [options]
 * @param {(domain: string, link: string) => Promise<string | undefined>} [options.beforeRequest]
 *   waits until the domain may be requested; returns a reason to not do it
 * @param {(domain: string, answer: object) => Promise<void>} [options.afterRequest]
 * @param {() => Promise<boolean>} [options.waitForLookup] called when the
 *   server's own name lookup is broken; true when it works again
 * @returns {Promise<{
 *   hops: {location: string, status: number}[],
 *   stopped?: {result: string, reason: string},
 *   domain?: 'exists' | 'gone' | 'unclear',
 *   error?: string,
 *   lookupBroken?: boolean,
 * }>}
 */
const checkLink = async (
  location,
  {
    beforeRequest = async () => undefined,
    afterRequest = async () => {},
    waitForLookup = async () => false,
    lookUp = lookUpDomain,
    agentFor = publicOnlyAgentFor,
    timeoutMs = TIMEOUT_MS,
  } = {}
) => {
  const hops = [];
  const visited = new Set();
  let nextLocation = location;

  for (;;) {
    const target = applyTextRules(nextLocation);
    if (target.result) {
      return stopped(hops, target.result, target.reason);
    }
    const { url, host, domain } = target;
    url.hash = '';

    const refusal = await beforeRequest(domain, url.href);
    if (refusal) {
      return stopped(hops, RESULTS.CANT_TELL, refusal);
    }
    const answer = await requestHeaders(url, { agentFor, timeoutMs });
    await afterRequest(domain, answer);

    if (NAME_LOOKUP_ERRORS.includes(answer.error)) {
      const found = await lookUp(host);
      if (found !== 'broken') {
        // only "this name doesn't exist" may lead to a missing domain
        const isUnclear = answer.error !== 'ENOTFOUND' && found === 'gone';
        return { hops, domain: isUnclear ? 'unclear' : found };
      }
      if (await waitForLookup()) {
        continue; // nothing was requested, so this isn't a second try
      }
      return { hops, lookupBroken: true };
    }
    if (answer.error) {
      return { hops, error: answer.error };
    }

    hops.push({ location: nextLocation, status: answer.status });
    visited.add(url.href);
    if (!REDIRECT_STATUS.includes(answer.status) || !answer.redirect) {
      return { hops };
    }

    try {
      nextLocation = new URL(answer.redirect, url).href;
    } catch (_error) {
      return stopped(hops, RESULTS.CANT_TELL, 'unexpected-answer');
    }
    const nextWithoutHash = nextLocation.replace(/#.*$/, '');
    if (visited.has(nextWithoutHash) || hops.length > MAX_REDIRECTS) {
      return stopped(hops, RESULTS.CANT_TELL, 'redirect-loop');
    }
  }
};

module.exports = { checkLink, NAME_LOOKUP_ERRORS };
