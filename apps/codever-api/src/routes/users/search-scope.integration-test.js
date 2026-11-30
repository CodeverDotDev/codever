const app = require('../../app');
const request = require('supertest');
const HttpStatus = require('http-status-codes/index');

const {
  getAccessToken,
  getBearerToken,
  getTestUserId,
  getBookmarkId,
} = require('../../common/testing/test.utils');

describe('Personal search scope tokens tests', () => {
  const baseApiUrlUnderTest = '/api/personal/users';
  const searchWord = 'scopetokenintegration';
  const locationPrefix = 'http://www.codepedia.org/search-scope-integration';

  let bearerToken;
  let testUserId;
  let firstBookmarkId;
  let secondBookmarkId;
  let outsideBookmarkId;
  let noteId;

  async function createBookmark(suffix) {
    const response = await request(app)
      .post(`${baseApiUrlUnderTest}/${testUserId}/bookmarks`)
      .set('Authorization', bearerToken)
      .send({
        name: `Search scope ${suffix} ${searchWord}`,
        location: `${locationPrefix}-${suffix}`,
        tags: ['search-scope-integration-test'],
        userId: testUserId,
        public: false,
      });
    return getBookmarkId(response);
  }

  async function search(query, page = 1, limit = 10) {
    return request(app)
      .get(`${baseApiUrlUnderTest}/${testUserId}/search-results`)
      .set('Authorization', bearerToken)
      .query({ q: query, page: page, limit: limit, include: 'all' });
  }

  function ids(response) {
    return response.body.map((entry) => entry._id);
  }

  beforeAll(async () => {
    const accessToken = await getAccessToken();
    bearerToken = getBearerToken(accessToken);
    testUserId = getTestUserId(accessToken);

    // Clean up leftovers from a previous interrupted run.
    for (const suffix of ['first', 'second', 'outside']) {
      await request(app)
        .delete(`${baseApiUrlUnderTest}/${testUserId}/bookmarks`)
        .query({ location: `${locationPrefix}-${suffix}` })
        .set('Authorization', bearerToken);
    }
    await request(app)
      .delete(`${baseApiUrlUnderTest}/${testUserId}`)
      .set('Authorization', bearerToken);

    const createUserDataResponse = await request(app)
      .post(`${baseApiUrlUnderTest}/${testUserId}`)
      .set('Authorization', bearerToken)
      .send({
        userId: testUserId,
        searches: [],
        readLater: [],
        likes: [],
        watchedTags: [],
        ignoredTags: [],
        pinned: [],
        favorites: [],
        history: [],
      });
    expect(createUserDataResponse.statusCode).toEqual(HttpStatus.CREATED);

    firstBookmarkId = await createBookmark('first');
    secondBookmarkId = await createBookmark('second');
    outsideBookmarkId = await createBookmark('outside');

    const noteResponse = await request(app)
      .post(`${baseApiUrlUnderTest}/${testUserId}/notes`)
      .set('Authorization', bearerToken)
      .send({
        userId: testUserId,
        title: `Search scope note ${searchWord}`,
        content: 'Content used to verify scoped personal search.',
        contentType: 'markdown',
        tags: ['search-scope-integration-test'],
      });
    expect(noteResponse.statusCode).toEqual(HttpStatus.CREATED);
    noteId = noteResponse.body._id;

    const pinnedResponse = await request(app)
      .patch(`${baseApiUrlUnderTest}/${testUserId}/pinned`)
      .set('Authorization', bearerToken)
      .send({
        pinned: [
          { type: 'note', id: noteId },
          { type: 'bookmark', id: firstBookmarkId },
        ],
      });
    expect(pinnedResponse.statusCode).toEqual(HttpStatus.OK);

    const historyResponse = await request(app)
      .patch(`${baseApiUrlUnderTest}/${testUserId}/history`)
      .set('Authorization', bearerToken)
      .send([secondBookmarkId, noteId, firstBookmarkId]);
    expect(historyResponse.statusCode).toEqual(HttpStatus.OK);

    const readLaterResponse = await request(app)
      .patch(`${baseApiUrlUnderTest}/${testUserId}/read-later`)
      .set('Authorization', bearerToken)
      .send({ readLaterBookmarkIds: [secondBookmarkId] });
    expect(readLaterResponse.statusCode).toEqual(HttpStatus.OK);
  });

  afterAll(async () => {
    if (noteId) {
      await request(app)
        .delete(`${baseApiUrlUnderTest}/${testUserId}/notes/${noteId}`)
        .set('Authorization', bearerToken);
    }
    for (const bookmarkId of [
      firstBookmarkId,
      secondBookmarkId,
      outsideBookmarkId,
    ]) {
      if (bookmarkId) {
        await request(app)
          .delete(
            `${baseApiUrlUnderTest}/${testUserId}/bookmarks/${bookmarkId}`
          )
          .set('Authorization', bearerToken);
      }
    }
    await request(app)
      .delete(`${baseApiUrlUnderTest}/${testUserId}`)
      .set('Authorization', bearerToken);
  });

  it('should limit word searches to pinned entries', async () => {
    const response = await search(`${searchWord} in:pinned`);

    expect(response.statusCode).toEqual(HttpStatus.OK);
    expect(ids(response).sort()).toEqual([firstBookmarkId, noteId].sort());
  });

  it('should list history entries in visit order', async () => {
    const response = await search('in:history');

    expect(response.statusCode).toEqual(HttpStatus.OK);
    expect(ids(response)).toEqual([secondBookmarkId, noteId, firstBookmarkId]);
  });

  it('should page token-only results in list order', async () => {
    const response = await search('in:history', 2, 2);

    expect(response.statusCode).toEqual(HttpStatus.OK);
    expect(ids(response)).toEqual([firstBookmarkId]);
  });

  it('should return read-later bookmarks only', async () => {
    const response = await search(`${searchWord} in:read-later`);

    expect(response.statusCode).toEqual(HttpStatus.OK);
    expect(ids(response)).toEqual([secondBookmarkId]);
  });

  it('should intersect several scope tokens', async () => {
    const response = await search('in:pinned in:history');

    expect(response.statusCode).toEqual(HttpStatus.OK);
    expect(ids(response)).toEqual([noteId, firstBookmarkId]);
  });

  it('should return an empty list when no entry is in every list', async () => {
    const response = await search('in:pinned in:read-later');

    expect(response.statusCode).toEqual(HttpStatus.OK);
    expect(response.body).toEqual([]);
  });

  it('should reject an unknown scope', async () => {
    const response = await search('in:favorites');

    expect(response.statusCode).toEqual(HttpStatus.BAD_REQUEST);
    expect(JSON.stringify(response.body)).toContain('in:read-later');
  });

  it('should reject searching the lists of another user', async () => {
    const response = await request(app)
      .get(`${baseApiUrlUnderTest}/another-user-id/search-results`)
      .set('Authorization', bearerToken)
      .query({ q: 'in:pinned', page: 1, limit: 10 });

    expect(response.statusCode).toEqual(HttpStatus.UNAUTHORIZED);
  });
});
