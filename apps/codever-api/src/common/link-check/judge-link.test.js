const { judgeLink } = require('./judge-link');

const FROM = 'http://example.com/a';
const chain = (...hops) => ({
  hops: hops.map(([location, status]) => ({ location, status })),
});
const redirect = (from, to, status = 301) =>
  judgeLink(from, chain([from, status], [to, 200]));

describe('results without a redirect', () => {
  test.each([
    [200, 'works', 'loads'],
    [206, 'works', 'loads'],
    [404, 'suspect', 'page-gone'],
    [410, 'suspect', 'page-gone'],
    [401, 'cant-tell', 'refused'],
    [403, 'cant-tell', 'refused'],
    [429, 'cant-tell', 'refused'],
    [500, 'cant-tell', 'server-error'],
    [503, 'cant-tell', 'server-error'],
    [400, 'cant-tell', 'unexpected-answer'],
    [304, 'cant-tell', 'unexpected-answer'],
  ])('HTTP %i is %s', (status, result, reason) => {
    expect(judgeLink(FROM, chain([FROM, status]))).toEqual({ result, reason });
  });

  test.each([
    ['ETIMEDOUT', 'cant-tell', 'timeout'],
    ['ECONNREFUSED', 'cant-tell', 'connection'],
    ['ECONNRESET', 'cant-tell', 'connection'],
    ['CERT_HAS_EXPIRED', 'cant-tell', 'certificate'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'cant-tell', 'certificate'],
    ['DEPTH_ZERO_SELF_SIGNED_CERT', 'cant-tell', 'certificate'],
    ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'cant-tell', 'certificate'],
    ['EBLOCKEDADDRESS', 'internal', 'private-network'],
  ])('error %s is %s', (error, result, reason) => {
    expect(judgeLink(FROM, { hops: [], error })).toEqual({ result, reason });
  });

  test.each([
    ['gone', 'suspect', 'domain-gone'],
    ['exists', 'cant-tell', 'host-unknown'],
    ['unclear', 'cant-tell', 'name-lookup'],
  ])('an unknown host whose domain is %s is %s', (domain, result, reason) => {
    expect(judgeLink(FROM, { hops: [], domain })).toEqual({ result, reason });
  });

  test('keeps the result of a link that was not requested', () => {
    const stopped = { result: 'cant-tell', reason: 'redirect-loop' };
    expect(judgeLink(FROM, { hops: [], stopped })).toEqual(stopped);
  });
});

describe('redirects', () => {
  test.each([302, 303, 307])('HTTP %i is temporary', (status) => {
    expect(redirect(FROM, 'https://other.org/', status)).toEqual({
      result: 'works',
      reason: 'temporary-redirect',
    });
  });

  test('one temporary redirect makes the whole chain temporary', () => {
    const result = judgeLink(
      FROM,
      chain([FROM, 301], ['https://example.com/a', 302], ['https://b.org', 200])
    );
    expect(result.result).toBe('works');
    expect(result.newLocation).toBeUndefined();
  });

  test('a permanent redirect to a missing page is suspect', () => {
    expect(
      judgeLink(FROM, chain([FROM, 301], ['https://example.com/b', 404])).result
    ).toBe('suspect');
  });

  test.each([
    ['http://example.com/a', 'https://example.com/a'],
    ['http://example.com/a', 'http://www.example.com/a'],
    ['http://www.example.com/a', 'https://example.com/a'],
    ['http://example.com/a', 'http://example.com/a/'],
    ['http://example.com/a/', 'https://example.com/a'],
    ['http://example.com', 'https://www.example.com/'],
    ['https://example.com/a?b=1', 'https://www.example.com/a/?b=1'],
  ])('%s to %s is the same address', (from, to) => {
    expect(redirect(from, to, 308)).toEqual({
      result: 'moved-same-address',
      reason: 'permanent-redirect',
      newLocation: to,
    });
  });

  test.each([
    ['https://example.com', 'http://example.com/'],
    ['http://example.com/a', 'https://example.com/b'],
    ['http://example.com/a', 'https://example.com/A'],
    ['http://example.com/a', 'https://example.com/'],
    ['http://example.com/a', 'https://docs.example.com/a'],
    ['http://example.com/a', 'https://example.org/a'],
    ['http://example.com/a?b=1', 'https://example.com/a'],
    ['http://example.com/a', 'https://example.com/a?ref=1'],
    ['http://example.com/a', 'https://example.com:80/a'],
  ])('%s to %s is a different address', (from, to) => {
    expect(redirect(from, to).result).toBe('moved-different-address');
  });

  test('keeps the part after # of the old link', () => {
    expect(
      redirect('http://example.com/a#top', 'https://www.example.com/a/')
        .newLocation
    ).toBe('https://www.example.com/a/#top');
    expect(
      redirect('http://example.com/a', 'https://example.com/b#new').newLocation
    ).toBe('https://example.com/b#new');
  });
});
