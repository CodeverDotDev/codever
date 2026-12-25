const app = require('./app');
const mongoose = require('mongoose');
const request = require('supertest');
const Collection = require('./model/collection');
const {
  getAccessToken,
  getBearerToken,
  getTestUserId,
} = require('./common/testing/test.utils');

describe('Database error responses', () => {
  const name = 'Database errors integration collection';
  let bearerToken;
  let userId;

  const createCollection = () =>
    request(app)
      .post(`/api/personal/users/${userId}/collections`)
      .set('Authorization', bearerToken)
      .send({ name });

  beforeAll(async () => {
    const accessToken = await getAccessToken();
    bearerToken = getBearerToken(accessToken);
    userId = getTestUserId(accessToken);
    await Collection.init(); // the unique index must exist
    await Collection.deleteMany({ userId, name });
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(() => Collection.deleteMany({ userId, name }));

  test('answers 409 to a duplicate key', async () => {
    expect((await createCollection()).status).toBe(201);

    const response = await createCollection();

    expect(response.status).toBe(409);
    expect(response.body.type).toBe('MongoError');
  });

  test('answers 503 to any other database error', async () => {
    // an unknown command makes the server answer with a real driver error
    jest
      .spyOn(Collection.prototype, 'save')
      .mockImplementation(() =>
        mongoose.connection.db.command({ noSuchCommand: 1 })
      );

    const response = await createCollection();

    expect(response.status).toBe(503);
    expect(response.body.type).toBe('MongoError');
  });
});
