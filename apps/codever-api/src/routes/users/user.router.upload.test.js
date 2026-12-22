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
  config: () => ({ keycloak: {} }),
}));
// these tests are about other checks: the user accepted the Terms
jest.mock('./terms-acceptance.service', () => ({
  hasAcceptedCurrent: jest.fn().mockResolvedValue(true),
}));
jest.mock('./browser-bookmarks-import.service', () => ({
  importBrowserBookmarks: jest.fn(),
}));

require('express-async-errors');
const express = require('express');
const request = require('supertest');
const browserBookmarksImportService = require('./browser-bookmarks-import.service');
const ValidationError = require('../../error/validation.error');

const app = express();
app.use('/api/personal/users', require('./user.router'));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  res
    .status(error instanceof ValidationError ? 400 : 500)
    .json({ message: error.message });
});

const USER_ID = 'owner';
const auth = `Bearer ${USER_ID}`;

describe('file uploads (multer)', () => {
  beforeEach(() => {
    browserBookmarksImportService.importBrowserBookmarks.mockReset();
  });

  it('passes an uploaded bookmarks HTML file and form fields to the import', async () => {
    browserBookmarksImportService.importBrowserBookmarks.mockResolvedValue({
      imported: 1,
    });
    const html = '<DL><DT><A HREF="https://example.com">Example</A></DL>';

    const response = await request(app)
      .post(`/api/personal/users/${USER_ID}/bookmarks/upload`)
      .set('Authorization', auth)
      .field('userDisplayName', 'Mock User')
      .attach('bookmarks', Buffer.from(html), 'bookmarks.html');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ imported: 1 });
    const [userId, buffer, displayName] =
      browserBookmarksImportService.importBrowserBookmarks.mock.calls[0];
    expect(userId).toBe(USER_ID);
    expect(buffer.toString()).toBe(html);
    expect(displayName).toBe('Mock User');
  });

  it('rejects a bookmarks upload that is not an HTML file', async () => {
    const response = await request(app)
      .post(`/api/personal/users/${USER_ID}/bookmarks/upload`)
      .set('Authorization', auth)
      .attach('bookmarks', Buffer.from('{}'), 'bookmarks.json');

    expect(response.status).toBe(400);
    expect(
      browserBookmarksImportService.importBrowserBookmarks
    ).not.toHaveBeenCalled();
  });

  it('rejects a profile picture that is not an image before uploading it', async () => {
    const response = await request(app)
      .post(`/api/personal/users/${USER_ID}/profile-picture`)
      .set('Authorization', auth)
      .attach('image', Buffer.from('not an image'), 'notes.txt');

    expect(response.status).toBe(400);
  });
});
