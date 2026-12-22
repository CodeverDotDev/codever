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
jest.mock('../../common/feature-toggle.service', () => ({
  isAiNoteRefineEnabled: jest.fn(),
  isAiAssistantEnabled: jest.fn(),
}));
jest.mock('../ai/ai-refine.service', () => ({ refineNoteContent: jest.fn() }));
jest.mock('../ai/ai-refine-bookmark.service', () => ({ refineBookmark: jest.fn() }));

require('express-async-errors');
const express = require('express');
const request = require('supertest');
const FeatureToggleService = require('../../common/feature-toggle.service');
const AiRefineService = require('../ai/ai-refine.service');
const AiRefineBookmarkService = require('../ai/ai-refine-bookmark.service');
const UseridValidationError = require('./userid-validation.error');

const app = express();
app.use(express.json());
app.use('/api/personal/users', require('./user.router'));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  res
    .status(error instanceof UseridValidationError ? 401 : 500)
    .json({ message: error.message });
});

const USER_ID = 'owner';
const auth = `Bearer ${USER_ID}`;

describe.each([
  ['notes', () => AiRefineService.refineNoteContent, { title: 'T', content: 'C' }],
  ['bookmarks', () => AiRefineBookmarkService.refineBookmark, { name: 'N', location: 'https://example.com' }],
])('POST %s/ai-refine server-side gate', (resource, getService, body) => {
  const url = (userId) => `/api/personal/users/${userId}/${resource}/ai-refine`;

  beforeEach(() => {
    jest.clearAllMocks();
    getService().mockResolvedValue({ refined: true });
  });

  it('returns 403 and makes no AI call when aiNoteRefine is not enabled', async () => {
    FeatureToggleService.isAiNoteRefineEnabled.mockReturnValue(false);

    const response = await request(app).post(url(USER_ID)).set('Authorization', auth).send(body);

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('The AI refine feature is not enabled for this user.');
    expect(FeatureToggleService.isAiNoteRefineEnabled).toHaveBeenCalledWith(USER_ID);
    expect(getService()).not.toHaveBeenCalled();
  });

  it('calls the AI service when aiNoteRefine is enabled', async () => {
    FeatureToggleService.isAiNoteRefineEnabled.mockReturnValue(true);

    const response = await request(app).post(url(USER_ID)).set('Authorization', auth).send(body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ refined: true });
    expect(getService()).toHaveBeenCalledWith(USER_ID, expect.objectContaining(body));
  });

  it("rejects another user's id before the toggle check", async () => {
    FeatureToggleService.isAiNoteRefineEnabled.mockReturnValue(true);

    const response = await request(app).post(url('someone-else')).set('Authorization', auth).send(body);

    expect(response.status).toBe(401);
    expect(FeatureToggleService.isAiNoteRefineEnabled).not.toHaveBeenCalled();
    expect(getService()).not.toHaveBeenCalled();
  });
});
