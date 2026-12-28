## Purpose

Stores encrypted notes for their owner and makes them findable in Codever by
title and tags, while their content stays unreadable outside the desktop app.

## ADDED Requirements

### Requirement: Encrypted vault API is restricted to its owner

All routes below `/api/personal/users/:userId/encrypted-vault` SHALL require
a valid login and a matching user. A missing or invalid login SHALL give HTTP
401, a different user `UseridValidationError` with HTTP 401, and unknown
vaults or notes `NotFoundError` with HTTP 404. Writes SHALL require the
accepted current Terms, as other personal writes do.

#### Scenario: Different user
- **WHEN** a user requests the vault of another user
- **THEN** the response is HTTP 401 and contains no vault data

#### Scenario: Terms not accepted
- **WHEN** the user has not accepted the current Terms and uploads a note
- **THEN** the response is HTTP 403 with `TERMS_NOT_ACCEPTED` and nothing is
  saved

### Requirement: Store one vault per account

`PUT /encrypted-vault` SHALL create the vault with its ID, format version and
the vault key encrypted with the recovery key, or replace that encrypted key.
`GET` SHALL return them. A vault with another ID SHALL be refused with HTTP
409, and so SHALL a replacement that is not based on the current version. An
unsupported format version or malformed data SHALL give `ValidationError`
with HTTP 400. The API SHALL NOT accept a key protected by a passphrase.

#### Scenario: Second vault
- **WHEN** a vault exists and another vault ID is sent
- **THEN** the response is HTTP 409 and the vault is unchanged

### Requirement: Upload and download encrypted notes

The API SHALL offer, below `/encrypted-vault/notes`:

- `GET /`: ID, revision and deleted state of every note, without content
- `GET /:vaultNoteId`: the encrypted note
- `PUT /:vaultNoteId`: create or update from the encrypted note, its readable
  title, tags and dates, its revision and the revision it is based on
- `DELETE /:vaultNoteId`: delete, with the revision it is based on

Writes based on another than the current revision SHALL give HTTP 409 and
change nothing. Repeating a successful write SHALL succeed without another
change. Creating a note with the ID of a deleted note SHALL give HTTP 409.
Title and tags SHALL follow the rules of normal notes, and violations SHALL
give `ValidationError` with HTTP 400.

#### Scenario: Two computers upload
- **WHEN** two computers upload different versions based on the same revision
- **THEN** the first gets HTTP 200, the second HTTP 409, and the first
  version is stored

#### Scenario: Response was lost
- **WHEN** the same upload is sent again
- **THEN** the response is HTTP 200 and the note exists once

### Requirement: Limit uploads

Uploads SHALL be possible only for users enabled by the `encryptedSync`
toggle; others SHALL get HTTP 403. An upload above 5,000 notes or 250 MB per
user, or of a note above 8 MB, SHALL give HTTP 413 and change nothing. The
two limits per user SHALL be configurable. Users who are not enabled or are
at a limit SHALL still be able to download and delete.

#### Scenario: User loses access
- **WHEN** a user with synced notes is removed from the toggle
- **THEN** uploads give HTTP 403, and all notes can still be downloaded and
  deleted

#### Scenario: Toggle is missing
- **WHEN** the toggle is missing or malformed
- **THEN** nobody can upload

### Requirement: Delete the online copy

`DELETE /encrypted-vault` SHALL delete the vault data, all encrypted notes of
the user, their references and deletion records, and return HTTP 204. Normal
notes SHALL be unchanged.

#### Scenario: Online copy is deleted
- **WHEN** the owner deletes the vault
- **THEN** no encrypted note or vault data of the user is left in the
  database, and `GET /encrypted-vault` returns HTTP 404

### Requirement: Existing note responses mark encrypted notes

Where existing responses contain a user's own notes, an encrypted note SHALL
have its title, tags, dates, `encrypted: true` and `vaultNoteId`. It MUST NOT
have content, copyable fields, a reference or the encrypted data. Encrypted
notes SHALL never be public.

#### Scenario: Note list
- **WHEN** the owner loads the latest notes
- **THEN** encrypted notes are listed with title and tags and are marked

