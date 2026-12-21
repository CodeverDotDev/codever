jest.mock('../../model/terms-acceptance', () => ({
  findOne: jest.fn(),
  exists: jest.fn(),
  create: jest.fn(),
}));
jest.mock('../../model/user', () => ({ findOne: jest.fn() }));
jest.mock('../../common/terms-version', () => ({
  version: '2.1',
  effectiveDate: '2027-02-01',
}));

const TermsAcceptance = require('../../model/terms-acceptance');
const User = require('../../model/user');
const ValidationError = require('../../error/validation.error');
const service = require('./terms-acceptance.service');

const USER_ID = 'user-1';
const FIRST_ACCEPTED_AT = new Date('2027-02-02T10:00:00Z');

// in-memory stand-in for the collection
let records;
// the user's account data, or null if none exists yet
let userData;
const before = (date) => new Date(date.getTime() - 24 * 60 * 60 * 1000);
const after = (date) => new Date(date.getTime() + 24 * 60 * 60 * 1000);

beforeEach(() => {
  jest.clearAllMocks();
  service.clearCache();
  records = [];
  userData = null;
  User.findOne.mockImplementation(() => ({
    select: () => ({ lean: async () => userData }),
  }));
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
      existingUser: false,
    });
  });

  it.each([
    ['created after acceptances were introduced', () => ({ createdAt: after(service.ACCEPTANCE_INTRODUCED_AT) }), false],
    ['created before acceptances were introduced', () => ({ createdAt: before(service.ACCEPTANCE_INTRODUCED_AT) }), true],
    ['without createdAt (older than timestamps)', () => ({}), true],
  ])('reports a user whose account data was %s as existingUser %p', async (_, data, expected) => {
    userData = data();

    await expect(service.getStatus(USER_ID)).resolves.toMatchObject({
      accepted: false,
      acceptedVersion: null,
      existingUser: expected,
    });
  });

  it('reports an outdated acceptance as not accepted', async () => {
    records.push({ userId: USER_ID, version: '2.0', acceptedAt: FIRST_ACCEPTED_AT, kind: 'first' });

    await expect(service.getStatus(USER_ID)).resolves.toMatchObject({
      accepted: false,
      acceptedVersion: '2.0',
      currentVersion: '2.1',
      acceptedAt: FIRST_ACCEPTED_AT,
      existingUser: true,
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

  it('marks the first acceptance of a user from before acceptances as update', async () => {
    userData = { createdAt: before(service.ACCEPTANCE_INTRODUCED_AT) };

    await service.accept(USER_ID, '2.1');

    expect(TermsAcceptance.create).toHaveBeenCalledWith(
      expect.objectContaining({ version: '2.1', kind: 'update' })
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
