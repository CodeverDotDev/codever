// POST /api/mcp over HTTP with a mocked Keycloak: the token subject and
// scopes come from the Authorization header ("Bearer <sub> <scope...>").
jest.mock('keycloak-connect', () =>
  class {
    middleware() {
      return (request, response, next) => next();
    }

    protect() {
      return (request, response, next) => {
        const [sub, ...scopes] = (request.headers.authorization || '')
          .replace(/^Bearer /, '')
          .split(' ');
        if (!sub) return response.sendStatus(401);
        request.kauth = {
          grant: { access_token: { content: { sub, scope: scopes.join(' ') } } },
        };
        next();
      };
    }
  }
);
jest.mock('./mcp-tools.service', () => ({
  searchEntries: jest.fn(),
  getEntry: jest.fn(),
  listTags: jest.fn(),
  listCollections: jest.fn(),
  createNote: jest.fn(),
  updateNote: jest.fn(),
}));
jest.mock('../common/feature-toggle.service', () => ({
  isMcpServerEnabled: jest.fn(() => true),
  isMcpCreateNotesEnabled: jest.fn(() => false),
}));
jest.mock('../common/config', () => ({
  config: () => JSON.parse(require('fs').readFileSync(require('path').resolve(__dirname, '../../env.json.example'), 'utf8')).test,
}));
jest.mock('../routes/users/terms-acceptance.service', () => ({
  hasAcceptedCurrent: jest.fn(),
}));
jest.mock('../common/terms-version', () => ({ version: '2.0', effectiveDate: '2026-12-22' }));

const express = require('express');
const request = require('supertest');
const mcpTools = require('./mcp-tools.service');
const toggles = require('../common/feature-toggle.service');
const TermsAcceptanceService = require('../routes/users/terms-acceptance.service');

const app = express();
app.use(express.json());
app.use('/api/mcp', require('./mcp.server'));

const USER_ID = 'user-123';

const callSearch = (authorization = `Bearer ${USER_ID} mcp:read`) =>
  request(app)
    .post('/api/mcp')
    .set('Authorization', authorization)
    .set('Accept', 'application/json, text/event-stream')
    .send({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'search_entries', arguments: { query: 'java' } },
    });

beforeEach(() => {
  jest.clearAllMocks();
  toggles.isMcpServerEnabled.mockReturnValue(true);
  mcpTools.searchEntries.mockResolvedValue({ items: [] });
});

describe('POST /api/mcp and the Terms of Service', () => {
  it('refuses a user who has not accepted the current version and runs no tool', async () => {
    TermsAcceptanceService.hasAcceptedCurrent.mockResolvedValue(false);

    const response = await callSearch();

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe(-32000);
    expect(response.body.error.message).toContain('Terms of Service');
    expect(response.body.error.message).toContain('https://www.codever.dev');
    expect(TermsAcceptanceService.hasAcceptedCurrent).toHaveBeenCalledWith(USER_ID);
    expect(mcpTools.searchEntries).not.toHaveBeenCalled();
  });

  it('keeps the scope error unchanged', async () => {
    TermsAcceptanceService.hasAcceptedCurrent.mockResolvedValue(false);

    const response = await callSearch(`Bearer ${USER_ID}`);

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('insufficient_scope');
    expect(TermsAcceptanceService.hasAcceptedCurrent).not.toHaveBeenCalled();
  });

  it('keeps the access error unchanged', async () => {
    toggles.isMcpServerEnabled.mockReturnValue(false);
    TermsAcceptanceService.hasAcceptedCurrent.mockResolvedValue(false);

    const response = await callSearch();

    expect(response.status).toBe(403);
    expect(response.body.error.message).toBe('MCP server is not enabled for this user');
    expect(TermsAcceptanceService.hasAcceptedCurrent).not.toHaveBeenCalled();
  });

  it('runs the tool after acceptance', async () => {
    TermsAcceptanceService.hasAcceptedCurrent.mockResolvedValue(true);

    const response = await callSearch();

    expect(response.status).toBe(200);
    expect(mcpTools.searchEntries).toHaveBeenCalled();
  });
});