#### Scenario: Notes export on the web
- **WHEN** the owner exports the notes on the web
- **THEN** encrypted notes appear with title, tags and the mark, and the
  dialog says that their content can be exported in the desktop app

### Requirement: Find encrypted notes by title and tags

Personal search SHALL find encrypted notes by title and tags, together with
other entries and with the same ranking rules.

#### Scenario: Match in the title
- **WHEN** the owner searches for a word in the title of an encrypted note
- **THEN** the note is in the results as a locked entry

#### Scenario: Match only in the content
- **WHEN** the word is only in the encrypted content
- **THEN** the note is not in the results

### Requirement: Refuse changes outside the encrypted vault API

Existing note routes SHALL refuse to change an encrypted note, including its
visibility and the order of copyable fields, with HTTP 409 and the code
`ENCRYPTED_NOTE`. Creating or updating a normal note with fields reserved for
encrypted notes SHALL give `ValidationError` with HTTP 400. AI refinement
SHALL NOT be offered for encrypted notes.

#### Scenario: Old web app saves the note
- **WHEN** a client sends the existing note update for an encrypted note
- **THEN** the response is HTTP 409 with `ENCRYPTED_NOTE` and the note is
  unchanged

### Requirement: Keep encrypted notes out of the assistant

The "Ask Codever" assistant SHALL NOT use encrypted notes. Their titles and
tags MUST NOT be sent to the AI provider.

#### Scenario: Question matches an encrypted note
- **WHEN** a question matches the title of an encrypted note
- **THEN** the note is neither sent to the AI provider nor listed as a source

### Requirement: Locked notes in the web app

The web app SHALL show encrypted notes with a lock, title, tags and dates, in
lists and on the details page. It SHALL say that the content can be read only
in the desktop app, and offer to open the note there and to get the app. On a
device for which there is no desktop app, such as a phone, it SHALL instead
say on which computers the note can be opened. It SHALL offer pinning,
favorites, collections and deleting. It SHALL NOT offer editing, cloning,
sharing, publishing, or copying or downloading content, by button, shortcut
or URL.

#### Scenario: Details page
- **WHEN** the owner opens an encrypted note
- **THEN** the page shows the locked note with "Open in desktop app", and a
  link next to it to get the app

#### Scenario: Phone
- **WHEN** the owner opens an encrypted note on a phone
- **THEN** the page shows the locked note, says that it can be opened only on
  a computer with the desktop app, and does not offer to open it

#### Scenario: Edit URL or shortcut
- **WHEN** the owner uses the edit shortcut or opens the edit or clone URL of
  an encrypted note
- **THEN** no editor opens and the locked note is shown

### Requirement: Explain where sensitive notes belong

Once the desktop app is public, its download page SHALL say that it is meant
only for sensitive notes and that all others belong in the web app. The
editor for normal notes SHALL have a short hint that sensitive notes belong
in the desktop app, with a link to that page.

#### Scenario: Download page
- **WHEN** a user opens the download page
- **THEN** it says which notes belong in the desktop app before it offers the
  download

#### Scenario: Normal note
- **WHEN** a user creates or edits a normal note
- **THEN** the editor shows the hint, and saving works as before

### Requirement: Links to encrypted notes in normal notes

A link to an encrypted note that was copied in the desktop app SHALL stay
usable in the content of a normal note and open the note in the app. Other
links with the app's scheme SHALL be removed like any unknown scheme.

#### Scenario: Link in a normal note
- **WHEN** the owner clicks a copied link in the content of a normal note
- **THEN** the desktop app opens the encrypted note

#### Scenario: Other link with the scheme
- **WHEN** a note contains a link with the app's scheme but another form
- **THEN** it is shown as text that cannot be clicked

### Requirement: Delete an encrypted note on the web

The owner SHALL be able to delete an encrypted note on the web after a
confirmation that says it will be removed from all connected computers. The
API SHALL keep only its ID, revision and time of deletion, so that computers
can apply the deletion.

#### Scenario: Note is deleted
- **WHEN** the owner confirms the deletion
- **THEN** the note, its encrypted data and references to it are deleted, and
  the note list for sync reports it as deleted
