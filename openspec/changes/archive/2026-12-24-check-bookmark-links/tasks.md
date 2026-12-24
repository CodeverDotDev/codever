## 1. Judging a link

- [x] 1.1 Add the text rules: internal, unsupported scheme, unusual port,
  blocked domain, and the domain of a host. Verify: unit tests for each rule,
  including IPv6, `localhost`, trailing dots and `co.uk`
- [x] 1.2 Add `check-link.js`, which follows redirects with the existing guard
  and closes the connection after the headers. Verify: unit tests with a local
  test server for redirects, loops, timeouts, large pages and a redirect to a
  private address
- [x] 1.3 Add the check for a gone domain with the control lookup. Verify: unit
  tests with a fake resolver for unknown, existing parent, `SERVFAIL` and a
  broken resolver
- [x] 1.4 Add the function that turns a chain into a result, with same-address
  comparison and kept `#` part. Verify: unit tests for every row of the results
  table and each same-address rule

## 2. Data

- [x] 2.1 Add the four models and `linkMayBeDead` on bookmarks; the request
  mapper drops the flag. Verify: unit test that a client can't set it
- [x] 2.2 Add an index migration as described in the migration README. Verify:
  it runs twice against the local database without errors
- [x] 2.3 Remove the flag when a bookmark's link changes or it becomes private,
  and the individual exclusion when its link changes. Verify: integration tests
  for the personal and admin update and for unpublish
- [x] 2.4 Delete results with their bookmarks, also in
  `deletePrivateBookmarksByTag`, and all check data with a user. Verify:
  integration tests for each way to delete

## 3. Running checks

- [x] 3.1 Add limits per domain: pause, daily limit, 30 days after refusals.
  Verify: unit tests with a fake clock, also for two checks at once
- [x] 3.2 Add the worker with lease, batches, pause, stop and resume, started
  from `bin/www`. Verify: integration tests for resume after an expired lease,
  stop, and a broken name lookup that records nothing
- [x] 3.3 Record failures and the dead state. Verify: unit tests for days 1, 8
  and 15, three checks in one day, reset, and "can't tell" in between
- [x] 3.4 Add the link update with clash check, undo data and unchanged
  `updatedAt`. Verify: integration tests for both kinds of clash, a link edited
  during the check, and undo

## 4. API for users

- [x] 4.1 Add start, latest and stop. Verify: integration tests for 202, 409
  while running and within 24 hours, private bookmarks never requested, and 401
  for another user
- [x] 4.2 Add results, replace, dismiss and undo. Verify: integration tests for
  200, 400, 404 for other users' bookmarks, and 409
- [x] 4.3 Add exclusions for bookmarks and sites with subdomains. Verify:
  integration tests, including that an administrator's check skips them
- [x] 4.4 Describe all new routes in `openapi.yaml`. Verify: `/api/docs` shows
  them without errors

## 5. API for administrators

- [x] 5.1 Add start with report-only, latest, stop and results. Verify:
  integration tests for 403 without the role, 409, no private bookmark in
  results or requests, and a report-only check that leaves every bookmark
  unchanged
- [x] 5.2 Add the audit action `update-link`. Verify: integration test that an
  automatic update is logged with both links

## 6. UI

- [x] 6.1 Add the "link may be dead" badge to bookmark cards. Verify: Vitest,
  and a look at desktop and phone width
- [x] 6.2 Add "Check my public links" with start, progress and stop, and its
  dashboard link. Verify: Vitest and a run against local Docker
- [x] 6.3 Add the grouped results with all actions, reasons in plain words and
  "Don't check this site". Verify: Vitest for each action, and that the history
  cache is cleared
- [x] 6.4 Add the admin area "Links" with confirmation, progress and results,
  and the new action in the audit log filter. Verify: Vitest
- [x] 6.5 Add the public page `/link-check`, which explains the checker to site
  owners. Verify: it opens without a login
- [x] 6.6 Add Playwright tests: one public for the badge, two personal with
  mocked results. Verify: `npm run e2e` passes

## 7. Final checks

- [x] 7.1 Run API unit and integration tests, UI unit tests, lint and production
  build. Verify: all pass
- [x] 7.2 Check the local bookmarks for real, once as a user and once as an
  administrator, first report-only. Verify: results are plausible, and the log
  shows at least 5 seconds between requests to the same domain
- [x] 7.3 Decide with the owner whether the Privacy Policy needs a change.
  Verify: the decision is recorded in this change
