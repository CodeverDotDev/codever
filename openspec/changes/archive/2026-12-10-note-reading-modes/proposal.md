## Why

Note details already have zoom and fullscreen, but neither makes long notes
easier to read. The fullscreen button sits apart from the zoom controls, and
fullscreen keeps the 100% zoom, so lines run to about 245 characters on a
1920px screen. Users who want bigger, more comfortable reading have no mode
between the normal page and fullscreen.

## What Changes

- **codever-ui:** the note toolbar below the title shows two groups
  separated by a divider: zoom out, zoom level, zoom in | wide, fullscreen.
  The fullscreen button moves there from the title row.
- **codever-ui:** new wide mode on note details pages, like a video
  player's theater mode. It hides the left sidebar, widens the note and
  raises the zoom in proportion to the extra width (at most 150%). Toggling
  it off restores the sidebar, the width and the exact previous zoom. Wide
  mode is not remembered: every note opens in normal mode.
- **codever-ui:** fullscreen raises the zoom in proportion to the screen
  width (at most 200%) and restores the exact previous zoom when it ends,
  including when it ends with Esc.
- **codever-ui:** in wide mode and fullscreen, code blocks and notebook
  code cells get only half of the added zoom, so long code lines keep more
  columns without horizontal scrolling.
- **codever-ui:** in wide mode and fullscreen, text lines are capped at
  about 110 characters and centred; code blocks, tables, images and
  notebook outputs may use the full width.
- No API, route or data change. Only the public and personal note details
  views and note lists in the UI are touched.

## Capabilities

### New Capabilities

- `note-reading-modes`: the note toolbar, zoom, wide mode and fullscreen,
  and how they set the zoom and line length.

### Modified Capabilities

None. No existing spec covers note zoom or fullscreen.

## Impact

- **Apps:** `codever-ui` only.
- **UI:** `shared/note-details` (template, styles, zoom and fullscreen
  logic) and the app shell, which must hide the sidebar and widen the
  container while wide mode is on. Used on `/my-notes/:id/details`,
  `/notes/:id/details`, shared-link note views and note lists.
- **APIs:** none. **Mongoose models:** none. **Dependencies:** none added.
