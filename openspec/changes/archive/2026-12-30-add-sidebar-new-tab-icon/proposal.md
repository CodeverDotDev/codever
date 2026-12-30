## Why

In the sidebar's Pinned and History lists, bookmarks have a visible icon that
opens their link in a new tab, but notes have none. Notes can only be opened
in a new tab with a modifier key, a middle-click or the browser's context
menu, although the Pinned and History dialogs, the collection page and the
collection contents dialog all offer a control for the left button.

## What Changes

- Each note entry in the sidebar's Pinned and History lists gets an "Open in
  new tab" icon after its title. It is always visible, like the "Jump to main
  link" icon of bookmark entries.
- Clicking the icon opens the note's details page in a new tab and leaves the
  current page unchanged. A click on the rest of the entry keeps opening the
  note in the current tab.
- Bookmark entries do not change: their icon keeps opening the bookmark's URL.
- Collection entries do not get the icon. They already have one for their
  contents dialog, and a second would crowd the narrow sidebar.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `quick-access-new-tab`: adds a requirement for the icon on sidebar note
  entries. Existing requirements do not change.

## Impact

- **Affected app**: `codever-ui` only.
- **Code**: the sidebar's quick-access resources component (template, styles,
  tests).
- **Routes**: links to the existing note details pages, both personal
  (`/my-notes`) and public (`/notes`). No route is added or changed.
- **APIs, Mongoose models, dependencies**: none.
- **Accessibility**: like the existing sidebar icons, the new one sits inside
  the entry's link and is not a separate keyboard stop. Keyboard users keep
  the browser's own way to open the focused entry in a new tab.
