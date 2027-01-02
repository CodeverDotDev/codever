## 1. Switch

- [x] 1.1 Add `publicMcpServer: { enabled: false }` to
  `feature-toggles.json` and `isPublicMcpServerEnabled()` to
  `feature-toggle.service.js`. Verify with unit tests in
  `feature-toggle.service.test.js` for on, off, missing, malformed and
  unreadable settings, and that `getFeatureToggles` keeps its shape.
- [x] 1.2 Mount `feature-toggles.json` read-only into the API container in
  `docker-compose.prod.yml`. Verify with `docker compose config` and, in a
  container with this mount, that an edit on the host is seen without a
  restart.
- [x] 1.3 Stop tracking `feature-toggles.json`, ignore it in Git and Docker,
  and add `feature-toggles.json.example` with everything off. Update the
  tests that read the file and the setup instructions. Verify that
  `npm test` passes with and without the file.

## 2. Tools

- [ ] 2.1 Create `public-mcp.service.js` with result mappers that copy only
  the allowed fields and build public page links. Verify with unit tests in
  `public-mcp.service.test.js` that `userId`, `userDisplayName`, `origin`
  and `shareableId` never appear.
- [ ] 2.2 Add `searchPublicEntries` with input validation, merging, sorting
  and paging (design D2). Verify with unit tests for text and tag-only
  order, type filter, combined limit of 50, second page, paging past 100
  and empty input.
- [ ] 2.3 Add `getPublicEntry` with one not-found error and truncation at
  100,000 characters. Verify with unit tests for both types, private,
  missing and malformed ids, and long content.

## 3. Endpoint

- [ ] 3.1 Create `public-mcp.router.js` with the two read-only tools, the
  untrusted-content notice and generic tool errors, and mount it in
  `app.js`. Verify with unit tests in `public-mcp.router.test.js` that the
  tool list and notices are correct and that errors hide internal details.
- [ ] 3.2 Answer 404 when switched off, 405 for `GET` and `DELETE`, and 400
  for batches. Verify with router unit tests that no tool runs in any of
  these cases and that an `Authorization` header changes nothing.
- [ ] 3.3 Add `public-mcp.router.integration-test.js` with public and
  private entries of both types. Verify with
  `npm run test:integration` that private entries are never returned, that
  an entry made private disappears, and that `/api/mcp` still returns 401
  without a token.

## 4. Request limits

- [ ] 4.1 Add the `geo` list, both zones and the `/api/public/mcp` location
  to `nginx/conf.d/codever.dev.conf` (design D4). Verify with `nginx -t` in
  the nginx container.
- [ ] 4.2 Test the limits against a local nginx container. Verify by
  observing 429 with a JSON body above the per-IP limit, 429 above the
  endpoint limit from an exempted address, 413 for a body over 64 KB, and
  normal answers from `/api/mcp` meanwhile.

## 5. Documentation

- [ ] 5.1 Update the MCP how-to page and overview (design D7). Verify with
  a Vitest test that a signed-out visitor sees the MCP section and both
  URLs, and with `npm run lint` and `npm run build` in `apps/codever-ui`.
- [ ] 5.2 Document the endpoint, limits, IP exemption and switch in
  `documentation/mcp/public-mcp.md`, linked from `mcp-auth.md`. Verify by
  checking every value against the code and nginx configuration.

## 6. Launch check

- [ ] 6.1 Run `npm test` in both apps and verify that all tests pass.
- [ ] 6.2 With the switch on, connect Claude Code, claude.ai, Cursor and
  VS Code. Verify that each connects without a login prompt, runs both
  tools, and works with the private server configured next to it. Record
  the results in `documentation/mcp/public-mcp.md`.
- [ ] 6.3 About a week after launch, check the nginx logs for 429s on
  `/api/public/mcp`. Verify that the decision about exempting hosted-client
  ranges is recorded in `documentation/mcp/public-mcp.md`.
