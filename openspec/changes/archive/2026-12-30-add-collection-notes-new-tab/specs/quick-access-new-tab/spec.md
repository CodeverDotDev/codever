## ADDED Requirements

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
