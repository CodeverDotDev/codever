## 1. API

- [x] 1.1 Add a multiset comparison helper for copyable fields to
  `common/validation/copyable-fields.js` and `CopyableFieldsConflictError`
  mapped to 409 in `app.js`; verify with Jest unit tests for equal order,
  reordered, changed, added, removed and duplicate fields
- [x] 1.2 Add `updateCopyableFieldsOrder` to the personal bookmarks and notes
  services (load by id and user, compare, atomic `findOneAndUpdate` with the
  stored array in the filter) and the two
  `PUT .../copyable-fields/order` routes with `keycloak.protect()` and
  `UserIdValidator`; verify with integration tests for 200 (new order, other
  properties unchanged), 409 (changed fields), 400 (malformed body),
  401 (other user's path) and 404 (missing entry)
- [x] 1.3 Document both endpoints in `docs/openapi/openapi.yaml`; verify the
  file parses and `/api/docs` lists them

## 2. Editor drag and drop

- [x] 2.1 Replace Up/Down in `copyable-fields-editor` with a CDK drop list
  and a focusable drag-handle button per row (`moveTo(from, to)`,
  `markAsDirty`); verify with Vitest specs that a drop reorders the
  `FormArray` and marks it dirty, and that Up/Down buttons are gone
- [x] 2.2 Add `Alt+ArrowUp` / `Alt+ArrowDown` on the handle, keeping focus on
  the moved row's handle and not moving past the ends; verify with Vitest
  specs for both keys and both boundaries

## 3. Details-page reorder

- [x] 3.1 Add `reorderable` input and `reordered` output to
  `entry-copyable-info` with drag handles (and the same keyboard moves) only
  in the "Additional fields" section and only with two or more fields;
  verify with Vitest specs for handles shown/hidden and the emitted order
- [x] 3.2 Add `updateCopyableFieldsOrder` to `PersonalNotesService` and
  `PersonalBookmarksService`, invalidating the entry caches; verify with
  service specs for the URL, body and cache invalidation
- [x] 3.3 Pass `reorderable` through `note-content` and set it in
  `note-details` for the owner on details pages only; persist
  optimistically, revert with the error dialog on error, clear `undoLastSave` on
  success; verify with Vitest specs for owner/non-owner, list and shared
  view, success and failure
- [x] 3.4 Pass `reorderable` through `bookmark-text` and set it in
  `bookmark-list-element` when `isDetailsPage` and the user owns the
  bookmark; persist the same way and emit `copyableFieldsReordered`, which
  `bookmark-details` uses to clear `undoLastSave`; verify with Vitest specs
  for owner/non-owner, list rows, success, failure and the undo offer

## 4. Checks

- [x] 4.1 Run `npm test` and `npm run lint` in `apps/codever-ui` and
  `npm test` in `apps/codever-api`; verify no new failures or lint errors
- [x] 4.2 In the running app: drag and keyboard-reorder fields in the note
  and bookmark edit forms and save; reorder on the details page of an own
  note and bookmark (personal and public page) and reload; check that another
  user's entry and list cards show no handle; verify by observation
