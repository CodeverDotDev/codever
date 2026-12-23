# Codever – Copilot Instructions

Codever is a MEAN-stack bookmarks, snippets, and notes manager. Monorepo with
two apps:

- `apps/codever-api` — Express.js REST API (Node.js, MongoDB/Mongoose,
  Keycloak)
- `apps/codever-ui` — Angular SPA (lazy-loaded modules, Angular Material +
  Bootstrap 5)

## Commands

### Root

```bash
npm run frontend     # ng serve → http://localhost:4200
npm run backend      # nodemon --inspect → http://localhost:3000/api
npm start            # both in parallel
```

### Backend (`apps/codever-api`)
```bash
npm test                                                              # unit tests (*.test.js)
npm run test:integration                                              # requires Docker
npx jest --testPathPattern="userid.validator"                        # single unit test
npx jest --config jest.config.integration.js --testPathPattern="…"  # single integration test
```

### Frontend (`apps/codever-ui`)
```bash
ng lint
ng test              # Angular Vitest builder
npm run e2e:public   # Playwright E2E, public pages — no Docker needed
npm run e2e          # all Playwright E2E tests — requires Docker and the API
```

### Infrastructure

```bash
docker-compose up    # MongoDB + Keycloak (default dev user: mock/mock)
```

## Architecture

**API** follows Router → Service → Mongoose Model (no controller layer).
- Public routes: `/api/public/{bookmarks,snippets,notes,users}`
- Personal routes: `/api/personal/users/:userId/{bookmarks,snippets,notes}`
- Every personal route calls `keycloak.protect()` then
  `UserIdValidator.validateUserId(request)`

**Three core resource types** share a `type` field
(`'bookmark'`/`'snippet'`/`'note'`) and `public: Boolean`:
- Bookmark: `name`, `location` (URL), `description`, `tags[]`
- Snippet: `title`, `codeSnippets[]` (`code`, `language`, `comment`), `tags[]`
- Note: `title`, `content`, `contentType` (`'markdown'`|`'notebook'`), `tags[]`

**Frontend**: feature modules lazy-loaded via `loadChildren` in
`app.routing.ts`; services live in `core/`; shared components in `shared/`.

## Conventions

- Markdown files generated or modified by the assistant must keep each line at
  80 characters or fewer, except for unavoidable URLs, tables, and code fences.
- Angular components should keep templates and styles in colocated external
  `.html` and `.scss` files, using `templateUrl` and `styleUrls`; reserve
  inline markup/styles for genuinely small exceptions.
- Commits: Angular Commit Guidelines (`feat`, `fix`, `chore`, `refactor`,
  `docs`, `perf`, …)
- Test files: `*.test.js` (unit) and `*.integration-test.js` (integration)
- Config: `apps/codever-api/env.json` keyed by `NODE_ENV` (not committed)

## OpenSpec CLI

- Always run the project-local OpenSpec CLI via `npm run -s openspec -- <args>` (e.g. `npm run -s openspec -- status --change "x" --json`). The `-s` flag keeps the npm banner out of JSON output.
- Never call a globally installed `openspec` binary and never run `npm install -g @fission-ai/openspec`.
- When a skill or instruction shows `openspec <args>`, translate it to `npm run -s openspec -- <args>`.