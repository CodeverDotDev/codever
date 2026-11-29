## Why

Reordering copyable fields today means opening the edit form and clicking
Up/Down once per position, which is slow for more than two fields. Fields are
already shown on the details page, but their order can only be changed by
going through the whole edit form and saving every other field with them.

## What Changes

- **Drag and drop in the edit form.** In the note and bookmark forms, each
  copyable-field row gets a drag handle; dragging a row by its handle moves
  it. The Up/Down buttons are removed. The handle is focusable and
  `Alt+ArrowUp` / `Alt+ArrowDown` on it moves the row, so reordering still
  works from the keyboard. Saving, validation and the unsaved-changes
  protection are unchanged.
- **Reorder on the details page without edit mode.** On the details page of
  the user's own note or bookmark, the "Additional fields (copyable)" section
  shows a drag handle per field (also keyboard-operable). Dropping a field
  saves the new order immediately; on failure the previous order is restored
  and a message is shown. Lists, search results, shared-link pages and other
  users' entries show no handle. A reorder removes the "Undo last save" offer,
  so undo cannot silently revert it.
- **Order-only API endpoints.** New personal endpoints
  `PUT /api/personal/users/:userId/bookmarks/:bookmarkId/copyable-fields/order`
  and `PUT /api/personal/users/:userId/notes/:noteId/copyable-fields/order`
  accept the fields in their new order and change nothing else. The request
  is rejected with 409 when the fields are not exactly the stored fields in a
  different order (for example after an edit in another tab), so a reorder
  can never overwrite content.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `copyable-entry-fields`: the editor reorders fields by drag and drop (with
  a keyboard alternative) instead of Up/Down; owners can reorder fields on
  the details page; an order-only API saves the new order.

## Impact

- **Apps:** `codever-api` and `codever-ui`.
- **Routes:** two new personal (authenticated) routes under
  `/api/personal/users/:userId/{bookmarks,notes}/:id/copyable-fields/order`,
  protected like the other personal routes. No public route changes. UI
  pages: the note and bookmark edit forms and the personal and public
  details pages (`/my-notes/:id/details`, `/notes/:id/details`,
  `/my-bookmarks/:id/details`, `/bookmarks/:id`) for the entry's owner.
- **API code:** `personal-bookmarks.router/service`,
  `personal-notes.router/service`, a conflict error class mapped to 409 in
  `app.js`, `docs/openapi/openapi.yaml`.
- **UI code:** `shared/copyable-fields` (editor and display components),
  `shared/bookmark-text`, `shared/note-details/note-card-body`,
  `shared/bookmark-list-element`, `shared/note-details`,
  `core/personal-bookmarks.service`, `core/personal-notes.service`.
- **Mongoose models:** none; `copyableFields` keeps its schema.
- **Dependencies:** none; `@angular/cdk/drag-drop` is already used.
