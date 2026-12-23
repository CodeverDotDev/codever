## 1. Set up Playwright

- [x] 1.1 Add `@playwright/test` to `apps/codever-ui` and create
  `playwright.config.ts` with the projects "setup", "public" and "personal",
  and a web server entry that reuses a running UI. Verify:
  `npx playwright test --list` runs without errors
- [x] 1.2 Add the scripts `e2e`, `e2e:public` and `e2e:ui`, and ignore reports,
  traces and `e2e/.auth/` in Git. Verify: `git status` stays clean after a run
- [x] 1.3 Write the fixture for public tests: Keycloak answers "not logged in",
  all other requests to ports 3000 and 8480 are aborted. Verify: a test opens
  `/about` in under 5 seconds, and no request reaches either port

## 2. Move the public tests

- [x] 2.1 Move `about` (1 test) and `searchbar` (7). Verify: all 8 pass
- [x] 2.2 Move `homepage` (3) and fix the covered tab without forcing the
  click. Verify: all 3 pass, also when the feed is mocked with enough
  bookmarks to scroll
- [x] 2.3 Move `shared-resource` (3). Verify: all 3 pass
- [x] 2.4 Compare the checks in each moved test with the Cypress original.
  Verify: every check is still there

## 3. Move the login tests

- [x] 3.1 Write the login setup, which saves the browser state, and the fixture
  that aborts writes to the API. Verify: a page behind the login opens without
  a new login, and an unmocked `POST` is aborted
- [x] 3.2 Move `my-dashboard` (4) with its JSON fixtures. Verify: all 4 pass
  against local Docker and the API
- [x] 3.3 Move `resource-sharing` (2) and mock the list for any page size.
  Verify: both pass
- [x] 3.4 Compare the checks as in 2.4. Verify: every check is still there

## 4. Run the public tests in CI

- [x] 4.1 Add `.github/workflows/e2e.yml` as described in the design. Verify:
  the workflow passes on the pull request
- [x] 4.2 Check that a failure is reported: break one check in a temporary
  commit on the branch. Verify: the workflow fails and offers the report with
  a trace, which expires after 7 days; then remove the commit

## 5. Set up the CLI for agents

- [x] 5.1 Add `@playwright/cli` with an exact version and its skill in
  `.claude/skills/`. Verify: the CLI opens the local app and prints a snapshot
- [x] 5.2 Block writes through the CLI's config and describe the steps in
  `AGENTS.md`: open the app, reuse the saved login, take a snapshot, close the
  browser. Verify: following them
  shows a note's details page as the mock user, and an attempted write is
  blocked

## 6. Remove Cypress

- [x] 6.1 Delete `apps/codever-ui/cypress/`, the `cypress` dependency, the
  `cy:*` scripts and the ignore entry for its videos. Verify:
  `git grep -i cypress` finds only archived changes, this change and old
  requirement notes
- [x] 6.2 Update the README, `AGENTS.md` and
  `.github/copilot-instructions.md`. Verify: each command in them runs as
  written

## 7. Final checks

- [x] 7.1 Run all 20 tests three times. Verify: no failures and no flaky tests
- [x] 7.2 Run `e2e:public` with Docker and the API stopped, or rely on the CI
  run from 4.1, where neither exists. Verify: all 14 pass
- [x] 7.3 Run the UI unit tests, lint and production build. Verify: same
  results as before the change
