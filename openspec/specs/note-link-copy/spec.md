# note-link-copy Specification

## Purpose

Lets users copy a note's own URL with one click from its card or details
page, to hand it to an agent or paste it elsewhere.

## Requirements

### Requirement: Copy link action on notes

The web UI SHALL offer a "Copy link to note" action on every note card in
search results and in the home, dashboard and public note lists, and on the
note details page. Compact lists that show only note titles, such as
collections, are not covered. The action SHALL be offered for Markdown and
notebook notes, to signed-in users and guests. It SHALL use the same icon as
the action that copies a bookmark's URL and SHALL be placed directly after
the note's title and visibility badge, apart from the "Copy markdown content"
action. It SHALL be operable with the keyboard and SHALL have an accessible
name.

The action SHALL NOT be offered on pages opened through a sharing link.

#### Scenario: Note in search results

- **WHEN** a search returns a note
- **THEN** the note's card offers "Copy link to note"

#### Scenario: Note details page

- **WHEN** a user opens a note's details page
- **THEN** the page offers "Copy link to note"

#### Scenario: Notebook note

- **WHEN** a notebook note is shown in a list or on its details page
- **THEN** "Copy link to note" is offered
- **AND** "Copy markdown content" is not

#### Scenario: Page opened through a sharing link

- **WHEN** a visitor opens a note through a sharing link
- **THEN** "Copy link to note" is not offered

#### Scenario: Keyboard use

- **WHEN** a user focuses the action and presses `Enter` or `Space`
- **THEN** the note's link is copied

### Requirement: Copied note URL

The action SHALL copy only the note's absolute URL, without title, tags or
content. The URL SHALL be:

- `<site>/my-notes/<id>/details` when the signed-in user owns the note,
  whether the note is public or private
- `<site>/notes/<id>/details` for every other note

Copying SHALL NOT change the note's visibility and SHALL NOT create a sharing
link.

#### Scenario: Own private note

- **WHEN** the owner copies the link of their private note `abc`
- **THEN** the clipboard holds `<site>/my-notes/abc/details`
- **AND** the note stays private and has no new sharing link

#### Scenario: Own public note

- **WHEN** the owner copies the link of their public note `abc`
- **THEN** the clipboard holds `<site>/my-notes/abc/details`

#### Scenario: Another user's public note

- **WHEN** a signed-in user copies the link of another user's public note
  `abc`
- **THEN** the clipboard holds `<site>/notes/abc/details`

#### Scenario: Guest

- **WHEN** a guest copies the link of the public note `abc`
- **THEN** the clipboard holds `<site>/notes/abc/details`

### Requirement: Copy link feedback

After a successful copy the action SHALL briefly show "Copied" on that note
only. When the clipboard is unavailable or the copy fails, the UI SHALL show
an error message and SHALL NOT show "Copied".

#### Scenario: Successful copy in a list

- **WHEN** a user copies the link of one note in a list of several
- **THEN** "Copied" appears briefly on that note and on no other
- **AND** the user stays on the same page

#### Scenario: Copy fails

- **WHEN** the clipboard is unavailable or rejects the copy
- **THEN** an error message is shown
- **AND** "Copied" is not shown
