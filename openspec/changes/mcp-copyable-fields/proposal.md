## Why

Notes and bookmarks support copyable label/value fields, but the MCP server
ignores them: agents can neither set them on `create_note` / `update_note`
nor read them through `get_entry`. A user who asks an agent to "link the RAG
note to my TODO note as a copyable field" has to finish the job by hand in
the UI.

## What Changes

- `create_note` accepts an optional `copyableFields` array of
  `{ label, value }` pairs, validated with the same rules as the web UI and
  REST API (at most 10 fields, nonblank single-line label ≤ 100 and
  value ≤ 1,000 characters, order preserved, duplicate labels allowed).
- `update_note` accepts `copyableFields` as an editable field. When present
  it replaces the complete list (like `tags`); `[]` clears it; when omitted
  the stored fields stay unchanged.
- `get_entry` returns `copyableFields` for notes and bookmarks that have
  them, in stored order.
- `create_note` / `update_note` results include the saved `copyableFields`
  so the agent can confirm what was stored.
- Copyable-field validation failures return actionable MCP tool errors that
  name the offending field; nothing is saved.
- Tool guidance asks agents to include copyable fields in the pre-save
  preview and not to put credentials into them unless the user supplied
  them for that purpose.
- `search_entries` results stay unchanged (no copyable fields in excerpts).
- The MCP how-to page lists copyable fields among the items to preview.
- Not included: copyable fields for bookmarks over MCP writes (MCP has no
  bookmark write tools), and any change to how the web UI edits or shows
  copyable fields.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `mcp-note-creation`: creation and partial update accept `copyableFields`;
  preview guidance and saved results cover them; a new requirement makes
  `get_entry` return copyable fields for notes and bookmarks.

## Impact

- **Apps:** `codever-api` (MCP tools). `codever-ui`: text-only update of the
  public MCP how-to page (`/howto/mcp` preview guidance); no component logic.
- **Routes:** personal (authenticated) MCP endpoint `POST /api/mcp` only
  (tools `create_note`, `update_note`, `get_entry`). Existing auth is
  unchanged: Keycloak bearer token for the MCP audience, `mcp:read` for
  reads, `mcp:read` + `mcp:write` plus the `mcpServer` and `mcpCreateNotes`
  toggles for writes. No public route changes.
- **APIs:** additive, backward compatible MCP tool input/output fields.
  Clients that never send `copyableFields` behave as before.
- **Mongoose models:** none. `Note` and `Bookmark` already store
  `copyableFields`; the existing normalization rules are reused.
- **Dependencies:** none new (`zod` and the MCP SDK are already used).
