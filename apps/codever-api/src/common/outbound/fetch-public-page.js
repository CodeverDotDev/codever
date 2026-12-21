const request = require('superagent');

const ValidationError = require('../../error/validation.error');
const {
  BLOCKED_ADDRESS,
  assertPublicUrl,
  publicOnlyAgentFor,
} = require('./public-url.guard');

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const DEFAULT_TIMEOUT = { response: 5000, deadline: 10000 };

/**
 * GET a user-supplied URL from the server. Only public http(s) addresses are
 * reached (see public-url.guard.js); redirects are followed here, not by
 * superagent, so every hop is checked. Responses are size- and time-limited.
 *
 * @param {string} location the user-supplied URL
 * @param {{timeout?: {response: number, deadline: number}}} [options]
 * @throws {ValidationError} when a URL or redirect target is not public
 */
async function fetchPublicPage(location, { timeout = DEFAULT_TIMEOUT } = {}) {
  let nextLocation = location;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = assertPublicUrl(nextLocation);
    let response;
    try {
      response = await request
        .get(url.href)
        .agent(publicOnlyAgentFor(url))
        .redirects(0)
        .ok((res) => res.status < 400)
        .timeout(timeout)
        .maxResponseSize(MAX_RESPONSE_BYTES);
    } catch (error) {
      if (error.code === BLOCKED_ADDRESS) {
        throw new ValidationError('Invalid location', [
          `${nextLocation}: the address is not public`,
        ]);
      }
      throw error;
    }
    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.location
    ) {
      nextLocation = new URL(response.headers.location, url).href;
      continue;
    }
    return response;
  }
  throw new ValidationError('Invalid location', [
    `${location}: too many redirects`,
  ]);
}

module.exports = { fetchPublicPage };
