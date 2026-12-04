# Tasks

## 1. `list_collections` read tool

- [x] 1.1 Add `getUserCollectionSummaries(userId)` to
  `personal-collections.service.js`: it returns only `_id`, `name`, and
  `description`, sorted by name and lean. Verify with a unit test in
  `personal-collections.service.test.js` that `items` are excluded and the
  query is scoped by `userId`.
- [x] 1.2 Add `listCollections(userId)` to `mcp-tools.service.js`, mapping
  to `{ id, name, description? }`. Verify with unit tests in
  `mcp-tools.service.test.js` for the empty list, a missing description,
  and the absence of internal fields.
- [x] 1.3 Register `list_collections` in `mcp.server.js` next to
  `list_tags`, outside the write gate, with an empty strict input schema,
  `readOnlyHint: true`, and on-request guidance in its description. Verify
  with tests in `mcp.server.test.js` that read-only discovery lists four
  read tools and that an argument is rejected.
- [x] 1.4 Document `list_collections` in `documentation/mcp/mcp-auth.md`
  and on the public MCP how-to page
  (`how-to-mcp.component.html`). Verify with `npm run lint` in
  `apps/codever-ui` and by reading the rendered page.

## 2. Collection assignment on `create_note`

- [x] 2.1 Add `collectionIds: z.array(nonblank).max(10).optional()` to
  `createNoteSchema` and list it in `creationErrorMessage`. Verify with
  unit tests in `mcp-note-creation.test.js` that malformed values and more
  than ten entries are rejected.
- [x] 2.2 Implement the `assignToCollections(userId, noteId, ids)` helper
  (deduplicate, run sequentially, map `NotFoundError`/`CastError` to
  `not-found` and other errors to `error` with server-side logging).
  Verify with unit tests in `mcp-tools.service.test.js` covering assigned,
  duplicate, unknown, malformed, and unexpected-error ids.
- [x] 2.3 Call the helper from `createNote` after the save and add
  `collections: { assigned, failed }` to the result only when
  `collectionIds` was supplied. Verify with unit tests that the note is
  still returned with its link when assignments fail, and that there is no
  report when the field is omitted.
- [x] 2.4 Update the `create_note` description: remove "collections ...
  unsupported" and add the on-request, existing-only, preview, and
  report-failures guidance. Update the preview section of `mcp-auth.md`
  and the how-to page. Verify with an `mcp.server.test.js` assertion on
  the description text.

## 3. Add-only assignment on `update_note`

- [x] 3.1 Add `addToCollectionIds` to `updateNoteSchema`. Make a nonempty
  list satisfy the editable-field check, and list it in
  `updateErrorMessage`. Verify with unit tests that `[]` alone and more
  than ten entries are rejected.
- [x] 3.2 In `updateNote`, strip `addToCollectionIds` from the patch. When
  no other field remains, look up the note with `getNoteById` instead of
  updating it. Then call the helper and add the report. Verify with unit
  tests that an id-only update leaves `updatedAt` unchanged, that a
  missing or foreign note returns not-found with no assignment, and that
  combined field and collection updates work.
- [x] 3.3 Update the `update_note` description with add-only, on-request
  guidance, and update `mcp-auth.md`. Verify with an `mcp.server.test.js`
  assertion on the description text.

## 4. Integration

- [x] 4.1 Extend `mcp.server.integration-test.js`: `list_collections`
  returns only the caller's collections; `create_note` with one owned and
  one foreign id assigns the owned one and reports the foreign one as
  `not-found` while leaving it unchanged; `update_note` with
  `addToCollectionIds` keeps existing memberships. Verify with
  `npm run test:integration -- --testPathPattern="mcp.server"` in
  `apps/codever-api`.
- [x] 4.2 Run `npm test` in `apps/codever-api` and confirm the full unit
  suite passes.
