## Context

See proposal.md for motivation and specs/public-mcp-search/spec.md for the
required behavior. What shapes the approach:

- `src/mcp/mcp.server.js` builds a stateless MCP server per request and
  relies on a 401 challenge to start the OAuth flow.
- `PublicNotesService` and `findPublicBookmarks` already filter on
  `public: true`, but return whole documents, including `userId`.
- nginx is the only entry point and runs as one instance, while the API
  runs as several pm2 processes. nginx already limits other routes per IP.
- The MCP SDK accepts an array of messages in one request.
- `/howto/mcp` is open to everyone, but the how-to overview shows the MCP
  section only to users with the `mcpServer` toggle.

## Goals / Non-Goals

**Goals:**

- No code path from the anonymous endpoint to personal services.
- Bounded cost per request and bounded requests per second.
- Switch the feature off without a deploy.

**Non-Goals:**

- Per-user limits: there is no identity on this endpoint.
- Browser-based MCP clients, which would need additional CORS headers.
- Preventing copying of public content. It is public on the website too;
  the limits protect capacity.

## Decisions

### D1: Separate endpoint and modules

Add `src/routes/public/public-mcp.router.js`, mounted at `/api/public/mcp`,
and `src/routes/public/public-mcp.service.js`. The service uses only the
public services, keeping Router -> Service -> Model. The router builds a
stateless `McpServer` per request, as `mcp.server.js` does.

Auth impact: no `keycloak.protect()`, `UserIdValidator` or Terms check
applies, and the router does not load Keycloak middleware.

- Alternative: serve anonymous users on `/api/mcp`. Rejected: without the
  401, clients would not start the login.
- Alternative: public tools on `/api/mcp` as well. Rejected for now: every
  private connection would then receive text written by strangers. Users
  choose that mix by adding both servers.

### D2: Search and merge

The service builds the query with the existing `buildQueryString`. To page
over two collections, it reads the first `page * limit` matches of each
requested type, merges, sorts and returns the requested slice. The cap of
100 on `page * limit` bounds this at 200 documents.

Text searches sort by text score and tag-only searches by `createdAt`, with
the id as a tie-breaker. `PublicSearchService.getPublicSearchResults` is not
reused: it returns up to `limit` of each type and merges only by score,
which tag-only results do not have.

- Scores from two collections are not strictly comparable. The website's
  search already accepts this.
- Alternative: page each type separately. Rejected: up to 100 results
  would come back for a limit of 50.

### D3: Results are built from an allowlist

New mappers copy only the fields named in the spec, so a field added to a
model later stays hidden by default. Links use `mcp.frontendBaseUrl` with
the public `/notes/:id/details` and `/bookmarks/:id` pages, unlike
`noteUrlBuilder`, which links to `/my-notes`.

`get_public_entry` checks for a 24-character hex id before querying and
maps malformed ids and `NotFoundError` to one message. Notebook notes
return their `content` text and `contentType`, not the raw notebook JSON.

### D4: Request limits in nginx

A new `location = /api/public/mcp` gets:

- a per-IP zone, `rate=2r/s`, `burst=20 nodelay`;
- a whole-endpoint zone keyed on `$server_name`, `rate=20r/s`,
  `burst=40 nodelay`;
- `client_max_body_size 64k`, `proxy_buffering off` and short timeouts.

Both zones apply to all API processes because there is one nginx. An MCP
session needs about four requests before its first result, which the burst
allows for.

Hosted clients such as claude.ai connect from the provider's addresses, so
many people can share one IP. The per-IP key therefore comes from a `geo`
list: listed ranges get an empty key, which nginx does not count. The list
starts empty.

- Alternative: the MongoDB `RateWindow` from `mcp-open-read-access`.
  Rejected: it is keyed by user, and it costs a database write for every
  anonymous request. This change does not depend on that one.
- Alternative: `express-rate-limit` in memory. Rejected: each pm2 process
  would count separately.

### D5: Refuse batches in the router

The router returns 400 when the body is an array, before building the MCP
server. Without this, each allowed request could carry many searches, and
nginx cannot see that.

### D6: Global switch in `feature-toggles.json`

`"publicMcpServer": { "enabled": false }`, read on every request by a new
`isPublicMcpServerEnabled()` that returns true only for `enabled === true`.
It is not added to `FEATURE_NAMES`, so the feature-toggle response keeps
its shape. When off, the router answers 404 rather than 401 or 403, so
clients do not try to log in.

The production image contains a copy of the file, so a change would need a
rebuild. `docker-compose.prod.yml` therefore mounts it read-only, like
`env.json`. An in-place edit applies to the next request. If an editor
replaces the file, the container can keep the old one until the API is
restarted.

The file becomes git-ignored, with a committed
`feature-toggles.json.example` in which everything is off. Otherwise edits
on the server could block `git pull`, and user ids would stay in the repo.

- Alternative: keep the switches in MongoDB. Deferred: it only pays off
  with an admin page, and would be a separate change for all switches.

### D7: How-to page

The public server comes first on the page, before the sections about the
private one. The overview shows the MCP section to everyone; the text about
the private server keeps its note that access must be enabled. The page is
static, so there are no new UI GET calls and no localStorage cache impact.

If `mcp-open-read-access` ships first, the private section keeps its
wording from that change.

### D8: No Terms change for launch

Section 7 of the Terms describes connecting an app to an account, which
this endpoint does not do. The rest already covers it (see proposal.md).
A clarifying sentence can go into the next Terms version, because each new
version asks all users to accept again.

## Risks / Trade-offs

- [A public entry contains instructions for the AI, which could misuse a
  connected private server] -> Separate servers, no write tools here,
  excerpts in search and a clear notice. This lowers the risk but cannot
  remove it, so the how-to page says so.
- [Hosted clients share IPs and hit the per-IP limit] -> Watch 429s after
  launch and add the provider's published ranges to the `geo` list.
- [A distributed flood uses up the whole-endpoint limit] -> Only this
  endpoint becomes unavailable. It can be switched off.
- [Some clients look up the site's OAuth metadata first and ask for a
  login] -> Test with real clients before launch. The metadata path for
  this endpoint must stay a 404.
- [Text search load on MongoDB] -> Bounded results and input, plus the
  whole-endpoint limit.

## Migration Plan

1. Deploy the API and nginx configuration with the switch off. In this one
   deployment `git pull` deletes `feature-toggles.json`, because it is no
   longer tracked: copy it first and put it back before starting the API.
2. Check that the endpoint returns 404 and `/api/mcp` still works.
3. Set `publicMcpServer.enabled` to `true` and test with real clients.
4. Deploy the how-to page.
5. Rollback: set `enabled` to `false`. No data is changed.

## Open Questions

- Which hosted-client IP ranges need the exemption? Decide from the 429s
  in the nginx logs after launch; only the `geo` list changes.
