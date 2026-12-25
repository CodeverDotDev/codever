jest.mock('./public-bookmarks.service');
jest.mock('./public-notes.service');
jest.mock('./public-search.service');
jest.mock('../../common/searching/bookmarks-search.service');

const express = require('express');
const request = require('supertest');

const BookmarksSearchService = require('../../common/searching/bookmarks-search.service');
const PublicBookmarksService = require('./public-bookmarks.service');
const PublicNotesService = require('./public-notes.service');
const PublicSearchService = require('./public-search.service');

const app = express();
app.use('/bookmarks', require('./public-bookmarks.router'));
app.use('/notes', require('./public-notes.router'));
app.use('/search-results', require('./public-search.router'));

describe('page size of the public endpoints', () => {
  beforeEach(() => jest.resetAllMocks());

  // [url, service function, position of the limit in its arguments]
  test.each([
    ['/bookmarks?', () => PublicBookmarksService.getLatestPublicBookmarks, 1],
    ['/bookmarks?q=java&', () => BookmarksSearchService.findPublicBookmarks, 2],
    ['/bookmarks/tagged/java?', () => PublicBookmarksService.getBookmarksForTag, 3],
    ['/notes?', () => PublicNotesService.getLatestPublicNotes, 1],
    ['/notes?q=java&', () => PublicNotesService.searchPublicNotes, 2],
    ['/search-results?q=java&', () => PublicSearchService.getPublicSearchResults, 2],
  ])('%s is limited', async (url, getServiceFunction, position) => {
    const serviceFunction = getServiceFunction();
    serviceFunction.mockResolvedValue([]);

    await request(app).get(`${url}limit=5000`).expect(200);
    await request(app).get(`${url}limit=0`).expect(200);

    expect(serviceFunction.mock.calls.map((args) => args[position])).toEqual([
      100, 50,
    ]);
  });

  test('the tag list allows the 500 tags the UI requests, but not more', async () => {
    PublicBookmarksService.getMostUsedPublicTags.mockResolvedValue([]);

    await request(app).get('/bookmarks/tags?limit=500').expect(200);
    await request(app).get('/bookmarks/tags?limit=5000').expect(200);

    expect(PublicBookmarksService.getMostUsedPublicTags.mock.calls).toEqual([
      [500],
      [500],
    ]);
  });
});
