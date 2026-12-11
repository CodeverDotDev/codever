# note-reading-modes Specification

## Purpose

Let users read notes comfortably at any screen size: change the text size,
switch to a wider theater-like view or fullscreen, and keep line length
readable while doing so.

## Requirements

### Requirement: Note toolbar groups zoom and view controls

Wherever a note shows its zoom controls, the web UI SHALL show, below the
note title, one toolbar with two groups separated by a visible divider:
first zoom out, the current zoom level and zoom in; then the wide toggle
(only where wide mode is offered) and the fullscreen toggle. The
fullscreen toggle SHALL NOT also appear in the title row. Each toggle
SHALL show whether its mode is on and SHALL have a descriptive title.

#### Scenario: Toolbar on a note details page
- **WHEN** a user opens a note details page on a screen at least 1000px wide
- **THEN** below the title they see zoom out, zoom level and zoom in, a
  divider, then the wide and fullscreen toggles
- **AND** the title row has no fullscreen toggle

#### Scenario: Toolbar in a note list
- **WHEN** a note is shown in a list or in search results
- **THEN** its toolbar shows the zoom group and the fullscreen toggle,
  without the wide toggle

### Requirement: Wide mode widens the note and raises the zoom

On a note details page (personal, public or shared link) on a screen at
least 1000px wide, the web UI SHALL offer a wide toggle. Turning wide mode
on SHALL hide the left sidebar, centre the note in a wider column (the
table of contents, if any, stays beside it) and set the zoom to the
previous zoom multiplied by the ratio of the new to the old note width,
rounded to the nearest 10%, at most 150% and never below the previous zoom.
The wide toggle SHALL NOT be offered in note lists, in search results or
on screens narrower than 1000px.

#### Scenario: Turn wide mode on
- **WHEN** a user at 100% zoom turns wide mode on and the note becomes
  1.48 times as wide
- **THEN** the sidebar is hidden, the note is centred and wider
- **AND** the zoom becomes 150%

#### Scenario: Zoom is capped in wide mode
- **WHEN** a user at 120% zoom turns wide mode on and the note becomes
  1.5 times as wide
- **THEN** the zoom becomes 150%, not 180%

#### Scenario: Narrow screen
- **WHEN** a user opens a note details page on a screen narrower than
  1000px
- **THEN** no wide toggle is shown

### Requirement: Fullscreen raises the zoom

Turning fullscreen on for a note SHALL set the zoom to the previous zoom
multiplied by the ratio of the fullscreen width to the note's previous
width, rounded to the nearest 10%, at most 200% and never below the
previous zoom.

#### Scenario: Fullscreen on a large screen
- **WHEN** a user at 100% zoom turns fullscreen on and the note becomes
  1.8 times as wide
- **THEN** the zoom becomes 180%

#### Scenario: Fullscreen on a very large screen
- **WHEN** the note becomes 3.5 times as wide in fullscreen
- **THEN** the zoom becomes 200%

### Requirement: Leaving a mode restores the exact previous zoom

Each of wide mode and fullscreen SHALL remember the zoom in effect when it
was turned on, and SHALL restore exactly that zoom when it is turned off,
whatever zoom changes the user made while it was on. Zoom changes made
while a mode is on SHALL apply until that mode ends. Fullscreen ended by
the browser (for example with Esc) SHALL restore the zoom in the same way
as the fullscreen toggle.

#### Scenario: Toggle wide mode off after zooming
- **WHEN** a user at 110% turns wide mode on, zooms to 170%, then turns
  wide mode off
- **THEN** the sidebar is shown again, the note has its normal width
- **AND** the zoom is 110%

#### Scenario: Leave fullscreen with Esc
- **WHEN** a user at 100% enters fullscreen and presses Esc
- **THEN** fullscreen ends and the zoom is 100%

### Requirement: Fullscreen from wide mode returns to wide mode

When a user turns fullscreen on while wide mode is on, the web UI SHALL
keep wide mode on underneath. Ending fullscreen SHALL return to wide mode
with the zoom it had before fullscreen. While fullscreen is on, the wide
toggle SHALL be disabled.

#### Scenario: Wide, then fullscreen, then back
- **WHEN** a user at 100% turns wide mode on (zoom 150%), enters
  fullscreen, then leaves it
