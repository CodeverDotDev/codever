# Design

## Context

- Personal routes are mounted at `/api/personal/users` (`user.router.js`).
  The router runs `keycloak.middleware()`, mounts the bookmarks, notes,
  collections and share-links sub-routers at line 74, and every route then
  calls `keycloak.protect()` and `userIdTokenValidator`. Some routes accept
  admins acting for another user (`validateIsAdminOrUserId`).
- `PUT /api/personal/users/:userId` replaces the user document with the
  request body (`findOneAndUpdate` with the whole body), and `DELETE`
  removes it. Any field on that document can therefore be set or erased by
  the client.
- On first sign-in the UI creates the user document with `POST
  /:userId` (`UserDataStore.createInitialUserData`). `AppComponent` loads
  user data after sign-in and shows a welcome message until `welcomeAck` is
  set.
- `POST /api/mcp` checks the `mcp:read` scope and the `mcpServer` toggle
  before building the MCP server.
- Errors are mapped to HTTP responses by handlers in `app.js`; async route
  errors reach them through `express-async-errors`.
- Keycloak's built-in "Terms and Conditions" required action exists in the
  realm but is disabled. See proposal.md for why acceptance is needed.

## Goals / Non-Goals

**Goals:**

- One place on the server defines the current version; the API, the
  dialog and the Terms page agree on it.
- A permanent acceptance record that the client cannot forge or erase.
- One check, applied to all personal write routes and MCP, instead of a
  call in each route.

**Non-Goals:**

- Changing the browser extensions or bookmarklets (they show the API's
  403 message as they show other errors today).
- Gating `/api/admin`, `/api/webpage-info` or public routes.
- Consent for AI transfers, account deletion and log retention (see
  the legal review notes, kept outside the repo).

## Decisions

### Record acceptance in Codever, not in Keycloak

Keycloak's Terms and Conditions action stores only a timestamp, has no
versions, needs an admin-API script to ask existing users again, and shows
its own themed page. Login events expire. Recording acceptance in MongoDB
gives versioned, permanent records and an in-app dialog that links to the
real pages. The Keycloak action stays disabled.

### A separate `TermsAcceptance` collection; status derived from it

Model `TermsAcceptance` (`src/model/terms-acceptance.js`): `userId`,
`version`, `acceptedAt`, `kind: 'first' | 'update'`, with a unique index on
`{ userId, version }`. The status endpoint reads the user's latest record
(sort by `acceptedAt` descending) and compares its version with the current
one.

*Alternative*: `termsAcceptance { version, acceptedAt }` on the `User`
document plus a log. Rejected because `PUT /:userId` replaces the user
document from the client body (a client could set or erase the field) and
`DELETE /:userId` removes it. Keeping the records in their own collection,
written only by `POST /terms-acceptance`, makes them append-only without
changing the existing user data endpoints.

The unique index makes acceptance idempotent: a duplicate-key error on
insert (two tabs accepting at once) is treated as "already accepted" and
answered with HTTP 200, not mapped to 409.

### Current version in API code, mirrored in the UI and checked by a test

`src/common/terms-version.js` exports `{ version: '2.0', effectiveDate:
'YYYY-MM-DD' }`. It is code, not `env.json`, because it must change in the
same commit as the Terms text. The UI shows the version on the Terms page
from `core/legal/terms-version.ts`. A Jest test in codever-api reads that
UI file and fails if the version or date differ, so a version bump cannot
update only one side. The dialog always accepts the version returned by the
API.

### One guard on the personal router, using the token subject

New middleware `terms-acceptance.guard.js`, mounted in `user.router.js`
right after `keycloak.middleware()` and before the sub-routers as
`usersRouter.use('/:userId', termsAcceptanceGuard)`. The guard:

- passes `GET`, `HEAD` and `OPTIONS` requests untouched, so CORS
  preflights from the extensions never meet `keycloak.protect()`;
- passes the exempt writes: `POST /:userId`, `DELETE /:userId` and `POST
  /:userId/terms-acceptance`;
- for any other write, runs `keycloak.protect()` (every personal write
  route already does, so valid callers see no new response) to get the
  token, then checks that the token subject (`sub`), not the path
  `:userId`, has accepted the current version, and if not throws
  `TermsNotAcceptedError`.

Using the subject means an admin acting for another user needs their own
acceptance, and a path/token mismatch is still reported as 401 by the
route's existing validator, because the guard only refuses when the
caller's own acceptance is missing.

*Alternative*: a call to the check in each route handler. Rejected:
easy to forget on new routes.

### Cache positive results per process

The guard and MCP keep an in-memory `Set` of user IDs that accepted the
current version. Records are never deleted and the version only changes on
deploy (new process), so a positive cache is never stale. Misses query the
indexed collection.

### Error class and mapping

`src/error/terms-not-accepted.error.js` (`TermsNotAcceptedError`, carrying
the current version). `app.js` maps it to HTTP 403 with `{ httpStatus:
403, code: 'TERMS_NOT_ACCEPTED', message, currentVersion }`. An outdated or
missing `version` on `POST /terms-acceptance` is a `ValidationError` (400).

### MCP check after scope and access

In `mcp.server.js`, after `isMcpEnabledForUser`, check acceptance and
return HTTP 403 with JSON-RPC error `-32000` and a message pointing to
https://www.codever.dev, before building the server.

### UI: dialog service, startup check and interceptor

- `core/legal/terms-acceptance.service.ts`: `getStatus()`, `accept(version)`
  (no localStorage caching), and `prompt()` which opens at most one dialog.
- `shared/dialog/terms-acceptance-dialog`: standalone dialog opened with
  `disableClose: true` and `closeOnNavigation: false`. Headline depends on
  `acceptedVersion` being `null`. The dialog shows the deletion hint next
  to the buttons (a toast would disappear with the logout redirect);
  Decline calls the existing logout steps, moved to a `SignOutService`.
- `AppComponent`, after user data is loaded, calls `getStatus()` and
  `prompt()` if not accepted. The welcome message condition adds "terms
  accepted".
- New HTTP interceptor: a 403 response with `code: 'TERMS_NOT_ACCEPTED'`
  calls `prompt()` and rethrows, so the failing action still shows its
  error.

### Legal pages as static templates

The v2.0 Markdown is converted by hand into the existing
`terms-of-service.component.html` and `privacy-policy.component.html`
(no runtime Markdown), keeping the current page styles. Each shows
"Version X — effective DATE" at the top. Specs check that no `[[`
placeholder or "DRAFT" notice reaches the pages.

## Risks / Trade-offs

- [Extensions and bookmarklets fail for users who have not accepted yet]
  → The 403 message tells them to sign in at codever.dev to accept; once
  they do, the extension works without changes.
- [Startup writes (history, recent searches) fail with 403 before the user
  accepts] → They are retried on the next action; the interceptor opens
  the dialog, which the user has to answer anyway.
- [Text published with placeholders] → The page tasks are blocked until
  the placeholders are filled, and a UI test fails on `[[`.
- [UI and API versions drift] → The cross-app Jest test.
- [An extra query on each personal write] → Positive cache and the
  `{ userId, version }` index.

## Migration Plan

1. Fill the placeholders in `documentation/legal/` and have the text
   reviewed.
2. Deploy codever-api and codever-ui together. No data migration: existing
   users have no records and are asked to accept at their next sign-in.
3. Rollback: redeploy the previous versions. The new collection is unused
   by the old code and can stay.

## Open Questions

None that affect the specs or tasks. The placeholder values (operator,
law, retention periods, etc.) only change the page text.
