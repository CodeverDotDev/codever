## 1. Service and validation (codever-api)

- [x] 1.1 In `personal-notes.service.js`, make `updateNotePartially` set
  `copyableFields` from `normalizeCopyableFields` when the patch has the key
  (D2); verify with new `*.test.js` cases: replace list, `[]` clears,
  omitted key leaves stored fields, invalid field throws `ValidationError`
- [x] 1.2 Expose a way to recognise copyable-field validation messages in
  `common/validation/copyable-fields.js` (D3); verify with a
  `copyable-fields.test.js` case covering a positional message

## 2. MCP tools (codever-api)

- [x] 2.1 Add the `copyableFields` shape to `createNoteSchema` and
  `updateNoteSchema` and include it in the "at least one editable field"
  refinement (D1); verify in `mcp-note-creation.test.js` that valid lists
  parse, and strings / missing `value` / extra keys fail, and
  `{ id, copyableFields: [] }` is accepted
- [x] 2.2 Pass copyable-field validation details through
  `creationErrorMessage` / `updateErrorMessage` and mention
  `copyableFields` in the zod error texts (D3); verify with
  `mcp-note-creation.test.js` cases (eleven fields, multi-line value)
- [x] 2.3 In `mcp-tools.service.js`, add `copyableFields` to the create
  payload and to create/update results, and return it from `getEntry` for
  notes and bookmarks via an `optionalCopyableFields` helper; leave
  `search_entries` output unchanged (D4); verify in
  `mcp-tools.service.test.js` (present when non-empty, absent when empty,
  absent from search results)
- [x] 2.4 Update the `create_note` and `update_note` descriptions in
  `mcp.server.js` (preview, full-list replacement, no secrets) (D5); verify
  with a `mcp.server.test.js` assertion on the discovered tool descriptions

## 3. Integration and docs

- [x] 3.1 Extend `mcp.server.integration-test.js`: create a note with
  copyable fields, read them via `get_entry`, add one with `update_note`,
  clear with `[]`, rejected rule violation leaves the note unchanged, and
  a foreign note returns not-found; verify with `npm run test:integration`
- [x] 3.2 Add "copyable fields" to the preview sentence on the MCP how-to
  page (`how-to-mcp.component.html`) (D5); verify by observing `/howto/mcp`
  and with `npm run lint` in `apps/codever-ui`

## 4. Checks

- [x] 4.1 Run `npm test` in `apps/codever-api` and `npm test` and
  `npm run lint` in `apps/codever-ui`; verify no new failures or lint
  errors
- [x] 4.2 With a local write-enabled MCP token, ask an agent to add a
  "Related note" copyable field to an existing note and confirm in the UI
  that the field appears with the expected value; verify by observation
  (accepted via `mcp.server.integration-test.js`, which exercises the same
  flow over the real MCP endpoint; manual UI check not performed)
