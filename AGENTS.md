# Codever Agent Guide

## Repository map

- This is a two-app MEAN monorepo: `apps/codever-api` is the Express/Mongoose REST API; `apps/codever-ui` is the Angular 16 SPA. Docker Compose supplies MongoDB and Keycloak (with PostgreSQL for Keycloak).
- `apps/codever-desktop` is Codever Vault, an Electron app for macOS with
  encrypted notes that stay on the computer. It uses neither the API nor
  Keycloak and makes no network requests. `src/core` (encryption, note format)
  must not import Electron or Node, `src/main` holds the keys and files, and
  `src/preload` is all the page can call. Its screens are the Angular project
  `codever-vault` in `apps/codever-ui/src/vault`. Its `README.md` explains the
  code, and `docs/user-guide.md` is for users: update it when a screen, label or
  protection it describes changes.
- The backend starts at `apps/codever-api/bin/www`; middleware, Mongo connection, route mounting, Swagger, body limits, and error mapping are in `apps/codever-api/src/app.js`.
- Backend routes are organized by boundary under `apps/codever-api/src/routes/`: public endpoints, authenticated personal user resources, and admin/feature-toggle endpoints. Follow Router → Service → Mongoose Model; there is no controller layer.
- Personal routes are mounted below `/api/personal/users/:userId`. Preserve the pattern `keycloak.protect()` followed by `userid.validator`/`UserIdValidator.validateUserId(request)` before accessing user data.
- Domain schemas live in `apps/codever-api/src/model/`; shared searching, pagination, mappers, and validation are under `src/common/`. OpenAPI is maintained in `apps/codever-api/docs/openapi/openapi.yaml` and served at `/api/docs`.
- The UI entry routing is `apps/codever-ui/src/app/app.routing.ts`. Feature areas are lazy-loaded (`my-bookmarks`, `my-notes`, `public`, dashboard, settings, search); shared components and reusable services belong in `src/app/shared` and `src/app/core`.
- `/my-snippets` and legacy snippet/codelet URLs intentionally redirect to notes. Do not remove these compatibility routes without checking extensions/bookmarklets and the related migration behavior.

## Local setup and workflows

- Prerequisites are Node 16+ / npm 8+, Docker, and (for backend development) nodemon. Run `npm install` at the root to install both app dependencies.
- Create the ignored API config before starting: `cp apps/codever-api/env.json.example apps/codever-api/env.json` (adapt the command if using PowerShell). Create the ignored `feature-toggles.json` from its `.example` the same way; without it all optional features are off and the MCP integration tests fail. Add new toggles to the example file too. Start infrastructure with `docker-compose up`.
- Keycloak runs `start-dev --import-realm` and imports the `bookmarks` realm and users from `docker-compose-setup/keycloak-export-import` only when the realm doesn't exist yet; changes to those files don't reach an existing realm (add them in the admin console, or reset with `docker-compose down -v`, which also deletes MongoDB data). Local Keycloak is at `http://localhost:8480/auth` (`mock/mock` regular user, `mock_admin/mock_admin` with `ROLE_ADMIN` for `/admin`, console admin `admin/Pa55w0rd`).
- Run both apps with `npm start`, or separately with `npm run frontend` and `npm run backend`. UI is at `http://localhost:4200`; API is at `http://localhost:3000/api`.
- Backend commands from `apps/codever-api`: `npm test` (Jest unit tests), `npm run test:integration` (requires Docker/Keycloak/Mongo), and `npm run debug` (nodemon with `--inspect`). Test files use `*.test.js` and `*.integration-test.js`.
- Frontend commands from `apps/codever-ui`: `npm test` (Angular Vitest
  builder), `npm run lint`, `npm run build` / `npm run build:aot`, and
  `npm run e2e:public` (Playwright, public pages, also run in CI) or
  `npm run e2e` (all; start infrastructure and the API first).
- Desktop app (`apps/codever-desktop`, Electron, see its `README.md`): run
  `npm run test-desktop` from the root, on a Mac, before opening or updating a
  pull request that changes it or `apps/codever-ui/src/vault`. CI doesn't run
  the tests in the real app on pull requests, so nothing else catches a
  failure there.
- For a backend port conflict, find the process using port 3000 and terminate it before rerunning `npm run debug`. Attach an IDE Node debugger to nodemon’s inspect process.

## Checking a change in the running app

Use `playwright-cli` to look at the app without writing a test. Run it from
`apps/codever-ui`: the config in `.playwright/` there blocks every write to the
local API, so local data stays as it is.

```bash
cd apps/codever-ui
npx playwright test --project=setup    # log in as mock, saves the session
npx playwright-cli open http://localhost:4200/
npx playwright-cli state-load e2e/.auth/mock-user.json    # skip for guests
npx playwright-cli goto http://localhost:4200/dashboard/notes
npx playwright-cli snapshot            # page content with refs like e15
npx playwright-cli click e15
npx playwright-cli close
```

- It uses Chrome if installed; otherwise run
  `npx playwright-cli install-browser chromium` once.
- Don't log out in this session. That also ends it for the saved login; run
  the setup project again if it has expired.
- Write a test in `e2e/public` or `e2e/personal` for behavior worth keeping.
  Import `test` from `e2e/support/public-test` or `personal-test`, not from
  `@playwright/test`, so the request blocking applies.

## Code and integration rules

- Resource records use `type` (`bookmark` or `note`) and `public: Boolean`; preserve existing resource-specific fields and request-to-domain mappers when adding endpoints.
- Notes use `contentType: 'markdown' | 'notebook'`; notebook notes store `notebookContent` and must set `contentType` on create/update. Markdown is rendered with `marked`; notebook rendering is handled by the UI notebook renderer.
- Services throw project error classes from `apps/codever-api/src/error/`; `app.js` maps validation to 400, user-ID authorization failures to 401, not-found to 404, duplicate conflicts to 409, and other Mongo failures to 503.
- List endpoints should use `PaginationQueryParamsHelper.getPageAndLimit(request)` rather than parsing page/limit independently. Follow existing service and validator naming (`*.service.js`, `*.validator.js`).
- Authentication is Keycloak/OIDC (`keycloak-connect` in the API, `keycloak-angular`/`keycloak-js` in the UI); API/UI realm and URLs are configured in `env.json` and `src/environments/environment.ts`.
- Profile images are uploaded with `multer-s3` to AWS S3; keep AWS credentials and region in environment variables, never source files. API JSON/urlencoded bodies allow 6 MB for notebook uploads, so nginx must also allow `client_max_body_size 6m`.
- Frontend GET caching is centralized in `HttpClientLocalStorageService`; cache options include `key`, `cacheHours`, and `isSensitive`, with sensitive entries cleared on logout.
- Use Angular Commit Guidelines (`feat`, `fix`, `chore`, `refactor`, `docs`, `perf`, etc.) and preserve the existing formatting/style in the touched app.
