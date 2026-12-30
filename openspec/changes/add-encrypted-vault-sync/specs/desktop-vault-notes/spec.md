## MODIFIED Requirements

### Requirement: No network requests

Without sync, the app MUST NOT make network requests. With sync, or while the
user signs in, it SHALL contact only Codever and its login service, and MUST
NOT send note content, copyable fields, references, file names, search terms
or keys in readable form. Viewing a note SHALL never cause a request,
including for images, fonts or embedded content. Remote images SHALL appear
as a link to their address. Web and email links SHALL open in the system's
default app only when the user clicks them or presses Enter on them. A note
MUST NOT change how the app around it looks.

#### Scenario: Sync is off
- **WHEN** the user works with notes while sync is off and does not sign in
- **THEN** the app makes no request

#### Scenario: Sync is on
- **WHEN** a note is synced
- **THEN** only its title, tags, dates and technical data such as ID,
  revision and size are readable in the request

#### Scenario: Note with a remote image
- **WHEN** the user views a note that refers to an image on the web
- **THEN** no request is made and the image's address is shown as a link

#### Scenario: Link is clicked
- **WHEN** the user clicks a web link in a note
- **THEN** it opens in the default browser and the app stays on the note

#### Scenario: Code opens a link
- **WHEN** code in the page follows a link without an action of the user
- **THEN** nothing opens

#### Scenario: Styles in a note
- **WHEN** a note contains a `<style>` element
- **THEN** it is removed, and formulas look as before

#### Scenario: Note tries to cover the app
- **WHEN** a note contains an element that is placed over the whole window
- **THEN** it stays inside the area of the note, and the buttons of the app work

#### Scenario: Active content in a note
- **WHEN** a note contains scripts or event handlers
- **THEN** they do not run

#### Scenario: Code connects without a request
- **WHEN** code in the page opens a connection for a video call or starts a
  download
- **THEN** no connection is made and no file is written

### Requirement: Explain which fields stay private

The editor SHALL state next to title and tags whether they are readable
online. While sync is on, it SHALL say that they are, and that sensitive data
belongs in the content or copyable fields. While sync is off, it SHALL say
that they would become readable online if the user turned sync on.

#### Scenario: Sync is on
- **WHEN** the user creates or edits a note while sync is on
- **THEN** the editor says that title and tags are readable online

#### Scenario: Sync is off
- **WHEN** the user creates or edits a note while sync is off
- **THEN** the editor says that title and tags are encrypted on this computer
  and would become readable online with sync

### Requirement: Clear copied values

Text copied with a copy action of the app SHALL be removed from the clipboard
after 60 seconds, and when the vault locks or the app quits. The app MUST NOT
remove other text that was copied since. A copied link to a note contains
nothing sensitive and SHALL stay in the clipboard.

#### Scenario: Clipboard still has the value
- **WHEN** 60 seconds pass after copying a field and the clipboard is
  unchanged
- **THEN** the clipboard is cleared

#### Scenario: Something else was copied
- **WHEN** the user copies other text before the 60 seconds pass
- **THEN** that text stays in the clipboard

#### Scenario: Link to a note was copied
- **WHEN** 60 seconds pass after copying the link to a note
- **THEN** the link is still in the clipboard
