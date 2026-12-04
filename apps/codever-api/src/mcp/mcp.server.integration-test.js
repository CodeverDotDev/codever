const app = require('../app');

const request = require('supertest');
const superagent = require('superagent');
const fs = require('fs');
const path = require('path');

const common = require('../common/config');
const config = common.config();

const MCP_URL = '/api/mcp';
const MOCK_USER = 'a7908cb5-3b37-4cc1-a751-42f674d870e1';
const togglesPath = path.resolve(__dirname, '../../feature-toggles.json');

const TOKEN_ENDPOINT = `${config.keycloak['auth-server-url']}/realms/${config.keycloak.realm}/protocol/openid-connect/token`;

/**
 * Fetch a Codever MCP access token via the local `codever-mcp` client's
 * password (direct access) grant, mirroring dev-only/mcp-token.sh.
 * @param {string[]} extraScopes Additional scope strings to request.
 */
async function getMcpToken(extraScopes = []) {
  const scope = ['openid', 'offline_access', ...extraScopes].join(' ');
  const response = await superagent
    .post(TOKEN_ENDPOINT)
    .send('client_id=codever-mcp')
    .send('username=mock')
    .send('password=mock')
    .send('grant_type=password')
    .send(`scope=${scope}`)
    .set('Accept', 'application/json');
  return response.body.access_token;
}

async function getIntegrationServiceAccountToken() {
  const response = await superagent
    .post(config.integration_tests.token_endpoint)
    .send(`client_id=${config.integration_tests.client_id}`)
    .send(`client_secret=${config.integration_tests.client_secret}`)
    .send('grant_type=client_credentials')
    .set('Accept', 'application/json');
  return response.body.access_token;
}

function parseJsonRpcBody(res) {
  const contentType = res.headers['content-type'] || '';
  if (contentType.includes('application/json')) {
    return res.body;
  }
  const text = res.text || '';
  const match = text.match(/data:\s*(\{.*\})$/m) || text.match(/data:\s*(\{.*\})/);
  if (match) {
    try {
      return JSON.parse(match[1]);
    } catch (err) {
      // fall through to the whole-body parse below
    }
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    return {};
  }
}

async function postJsonRpc(token, payload) {
  const res = await request(app)
    .post(MCP_URL)
    .set('Authorization', `Bearer ${token}`)
    .set('Content-Type', 'application/json')
    .set('Accept', 'application/json, text/event-stream')
    .send(payload);
  return { status: res.statusCode, body: parseJsonRpcBody(res) };
}

function toolNames(body) {
  return (body && body.result && body.result.tools ? body.result.tools : []).map((t) => t.name);
}

function callResultText(body) {
  const result = body && body.result;
  if (!result || !Array.isArray(result.content)) return null;
  return result.content.map((item) => item.text).join('');
}

/**
 * Temporarily rewrite feature-toggles.json while running `fn`, then restore
 * the exact original bytes. The toggle service reads the file on every call,
 * so this exercises the live re-read path without leaving state behind.
 */
async function withToggles(mutate, fn) {
  const original = fs.readFileSync(togglesPath, 'utf8');
  try {
    const toggles = JSON.parse(original);
    mutate(toggles);
    fs.writeFileSync(togglesPath, JSON.stringify(toggles, null, 2));
    return await fn();
  } finally {
    fs.writeFileSync(togglesPath, original);
  }
}

