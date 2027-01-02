const { validate } = require('./admin-notifications.service');

const valid = { title: 'News', text: 'Something new' };

const errorsOf = (input) => {
  try {
    validate(input);
  } catch (error) {
    return error.validationErrors;
  }
  return [];
};

describe('validate a notification', () => {
  it('trims title and text and leaves the optional fields empty', () => {
    expect(validate({ title: ' News ', text: ' Text\n' })).toEqual({
      title: 'News',
      text: 'Text',
      audience: undefined,
      endsAt: null,
    });
  });

  it('accepts the maximum lengths after trimming, each audience and an end', () => {
    const end = '2027-02-01T10:00:00.000Z';
    expect(
      errorsOf({
        title: ` ${'x'.repeat(120)} `,
        text: ` ${'x'.repeat(2000)} `,
        audience: 'all',
        endsAt: end,
      })
    ).toEqual([]);
    expect(errorsOf({ ...valid, audience: 'visitors' })).toEqual([]);
    expect(validate({ ...valid, audience: 'existing', endsAt: end }).endsAt).toEqual(
      new Date(end)
    );
  });

  it.each([
    ['nothing', undefined],
    ['a blank title', { ...valid, title: '  ' }],
    ['a long title', { ...valid, title: 'x'.repeat(121) }],
    ['a title that is no text', { ...valid, title: { $ne: null } }],
    ['a blank text', { ...valid, text: '' }],
    ['a long text', { ...valid, text: 'x'.repeat(2001) }],
    ['an unknown audience', { ...valid, audience: 'admins' }],
    ['no audience value', { ...valid, audience: null }],
    ['an end that is no date', { ...valid, endsAt: 'soon' }],
    ['a number as end', { ...valid, endsAt: 1 }],
    ['an empty end', { ...valid, endsAt: '' }],
    ['another field', { ...valid, publishedAt: '2027-01-01' }],
  ])('refuses %s', (_name, input) => {
    expect(errorsOf(input).length).toBeGreaterThan(0);
  });
});
