const TermsAcceptance = require('./terms-acceptance');

describe('TermsAcceptance model', () => {
  it('requires userId, version, acceptedAt and kind', () => {
    const error = new TermsAcceptance({}).validateSync();

    expect(Object.keys(error.errors).sort()).toEqual([
      'acceptedAt',
      'kind',
      'userId',
      'version',
    ]);
  });

  it('accepts only first or update as kind', () => {
    const record = (kind) =>
      new TermsAcceptance({
        userId: 'user-1',
        version: '2.0',
        acceptedAt: new Date(),
        kind,
      });

    expect(record('first').validateSync()).toBeUndefined();
    expect(record('update').validateSync()).toBeUndefined();
    expect(record('other').validateSync().errors.kind).toBeDefined();
  });

  it('has a unique index on userId and version', () => {
    expect(TermsAcceptance.schema.indexes()).toContainEqual([
      { userId: 1, version: 1 },
      expect.objectContaining({ unique: true }),
    ]);
  });
});
