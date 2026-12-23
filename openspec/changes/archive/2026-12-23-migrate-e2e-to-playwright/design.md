## Context

The Cypress suite has 20 tests: 14 for public pages and 6 that need a login.
The local environment points the UI at the API on port 3000 and at Keycloak
on port 8480. At startup the UI runs Keycloak's `check-sso`, and the router
waits for it.

Before this design, the 14 public tests were run with Cypress against the
local UI, with all requests to the API and Keycloak blocked:

| Setup | Result | Time per full page load |
|---|---|---|
| Both blocked | All 14 can pass, 3 need longer waits | about 10 s |
| Keycloak answers "not logged in", API blocked | All 14 pass | under 1 s |

The 10 seconds come from `keycloak-js`: it waits for a hidden iframe from
Keycloak and gives up after `messageReceiveTimeout`, 10 seconds by default.

## Goals / Non-Goals

**Goals:**

- Public tests give the same result in CI and locally, whether or not
  Keycloak and the API are running.
- One command runs all tests locally, another only the public ones.
- Agents can look at the running app without writing a test and without
  changing local data.

**Non-Goals:**

- Testing the real login in CI.
- Making the UI start faster when Keycloak is down. Real users would see the
  same 10 second wait, but that is an app change of its own.

## Decisions

### Folder and Playwright projects

The tests move to `apps/codever-ui/e2e/`, with `playwright.config.ts` next to
`package.json`:

```
e2e/
  public/      14 tests, project "public"
  personal/     6 tests, project "personal"
  fixtures/    JSON responses, moved from cypress/fixtures
  support/     request mocks and the login setup
```

- Both projects use Chromium at 1920x1080, as today. Tests that set their own
  window size keep it.
- "personal" depends on a "setup" project that logs in.
- Scripts: `e2e` (all), `e2e:public` and `e2e:ui` (Playwright's UI mode).
- `ng test` does not pick the tests up, because they are outside `src/`.

### Public tests never reach Keycloak or the API

A shared fixture, active in every public test, does three things:

1. Answers Keycloak's `3p-cookies/step1.html` with a page that posts
   `supported` to its parent.
2. Answers the `openid-connect/auth` request with a redirect to its
   `redirect_uri`, with `#error=login_required` and the same `state`. That is
   Keycloak's normal answer for a visitor who isn't logged in.
3. Aborts every other request to ports 3000 and 8480. A test that needs data
   mocks that response itself.

`supported` matters: after `unsupported`, `keycloak-js` stops using the hidden
iframe and sends the whole page to Keycloak instead.

Alternatives:

- *Only allow longer waits*: works, but adds about 10 seconds to each page
  load, and hides real slowness.
- *Start Keycloak in CI*: slower and needs more setup; belongs to the later
  change for login tests.
- *A test-only switch in the app*: changes app code for the tests' sake.

### Log in once

The setup project logs in as `mock` through the real Keycloak login page and
saves the browser state to `e2e/.auth/`, which Git ignores. The personal tests
start from that state. They don't log out, because that would end the shared
session for the tests that follow.

Personal tests use the local API but may only read from it: the fixture aborts
`POST`, `PUT`, `PATCH` and `DELETE` requests to it unless the test mocks them.

### Fix the three failing tests

- "Shared by me": mock the `share-links` list for any `page` and `limit`, so a
  new page size doesn't break the tests again.
- Home page: click the tab with a normal Playwright click. If the top bar
  still covers it, scroll the page to the top first. Don't force the click;
  that would hide a real overlap.

### CI workflow

`.github/workflows/e2e.yml` runs on pull requests to `master` and on pushes
to it:

1. Set up Node 22. The `.nvmrc` files say 16, which is too old for Angular 22,
   so the workflow names the version itself.
2. `npm ci --ignore-scripts` in the root folder. `git-version.js` needs two
   packages from there, and the root `install` script would otherwise install
   both apps again.
3. `npm ci` in `apps/codever-ui`, then install Chromium.
4. Run `e2e:public`. Playwright starts the UI with `npm start` and waits for
   port 4200. Locally it reuses a UI that is already running.
5. On failure, upload the HTML report with its traces and keep it for 7 days
   (`retention-days: 7`). In a public repo, anyone signed in to GitHub can
   download it. It holds only mocked data and no login.

The workflow gets read-only permissions and no secrets. CI retries a failed
test once and records a trace on the retry. Tests that pass only on the retry
show up as flaky in the report.

### Agents use playwright-cli

- `@playwright/cli` becomes a dev dependency with an exact version, since it is
  still at 0.x (0.1.27 when this was written).
- Its skill for coding agents is added to `.claude/skills/`, next to the
  OpenSpec skills. The implementation checks how the CLI installs it.
- `.playwright/cli.config.json` runs `e2e/support/block-writes.ts` for every
  browser the CLI opens from `apps/codever-ui`. It blocks writes to the API, and
  the personal tests share it. The CLI's `route` command can't do this, because
  it doesn't filter by method.
- `AGENTS.md` explains how to open the local app, take a snapshot and reuse the
  saved login.
- Snapshots, screenshots and saved logins stay out of Git.

Alternatives: the Playwright MCP server, which loads its tool descriptions
into every session, and Playwright's planner, generator and healer agents,
which are meant for producing many tests. Both can be added later.

### Remove Cypress in the same change

`cypress/`, the dependency and the `cy:*` scripts go once all 20 Playwright
tests pass. Keeping both would leave agents and people two ways to do it.

### Auth, API and cache impact

None in the app: no routes, auth checks or localStorage caching change. Each
test gets a fresh browser context, so cached GET responses don't carry over
from one test to the next.

## Risks / Trade-offs

- **The Keycloak mock follows `keycloak-js` internals.** An update can change
  them. The public tests would then get slow or fail, which CI shows on the
  update's own pull request. The mock lives in one file.
- **Public tests in CI don't notice API changes**, because responses are
  mocked. The API's own tests cover that side.
- **The timings above come from Cypress.** The mock should behave the same in
  Playwright; task 1.3 checks that before any tests are moved.
- **Saved login files hold valid local tokens.** They only work against the
  local Keycloak, and Git ignores them.
- **Writes are only blocked when the CLI runs from `apps/codever-ui`**, because
  it looks for its config in the current folder. `AGENTS.md` says so.

## Migration Plan

One pull request. To roll back, revert it; no data or deployment is involved.
