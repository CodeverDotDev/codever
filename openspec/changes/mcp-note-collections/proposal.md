# Proposal

## Why

Users save notes from external agent harnesses (Copilot, Claude) through the
Codever MCP server, but cannot file them into a collection there. They must
open the GUI afterwards. Letting the harness look up the user's collections
and assign a note on request removes that round trip, while the matching is
done by the harness's own model, so Codever spends no AI tokens.

## What Changes

- Add a read-only MCP tool `list_collections` that returns the authenticated
  user's collections as concise `id`, `name`, and `description` entries, so
  the harness model can match the user's keywords to a collection.
- Extend `create_note` with optional `collectionIds`: after the note is
  saved, it is added to each listed collection owned by the user.
- Extend `update_note` with optional `addToCollectionIds`: the note is added
  to each listed collection; it is never removed from any collection.
- Collection assignment is partial-success: the note save is never undone
  because a collection could not be assigned; the result reports which
  collections were assigned and which failed.
- Tool guidance tells agents to look up and assign collections only when the
  user asks, to show the chosen collections in the preview, and to obtain
  confirmation. Only existing collections can be used; no collection is
  created over MCP.
- Out of scope: creating collections, removing notes from collections,
  bookmarks over MCP, proactive suggestions, and any GUI change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `mcp-note-creation`: `create_note` and `update_note` accept collection
  assignment (currently rejected as unsupported); read tool discovery gains
  `list_collections`; guidance covers on-request collection assignment.

## Impact

- **Apps**: `codever-api`. In `codever-ui`, only the static text of the
  public MCP how-to page changes; no feature or behavior change.
- **Routes**: authenticated MCP endpoint `/api/mcp` only. No public or
  personal REST route changes.
- **APIs**: new MCP tool `list_collections` (requires the same `mcp:read`
  access as `search_entries`, `get_entry`, and `list_tags`); new optional
  inputs `collectionIds` on `create_note` and `addToCollectionIds` on
  `update_note`; both results gain a collection-assignment report.
- **Mongoose models**: none changed. Reuses the existing `Collection` model
  and personal collections service.
- **Dependencies**: none added. No Codever-side AI provider is involved.
- **Docs**: `documentation/mcp/mcp-auth.md`, the public MCP how-to page,
  and the MCP tool descriptions.
