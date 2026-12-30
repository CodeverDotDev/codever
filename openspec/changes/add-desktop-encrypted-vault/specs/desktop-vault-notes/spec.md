## Purpose

Lets users write, find and use sensitive notes on their own computer, with
nothing readable on disk and nothing sent over the network.

## ADDED Requirements

### Requirement: Explain what the vault is for

While the vault has no notes, the app SHALL say that it is meant for notes
that nobody else should read, that all other notes belong in the Codever web
app, and that passwords belong in a password manager. It SHALL NOT repeat this
once there are notes.

#### Scenario: Vault without notes
- **WHEN** the user opens a vault that has no notes
- **THEN** the app explains what belongs in it, links to codever.dev, and
  recommends a password manager for passwords

### Requirement: Manage encrypted notes

In an open vault the user SHALL be able to create, view, edit and delete
Markdown notes with a title, content, tags, a reference and copyable fields.
Title and content SHALL be required. The limits SHALL match online notes:
100,000 characters of content, 13 unique tags, and 10 copyable fields with
labels of up to 100 and values of up to 1,000 characters. Tags SHALL be
trimmed and saved in lowercase. The value of a copyable field SHALL be saved
exactly as entered. While a note is being saved, the editor SHALL take no
input.

#### Scenario: Note is saved
- **WHEN** the user saves a note with a title and content
- **THEN** the note is in the vault after the app is restarted

#### Scenario: Invalid note
- **WHEN** the user saves a note without a title or content, or above a limit
- **THEN** the note is not saved, the app names the problem, and the input is
  kept

#### Scenario: Value with spaces
- **WHEN** the user saves a copyable field whose value starts or ends with a
  space
- **THEN** copying the field returns the value with that space

#### Scenario: Note of the reserved type "notebook"
- **WHEN** the user views a note with the type "notebook"
- **THEN** its content is shown, and the app offers no editing

#### Scenario: Note is deleted
- **WHEN** the user deletes a note and confirms
- **THEN** the note no longer appears, and its title, tags and content are
  removed from the vault

### Requirement: Nothing readable on disk

The app MUST NOT write titles, tags, content, copyable fields, references,
file names, drafts, search terms or keys to disk in readable form. The only
exceptions are a recovery key file and a readable export that the user
explicitly saves.

#### Scenario: Files are inspected
- **WHEN** someone searches all files written by the app for text from a
  note, a draft or a search
- **THEN** the text is not found

### Requirement: Damaged notes do not block the vault

The app SHALL detect notes that were damaged or altered outside the app. It
SHALL report them, keep their files and MUST NOT show altered data as valid.
All other notes SHALL stay usable.

#### Scenario: One note is damaged
- **WHEN** the user opens a vault in which one note's data was altered
- **THEN** the app reports one unreadable note and opens all other notes

#### Scenario: App stops while saving
- **WHEN** the app or computer stops while a note is being saved
- **THEN** the note has either its previous or its new saved version

### Requirement: Search the whole vault

In an open vault, search SHALL cover title, tags, content, reference and
copyable fields. The user SHALL also be able to filter by tag.

#### Scenario: Match in content
- **WHEN** the user searches for a word that is only in a note's content
- **THEN** that note is in the results

#### Scenario: Text and tag combined
- **WHEN** the user searches for a word and selects a tag
- **THEN** only notes that match both are shown

### Requirement: Import Markdown files

The user SHALL be able to create a note from a `.md` or `.markdown` file. For
a notebook, the app SHALL say that notebooks are not supported. After an
import, the app SHALL state that the original file is unchanged and still
readable.

#### Scenario: Markdown file
- **WHEN** the user imports a Markdown file and saves the note
- **THEN** the note contains the file's text and can be edited

#### Scenario: Notebook file
- **WHEN** the user picks a notebook to import
- **THEN** the app says that notebooks are not supported and creates no note

#### Scenario: Unsupported file
- **WHEN** the file is invalid, too large or of another type
- **THEN** the app explains the problem and creates no note

### Requirement: Encrypted drafts

The app SHALL regularly keep unsaved changes to new and existing notes as
encrypted drafts. After a restart or lock it SHALL offer them once the vault
is open again. Saving or discarding a note's changes SHALL remove its draft.
If keeping a draft fails, the app SHALL say so and try again. It MUST NOT
remove or overwrite a draft that it cannot read.

#### Scenario: App stops unexpectedly
- **WHEN** the app stops at least 5 seconds after the last unsaved change
- **THEN** that change is offered when the vault is next open

#### Scenario: Changes cannot be saved while quitting
- **WHEN** the user quits and the latest changes cannot be saved
- **THEN** the app asks whether to go back or to quit without them

#### Scenario: Saving takes too long while quitting
- **WHEN** the user quits and it is not known after 1 second whether the latest
  changes are saved
- **THEN** the app says so and asks whether to go back or to quit

#### Scenario: Changes cannot be saved while locking
- **WHEN** the vault locks and the latest changes cannot be saved
- **THEN** the vault is locked, and the app says that the changes are lost, or
  that they may be lost if this is not known in time

#### Scenario: Draft is discarded
- **WHEN** the user discards a draft
- **THEN** it is removed and an existing note keeps its last saved version

### Requirement: Clear copied values

Text copied with a copy action of the app SHALL be removed from the clipboard
after 60 seconds, and when the vault locks or the app quits. The app MUST NOT
remove other text that was copied since.

#### Scenario: Clipboard still has the value
- **WHEN** 60 seconds pass after copying a field and the clipboard is
  unchanged
- **THEN** the clipboard is cleared

#### Scenario: Vault locks while a value is being copied
- **WHEN** the vault locks before a copied value has reached the clipboard
- **THEN** the clipboard is cleared once it has

#### Scenario: Something else was copied
- **WHEN** the user copies other text before the 60 seconds pass
- **THEN** that text stays in the clipboard

### Requirement: No network requests

The app MUST NOT make network requests, including for images, fonts or
embedded content in notes. Remote images SHALL appear as a link to their
address. Where a link has no place, such as a background or a drawing, the
address SHALL be removed. Web and email links SHALL open in the system's default app only
when the user clicks them or presses Enter on them. A note MUST NOT change how
the app around it looks.

#### Scenario: Note with a remote image
- **WHEN** the user views a note that refers to an image on the web
- **THEN** no request is made and the image's address is shown as a link

#### Scenario: Remote image in a background or drawing
- **WHEN** a note refers to an image on the web in a style, an SVG drawing or a
  similar place
- **THEN** the reference is removed and the rest of the note is shown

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

The editor SHALL state next to title and tags that they are encrypted on this
computer but would be readable online if the note were synced in the future,
and that sensitive data belongs in the content or copyable fields.

#### Scenario: User opens the editor
- **WHEN** the user creates or edits a note
- **THEN** this information is available next to the title and tags
