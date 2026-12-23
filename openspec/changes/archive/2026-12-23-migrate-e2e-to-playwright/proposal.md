## Why

Coding agents often need to look at the running app, but with Cypress each
look needs its own test spec. The existing Cypress suite also runs only by
hand and has gone stale: 3 of its 20 tests fail. Playwright offers a command
line tool made for agents, and running the tests on pull requests keeps them
working.

## What Changes

- Replace Cypress with Playwright in **codever-ui** and move all 20 end-to-end
  tests in one step. They keep checking the same behavior.
- Fix the three failing tests while moving them. All three are test problems,
  not app bugs:
  - two "Shared by me" tests wait for a request with `limit=55`, but the page
    asks for 20
  - in one home page test, Cypress scrolls the tab under the fixed top bar
    before clicking it
- Log in to Keycloak once per run and reuse the session, instead of before
  every test.
- Add a GitHub Actions workflow that runs the 14 tests of public pages on
  pull requests to `master` and on pushes to it. It starts only the UI; API
  responses are mocked where a test needs them.
- The 6 tests that need a login still run locally, against Docker and the API.
- Set up `playwright-cli` for agents and describe in `AGENTS.md` how to use it
  to check a change in the running app without changing local data.
- Remove Cypress: its dependency, configuration, support files and the
  `cy:run` and `cy:open` scripts. New scripts take their place.
- Update the README, `AGENTS.md` and the Copilot instructions.

Out of scope:

- Login tests in CI. They need MongoDB, Keycloak and the API there and can
  follow as a separate change.
- Running the unit tests, lint or build in CI.
- New end-to-end tests, and browsers other than Chromium.
- Playwright's planner, generator and healer agents, and its MCP server.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This change only affects test tooling, so `.openspec.yaml` sets
`skip_specs: true`. The app's behavior stays the same.

## Impact

- **codever-ui**: `cypress/` is replaced by a Playwright test folder and
  configuration; `package.json` and its lock file change. No app code changes
  are planned.
- **codever-api**: no changes. No public or personal API routes are touched.
- **Mongoose models**: no changes, no data migration.
- **Dependencies**: `cypress` is removed; `@playwright/test` and the
  Playwright CLI are added, for development only. Developers download a
  Chromium build once; the Cypress cache (about 1 GB) can be deleted.
- **CI**: one new workflow, next to CodeQL. It needs no secrets.
- **Risk**: the UI contacts Keycloak when it starts. In CI there is no
  Keycloak, so the design must first show that public pages load without it,
  or mock that request.
