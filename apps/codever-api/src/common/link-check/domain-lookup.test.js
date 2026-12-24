const { lookUpDomain, isLookupWorking } = require('./domain-lookup');

const CONTROL = { 'wikipedia.org': 'ok', 'iana.org': 'ok' };

const fakeResolver = (answers, fallback = 'ENOTFOUND') => ({
  resolveNs: jest.fn(async (name) => {
    const answer = answers[name] || fallback;
    if (answer !== 'ok') {
      throw Object.assign(new Error(answer), { code: answer });
    }
    return ['ns.example.net'];
  }),
});

test('a domain without any existing parent is gone', async () => {
  const resolver = fakeResolver(CONTROL);
  expect(await lookUpDomain('www.example.com', { resolver })).toBe('gone');
  expect(resolver.resolveNs.mock.calls.map(([name]) => name)).toEqual([
    'www.example.com',
    'example.com',
    'wikipedia.org',
    'iana.org',
  ]);
});

test('an unknown host with an existing parent is not gone', async () => {
  const resolver = fakeResolver({ ...CONTROL, 'example.com': 'ok' });
  expect(await lookUpDomain('wiki.example.com', { resolver })).toBe('exists');
});

test('a name without name servers still exists', async () => {
  const resolver = fakeResolver({ ...CONTROL, 'example.com': 'ENODATA' });
  expect(await lookUpDomain('example.com', { resolver })).toBe('exists');
});

test('SERVFAIL and timeouts are unclear', async () => {
  for (const code of ['ESERVFAIL', 'ETIMEOUT', 'EREFUSED']) {
    const resolver = fakeResolver({ ...CONTROL, 'example.com': code });
    expect(await lookUpDomain('www.example.com', { resolver })).toBe('unclear');
  }
});

test.each(['ENOTFOUND', 'ETIMEOUT', 'ECONNREFUSED'])(
  'a resolver that answers everything with %s is broken',
  async (code) => {
    const resolver = fakeResolver({}, code);
    expect(await lookUpDomain('www.example.com', { resolver })).toBe('broken');
    expect(await isLookupWorking({ resolver })).toBe(false);
  }
);

test('one failing control domain is enough to not trust the lookup', async () => {
  const resolver = fakeResolver({ 'wikipedia.org': 'ok' });
  expect(await lookUpDomain('example.com', { resolver })).toBe('broken');
});
