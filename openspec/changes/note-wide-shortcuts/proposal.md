## Why

Wide mode can only be turned on and off with its toolbar button. Readers
expect Esc to leave an enlarged view, as it does for fullscreen, and a
single key to switch it, like the existing `e` shortcut for editing.

## What Changes

- **codever-ui:** on a note page that offers wide mode, `w` turns wide mode
  on and off.
- **codever-ui:** Esc leaves wide mode. Esc in the search box, in dialogs,
  in edit forms and in a code block's own fullscreen view keeps its current
  meaning and does not also leave wide mode.
- **codever-ui:** the wide toggle's title names the keys.
- No API, route or data change. Only note details views (personal, public
  and shared link) in the UI are touched.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-reading-modes`: adds keyboard control of wide mode.

## Impact

- **Apps:** `codever-ui` only.
- **UI:** `shared/note-details` (keyboard handling, toggle title) and the
  code-block fullscreen directive, which must mark its Esc as handled.
- **APIs:** none. **Mongoose models:** none. **Dependencies:** none.
