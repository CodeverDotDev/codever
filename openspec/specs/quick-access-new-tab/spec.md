# quick-access-new-tab Specification

## Purpose

Let users open notes, collections and bookmark details from the Pinned and
History dialogs and the sidebar quick-access entries, and notes from a
collection's page and the collection contents dialog, either in the current
tab or in a new tab, with a visible way to do the latter.

## Requirements

### Requirement: Plain click opens in the current tab

A plain left click on a note or collection title in the Pinned or History
dialog, or on a sidebar quick-access entry, SHALL open the entry's Codever
page in the current tab, as before. A plain click in a dialog SHALL close
the dialog.

#### Scenario: Open a note from the History dialog
- **WHEN** a user clicks a note title in the History dialog without a
  modifier key
- **THEN** the note's details page opens in the current tab
- **AND** the dialog closes

### Requirement: Open dialog entries in a new tab

In the Pinned and History dialogs, each note and collection row SHALL show
an "Open in new tab" control while the row is hovered or has keyboard
focus. Activating it, Ctrl+click (Cmd+click on macOS) on the title, and
middle-click on the title SHALL open the entry's Codever page in a new
browser tab and SHALL keep the dialog open, with its filter text, in the
current tab. The title's tooltip SHALL mention Ctrl/Cmd+click. Bookmark
rows SHALL keep opening the bookmark's URL in a new tab and SHALL NOT get
the control.

#### Scenario: Hover icon opens a new tab
- **WHEN** a user hovers a note row in the Pinned dialog and clicks
  "Open in new tab"
- **THEN** the note's details page opens in a new tab
- **AND** the Pinned dialog stays open

#### Scenario: Open several notes with Ctrl/Cmd+click
- **WHEN** a user Ctrl/Cmd+clicks two note titles in the History dialog
- **THEN** each note opens in its own new tab
- **AND** the dialog stays open with the same filter text

#### Scenario: Middle-click a collection
- **WHEN** a user middle-clicks a collection title in the Pinned dialog
- **THEN** the collection's page opens in a new tab
- **AND** the dialog stays open

#### Scenario: Keyboard access
- **WHEN** a keyboard user tabs to a note row's "Open in new tab" control
- **THEN** the control is visible and activating it opens the note in a
  new tab

#### Scenario: Bookmark rows unchanged
- **WHEN** a user views a bookmark row in the History dialog
- **THEN** no "Open in new tab" control is shown
- **AND** clicking the title opens the bookmark's URL in a new tab

### Requirement: Sidebar quick-access entries are links

Each pinned and recently visited entry in the sidebar SHALL be a link to
its Codever page: the note's, the collection's or the bookmark's details
page. Ctrl+click (Cmd+click on macOS) and middle-click SHALL open that
page in a new tab and SHALL leave the current page unchanged; the browser's
link context menu (such as "Open link in new tab" and "Copy link") SHALL be
available. For bookmark entries, the "Jump to main link" icon SHALL keep
opening the bookmark's URL in a new tab with any click, and SHALL NOT also
open the details page. The entry tooltip SHALL mention Ctrl/Cmd+click.
Opening a bookmark entry in a new tab SHALL record it in the user's
history, as a plain click does.

#### Scenario: Ctrl/Cmd+click a pinned note
- **WHEN** a user Ctrl/Cmd+clicks a pinned note in the sidebar
- **THEN** the note's details page opens in a new tab
- **AND** the current page does not change

#### Scenario: Middle-click a bookmark entry
- **WHEN** a user middle-clicks a recently visited bookmark in the sidebar
- **THEN** the bookmark's details page opens in a new tab
- **AND** the bookmark's URL is not opened

#### Scenario: Jump to main link
- **WHEN** a user clicks the "Jump to main link" icon of a sidebar bookmark
  entry
- **THEN** the bookmark's URL opens in a new tab
- **AND** the details page does not open

#### Scenario: Copy a sidebar entry's link
- **WHEN** a user right-clicks a sidebar note entry
- **THEN** the browser offers its link actions for the note's details page

### Requirement: Open notes from a collection's page in a new tab

On a collection's page, each note row SHALL show an "Open in new tab" control
next to the title while the row is hovered or has keyboard focus, and always
on devices without hover. Activating it SHALL open the note's details page in
a new browser tab and SHALL leave the collection page, with its filter text,
unchanged in the current tab. The control's accessible name SHALL include the
note's title. A plain left click on the note title SHALL keep opening the
note's details page in the current tab. Bookmark rows SHALL NOT get the
control.

#### Scenario: Open a note with the control
- **WHEN** a user hovers a note row on a collection's page and left-clicks
  "Open in new tab"