describe('MCP server — authenticated note creation (integration)', () => {
  let readToken;
  let writeToken;
  let originalToggles;
  const createdNoteIds = [];

  beforeAll(async () => {
    // The committed mcpCreateNotes allowlist ships empty. Enable the mock user
    // for the duration of this suite, then restore the exact original bytes.
    originalToggles = fs.readFileSync(togglesPath, 'utf8');
    const toggles = JSON.parse(originalToggles);
    toggles.mcpCreateNotes.enabledUserIds = [...new Set([...(toggles.mcpCreateNotes.enabledUserIds || []), MOCK_USER])];
    fs.writeFileSync(togglesPath, JSON.stringify(toggles, null, 2));

    readToken = await getMcpToken();
    writeToken = await getMcpToken(['mcp:write']);
  });

  afterAll(async () => {
    // Best-effort cleanup of notes created via MCP (as the mock user, via REST).
    if (writeToken) {
      const accessToken = await getMcpToken(['mcp:write']);
      const { getBearerToken } = require('../common/testing/test.utils');
      for (const noteId of createdNoteIds) {
        try {
          await request(app)
            .delete(`/api/personal/users/${MOCK_USER}/notes/${noteId}`)
            .set('Authorization', getBearerToken(accessToken));
        } catch (err) {
          // best-effort cleanup
        }
      }
    }
    if (originalToggles !== undefined) {
      fs.writeFileSync(togglesPath, originalToggles);
    }
  });

  it('exposes four read tools to a default read-only token', async () => {
    const response = await postJsonRpc(readToken, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(response.status).toBe(200);
    expect(toolNames(response.body).sort()).toEqual(['get_entry', 'list_collections', 'list_tags', 'search_entries']);
  });

  it('denies a token with the wrong audience (not codever-mcp)', async () => {
    const wrongAudienceToken = await getIntegrationServiceAccountToken();
    const response = await postJsonRpc(wrongAudienceToken, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect([401, 403]).toContain(response.status);
  });

  it('denies a user not enabled in the mcpServer allowlist', async () => {
    await withToggles((toggles) => {
      toggles.mcpServer.enabledUserIds = toggles.mcpServer.enabledUserIds.filter((id) => id !== MOCK_USER);
    }, async () => {
      const response = await postJsonRpc(readToken, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      expect(response.status).toBe(403);
      expect(response.body.error).toBeTruthy();
    });
  });

  it('exposes create_note to a write-enabled token and creates a Markdown note', async () => {
    const listResponse = await postJsonRpc(writeToken, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(listResponse.status).toBe(200);
    expect(toolNames(listResponse.body).sort()).toEqual(['create_note', 'get_entry', 'list_collections', 'list_tags', 'search_entries', 'update_note']);

    const createResponse = await postJsonRpc(writeToken, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'create_note',
        arguments: {
          title: 'MCP integration test note',
          content: '```js\nconst x = 1;\n```',
          tags: ['integration', 'mcp', 'test'],
        },
      },
    });

    expect(createResponse.status).toBe(200);
    expect(createResponse.body.result.isError).not.toBe(true);
    const created = JSON.parse(callResultText(createResponse.body));
    expect(created.id).toBeTruthy();
    expect(created.url).toContain('/my-notes/');
    createdNoteIds.push(created.id);
  });

  it('round-trips reference and origin metadata through get_entry', async () => {
    const createResponse = await postJsonRpc(writeToken, {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'create_note',
        arguments: {
          title: 'MCP metadata round-trip',
          content: 'round-trip content',
          reference: 'https://example.com/source',
          origin: { project: 'codever', file: 'src/mcp/mcp.server.js' },
        },
      },
    });
    expect(createResponse.body.result.isError).not.toBe(true);
    const created = JSON.parse(callResultText(createResponse.body));
    createdNoteIds.push(created.id);

    const getResponse = await postJsonRpc(writeToken, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'get_entry', arguments: { id: created.id, type: 'note' } },
    });

    const entry = JSON.parse(callResultText(getResponse.body));
    expect(entry.reference).toBe('https://example.com/source');
    expect(entry.origin).toMatchObject({ project: 'codever', file: 'src/mcp/mcp.server.js' });
  });

  it('does not register create_note for a read-only token and denies a direct call', async () => {
    const listResponse = await postJsonRpc(readToken, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(toolNames(listResponse.body)).not.toContain('create_note');
    expect(toolNames(listResponse.body)).not.toContain('update_note');

    const callResponse = await postJsonRpc(readToken, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'create_note', arguments: { title: 'T', content: 'C' } },
    });

    // Either a JSON-RPC error (tool absent) or an isError result — but never a save.
    const failed = callResponse.body.error !== undefined ||
      (callResponse.body.result && callResponse.body.result.isError === true);
    expect(failed).toBe(true);
  });

  it('partially updates a note, replaces tags, and rejects missing or over-limit updates', async () => {
    const createResponse = await postJsonRpc(writeToken, {
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'create_note', arguments: { title: 'Update target', content: 'Original', tags: ['keep', 'remove'] } },
    });
    const created = JSON.parse(callResultText(createResponse.body));
    createdNoteIds.push(created.id);

    const singleField = await postJsonRpc(writeToken, {
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'update_note', arguments: { id: created.id, title: 'Updated title' } },
    });
    expect(singleField.body.result.isError).not.toBe(true);
    expect(JSON.parse(callResultText(singleField.body))).toMatchObject({ id: created.id, title: 'Updated title', tags: ['keep', 'remove'] });

    const multipleFields = await postJsonRpc(writeToken, {
      jsonrpc: '2.0', id: 3, method: 'tools/call',
      params: { name: 'update_note', arguments: { id: created.id, content: 'Updated content', tags: [' Keep ', 'new'] } },
    });
    expect(multipleFields.body.result.isError).not.toBe(true);
    expect(JSON.parse(callResultText(multipleFields.body))).toMatchObject({ contentType: 'markdown', tags: ['keep', 'new'] });

    const fourteen = Array.from({ length: 14 }, (_, i) => `update-${i}`);
    const tooMany = await postJsonRpc(writeToken, {
      jsonrpc: '2.0', id: 4, method: 'tools/call',
      params: { name: 'update_note', arguments: { id: created.id, tags: fourteen } },
    });
    expect(tooMany.body.result.isError).toBe(true);
    expect(callResultText(tooMany.body)).toContain('max 13');

    for (const id of ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012']) {
      const missing = await postJsonRpc(writeToken, {
        jsonrpc: '2.0', id: 5, method: 'tools/call',
        params: { name: 'update_note', arguments: { id, title: 'Should not save' } },
      });
      expect(missing.body.result.isError).toBe(true);
      expect(callResultText(missing.body)).toContain('exists and belongs');
    }
  });

  it('returns not-found for a note owned by another user and leaves it unchanged', async () => {
    const Note = require('../model/note');
    const foreignNote = await Note.create({
      userId: '07f9ed01-a7d5-4788-9f26-f2b3e5875630',
      type: 'note',
      contentType: 'markdown',
      title: 'Foreign note',
      content: 'Do not touch',
      tags: ['foreign'],
    });

    const updateResponse = await postJsonRpc(writeToken, {
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'update_note', arguments: { id: String(foreignNote._id), title: 'Should not save' } },
    });
    expect(updateResponse.body.result.isError).toBe(true);
    expect(callResultText(updateResponse.body)).toContain('exists and belongs');

    const stored = await Note.findById(foreignNote._id).lean();
    expect(stored.title).toBe('Foreign note');
    expect(stored.content).toBe('Do not touch');

    await Note.deleteOne({ _id: foreignNote._id });
  });

  it('creates, reads, replaces and clears copyable fields, and rejects invalid ones', async () => {
    const callTool = (id, name, args) => postJsonRpc(writeToken, {
      jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args },
    });
    const readFields = async (noteId) =>
      JSON.parse(callResultText((await callTool(90, 'get_entry', { id: noteId, type: 'note' })).body)).copyableFields;
    const related = { label: 'Related note', value: 'http://localhost:4200/my-notes/abc/details' };
    const host = { label: 'Host', value: 'db-1' };

    const createResponse = await callTool(1, 'create_note', {
      title: 'Copyable fields target', content: 'content', copyableFields: [{ ...related, label: ' Related note ' }],
    });
    expect(createResponse.body.result.isError).not.toBe(true);
    const created = JSON.parse(callResultText(createResponse.body));
    createdNoteIds.push(created.id);
    expect(created.copyableFields).toEqual([related]);
    expect(await readFields(created.id)).toEqual([related]);

    const addResponse = await callTool(2, 'update_note', { id: created.id, copyableFields: [related, host] });
    expect(addResponse.body.result.isError).not.toBe(true);
    expect(JSON.parse(callResultText(addResponse.body))).toMatchObject({
      title: 'Copyable fields target', copyableFields: [related, host],
    });

    const titleOnly = await callTool(3, 'update_note', { id: created.id, title: 'Renamed' });
    expect(titleOnly.body.result.isError).not.toBe(true);
    expect(await readFields(created.id)).toEqual([related, host]);

    const multiLine = await callTool(4, 'update_note', {
      id: created.id, copyableFields: [host, { label: 'Token', value: 'top\nsecret' }],
    });
    expect(multiLine.body.result.isError).toBe(true);
    expect(callResultText(multiLine.body)).toContain('Copyable field 2: value');
    expect(callResultText(multiLine.body)).not.toContain('secret');
    const eleven = Array.from({ length: 11 }, (_, i) => ({ label: `L${i}`, value: 'v' }));
    const tooMany = await callTool(5, 'create_note', { title: 'Too many', content: 'c', copyableFields: eleven });
    expect(tooMany.body.result.isError).toBe(true);
    expect(callResultText(tooMany.body)).toContain('at most 10 fields');
    const malformed = await callTool(6, 'update_note', { id: created.id, copyableFields: [{ label: 'Host' }] });
    expect(malformed.body.error !== undefined || malformed.body.result.isError === true).toBe(true);
    expect(await readFields(created.id)).toEqual([related, host]);

    const searchResponse = await callTool(7, 'search_entries', { text: 'Renamed', types: ['note'] });
    const hit = JSON.parse(callResultText(searchResponse.body)).results.find((entry) => entry.id === created.id);
    if (hit) expect(hit).not.toHaveProperty('copyableFields');

    const clearResponse = await callTool(8, 'update_note', { id: created.id, copyableFields: [] });
    expect(clearResponse.body.result.isError).not.toBe(true);
    expect(await readFields(created.id)).toBeUndefined();
  });

  it('does not change or disclose copyable fields of another user\'s note', async () => {
    const Note = require('../model/note');
    const foreignNote = await Note.create({
      userId: '07f9ed01-a7d5-4788-9f26-f2b3e5875630', type: 'note', contentType: 'markdown',
      title: 'Foreign fields', content: 'Do not touch', copyableFields: [{ label: 'Secret', value: 'keep-me' }],
    });

    const response = await postJsonRpc(writeToken, {
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'update_note', arguments: { id: String(foreignNote._id), copyableFields: [] } },
    });
    expect(response.body.result.isError).toBe(true);
    expect(callResultText(response.body)).toContain('exists and belongs');
    expect(callResultText(response.body)).not.toContain('keep-me');

    const stored = await Note.findById(foreignNote._id).lean();
    expect(stored.copyableFields).toEqual([{ label: 'Secret', value: 'keep-me' }]);
    await Note.deleteOne({ _id: foreignNote._id });
  });

  describe('collections', () => {
    const Collection = require('../model/collection');
    const FOREIGN_USER = '07f9ed01-a7d5-4788-9f26-f2b3e5875630';
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const callTool = (token, id, name, args) => postJsonRpc(token, {
      jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args },
    });
    const noteIdsIn = async (collectionId) =>
      (await Collection.findById(collectionId).lean()).items.map((item) => String(item.resourceId));
    let devops;
    let reading;
    let foreign;

    beforeAll(async () => {
      [devops, reading, foreign] = await Promise.all([
        Collection.create({ userId: MOCK_USER, name: `MCP DevOps ${suffix}`, description: 'Ops notes', items: [] }),
        Collection.create({ userId: MOCK_USER, name: `MCP Reading ${suffix}`, items: [] }),
        Collection.create({ userId: FOREIGN_USER, name: `MCP Secret ${suffix}`, items: [] }),
      ]);
    });

    afterAll(async () => {
      await Collection.deleteMany({ _id: { $in: [devops, reading, foreign].filter(Boolean).map((c) => c._id) } });
    });

    it('list_collections returns only the caller\'s collections, without items', async () => {
      const response = await callTool(readToken, 1, 'list_collections', {});
      expect(response.body.result.isError).not.toBe(true);
      const collections = JSON.parse(callResultText(response.body));
      expect(collections).toEqual(expect.arrayContaining([
        { id: String(devops._id), name: devops.name, description: 'Ops notes' },
        { id: String(reading._id), name: reading.name },
      ]));
      expect(collections.map((c) => c.id)).not.toContain(String(foreign._id));
      expect(collections.map((c) => c.name)).not.toContain(foreign.name);
      collections.forEach((c) => expect(c).not.toHaveProperty('items'));

      const withArgument = await callTool(readToken, 2, 'list_collections', { search: 'DevOps' });
      expect(withArgument.body.error !== undefined || withArgument.body.result.isError === true).toBe(true);
    });

    it('create_note assigns owned collections and reports a foreign one as not-found', async () => {
      const response = await callTool(writeToken, 1, 'create_note', {
        title: 'MCP collection assignment', content: 'content',
        collectionIds: [String(devops._id), String(foreign._id), String(devops._id)],
      });
      expect(response.body.result.isError).not.toBe(true);
      const created = JSON.parse(callResultText(response.body));
      createdNoteIds.push(created.id);
      expect(created.url).toContain('/my-notes/');
      expect(created.collections).toEqual({
        assigned: [{ id: String(devops._id), name: devops.name }],
        failed: [{ id: String(foreign._id), reason: 'not-found' }],
      });
      expect(JSON.stringify(created)).not.toContain(foreign.name);

      expect((await noteIdsIn(devops._id)).filter((id) => id === created.id)).toHaveLength(1);
      const storedForeign = await Collection.findById(foreign._id).lean();
      expect(storedForeign.items).toEqual([]);
      expect(storedForeign.name).toBe(foreign.name);
    });

    it('update_note adds to collections without removing existing memberships or changing the note', async () => {
      const createResponse = await callTool(writeToken, 1, 'create_note', {
        title: 'MCP add-only target', content: 'content', tags: ['keep'], collectionIds: [String(reading._id)],
      });
      const created = JSON.parse(callResultText(createResponse.body));
      createdNoteIds.push(created.id);

      const response = await callTool(writeToken, 2, 'update_note', {
        id: created.id, addToCollectionIds: [String(devops._id), String(reading._id)],
      });
      expect(response.body.result.isError).not.toBe(true);
      const updated = JSON.parse(callResultText(response.body));
      expect(updated).toMatchObject({ title: 'MCP add-only target', tags: ['keep'], updatedAt: created.updatedAt });
      expect(updated.collections).toEqual({
        assigned: [{ id: String(devops._id), name: devops.name }, { id: String(reading._id), name: reading.name }],
        failed: [],
      });
      expect(await noteIdsIn(devops._id)).toContain(created.id);
      expect((await noteIdsIn(reading._id)).filter((id) => id === created.id)).toHaveLength(1);
    });

    it('update_note on another user\'s note returns not-found and assigns nothing', async () => {
      const Note = require('../model/note');
      const foreignNote = await Note.create({
        userId: FOREIGN_USER, type: 'note', contentType: 'markdown', title: 'Foreign', content: 'Do not touch',
      });
      try {
        const response = await callTool(writeToken, 1, 'update_note', {
          id: String(foreignNote._id), addToCollectionIds: [String(devops._id)],
        });
        expect(response.body.result.isError).toBe(true);
        expect(callResultText(response.body)).toContain('exists and belongs');
        expect(await noteIdsIn(devops._id)).not.toContain(String(foreignNote._id));
      } finally {
        await Note.deleteOne({ _id: foreignNote._id });
      }
    });
  });

  it('accepts thirteen tags and rejects fourteen tags via create_note', async () => {
    const thirteen = Array.from({ length: 13 }, (_, i) => `tag-${i}`);
    const okResponse = await postJsonRpc(writeToken, {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'create_note', arguments: { title: 'thirteen tags', content: 'content', tags: thirteen } },
    });
    expect(okResponse.body.result.isError).not.toBe(true);
    const created = JSON.parse(callResultText(okResponse.body));
    expect(created.tags).toHaveLength(13);
    createdNoteIds.push(created.id);

    const fourteen = Array.from({ length: 14 }, (_, i) => `tag-${i}`);
    const failResponse = await postJsonRpc(writeToken, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'create_note', arguments: { title: 'fourteen tags', content: 'content', tags: fourteen } },
    });
    expect(failResponse.body.result.isError).toBe(true);
    expect(callResultText(failResponse.body)).toContain('max 13');
  });

  it('denies creation after the user is removed from the creation allowlist while reads continue', async () => {
    await withToggles((toggles) => {
      toggles.mcpCreateNotes.enabledUserIds = toggles.mcpCreateNotes.enabledUserIds.filter((id) => id !== MOCK_USER);
    }, async () => {
      const listResponse = await postJsonRpc(writeToken, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      expect(toolNames(listResponse.body)).not.toContain('create_note');
      expect(toolNames(listResponse.body)).not.toContain('update_note');

      const createResponse = await postJsonRpc(writeToken, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'create_note', arguments: { title: 'T', content: 'C' } },
      });
      const failed = createResponse.body.error !== undefined ||
        (createResponse.body.result && createResponse.body.result.isError === true);
      expect(failed).toBe(true);

      const updateResponse = await postJsonRpc(writeToken, {
        jsonrpc: '2.0', id: 4, method: 'tools/call',
        params: { name: 'update_note', arguments: { id: '507f1f77bcf86cd799439011', title: 'T' } },
      });
      expect(updateResponse.body.error !== undefined ||
        (updateResponse.body.result && updateResponse.body.result.isError === true)).toBe(true);

      const readResponse = await postJsonRpc(writeToken, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'list_tags', arguments: {} },
      });
      expect(readResponse.body.result.isError).not.toBe(true);
    });
  });
});
