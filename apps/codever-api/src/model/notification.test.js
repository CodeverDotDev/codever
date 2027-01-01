const { getStatus } = require('./notification');

describe('getStatus', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const before = new Date('2027-01-09T12:00:00Z');
  const after = new Date('2027-01-11T12:00:00Z');

  it.each([
    ['draft', {}],
    ['draft', { endsAt: before }],
    ['published', { publishedAt: before }],
    ['published', { publishedAt: before, endsAt: after }],
    ['ended', { publishedAt: before, endsAt: now }],
    ['withdrawn', { publishedAt: before, withdrawnAt: now }],
    ['withdrawn', { publishedAt: before, withdrawnAt: now, endsAt: before }],
  ])('is %s for %o', (status, dates) => {
    expect(getStatus(dates, now)).toBe(status);
  });
});
