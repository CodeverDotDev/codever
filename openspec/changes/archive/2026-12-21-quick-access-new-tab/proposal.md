## Why

Notes and collections opened from the Pinned and History dialogs or from
the sidebar's pinned and recently visited entries always replace the
current page. Opening one in a new tab is either hidden or impossible: in
the dialogs Ctrl/Cmd+click works but closes the dialog, and the sidebar
entries are not real links, so Ctrl/Cmd+click and middle-click do nothing
for notes and collections. Nothing on screen says a new tab is possible.

## What Changes

- **codever-ui:** a plain click keeps opening a note or collection in the
  current tab. New tab stays opt-in.
- **codever-ui:** in the Pinned and History dialogs, note and collection
  rows show an "Open in new tab" icon on hover and focus. It, Ctrl/Cmd+click
  and middle-click on the title open the entry in a new tab and keep the
  dialog open, so several entries can be opened one after another.
- **codever-ui:** the title tooltip in the dialogs names Ctrl/Cmd+click.
- **codever-ui:** the sidebar's pinned and recently visited entries become
  real links to their Codever page (note, collection or bookmark details).
  Ctrl/Cmd+click and middle-click open that page in a new tab, like any
  link. For bookmark entries, middle-click now opens the details page
  instead of the bookmark's URL; the "Jump to main link" icon keeps
  opening the URL. The entry tooltip names Ctrl/Cmd+click.
- Unchanged: bookmark titles in the dialogs, which already open the
  bookmark's URL in a new tab; search results and note lists.
- No API, route or data change. Only personal (signed-in) UI surfaces are
  touched.

## Capabilities

### New Capabilities

- `quick-access-new-tab`: opening entries from the Pinned and History
  dialogs and the sidebar quick-access entries in the current or a new tab.

### Modified Capabilities

None. `quick-access-shortcuts` covers the keyboard shortcuts that open the
dialogs, not how their entries open.

## Impact

- **Apps:** `codever-ui` only.
- **UI:** `shared/dialog/history-dialog` (hot-keys dialog, used for Pinned
  and History) and `left-navigation-menu/quick-access-resources`.
- **APIs:** none. **Mongoose models:** none. **Dependencies:** none.
