jest.mock('keycloak-connect', () =>
  class {
    middleware() {
      return (request, response, next) => next();
    }

    protect() {
      return (request, response, next) => {
        const subject = request.headers.authorization?.replace(/^Bearer /, '');
        if (!subject) return response.sendStatus(401);
        request.kauth = {
          grant: { access_token: { content: { sub: subject } } },
        };
        next();
      };
    }
  }
);
jest.mock('../../common/config', () => ({
  config: () => ({ keycloak: {}, basicApiUrl: 'http://localhost:3000/api' }),
}));
jest.mock('../../common/terms-version', () => ({
  version: '2.0',
  effectiveDate: '2027-01-01',
}));
jest.mock('../../model/terms-acceptance', () => ({
  findOne: jest.fn(),
  exists: jest.fn(),
  create: jest.fn(),
  deleteOne: jest.fn(),
  deleteMany: jest.fn(),
}));
// no account data: a new user
jest.mock('../../model/user', () => ({
  findOne: jest.fn(() => ({ select: () => ({ lean: async () => null }) })),
}));
jest.mock('./user-data.service', () => ({
  createUserData: jest.fn(),
  deleteUserData: jest.fn(),
}));
jest.mock('./bookmarks/personal-bookmarks.service', () => ({
  createBookmark: jest.fn(),
}));
jest.mock('../../common/searching/bookmarks-search.service', () => ({
  findPersonalBookmarks: jest.fn(),
}));
jest.mock('../../common/mappers/bookmark-request.mapper', () => ({
  toBookmark: jest.fn(() => ({ name: 'A bookmark' })),
}));

require('express-async-errors');
const express = require('express');
const request = require('supertest');
const TermsAcceptance = require('../../model/terms-acceptance');
const UserDataService = require('./user-data.service');
const PersonalBookmarksService = require('./bookmarks/personal-bookmarks.service');
const personalBookmarksSearchService = require('../../common/searching/bookmarks-search.service');
const TermsAcceptanceService = require('./terms-acceptance.service');
const ValidationError = require('../../error/validation.error');
const UseridValidationError = require('./userid-validation.error');
const handleTermsNotAcceptedError = require('../../error/terms-not-accepted.handler');

const app = express();
app.use(express.json());
app.use('/api/personal/users', require('./user.router'));
app.use(handleTermsNotAcceptedError);
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error instanceof UseridValidationError
      ? 401
      : error instanceof ValidationError
      ? 400
      : 500;
  res.status(status).json({ message: error.message });
});

const USER_ID = 'owner';
const auth = `Bearer ${USER_ID}`;
const base = `/api/personal/users/${USER_ID}`;

// in-memory stand-in for the termsacceptances collection
let records;

beforeEach(() => {
  jest.clearAllMocks();
  TermsAcceptanceService.clearCache();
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
  PersonalBookmarksService.createBookmark.mockResolvedValue({ id: 'b1' });
  personalBookmarksSearchService.findPersonalBookmarks.mockResolvedValue([
    { name: 'A bookmark' },
  ]);
  UserDataService.createUserData.mockResolvedValue({ userId: USER_ID });
  UserDataService.deleteUserData.mockResolvedValue('user deleted');
});

describe('GET /:userId/terms-acceptance', () => {
  it('returns the status of a new user', async () => {
    const response = await request(app).get(`${base}/terms-acceptance`).set('Authorization', auth);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      currentVersion: '2.0',
      effectiveDate: '2027-01-01',
      accepted: false,
      acceptedVersion: null,
      acceptedAt: null,
      existingUser: false,
    });
  });

  it('refuses another user with 401', async () => {
    const response = await request(app)
      .get('/api/personal/users/someone-else/terms-acceptance')
      .set('Authorization', auth);

    expect(response.status).toBe(401);
  });

  it('refuses a request without token with 401', async () => {
    const response = await request(app).get(`${base}/terms-acceptance`);

    expect(response.status).toBe(401);
  });
});

