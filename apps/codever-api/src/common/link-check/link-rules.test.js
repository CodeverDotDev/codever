const { applyTextRules, domainOf } = require('./link-rules');

const rules = (location, blockedDomains = []) =>
  applyTextRules(location, { blockedDomains });

describe('applyTextRules', () => {
  test.each([
    'http://wiki/start',
    'http://wiki./start',
    'http://localhost',
    'http://localhost:3000/x',
    'http://app.localhost',
    'http://10.1.2.3/',
    'http://192.168.1.1',
    'http://127.1/',
    'http://0x7f000001/',
    'http://[::1]/',
    'http://[fd00::1]/',
    'http://[::ffff:10.0.0.1]/',
    'http://printer.local',
    'http://printer.LOCAL./',
    'https://jira.internal/x',
    'https://jira.corp:8443',
    'http://nas.lan',
    'http://nas.home',
    'http://nas.home.arpa',
    'http://portal.intranet',
    'http://portal.private',
  ])('%s is internal', (location) => {
    expect(rules(location)).toEqual({
      result: 'internal',
      reason: 'private-network',
    });
  });

  test.each([
    'ftp://example.com/file',
    'mailto:a@example.com',
    'chrome://settings',
    'javascript:alert(1)',
    'not a link',
    'http://',
    '',
    'https://user:secret@example.com',
  ])('%s is not supported', (location) => {
    expect(rules(location)).toEqual({
      result: 'cant-tell',
      reason: 'unsupported-link',
    });
  });

  test('does not request unusual ports', () => {
    expect(rules('https://example.com:8443/admin').reason).toBe('unusual-port');
    expect(rules('http://example.com:443/').host).toBe('example.com');
    expect(rules('http://example.com:80/').host).toBe('example.com');
  });

  test('does not request blocked domains and their subdomains', () => {
    const blocked = ['example.com'];
    expect(rules('https://example.com', blocked).reason).toBe('blocked-domain');
    expect(rules('https://a.example.com.', blocked).reason).toBe(
      'blocked-domain'
    );
    expect(rules('https://notexample.com', blocked).host).toBe(
      'notexample.com'
    );
  });

  test('reads blocked domains from the environment', () => {
    process.env.LINK_CHECK_BLOCKED_DOMAINS = ' Example.com , other.org';
    expect(applyTextRules('https://www.example.com').reason).toBe(
      'blocked-domain'
    );
    delete process.env.LINK_CHECK_BLOCKED_DOMAINS;
  });

  test('returns host and domain of a link that can be requested', () => {
    expect(rules('https://Docs.Example.com./a')).toMatchObject({
      host: 'docs.example.com',
      domain: 'example.com',
    });
    expect(rules('https://localhost.example.com').domain).toBe('example.com');
  });
});

test.each([
  ['example.com', 'example.com'],
  ['a.b.example.com', 'example.com'],
  ['www.example.co.uk', 'example.co.uk'],
  ['co.uk', 'co.uk'],
  ['someone.github.io', 'someone.github.io'],
  ['8.8.8.8', '8.8.8.8'],
  ['2606:4700::1111', '2606:4700::1111'],
])('the domain of %s is %s', (host, domain) => {
  expect(domainOf(host)).toBe(domain);
});
