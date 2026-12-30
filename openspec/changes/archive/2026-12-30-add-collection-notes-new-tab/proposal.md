## Why

On a collection's page and in the collection contents dialog, a note can only
be opened in a new tab with a middle-click, a modifier key or the browser's
context menu. Users who rely on the left button have no visible way to do it,
although the Pinned and History dialogs already offer one.

## What Changes

- Note rows on the collection page and in the collection contents dialog get
  an "Open in new tab" control next to the title. It looks and behaves like
  the one in the Pinned and History dialogs: shown on hover or keyboard focus,
  and always on touch devices.
- Activating the control in the contents dialog leaves the dialog open, with
  its filter text.
- Ctrl/Cmd+click on a note title in the contents dialog opens the note in a
  new tab and no longer closes the dialog.
- A plain click on a note title keeps opening the note in the current tab.
  Bookmark rows do not change in either place.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `quick-access-new-tab`: adds requirements for note rows on the collection
  page and in the collection contents dialog. Existing requirements for the
  Pinned and History dialogs and the sidebar do not change.

## Impact

- **Affected app**: `codever-ui` only.
- **Code**: the collection detail component and the collection contents
  dialog component (templates, styles, tests). The click check duplicated in
  the Pinned/History dialog and the sidebar moves to a shared utility, with
  no change in behavior there.
- **Routes**: uses the existing note details pages, both personal
  (`/my-notes`) and public (`/notes`). No route is added or changed.
- **APIs, Mongoose models, dependencies**: none.
