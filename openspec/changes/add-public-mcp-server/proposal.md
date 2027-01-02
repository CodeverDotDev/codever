## Why

Public notes and bookmarks can be searched on the website without an
account, but AI clients cannot reach them: the existing MCP server needs a
login and only returns the user's own entries. A public MCP server lets
anyone add one URL to their AI client and discover Codever, provided it is
limited well enough that it cannot be used to overload the site.

## What Changes

- Add an anonymous, read-only MCP endpoint at `POST /api/public/mcp`,
  separate from the authenticated `/api/mcp`. Users can configure either
  one or both in their AI client.
- It offers two tools: `search_public_entries` (public notes and bookmarks
  by text and tags) and `get_public_entry` (one public entry by id).
- Private entries, share-link access and personal data such as user ids are
  never returned.
- Limit use per client IP and for the endpoint as a whole (HTTP 429), and
  limit input sizes, result counts, page depth and returned content.
- Refuse batched MCP messages, so one HTTP request cannot carry many tool
  calls past the request limits.
- Add a `publicMcpServer` on/off switch, off by default.
- Tell AI clients that results are written by other people and are not
  instructions.
- Explain on the MCP how-to page how to add the public server, the private
  server or both.
- Out of scope: changes to `/api/mcp` or its tools, writing, listing public
  tags, prompts, API keys, and the missing maximum page size in the
  existing public REST endpoints (to be fixed separately).

## Capabilities

### New Capabilities

- `public-mcp-search`: anonymous, rate-limited, read-only MCP access to
  public notes and bookmarks.

### Modified Capabilities

None. `mcp-note-creation` and the planned `mcp-access` capability cover only
the authenticated endpoint.

## Impact

- **Apps**: `codever-api` (endpoint and tools) and `codever-ui` (how-to
  page text only).
- **Routes**: one new public route, `/api/public/mcp`. No personal
  (authenticated) route changes.
- **APIs**: new endpoint; no change to existing endpoints.
- **Mongoose models**: none added or changed. Reads `Note` and `Bookmark`
  through the existing public services.
- **Configuration**: a `publicMcpServer` entry in `feature-toggles.json`,
  which becomes git-ignored (with an example file) and is mounted into the
  API container by `docker-compose.prod.yml`; a
  new location and rate-limit zones in `nginx/conf.d/codever.dev.conf`.
- **Dependencies**: none added.
- **Docs**: the MCP how-to page and a new section in `documentation/mcp/`.
- **Legal**: no text change is needed for launch. The Terms already cover
  the MCP server, browsing public content without an account and automated
  overuse. A new Terms version would ask every user to accept again.