describe('POST /:userId/terms-acceptance', () => {
  const accept = (version, userId = USER_ID) =>
    request(app)
      .post(`/api/personal/users/${userId}/terms-acceptance`)
      .set('Authorization', auth)
      .send({ version });

  it('records the first acceptance with 201', async () => {
    const response = await accept('2.0');

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ accepted: true, acceptedVersion: '2.0' });
    expect(response.body.acceptedAt).toBeTruthy();
    expect(records).toHaveLength(1);
  });

  it('answers 200 and keeps one record when accepting twice', async () => {
    await accept('2.0');
    const response = await accept('2.0');

    expect(response.status).toBe(200);
    expect(records).toHaveLength(1);
  });

  it('refuses an outdated version with 400', async () => {
    const response = await accept('1.0');

    expect(response.status).toBe(400);
    expect(records).toHaveLength(0);
  });

  it("refuses another user's userId with 401", async () => {
    const response = await accept('2.0', 'someone-else');

    expect(response.status).toBe(401);
    expect(records).toHaveLength(0);
  });
});

describe('terms acceptance guard', () => {
  const createBookmark = () =>
    request(app)
      .post(`${base}/bookmarks`)
      .set('Authorization', auth)
      .send({ name: 'A bookmark', location: 'https://example.com' });

  it('refuses a bookmark before acceptance with 403 and saves nothing', async () => {
    const response = await createBookmark();

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      httpStatus: 403,
      code: 'TERMS_NOT_ACCEPTED',
      currentVersion: '2.0',
    });
    expect(PersonalBookmarksService.createBookmark).not.toHaveBeenCalled();
  });

  it('allows listing bookmarks before acceptance', async () => {
    const response = await request(app)
      .get(`${base}/bookmarks?q=java`)
      .set('Authorization', auth);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([{ name: 'A bookmark' }]);
  });

  it('allows creating the initial user data before acceptance', async () => {
    const response = await request(app)
      .post(base)
      .set('Authorization', auth)
      .send({ userId: USER_ID });

    expect(response.status).toBe(201);
    expect(UserDataService.createUserData).toHaveBeenCalled();
  });

  it('allows deleting the user data and keeps the acceptance records', async () => {
    await request(app).post(`${base}/terms-acceptance`).set('Authorization', auth).send({ version: '2.0' });

    const response = await request(app).delete(base).set('Authorization', auth);

    expect(response.status).toBe(204);
    expect(UserDataService.deleteUserData).toHaveBeenCalledWith(USER_ID);
    expect(TermsAcceptance.deleteOne).not.toHaveBeenCalled();
    expect(TermsAcceptance.deleteMany).not.toHaveBeenCalled();
    expect(records).toHaveLength(1);
  });

  it('refuses updating the user data before acceptance', async () => {
    const response = await request(app)
      .put(base)
      .set('Authorization', auth)
      .send({ userId: USER_ID });

    expect(response.status).toBe(403);
  });

  it('allows a bookmark after acceptance', async () => {
    await request(app).post(`${base}/terms-acceptance`).set('Authorization', auth).send({ version: '2.0' });

    const response = await createBookmark();

    expect(response.status).toBe(201);
    expect(PersonalBookmarksService.createBookmark).toHaveBeenCalled();
  });

  it('lets an OPTIONS preflight through without a token', async () => {
    const response = await request(app).options(`${base}/bookmarks`);

    expect(response.status).not.toBe(401);
    expect(response.status).not.toBe(403);
  });

  it('checks the token subject, not the path userId', async () => {
    records.push({ userId: 'someone-else', version: '2.0', acceptedAt: new Date(), kind: 'first' });

    const response = await request(app)
      .post('/api/personal/users/someone-else/bookmarks')
      .set('Authorization', auth)
      .send({ name: 'A bookmark' });

    expect(response.status).toBe(403);
  });
});
