## Purpose

Protects users against losing their vault with a broken or lost computer, and
lets them take their notes out of the app in a readable form at any time.

## ADDED Requirements

### Requirement: Create an encrypted backup

In an open vault the user SHALL be able to save the whole vault to one
encrypted file. If no passphrase exists, the user SHALL set one up first. The
file MUST be usable without the computer it was made on. It SHALL open with the
passphrase or recovery key that was valid when it was made, and MUST NOT reveal
titles, tags or content. A backup without all notes MUST NOT replace an
existing file, and SHALL NOT count as the last backup.

#### Scenario: Backup is saved
- **WHEN** the user creates a backup at a chosen location
- **THEN** one file with all readable notes is saved there and the app shows
  the backup date

#### Scenario: Some notes cannot be read
- **WHEN** a note is damaged and the user saves a backup over an earlier one
- **THEN** the earlier file is unchanged, and the app asks for a new name
- **WHEN** the user saves it under a new name
- **THEN** the app says how many notes are missing, also when it is restored
- **WHEN** a backup with missing notes was restored
- **THEN** the restored vault counts as having no backup yet

#### Scenario: First backup without a passphrase
- **WHEN** the user creates a backup and has no passphrase yet
- **THEN** the app sets up the passphrase and recovery key before it saves
  the backup

#### Scenario: Backup cannot be written
- **WHEN** the location is full or not writable
- **THEN** the app reports the failure, leaves no partial backup under the
  chosen name, and does not update the backup date

### Requirement: Remind the user to back up

While the vault has notes, the app SHALL show a reminder that can be
dismissed for 7 days if there is no backup, or if notes changed and the last
backup is older than 30 days.

#### Scenario: No backup yet
- **WHEN** the user opens a vault that has notes but no backup
- **THEN** the app shows the reminder with an action to create a backup

### Requirement: Restore a backup

The user SHALL be able to restore a backup on a computer with or without a
vault. The backup SHALL be opened and checked completely before anything is
replaced. If a vault exists, the user SHALL confirm the replacement, and the
app SHALL keep the previous vault files until the user removes them. The
computer's app lock setting SHALL stay as it is, which is off without an
existing vault. If the setting cannot be read, the lock SHALL be on.

#### Scenario: Restore on a new computer
- **WHEN** the user selects a valid backup and enters its passphrase or
  recovery key
- **THEN** all notes from the backup are available, and the vault opens
  without a passphrase from the next start on

#### Scenario: Restore over an existing vault
- **WHEN** the user restores a valid backup and confirms the replacement
- **THEN** the vault contains the backup's notes and the previous vault files
  are kept

#### Scenario: Disk fails while replacing the vault
- **WHEN** the restored vault cannot take the place of the existing one
- **THEN** the existing vault is used again, or the vault is closed, and no
  note is saved with the key of a vault that is not in place

#### Scenario: Backup is damaged or cannot be opened
- **WHEN** the file is damaged, one of its notes has a form or type that the app
  does not know, or the passphrase or recovery key is wrong
- **THEN** the app reports it and the existing vault is unchanged

#### Scenario: Note in the backup is above a limit
- **WHEN** a note in the backup is longer than the editor allows
- **THEN** it is restored and can be read, and has to be shortened before it is
  saved again

### Requirement: Export readable notes

The user SHALL be able to export all notes as readable files after confirming a
warning that the export is not encrypted. While the app lock is on, the export
SHALL also require the passphrase. It SHALL contain a `.md` file per note and
one JSON file with all note fields.

#### Scenario: Export is confirmed
- **WHEN** the user confirms the warning, enters the passphrase if required,
  and chooses a folder
- **THEN** a new folder there contains every readable note, including its
  tags and copyable fields

#### Scenario: App quits during an export
- **WHEN** the user quits, and deleting the files of the stopped export takes
  longer than 2 seconds
- **THEN** the app asks whether to wait or to quit and perhaps leave readable
  files behind

#### Scenario: Passphrase is wrong
- **WHEN** the app lock is on and the user enters a wrong passphrase
- **THEN** nothing is exported
