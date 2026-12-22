/**
 * Proxies whose X-Forwarded-For header Express trusts, so request.ip (and the
 * access log) show the real client.
 *
 * In production nginx runs in its own container and reaches the API over the
 * Docker network (a private address), not over loopback. The API port is
 * not published outside that network, so only nginx can send requests that
 * come from such an address; a client on the internet can't fake the header.
 *
 * - loopback:    127.0.0.0/8, ::1 (local development, bare-metal nginx)
 * - uniquelocal: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, fc00::/7
 *                (Docker networks)
 */
const TRUSTED_PROXIES = 'loopback, uniquelocal';

module.exports = { TRUSTED_PROXIES };
