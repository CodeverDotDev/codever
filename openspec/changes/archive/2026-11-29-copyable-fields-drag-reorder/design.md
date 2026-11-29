## Context

See proposal.md for the motivation. Relevant current state:

- **Editor:** `shared/copyable-fields/copyable-fields-editor` renders one
  row per `FormGroup` in a `FormArray` with Up/Down/Remove buttons;
  `move(index, direction)` does `removeAt` + `insert` + `markAsDirty`. The
  note and bookmark forms both embed it.
- **Display:** `shared/copyable-fields/entry-copyable-info` renders the
  "Source context" and "Additional fields (copyable)" sections with copy
  buttons and links. It is used by `note-card-body/note-content` and
  `bookmark-text`, which serve list cards, search results, dialogs,
  shared-link pages and details pages alike.
- **Ownership on details pages:** `note-details` knows the signed-in user id
  (`userId$`, used for the Edit button). `bookmark-list-element` keeps the
  Keycloak `sub` in `userId` on every page, including the public
  `/bookmarks/:id`, and knows `isDetailsPage`.
- **API:** notes and bookmarks are updated only through full
  `PUT .../:id`, which maps the whole request into a document and runs
  `findOneAndUpdate`. `normalizeCopyableFields` validates and trims fields
  and throws `ValidationError` (400). Conflicts are mapped to 409 per error
  class in `app.js` (`ShareLinkConflictError`, `AdminRestoreConflictError`).
- **Precedent:** `@angular/cdk/drag-drop` with `cdkDragHandle` is used in
  `left-navigation-menu/quick-access-resources` and `public/home-tabs`.
  Note checklist toggles on the details page already persist in place
  (optimistic update, revert on error), but through the full PUT.
- **Undo last save:** `note-details` holds `undoLastSave` itself;
  `bookmark-list-element` receives it as an input from `bookmark-details`
  and reports `lastSaveUndone` back.

## Goals / Non-Goals

**Goals:**

- One drag-and-drop list behavior, with the same keyboard alternative, in
  the editor and on the details page.
- A details-page reorder can change only the order, never content.

**Non-Goals:**

- Reordering the "Source context" section (file name, project).
- Reordering in list cards, search results, dialogs or for admins on other
  users' entries (admins keep the editor).
- Editing, adding or removing fields outside the edit form.
- Touch-specific gestures beyond what the CDK provides by default.

## Decisions

### Order-only endpoint with a permutation check

`PUT /api/personal/users/:userId/{bookmarks/:bookmarkId,notes/:noteId}/copyable-fields/order`
with body `{ copyableFields: [...] }`, handled Router -> Service -> Model:

- Router: `keycloak.protect()`, `UserIdValidator.validateUserId(request)`,
  then `normalizeCopyableFields(request.body.copyableFields)`; a missing or
  non-array value is a `ValidationError` (400).
- Service (`updateCopyableFieldsOrder` in each personal service): loads the
  entry by `_id` and `userId` (`NotFoundError`, 404, when absent), compares
  the submitted fields with the stored ones as multisets of
  `label + "\u0000" + value`, throws a new `CopyableFieldsConflictError`
  (409, mapped in `app.js` like the other conflict errors) when they differ,
  otherwise `findOneAndUpdate({ _id, userId, copyableFields: stored },
  { $set: { copyableFields: submitted } }, { new: true })`. Including the
  stored array in the filter makes the check-and-write atomic: a concurrent
  change between read and write yields no match, reported as 409.
- Returns the updated entry with 200, the same shape as the full PUT.

Alternatives considered:

- *Full PUT with the loaded entry:* no API change, but a stale details page
  (another tab, MCP edit) would overwrite newer content, and it reruns the
  whole update path (description HTML, tag rules, public-bookmark checks).
- *Sending indices (`[2, 0, 1]`):* smaller, but cannot detect that the stored
  fields changed meanwhile when the count is unchanged.

### Shared reorder behavior in the UI

- **Editor:** rows become `cdkDropList` / `cdkDrag` items with a
  `cdkDragHandle` grip button at the start of each row (rows contain
  textareas, so whole-row dragging is avoided). `cdkDropListDropped` calls
  the existing `move` logic generalized to `moveTo(from, to)`; Up/Down are
  removed. The handle is a `<button type="button">` with an `aria-label`
  ("Reorder field N: drag, or Alt+Up/Down"); `keydown.alt.arrowup/down` on it
  calls `moveTo` and keeps focus on the moved handle.
- **Details page:** `entry-copyable-info` gets an optional `reorderable`
  input and a `reordered` output emitting the new `CopyableField[]`. Only
  the "Additional fields" section gets handles, and only when `reorderable`
  is true and there are at least two fields. The handle is always visible
  (in a muted color), so owners see that the order can be changed; copy
  buttons and links are outside the handle and keep working.
- **Who sets `reorderable`:** `note-content` and `bookmark-text` pass it
  through from new inputs; `note-details` sets it on details pages (not
  `partOfList`, `inSearchResults`, `isSharedView`) for the owner;
  `bookmark-list-element` sets it when `isDetailsPage` and
  `bookmark.userId === userId`.
- **Persisting:** the owning component (`note-details` /
  `bookmark-list-element`) applies the new order optimistically, calls the
  new `updateCopyableFieldsOrder` in `PersonalNotesService` /
  `PersonalBookmarksService`, and on error restores the previous array and
  shows the app's error dialog through `ErrorService` ("Unable to save field
  order"), as the Home tab reorder does; for 409 the message asks to reload.
  The app has no snackbar. `ErrorService` becomes `providedIn: 'root'` so the
  shared details components can inject it (`CoreModule` still registers the
  same root instance). The service invalidates the entry caches
  (`invalidateEntryCaches('note' | 'bookmark')`) like `updateNote` /
  `updateBookmark`, so lists and reloads show the new order.
- **Undo last save:** on success `note-details` sets `undoLastSave = null`;
  `bookmark-list-element` emits a new `copyableFieldsReordered` output that
  `bookmark-details` handles by clearing its `undoLastSave`.

## Risks / Trade-offs

- [Drag starts when the user wants to select a value to copy manually] ->
  only the grip handle starts a drag; values stay selectable.
- [CDK drag is mouse/touch only] -> the focusable handle with
  `Alt+ArrowUp/Down` covers keyboard and screen-reader users in both places.
- [Stale details page after an edit elsewhere] -> the permutation check and
  atomic filter return 409; the UI reverts and asks to reload.
- [Reorder on details clears "Undo last save"] -> intended, so undo cannot
  revert a later reorder unexpectedly; the reorder itself is undone by
  dragging back.
- [Two near-identical PUT endpoints] -> a shared helper in
  `common/validation/copyable-fields.js` for the multiset comparison keeps
  both services small.

## Migration Plan

No data migration; `copyableFields` keeps its schema. Deploy the API before
or with the UI (the UI calls the new endpoints only from the details page).
Rollback: revert the UI first, then the API; the endpoints are additive.
