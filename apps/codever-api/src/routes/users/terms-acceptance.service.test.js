jest.mock('../../model/terms-acceptance', () => ({
  findOne: jest.fn(),
  exists: jest.fn(),
  create: jest.fn(),
}));
jest.mock('../../common/terms-version', () => ({
  version: '2.1',
  effectiveDate: '2027-02-01',
}));

const TermsAcceptance = require('../../model/terms-acceptance');
const ValidationError = require('../../error/validation.error');
const service = require('./terms-acceptance.service');

const USER_ID = 'user-1';
const FIRST_ACCEPTED_AT = new Date('2027-02-02T10:00:00Z');

// in-memory stand-in for the collection
let records;

beforeEach(() => {
  jest.clearAllMocks();
  service.clearCache();
  records = [];
  TermsAcceptance.findOne.mockImplementation((query) => ({
    sort: () => ({
      lean: async () =>
        records
          .filter((r) => r.userId === query.userId)
          .sort((a, b) => b.acceptedAt - a.acceptedAt)[0] || null,
    }),
  }));
  TermsAcceptance.exists.mockImplementation(async (query) =>
    records.some(
      (r) =>
        r.userId === query.userId &&
        (query.version === undefined || r.version === query.version)
    )
      ? { _id: 'id' }
      : null
  );
  TermsAcceptance.create.mockImplementation(async (record) => {
    records.push(record);
    return record;
  });
});

describe('getStatus', () => {
  it('reports a new user as not accepted', async () => {
    await expect(service.getStatus(USER_ID)).resolves.toEqual({
      currentVersion: '2.1',
      effectiveDate: '2027-02-01',
      accepted: false,
      acceptedVersion: null,
      acceptedAt: null,
    });
  });

  it('reports an outdated acceptance as not accepted', async () => {
    records.push({ userId: USER_ID, version: '2.0', acceptedAt: FIRST_ACCEPTED_AT, kind: 'first' });

    await expect(service.getStatus(USER_ID)).resolves.toMatchObject({
      accepted: false,
      acceptedVersion: '2.0',
      currentVersion: '2.1',
      acceptedAt: FIRST_ACCEPTED_AT,
    });
  });
});

describe('accept', () => {
  it('records the first acceptance', async () => {
    const result = await service.accept(USER_ID, '2.1');

    expect(result.created).toBe(true);
    expect(result.status).toMatchObject({ accepted: true, acceptedVersion: '2.1' });
    expect(TermsAcceptance.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER_ID, version: '2.1', kind: 'first' })
    );
  });

  it('marks the acceptance of a newer version as update and keeps the history', async () => {
    records.push({ userId: USER_ID, version: '2.0', acceptedAt: FIRST_ACCEPTED_AT, kind: 'first' });

    await service.accept(USER_ID, '2.1');

    expect(records.map((r) => [r.version, r.kind])).toEqual([
      ['2.0', 'first'],
      ['2.1', 'update'],
    ]);
  });

  it('does not add a second record when accepting twice', async () => {
    records.push({ userId: USER_ID, version: '2.1', acceptedAt: FIRST_ACCEPTED_AT, kind: 'first' });

    const result = await service.accept(USER_ID, '2.1');

    expect(result.created).toBe(false);
    expect(result.status.acceptedAt).toBe(FIRST_ACCEPTED_AT);
    expect(TermsAcceptance.create).not.toHaveBeenCalled();
  });

  it('treats a duplicate key error as already accepted', async () => {
    TermsAcceptance.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 11000 }));

    const result = await service.accept(USER_ID, '2.1');

    expect(result.created).toBe(false);
  });

  it.each([undefined, '', '2.0'])('rejects version %p with a ValidationError', async (version) => {
    await expect(service.accept(USER_ID, version)).rejects.toBeInstanceOf(ValidationError);
    expect(TermsAcceptance.create).not.toHaveBeenCalled();
  });
});

describe('hasAcceptedCurrent', () => {
  it('is false before and true after acceptance', async () => {
    await expect(service.hasAcceptedCurrent(USER_ID)).resolves.toBe(false);

    await service.accept(USER_ID, '2.1');

    await expect(service.hasAcceptedCurrent(USER_ID)).resolves.toBe(true);
  });

  it('caches a positive result', async () => {
    records.push({ userId: USER_ID, version: '2.1', acceptedAt: FIRST_ACCEPTED_AT, kind: 'first' });
    await service.hasAcceptedCurrent(USER_ID);
    TermsAcceptance.exists.mockClear();

    await expect(service.hasAcceptedCurrent(USER_ID)).resolves.toBe(true);
    expect(TermsAcceptance.exists).not.toHaveBeenCalled();
  });

  it('does not cache a negative result', async () => {
    await service.hasAcceptedCurrent(USER_ID);
    await service.hasAcceptedCurrent(USER_ID);

    expect(TermsAcceptance.exists).toHaveBeenCalledTimes(2);
  });
});
