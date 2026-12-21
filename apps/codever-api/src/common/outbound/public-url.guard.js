const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');

const ValidationError = require('../../error/validation.error');

/**
 * Guards requests the server makes to user-supplied URLs (server-side request
 * forgery): only http(s) URLs whose host resolves to public addresses are
 * allowed, so a user can't make the API reach localhost, the private network
 * or a cloud metadata endpoint.
 */

const BLOCKED_ADDRESS = 'EBLOCKEDADDRESS';

const blockList = new net.BlockList();
[
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
].forEach(([address, prefix]) => blockList.addSubnet(address, prefix, 'ipv4'));
[
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['64:ff9b::', 96], // NAT64, can embed private IPv4 addresses
  ['64:ff9b:1::', 48], // local-use NAT64
  ['100::', 64], // discard
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4, can embed private IPv4 addresses
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
].forEach(([address, prefix]) => blockList.addSubnet(address, prefix, 'ipv6'));

/** Whether the server must not connect to this IP address. */
function isBlockedAddress(address) {
  const family = net.isIP(address);
  if (family === 0) {
    return true;
  }
  // IPv4 rules also match IPv4-mapped IPv6 addresses (::ffff:127.0.0.1)
  return blockList.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

function blockedAddressError(hostname) {
  const error = new Error(`${hostname} resolves to a non-public address`);
  error.code = BLOCKED_ADDRESS;
  return error;
}

/**
 * dns.lookup replacement for the outbound agents: refuses the connection when
 * any resolved address is blocked. It runs on every connection, so a host
 * that resolves to a public address when validated and to a private one when
 * connecting (DNS rebinding) is refused too.
 */
function publicOnlyLookup(hostname, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  const lookupOptions =
    typeof options === 'number' ? { family: options } : options || {};
  dns.lookup(hostname, { ...lookupOptions, all: true }, (error, addresses) => {
    if (error) {
      return callback(error);
    }
    if (
      addresses.length === 0 ||
      addresses.some(({ address }) => isBlockedAddress(address))
    ) {
      return callback(blockedAddressError(hostname));
    }
    if (lookupOptions.all) {
      return callback(null, addresses);
    }
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

const httpAgent = new http.Agent({ lookup: publicOnlyLookup });
const httpsAgent = new https.Agent({ lookup: publicOnlyLookup });

function invalidUrl(location, reason) {
  return new ValidationError('Invalid location', [`${location}: ${reason}`]);
}

/**
 * Parses a user-supplied URL and checks what can be checked before
 * connecting: http(s) only, no credentials, and no literal IP address that is
 * blocked (literal IPs skip the DNS lookup, so the agents can't catch them).
 *
 * @returns {URL}
 * @throws {ValidationError}
 */
function assertPublicUrl(location) {
  let url;
  try {
    url = new URL(location);
  } catch (_error) {
    throw invalidUrl(location, 'not a valid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw invalidUrl(location, 'only http and https URLs are allowed');
  }
  if (url.username || url.password) {
    throw invalidUrl(location, 'URLs with credentials are not allowed');
  }
  const hostname = url.hostname.replace(/^\[(.*)\]$/, '$1');
  if (net.isIP(hostname) && isBlockedAddress(hostname)) {
    throw invalidUrl(location, 'the address is not public');
  }
  return url;
}

/** The agent that only connects to public addresses, for the URL's protocol. */
function publicOnlyAgentFor(url) {
  return url.protocol === 'https:' ? httpsAgent : httpAgent;
}

module.exports = {
  BLOCKED_ADDRESS,
  isBlockedAddress,
  publicOnlyLookup,
  assertPublicUrl,
  publicOnlyAgentFor,
};
