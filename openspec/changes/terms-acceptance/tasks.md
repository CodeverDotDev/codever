# Tasks

## 1. Current version and acceptance records (codever-api)

- [ ] 1.1 Add `src/common/terms-version.js` exporting `version: '2.0'` and
      the effective date, and `GET /api/public/terms` returning them. Verify
      with a Jest test of the public route (200, both fields, no token).
- [ ] 1.2 Add the `TermsAcceptance` model (`userId`, `version`,
      `acceptedAt`, `kind: 'first' | 'update'`, unique index on
      `{ userId, version }`). Verify with a model test of the fields and the
      unique index.
- [ ] 1.3 Add `terms-acceptance.service.js` with `getStatus(userId)`,
      `accept(userId, version)` (400 `ValidationError` for a missing or
      outdated version, `kind` from earlier records, duplicate key treated
      as already accepted) and `hasAcceptedCurrent(userId)` with the
      positive in-memory cache. Verify with unit tests for new user,
      outdated acceptance, accept, accept twice and outdated version.
- [ ] 1.4 Add `GET` and `POST /api/personal/users/:userId/terms-acceptance`
      to `user.router.js` with `keycloak.protect()` and
      `userIdTokenValidator.validateUserId` (201 on first record, 200 when
      already accepted). Verify with router tests including another user's
      `userId` (401).
- [ ] 1.5 Add `TermsNotAcceptedError` and its `app.js` mapping to 403 with
      `code: 'TERMS_NOT_ACCEPTED'` and `currentVersion`. Verify with a test
      of the error handler response body.

## 2. Enforcement (codever-api)

- [ ] 2.1 Add `terms-acceptance.guard.js` and mount it in `user.router.js`
      before the sub-routers: pass `GET`/`HEAD`/`OPTIONS` and the exempt
      writes (`POST /:userId`, `DELETE /:userId`, `POST
      /:userId/terms-acceptance`); for other writes run
      `keycloak.protect()` and check the token subject. Verify with tests:
      bookmark create refused (403) and nothing saved, bookmark list
      allowed, initial user data creation allowed, user data deletion
      allowed and records kept, write allowed after acceptance, an
      `OPTIONS` preflight unaffected.
- [ ] 2.2 In `mcp.server.js`, refuse `POST /api/mcp` with HTTP 403 and a
      JSON-RPC `-32000` error after the scope and `mcpServer` checks when
      the current version is not accepted. Verify with `mcp.server.test.js`
      cases (refused before acceptance, existing scope error unchanged,
      tools run after acceptance).
- [ ] 2.3 Document `GET /api/public/terms`, both terms-acceptance
      endpoints and the new 403 in `docs/openapi/openapi.yaml`, and the MCP
      403 in `documentation/mcp/mcp-auth.md`. Verify that `/api/docs` loads
      and shows the new endpoints.

## 3. Acceptance dialog (codever-ui)

- [ ] 3.1 Add `core/legal/terms-version.ts` and
      `core/legal/terms-acceptance.service.ts` (`getStatus`, `accept`,
      `prompt` opening at most one dialog, no localStorage caching), and a
      codever-api Jest test that fails if the UI version or effective date
      differ from `terms-version.js`. Verify with Vitest for the service and
      the Jest cross-check.
- [ ] 3.2 Add the standalone `terms-acceptance-dialog` in `shared/dialog`
      (both headings, version and date, links opening in a new tab,
      unticked checkbox, privacy sentence, "Accept and continue" disabled
      until ticked, "Decline and sign out" with the deletion hint and
      logout), opened with `disableClose: true` and
      `closeOnNavigation: false`. Verify with Vitest for each dialog
      scenario in the spec, including Escape and outside clicks.
- [ ] 3.3 In `AppComponent`, check the status after user data loads and
      prompt when not accepted; show the welcome message only after
      acceptance. Verify with Vitest: new user, outdated version, accepted
      user (no dialog).
- [ ] 3.4 Add an HTTP interceptor that calls `prompt()` on a 403 with
      `code: 'TERMS_NOT_ACCEPTED'` and rethrows. Verify with a Vitest case
      for that 403 and one for an unrelated 403.

## 4. Legal pages (codever-ui)

- [ ] 4.1 Prerequisite, done by the owner: fill every `[[...]]` placeholder
      in `documentation/legal/terms-of-service.md` and `privacy-policy.md`,
      remove the DRAFT notices, and have the text reviewed. Verify with
      `grep -n '\[\[\|DRAFT' documentation/legal/*.md` returning nothing.
- [ ] 4.2 Replace `terms-of-service.component.html` with the v2.0 Terms,
      with version and effective date from `terms-version.ts` at the top.
      Verify with a Vitest spec for the version line and for no `[[`,
      `]]` or "DRAFT".
- [ ] 4.3 Replace `privacy-policy.component.html` with the v2.0 Privacy
      Policy, with version and effective date at the top. Verify with the
      matching Vitest spec in `privacy-policy.component.spec.ts`.

## 5. Integration check

- [ ] 5.1 Run `npm test` in codever-api, and `npm run lint` and `ng test`
      in codever-ui. Then, with `docker-compose up` and `npm start`: sign in
      as a new Keycloak user and accept; sign in as `mock` (no record) and
      check that saving a bookmark fails until accepting; decline and check
      the sign-out; bump the version to `2.1` locally and check that the
      "updated" dialog appears and the MCP endpoint returns 403 until
      accepting.
