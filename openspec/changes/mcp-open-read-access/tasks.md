# Tasks

## 1. Access decision

- [ ] 1.1 Extend `isMcpServerEnabled` in `feature-toggle.service.js` with
  `enabledForAll` and `blockedUserIds` (blocklist first, then open mode,
  then the allowlist, denying on a missing or malformed entry). Make
  `getFeatureToggles` use the same logic for `mcpServer`. Verify with unit
  tests in `feature-toggle.service.test.js` covering open, blocked,
  allowlist, missing and malformed configuration, and matching results from
  `getFeatureToggles`.
- [ ] 1.2 Verify with `mcp.auth.test.js` unit tests that `canCreateNotes`
  is `false` for a blocked user who is in `mcpCreateNotes` with both
  scopes, and that an open-mode user not in `mcpCreateNotes` gets read
  access only.

## 2. Rate limit

- [ ] 2.1 Add the generic `RateWindow` model and `rate-window.service.js`
  `hit(scope, userId, limit)` as defined in `ai-openrouter-metering` D4,
  unless they already exist. Verify the indexes and `hit` (allowed,
  refused, `retryAfterSeconds`) with unit tests.
- [ ] 2.2 Call `hit('mcp', userId, config.mcp.requestsPerMinute || 60)` in
  the `/api/mcp` handler after the access check, returning 429 with
  `Retry-After` and the JSON-RPC error body. Add `mcp.requestsPerMinute` to
  `env.json.example`. Verify with `mcp.server.test.js` unit tests that the
  over-limit request gets 429 without building the MCP server, and that a
  denied (403) request does not call `hit`.

## 3. Documentation and UI text

- [ ] 3.1 Update `documentation/mcp/mcp-auth.md` (access modes, blocklist,
  rate limit, rollback by switching off `enabledForAll`) and the MCP how-to
  page (read-only access for every account, writing enabled separately,
  rate limit, troubleshooting text no longer saying access is rolled out
  gradually). Verify with `npm run lint` in `apps/codever-ui` and by reading
  the page source.

## 4. Verification

- [ ] 4.1 Extend `mcp.server.integration-test.js`: in open mode a user not
  on the allowlist lists exactly the four read tools; a blocked user gets
  403; with a low configured limit, the request over the limit gets 429 and
  the next window is served. Verify with
  `npm run test:integration -- --testPathPattern="mcp.server" --forceExit`.
- [ ] 4.2 Check that the local `codever-mcp` Keycloak client lets an
  ordinary user (not only the mock user) get an `mcp:read` token, and
  record the result. Then run `npm test` in `apps/codever-api` and confirm
  the full unit suite passes.
