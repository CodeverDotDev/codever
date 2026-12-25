const { getPageAndLimit } = require('./pagination-query-params-helper');

const limitFor = (limit, maxLimit) =>
  getPageAndLimit({ query: { limit } }, maxLimit).limit;

describe('getPageAndLimit', () => {
  test('uses the defaults when nothing is given', () => {
    expect(getPageAndLimit({ query: {} })).toEqual({ page: 1, limit: 50 });
  });

  test('keeps values within the maximum', () => {
    expect(getPageAndLimit({ query: { page: '3', limit: '10' } })).toEqual({
      page: 3,
      limit: 10,
    });
    // the UI loads collections in pages of 100
    expect(limitFor('100')).toBe(100);
  });

  test.each(['101', '100000', '99999999999999999999'])(
    'reduces limit %s to the maximum',
    (limit) => {
      expect(limitFor(limit)).toBe(100);
    }
  );

  test.each(['0', '-1', '-100000', 'abc', ''])(
    'uses the default for the invalid limit "%s"',
    (limit) => {
      expect(limitFor(limit)).toBe(50);
    }
  );

  test('accepts another maximum', () => {
    expect(limitFor('500', 500)).toBe(500);
    expect(limitFor('501', 500)).toBe(500);
    expect(limitFor('0', 500)).toBe(50);
  });
});
