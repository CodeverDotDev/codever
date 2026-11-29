## MODIFIED Requirements

### Requirement: Edit and preserve copyable fields

The web UI SHALL provide an optional Copyable fields section for note and
bookmark creation and editing. It SHALL allow users to add, edit, reorder,
and remove fields, and SHALL require both inputs before saving a field. The
section SHALL explain: "Add optional label/value pairs for information you
want to copy quickly." Fields SHALL be reordered by dragging a row by its
drag handle. The drag handle SHALL also be keyboard-operable: with the
handle focused, `Alt+ArrowUp` and `Alt+ArrowDown` SHALL move the row one
position up or down. A reorder in the editor SHALL count as an unsaved
change of the form.

#### Scenario: Add and remove fields in the editor
- **WHEN** a user adds a field, enters a label and single-line value, changes
  its position, and removes another field before saving
- **THEN** the saved entry contains only the remaining fields in their final
  order

#### Scenario: Incomplete editor row
- **WHEN** a user attempts to save a note or bookmark with a copyable-field
  row missing its label or value
- **THEN** the UI identifies the incomplete row and prevents the save

#### Scenario: Reorder fields by dragging in the editor
- **WHEN** a user drags a field row by its handle to another position and
  saves the form
- **THEN** the saved entry contains the fields in the dropped order

#### Scenario: Reorder fields from the keyboard in the editor
- **WHEN** a user focuses a field row's drag handle and presses
  `Alt+ArrowUp` or `Alt+ArrowDown`
- **THEN** the row moves one position up or down
- **AND** the first row does not move up and the last row does not move down

#### Scenario: Reorder is an unsaved change
- **WHEN** a user only reorders fields in the editor and then cancels
- **THEN** the same unsaved-changes protection as for any other edit applies

## ADDED Requirements

### Requirement: Reorder copyable fields on the details page

The web UI SHALL let the owner of a note or bookmark reorder its copyable
fields on the entry's details page without opening the edit form, by
dragging a field by its drag handle or, with the handle focused, by pressing
`Alt+ArrowUp` or `Alt+ArrowDown`. The new order SHALL be shown immediately
and saved without further confirmation. If saving fails, the previous order
SHALL be shown again together with an error message. Drag handles SHALL be
shown only on the details page of the signed-in user's own entry, and only
when the entry has at least two copyable fields; list cards, search results,
shared-link pages and other users' entries SHALL show no drag handle. After
a successful reorder, the "Undo last save" action SHALL no longer be offered
on that page. Copy buttons and links in the fields SHALL keep working.

#### Scenario: Owner reorders fields on the details page
- **WHEN** the owner drags a copyable field to another position on the
  details page of their note or bookmark
- **THEN** the fields are shown in the new order
- **AND** reloading the page shows the same order

#### Scenario: Owner reorders fields from the keyboard
- **WHEN** the owner focuses a field's drag handle on the details page and
  presses `Alt+ArrowDown`
- **THEN** the field moves one position down and the new order is saved

#### Scenario: Failed reorder is reverted
- **WHEN** saving a new order on the details page fails, for example because
  the entry was changed elsewhere
- **THEN** the fields are shown in their previous order
- **AND** an error message explains that the order was not saved

#### Scenario: No reorder for other viewers
- **WHEN** a user views an entry they do not own, a shared-link page, a list
  card or a search result containing copyable fields
- **THEN** no drag handle is shown and the field order cannot be changed

#### Scenario: Reorder removes the undo offer
- **WHEN** the owner reorders fields on a details page that offers
  "Undo last save"
- **THEN** after the reorder is saved, "Undo last save" is no longer offered

### Requirement: Save a copyable-field order through the API

The API SHALL provide personal endpoints
`PUT /api/personal/users/:userId/bookmarks/:bookmarkId/copyable-fields/order`
and `PUT /api/personal/users/:userId/notes/:noteId/copyable-fields/order`
for an authenticated user. The request body SHALL be
`{ "copyableFields": [{ "label": string, "value": string }, ...] }`. The API
SHALL save the submitted order only when, after the usual copyable-field
normalization, the submitted fields are exactly the stored fields of the
entry in some order (same labels and values, same count, duplicates
included). It SHALL change no other property of the entry and SHALL respond
with 200 and the updated entry.

#### Scenario: Save a new order
- **WHEN** the owner submits the stored fields of their entry in a different
  order
- **THEN** the API responds with 200 and the entry with the fields in the
  submitted order
- **AND** the entry's other properties are unchanged

#### Scenario: Fields differ from the stored fields
- **WHEN** the submitted fields add, remove or change a label or value
  compared with the stored fields
- **THEN** the API responds with 409 Conflict
- **AND** the stored fields are unchanged

#### Scenario: Malformed fields
- **WHEN** the body has no `copyableFields` array, or a field is not a valid
  label/value pair
- **THEN** the API responds with 400 (validation error)

#### Scenario: Another user's path
- **WHEN** the path's user id does not match the authenticated user
- **THEN** the API responds with 401

#### Scenario: Missing entry
- **WHEN** the entry does not exist for that user
- **THEN** the API responds with 404 (not found)
