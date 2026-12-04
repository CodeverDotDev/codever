# Design

## Context

See proposal.md for motivation. The MCP server (`/api/mcp`) is a separate
OAuth resource. Each request builds a user-scoped server in
`mcp.server.js`. Tool handlers delegate to `mcp-tools.service.js`, which
reuses the personal REST services rather than models directly. Input
shapes are strict zod schemas in `mcp-note-creation.js`.

`personal-collections.service.addItemToCollection(userId, collectionId,
resourceId, resourceType)` already exists. It scopes by `userId`, throws
`NotFoundError` for missing or foreign collections, and does nothing if the
item is already present. `getUserCollections` returns full documents
including `items`, which is too heavy to send to an agent.

Requirements are in `specs/mcp-note-creation/spec.md`.

## Goals / Non-Goals

**Goals:**
- Reuse the existing collection service for ownership and duplicate
  handling; add no new persistence logic.
- Keep `list_collections` output minimal so it costs the harness few
  tokens.

**Non-Goals:**
- A transaction spanning the note save and collection updates.
- Server-side matching or ranking of collections.
- Any change to the personal collections REST routes.

## Decisions

### D1: `list_collections` uses a new projection-only service function

Add `getUserCollectionSummaries(userId)` to the personal collections service.
It returns `{ _id, name, description }` for all of the user's collections,
sorted by `name`, with `.lean()`. The MCP layer maps `_id` to a string `id`
and drops a missing `description`.

- Alternative: reuse `getUserCollections` with a large limit. Rejected
  because it loads and would leak `items`, and it pages by default.
- No pagination. Personal collection counts are small, and one complete
  list lets the agent match in a single call. Revisit if counts grow
  (see Risks).

### D2: Registered as a read tool, outside the write gate

Register `list_collections` next to `list_tags`, outside the
`canCreateNotes` block, so `mcp:read` alone is enough. Mark it with
`readOnlyHint: true`. The input schema is an empty strict object, so any
argument is rejected.

### D3: Collection assignment happens after the note write, one id at a time

`createNote` saves the note first (unchanged flow). Then, if `collectionIds`
was supplied, it calls a shared helper
`assignToCollections(userId, noteId, ids)`. `updateNote` calls the same
helper with `addToCollectionIds` after the note update or lookup succeeds
(see D4). If that throws not-found, the helper never runs.

The helper:
1. De-duplicates ids while keeping their order.
2. For each id, calls `addItemToCollection(userId, id, noteId, 'note')`
   sequentially.
3. On success, adds `{ id, name }` to `assigned`, using the returned
   collection's name.
4. On `NotFoundError`, or a Mongoose `CastError` for a malformed id, adds
   `{ id, reason: 'not-found' }` to `failed`.
5. On any other error, adds `{ id, reason: 'error' }` and logs it on the
   server. No message or stack trace reaches the client.

The result gains `collections: { assigned, failed }` only when the caller
supplied the field (an empty array on create yields empty lists).

- Alternative: validate all ids before saving the note, and reject the call
  if any is invalid. Rejected because the user chose partial success, and
  validating first still could not rule out failures after the save.
- Alternative: a single `updateMany` with `$addToSet`. Rejected because it
  cannot tell per id which collections were assigned and which failed, and
  it would duplicate the ownership checks the service already has.
- Sequential, not parallel: at most ten ids, and it keeps the report
  order deterministic.

### D4: Schema changes

- `collectionIds` is added to `createNoteSchema` and `addToCollectionIds`
  to `updateNoteSchema`. Both are
  `z.array(nonblank).max(10).optional()`.
- In `updateNoteSchema`, the "at least one editable field" check also
  accepts a nonempty `addToCollectionIds`.
  `updateNotePartially` receives the patch **without**
  `addToCollectionIds`, so the notes service is unchanged.
- An update containing only `addToCollectionIds` does not call
  `updateNotePartially`. An empty `findOneAndUpdate` would still bump
  `updatedAt` through Mongoose timestamps. Instead it calls
  `personalNotesService.getNoteById(userId, id)`, which applies the same
  `userId` scope and throws the same `NotFoundError`. The result is built
  from that note, so its content and timestamps are unchanged.
- The zod error messages in `creationErrorMessage` and
  `updateErrorMessage` list the new fields.

### D5: Guidance in tool descriptions

- Remove "collections ... are unsupported" from the `create_note`
  description.
- Add to `create_note` and `update_note`: only when the user asks to file
  the note into a collection, call `list_collections`, pick existing
  matches, show them in the preview, and report any `failed` entries. No
  collection can be created.
- `list_collections` description: for resolving collections the user names
  when saving; not for unprompted use.

### Auth impact

- No change to `keycloak.protect`, `UserIdValidator`, scopes, or toggles.
- `list_collections` inherits the endpoint's existing `mcp:read` and
  `mcpServer` checks.
- Assignment runs only inside `create_note` and `update_note`, which
  already recheck `canCreateNotes`.
- Ownership of collections is enforced by the existing `userId` filter in
  the service.
- No UI GET calls change, so no localStorage cache impact.

## Risks / Trade-offs

- [The note is saved but every assignment fails] -> The note is still
  reported with its link and the `failed` list. The guidance tells the
  agent to tell the user. The note can be filed in the GUI.
- [Agent ignores on-request guidance and lists collections proactively]
  -> Costs only harness tokens and the call is read-only. This is accepted;
  guidance cannot be enforced server-side.
- [Users with many collections make `list_collections` large] -> The
  output is minimal (three fields). If needed later, add an optional
  `search` argument without changing existing behavior.
- [An id-only update could touch `updatedAt`] -> Avoided by D4: it does
  a read-only lookup instead of an empty update.
- [A collection id is reported as `not-found` whether it is malformed,
  missing, or foreign] -> Intended. It avoids revealing which ids exist.

## Migration Plan

Additive only. No data migration. Existing clients that never send the new
fields see no behavior change, apart from a fourth read tool in discovery.
Rollback means reverting the code; collection memberships already created
remain valid and can be managed in the GUI.
