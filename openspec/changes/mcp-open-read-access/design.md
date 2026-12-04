# Design

## Context

See proposal.md for motivation and specs/mcp-access/spec.md for the
required behavior.

Current state:

- `POST /api/mcp` (`src/mcp/mcp.server.js`) runs `keycloak.protect()`
  with audience verification, then the `mcp:read` scope check, then
  `mcpAuth.isMcpEnabledForUser(userId)` (403 with a JSON-RPC error body),
  then builds a per-request MCP server.
- `isMcpEnabledForUser` calls `FeatureToggleService.isMcpServerEnabled`,
  which reads `feature-toggles.json` on every call and checks
  `mcpServer.enabledUserIds`. `canCreateNotes` already requires
  `isMcpEnabledForUser`, so a block also stops writing.
- `getFeatureToggles(userId)` produces the UI's `mcpServer` flag from the
  same list. The UI uses it for the navigation entry and how-to links.
- pm2 runs in cluster mode, so the rate limit must be shared through
  MongoDB.

## Goals / Non-Goals

**Goals:**
- One decision function for MCP access, used by the endpoint, by
  `canCreateNotes` and by the feature-toggle response, so they can't drift.
- A rollback that is a config edit, not a deploy.

**Non-Goals:**
- Per-tool or per-scope rate limits, or different limits for writers.
- An admin UI for the blocklist; it is edited in `feature-toggles.json`
  like the allowlists.

## Decisions

### D1: Mode in the existing toggle entry

Extend the `mcpServer` entry in `feature-toggles.json`:

```json
"mcpServer": {
  "enabledForAll": true,
  "blockedUserIds": [],
  "enabledUserIds": ["..."]
}
```

`isMcpServerEnabled(userId)`:

1. A non-object entry → `false`.
2. If the user is in `blockedUserIds` → `false`.
3. If `enabledForAll === true` → `true` for any non-empty user ID.
4. Otherwise, the existing `enabledUserIds` check.

The blocklist takes priority in both modes. The endpoint and
`canCreateNotes` already go through this function, so they follow it
without other changes. `getFeatureToggles` checks every list inline today,
so it must call the same helper for `mcpServer`.

- Alternative: a separate `mcpOpenAccess` toggle. Rejected: two entries
  could contradict each other, and the existing call sites would all need
  changing.
- Alternative: remove the allowlist. Rejected: allowlist mode is the kill
  switch.

### D2: Rate limit after the access check, before the MCP server

In the `/api/mcp` handler, after the access check and before
`buildMcpServer`, call `rateWindowService.hit('mcp', userId,
config.mcp.requestsPerMinute || 60)`. If refused, set `Retry-After` and
return 429 with
`{ jsonrpc: '2.0', error: { code: -32000, message: 'Rate limit
exceeded...' }, id: null }`. This follows the existing 403 body. Placing it
after authentication, scope and access checks means denied requests never
count, as the spec requires.

`RateWindow` and `rate-window.service.js` are the generic pieces defined in
`ai-openrouter-metering` (D4): a unique index on `{ scope, userId,
windowStart }`, a TTL index, and an atomic `$inc` upsert. Whichever change
is applied first creates them; the second reuses them.

- Alternative: in-memory limiting. Rejected because of pm2 cluster mode.
- Alternative: limit only `tools/call`. Rejected: `initialize` and
  `tools/list` also cost a database read for the toggles and are what a
  loop would repeat. 60 per minute leaves room for normal sessions.

### Auth impact

- No change to `keycloak.protect()`, audience verification, or the
  `mcp:read`/`mcp:write` scope checks.
- In open mode, any realm user able to obtain a `codever-mcp` token gets
  read access. The `codever-mcp` Keycloak client must not have role or
  consent restrictions that block ordinary users; a task checks this.
- The feature-toggle GET stays cached the same way in the UI; a newly
  opened `mcpServer` appears after the cache refreshes or on next login.

## Risks / Trade-offs

- [More users means more MCP load] → Per-user rate limit; the global
  switch back to allowlist mode works without a deploy.
- [An abusive user creates many Keycloak accounts] → Each account is
  limited separately; blocklisting is per account. Accepted for read-only
  access to one's own data, which exposes nothing extra.
- [Fixed windows allow short bursts up to twice the limit at a boundary] →
  Acceptable for this purpose.
- [The blocklist is a file edit] → Same as the allowlists today; an admin
  UI can come later.

## Migration Plan

1. Deploy with `mcpServer.enabledForAll` absent, which means allowlist mode,
   so behavior is unchanged.
2. Check the `codever-mcp` client settings in Keycloak, then set
   `enabledForAll: true` in the production `feature-toggles.json`. No
   restart is needed.
3. Rollback: set `enabledForAll` to `false` or remove it.
