# Proposal

## Why

Read-only MCP access (`search_entries`, `get_entry`, `list_tags`,
`list_collections`) costs Codever no AI tokens and only reaches the user's
own data, yet it is limited to a hand-maintained allowlist. Opening it to
every signed-in user makes it a free entry point to Codever, ahead of paid
MCP writing. Opening it requires a per-user rate limit and a way to block
an abusive account, which do not exist today.

## What Changes

- The `mcpServer` toggle can be switched to "enabled for all authenticated
  users". In that mode every signed-in user may use the MCP endpoint unless
  listed in `blockedUserIds`. The current allowlist mode remains available
  as a kill switch and rollback path.
- Add a per-user rate limit on `/api/mcp` (default 60 requests per minute,
  configurable), counted across all API processes. Requests over the limit
  receive HTTP 429 with `Retry-After`.
- A blocked user is refused at the endpoint with HTTP 403, as a user who is
  not enabled is today.
- MCP writing (`create_note`, `update_note`) is unchanged: it still needs
  the `mcpCreateNotes` allowlist and the `mcp:write` scope.
- The UI shows the MCP how-to and navigation entry to every user for whom
  `mcpServer` is enabled, which becomes every signed-in user in the new
  mode. The how-to page and `mcp-auth.md` describe read access as available
  to every account.
- Out of scope: billing, plans, changes to MCP tools, and AI features.

## Capabilities

### New Capabilities

- `mcp-access`: who may use the MCP endpoint (open mode with a blocklist,
  or the existing allowlist mode) and the per-user MCP request rate limit.

### Modified Capabilities

None. `mcp-note-creation` still requires `mcpServer` access and the
`mcpCreateNotes` toggle; this change only alters how `mcpServer` access is
granted, which `mcp-access` defines.

## Impact

- **Apps**: `codever-api` and `codever-ui` (text only, plus behavior that
  follows from the existing toggle).
- **Routes**: the authenticated MCP endpoint `POST /api/mcp`. No public or
  personal REST route changes. `GET /api/feature-toggle` keeps its shape;
  `mcpServer` becomes true for more users.
- **APIs**: new HTTP 429 response with `Retry-After` and a JSON-RPC error
  body on `/api/mcp`. No change to MCP tools or their results.
- **Mongoose models**: uses the generic `RateWindow` model (per scope, user
  and minute, with a TTL index), shared with `ai-openrouter-metering`. It is
  created here if that change has not been applied yet.
- **Configuration**: `feature-toggles.json` `mcpServer` gains `enabledForAll`
  and `blockedUserIds`; a new `mcp.requestsPerMinute` value in `env.json`.
- **Dependencies**: none added.
- **Docs**: `documentation/mcp/mcp-auth.md` and the public MCP how-to page.