- **THEN** the note's details page opens in a new tab
- **AND** the collection page stays open with the same filter text

#### Scenario: Plain click on the title
- **WHEN** a user left-clicks a note title on a collection's page without a
  modifier key
- **THEN** the note's details page opens in the current tab

#### Scenario: Note owned by another user
- **WHEN** a user activates "Open in new tab" on a public note in their
  collection that belongs to another user
- **THEN** the note's public details page opens in a new tab

#### Scenario: Keyboard access
- **WHEN** a keyboard user tabs to a note row's "Open in new tab" control
- **THEN** the control is visible and activating it opens the note in a new
  tab

#### Scenario: Touch device
- **WHEN** a user views a collection's page on a device without hover
- **THEN** the "Open in new tab" control is visible on every note row

#### Scenario: Bookmark rows unchanged
- **WHEN** a user views a bookmark row on a collection's page
- **THEN** no "Open in new tab" control is shown
- **AND** clicking the title opens the bookmark's URL in a new tab

### Requirement: Open notes from the collection contents dialog in a new tab

In the collection contents dialog, each note row SHALL show an "Open in new
tab" control next to the title while the row is hovered or has keyboard focus,
and always on devices without hover. Activating it, Ctrl+click (Cmd+click on
macOS) on the title, and middle-click on the title SHALL open the note's
details page in a new browser tab and SHALL keep the dialog open, with its
filter text, in the current tab. The control's accessible name SHALL include
the note's title, and the title's tooltip SHALL mention Ctrl/Cmd+click. A
plain left click on the title SHALL open the note's details page in the
current tab and close the dialog. Bookmark rows SHALL NOT get the control.

#### Scenario: Open a note with the control
- **WHEN** a user hovers a note row in the dialog and left-clicks "Open in
  new tab"
- **THEN** the note's details page opens in a new tab
- **AND** the dialog stays open with the same filter text

#### Scenario: Open several notes with Ctrl/Cmd+click
- **WHEN** a user Ctrl/Cmd+clicks two note titles in the dialog
- **THEN** each note opens in its own new tab
- **AND** the dialog stays open with the same filter text

#### Scenario: Middle-click a note title
- **WHEN** a user middle-clicks a note title in the dialog
- **THEN** the note's details page opens in a new tab
- **AND** the dialog stays open

#### Scenario: Plain click on the title
- **WHEN** a user left-clicks a note title in the dialog without a modifier
  key
- **THEN** the note's details page opens in the current tab
- **AND** the dialog closes

#### Scenario: Keyboard access
- **WHEN** a keyboard user tabs to a note row's "Open in new tab" control
- **THEN** the control is visible and activating it opens the note in a new
  tab

#### Scenario: Bookmark rows unchanged
- **WHEN** a user views a bookmark row in the dialog
- **THEN** no "Open in new tab" control is shown

### Requirement: Sidebar note entries have a new-tab icon

Each note entry in the sidebar's Pinned and History lists SHALL show an "Open
in new tab" icon after its title, without needing hover. Clicking the icon
SHALL open the note's details page in a new browser tab and SHALL leave the
current page unchanged. A plain left click elsewhere on the entry SHALL keep
opening the note in the current tab. Bookmark and collection entries SHALL
NOT get this icon.

#### Scenario: Open a pinned note with the icon
- **WHEN** a user left-clicks the "Open in new tab" icon of a pinned note in
  the sidebar
- **THEN** the note's details page opens in one new tab
- **AND** the current page does not change

#### Scenario: Open a recently visited note with the icon
- **WHEN** a user left-clicks the "Open in new tab" icon of a note in the
  sidebar's History list
- **THEN** the note's details page opens in one new tab
- **AND** the current page does not change

#### Scenario: Middle-click the icon
- **WHEN** a user middle-clicks the "Open in new tab" icon of a sidebar note
- **THEN** the note's details page opens in one new tab
- **AND** the current page does not change

#### Scenario: Plain click on the entry
- **WHEN** a user left-clicks the title of a sidebar note without a modifier
  key
- **THEN** the note's details page opens in the current tab

#### Scenario: Long note title
- **WHEN** a sidebar note's title is too long to be shown in full
- **THEN** the title is shortened and the icon stays visible

#### Scenario: Bookmark and collection entries unchanged
- **WHEN** a user views bookmark and collection entries in the sidebar
- **THEN** they have no "Open in new tab" icon
- **AND** a bookmark's "Jump to main link" icon still opens its URL, and a
  collection's "Show collection contents" icon still opens its dialog