- **THEN** wide mode is still on and the zoom is 150%
- **AND** turning wide mode off then restores 100%

### Requirement: Wide mode is not remembered

Wide mode SHALL be off whenever a note details page opens, including when
navigating from one note to another, and SHALL be turned off, with the
sidebar restored, when the user leaves the note details page.

#### Scenario: Open another note
- **WHEN** a user in wide mode navigates to another note's details page
- **THEN** the new note shows in normal mode with the sidebar visible

#### Scenario: Reload the page
- **WHEN** a user in wide mode reloads the note details page
- **THEN** the note shows in normal mode at 100% zoom

### Requirement: Code gets half of the reading-mode zoom boost

When wide mode or fullscreen raises the zoom, code blocks and notebook code
cells (source and outputs) SHALL be raised by half of the text's increase,
rounded down to 10%, so that long code lines keep more columns than at the
text's zoom. Zooming in or out while a mode is on SHALL change text and code
by the same step, and code SHALL NOT go below the minimum zoom. Leaving a
mode SHALL restore the code zoom it had before, together with the text zoom.
In normal mode code SHALL use the same zoom as the text. Opening a single
code block in its own fullscreen view SHALL start at the code zoom.

#### Scenario: Wide mode zooms code by half
- **WHEN** a user at 100% turns wide mode on and the text zoom becomes 150%
- **THEN** code blocks are shown at 120%

#### Scenario: Fullscreen from wide mode
- **WHEN** a user in wide mode (text 150%, code 120%) enters fullscreen and
  the text zoom becomes 190%
- **THEN** code blocks are shown at 140%
- **AND** leaving fullscreen returns to text 150% and code 120%

#### Scenario: Zoom in during a mode
- **WHEN** a user in wide mode with text at 150% and code at 130% zooms in
  twice
- **THEN** text is at 170% and code at 150%
- **AND** turning wide mode off restores the same zoom for both

### Requirement: Line length is capped in wide mode and fullscreen

In wide mode and in fullscreen, paragraphs, lists, headings and quotes in
the note content SHALL be at most about 110 characters wide at the current
zoom and SHALL be centred in the note. Code blocks, tables, images and
notebook outputs MAY use the full note width. In normal mode the line
length SHALL stay as it is today.

#### Scenario: Fullscreen on a very wide screen
- **WHEN** a user views a markdown note in fullscreen on a 3840px wide
  screen
- **THEN** text lines are at most about 110 characters long and centred

#### Scenario: Wide code block
- **WHEN** a note in wide mode has a code block with long lines
- **THEN** the code block may be wider than the text column

### Requirement: Keyboard control of wide mode

Where wide mode is offered, the web UI SHALL turn wide mode on or off when
the user presses `w`, and SHALL turn it off when the user presses Esc while
it is on, with the same result as the wide toggle. Neither key SHALL act
when pressed in an editable control (such as the search box), with Ctrl,
Cmd or Alt held, as a key auto-repeat, while a dialog is open, while the
note is in fullscreen, or when another element has already handled the
key (such as the search box clearing its text or a code block leaving its
own fullscreen view). `w` SHALL NOT act where the wide toggle is not
shown. The wide toggle's title SHALL name the key that applies.

#### Scenario: Turn wide mode on and off with w
- **WHEN** a user on a note details page at least 1000px wide presses `w`
  outside an editable control
- **THEN** wide mode turns on
- **AND** pressing `w` again turns it off and restores the previous zoom

#### Scenario: Leave wide mode with Esc
- **WHEN** a user in wide mode presses Esc outside an editable control
- **THEN** wide mode turns off and the previous zoom is restored

#### Scenario: Esc in the search box
- **WHEN** a user in wide mode has typed text in the search box and presses
  Esc
- **THEN** the search box handles the key as before
- **AND** wide mode stays on

#### Scenario: Esc closes a code block's fullscreen view
- **WHEN** a user in wide mode has opened a code block in its own
  fullscreen view and presses Esc
- **THEN** the code block's view closes
- **AND** wide mode stays on

#### Scenario: Keys in lists and dialogs
- **WHEN** a user presses `w` on a note list, or presses `w` or Esc while a
  dialog is open
- **THEN** wide mode does not change
