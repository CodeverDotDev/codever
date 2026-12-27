## Purpose

Lets users keep their encrypted vault in step across their computers through
their Codever account, without Codever being able to read it and without ever
losing a change silently.

## ADDED Requirements

### Requirement: Sync is optional

Sync SHALL be off until the user turns it on. Without it, the app SHALL need
no Codever account. Before the first upload, the app SHALL state that titles,
tags and dates become readable online, list the number of notes affected, and
ask the user to confirm.

#### Scenario: User turns sync on
- **WHEN** the user signs in, has a recovery key and confirms the information
- **THEN** all notes of the vault are uploaded

#### Scenario: User declines
- **WHEN** the user does not confirm
- **THEN** nothing is uploaded and sync stays off

#### Scenario: Account is not enabled for sync
- **WHEN** a user whose account may not upload tries to turn sync on
- **THEN** the app says that sync is not available for this account, uploads
  nothing and stays usable

### Requirement: Sign in through the system browser

The app SHALL sign in through the system's default browser and MUST NOT ask
for the Codever password itself. The login SHALL be kept encrypted, so that
it is usable only while the vault is open. Signing out SHALL remove it and
keep all local notes.

#### Scenario: Login expires
- **WHEN** the stored login is no longer valid
- **THEN** the app keeps working with local notes, shows that sync is paused
  and offers to sign in again

#### Scenario: Different account
- **WHEN** the user signs in with another account than the vault is
  connected to
- **THEN** the app refuses the connection and syncs nothing

### Requirement: Keep the vault in sync

While sync is on and the vault is open, the app SHALL sync when it opens,
after a change, at least every 5 minutes, and on request. It SHALL show
whether everything is synced, sync is running, paused or failed, and when it
last succeeded. Working offline SHALL stay fully possible.

#### Scenario: Change on another computer
- **WHEN** a note was changed on one computer and synced
- **THEN** the other computer shows the change after its next sync

#### Scenario: Computer was offline
- **WHEN** the user changed notes offline and the connection returns
- **THEN** the changes are uploaded without any action by the user

#### Scenario: Sync is interrupted
- **WHEN** the connection breaks during a sync
- **THEN** the next sync continues, and no note is lost or created twice

#### Scenario: Note cannot be uploaded
- **WHEN** a note is too large or a limit of the account is reached
- **THEN** the app marks the notes that are only on this computer, gives the
  reason, and syncs the others

#### Scenario: Vault is locked
- **WHEN** the vault locks
- **THEN** syncing stops until it is open again

### Requirement: Never lose a change in a conflict

If a note was changed on this computer and elsewhere since the last sync, the
app SHALL keep the online version as the note, and SHALL save this computer's
version as a separate note marked as a conflict copy. It SHALL tell the user.

#### Scenario: Changed on two computers
- **WHEN** a note was changed on two computers before either synced
- **THEN** after both have synced, both versions exist on both computers

#### Scenario: Changed here and deleted elsewhere
- **WHEN** a note with changes not yet synced was deleted elsewhere
- **THEN** the changed version is kept as a separate note

#### Scenario: Deleted here and changed elsewhere
- **WHEN** a note was deleted here while a newer version was synced elsewhere
- **THEN** the newer version is kept and shown again, and the app tells the
  user

### Requirement: Keep notes deleted elsewhere recoverable

When a note was deleted on another computer or on the web, the app SHALL
remove it from the notes and keep it encrypted under "Recently deleted" for
30 days. From there the user SHALL be able to restore it as a new note or
delete it for good. A note deleted on this computer SHALL be removed from it
immediately.

#### Scenario: Deleted on the web
- **WHEN** the user deletes an encrypted note on the web
- **THEN** after the next sync it is only in "Recently deleted" on each
  connected computer

#### Scenario: Note is restored
- **WHEN** the user restores a recently deleted note
- **THEN** it is in the vault and online again as a new note

### Requirement: Add another computer

A user with a synced vault SHALL be able to get it on another computer by
signing in and entering the recovery key. The app SHALL NOT accept the
passphrase of another computer for this. Afterwards the vault SHALL open like
any other vault, and a passphrase SHALL be needed only for a backup or the
app lock of that computer.

#### Scenario: New computer
- **WHEN** the user signs in on a computer with an empty vault and enters the
  valid recovery key
- **THEN** all synced notes are available there

#### Scenario: Wrong recovery key
- **WHEN** the recovery key is wrong
- **THEN** nothing is downloaded into the vault and the local vault is
  unchanged

#### Scenario: Computer already has notes
- **WHEN** the local vault already has notes that do not belong to the synced
  vault
- **THEN** the app offers to add them to the synced vault as new notes, and
  continues only if the user agrees

#### Scenario: Recovery key is lost
- **WHEN** the user no longer has the recovery key but a connected computer
- **THEN** the user can replace the recovery key there and use the new one

### Requirement: Keep the recovery key current everywhere

When the user replaces the recovery key, new computers SHALL accept only the
new one after the next sync. Connected computers SHALL stay connected and
accept only the new key after their next sync. While the replacement is not
yet synced, the app SHALL say so.

#### Scenario: Key is replaced
- **WHEN** the recovery key is replaced and synced
- **THEN** the old key can no longer set up a new computer

### Requirement: Do not trust the server with content

The app SHALL accept notes from the server only if they are authentic for
this vault and note. It MUST NOT replace a note with an older version than
the one last synced. It SHALL report such notes and keep the local version.

#### Scenario: Altered note
- **WHEN** the server delivers a note that was altered or belongs to another
  note
- **THEN** the local note is unchanged and the app reports the problem

#### Scenario: Older version
- **WHEN** the server delivers an older version than the last synced one
- **THEN** the local note is unchanged and the app reports the problem

#### Scenario: Title was altered online
- **WHEN** the readable title on the server differs from the encrypted one
- **THEN** the app shows the title from the encrypted data

### Requirement: Turn sync off

The user SHALL be able to turn sync off on one computer, which keeps all
online and local notes. The user SHALL also be able to delete the online copy
after confirming. This SHALL remove all encrypted notes and vault data from
the server, stop sync on all computers, and keep the notes on every computer.

#### Scenario: Online copy is deleted
- **WHEN** the user confirms deleting the online copy
- **THEN** the encrypted notes are gone from the web app, and each connected
  computer keeps its notes and shows that sync is off

### Requirement: Restore a backup of a synced vault

After a backup of a synced vault is restored, the next sync SHALL bring
unchanged notes to their current online version and SHALL NOT bring back
notes that were deleted since. The app SHALL say this before restoring.

#### Scenario: Old backup
- **WHEN** the user restores a month-old backup and syncs
- **THEN** notes changed online since show their online version, without
  conflict copies

### Requirement: Open a note through a link

The app SHALL open a note through a link, from the web app or any other
place. The link SHALL only be able to show a note, and SHALL respect the app
lock.

#### Scenario: Note exists
- **WHEN** the user follows such a link on a computer that has the note
- **THEN** the app shows the note, after unlocking if the vault is locked

#### Scenario: Unknown note
- **WHEN** the link is malformed or the note is not on this computer
- **THEN** the app says so and does nothing else

#### Scenario: Link inside an encrypted note
- **WHEN** the user clicks such a link in a note in the app
- **THEN** the app shows the linked note

### Requirement: Copy a link to a note

The user SHALL be able to copy a link to a note, with sync on or off. The
link SHALL contain only the note's random ID, and MUST NOT contain its title,
tags or content.

#### Scenario: Link is copied
- **WHEN** the user copies the link of a note and opens it on a computer that
  has the note
- **THEN** the app shows that note
