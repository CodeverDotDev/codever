## Purpose

Lets a user keep an encrypted vault on their own computer that opens without
extra steps, add a passphrase lock if they want one, and regain access
without Codever being able to.

## ADDED Requirements

### Requirement: Create a vault without an account or passphrase

On first start the app SHALL create an encrypted vault whose key is protected
by the system's key store. It MUST NOT require a passphrase, a Codever
account or an internet connection. It SHALL state that the notes exist only
on this computer until the user makes a backup.

#### Scenario: Vault is created offline
- **WHEN** a user without an internet connection starts the app for the first
  time
- **THEN** an empty encrypted vault is created and open, without the user
  choosing a passphrase

#### Scenario: System key store is unavailable
- **WHEN** the system's key store cannot be used at first start
- **THEN** the app explains the problem and creates no vault

### Requirement: Open the vault without a passphrase by default

While the app lock is off, the vault SHALL open when the app starts, using
the system's key store. If the key cannot be read, the app SHALL leave the
vault unchanged, and offer the passphrase or recovery key if they are set up.

#### Scenario: App is started again
- **WHEN** the app lock is off and the user starts the app
- **THEN** the vault opens with its notes and asks for no passphrase

#### Scenario: Key is missing but a passphrase exists
- **WHEN** the key cannot be read and the user enters the passphrase or
  recovery key
- **THEN** the vault opens and its key is saved in the system's key store
  again, unless the app lock is on

#### Scenario: Settings of this computer are lost
- **WHEN** the file with the app lock setting is missing or damaged and a
  passphrase exists
- **THEN** the app lock counts as on, the app says why, and the user can turn it
  off after unlocking

#### Scenario: Key is missing and no passphrase exists
- **WHEN** the key cannot be read and no passphrase was set up
- **THEN** the app explains that the vault cannot be opened, changes nothing,
  and offers to try again or restore a backup

### Requirement: Set up a passphrase and recovery key when needed

The app SHALL ask for a passphrase the first time the user creates an
encrypted backup or turns on the app lock. The passphrase SHALL have at least
12 characters and be entered twice. The app SHALL then show a randomly
generated recovery key that the user can copy or save, and finish only after
the user re-enters a requested part of it. It SHALL state that Codever cannot
reset either of them, and MUST NOT store them in readable form.

#### Scenario: Setup is completed
- **WHEN** the user enters a valid passphrase twice and the requested part of
  the recovery key
- **THEN** both are active, the recovery key is no longer shown, and the
  backup or app lock continues

#### Scenario: Input is not valid
- **WHEN** the passphrase is too short, its entries differ, or the part of
  the recovery key is wrong
- **THEN** the app explains the problem and setup does not finish

#### Scenario: Setup is cancelled
- **WHEN** the user cancels before finishing
- **THEN** no passphrase or recovery key is active, no backup is made and the
  app lock stays off

### Requirement: Optional app lock

The user SHALL be able to turn on an app lock, which is off by default. While
it is on, the vault SHALL open only with the passphrase or recovery key, and
the system's key store alone MUST NOT be enough. While the vault is locked,
the app MUST NOT show titles, tags, content or the number of notes. Turning
the lock on or off SHALL require the passphrase, except right after the user
has set it up. Turning it on SHALL also require an answer in a dialog that the
page cannot answer.

#### Scenario: App lock is on
- **WHEN** the app lock is on and the user starts the app
- **THEN** no note data is shown until the user enters the passphrase or
  recovery key

#### Scenario: Wrong passphrase
- **WHEN** the user enters a wrong passphrase
- **THEN** the vault stays locked, its data is unchanged, and the app says
  that the passphrase is wrong

#### Scenario: Existing passphrase is forgotten
- **WHEN** the user turns the lock on and enters a wrong passphrase
- **THEN** the lock stays off, and the app says how to choose a new passphrase

#### Scenario: Code in the page turns on the lock
- **WHEN** the lock is about to be turned on and the user cancels the dialog
- **THEN** the lock stays off, and the vault still opens with the system's key
  store

#### Scenario: A restore has kept a vault of another origin
- **WHEN** the user turns the lock on, and a restore has kept a vault with a
  different key
- **THEN** that vault stays as it is, and the dialog says that it still opens
  without a passphrase

#### Scenario: A restore has kept an older vault
- **WHEN** the user turns the lock on, and a restore has kept an older state of
  the same vault
- **THEN** the copy of the key in that older vault is deleted as well, and it
  opens with the passphrase it had then

#### Scenario: App lock is turned off
- **WHEN** the user turns the lock off and enters the passphrase
- **THEN** the vault opens without a passphrase from the next start on

### Requirement: Show a passphrase while entering it

Every passphrase field SHALL hide its text at first and have a button that
shows or hides it. The app SHALL hide the text again when the user submits
the form or switches to another window.

#### Scenario: Passphrase is checked for typing errors
- **WHEN** the user chooses to show an entered passphrase
- **THEN** it is readable in that field only, and nothing is submitted

#### Scenario: User switches to another window
- **WHEN** a passphrase is shown and the app window loses the focus
- **THEN** the passphrase is hidden again

### Requirement: Lock automatically

While the app lock is on, the vault SHALL lock after a period without input
in the app, when the computer sleeps, when its screen locks, when the app
quits, and when the user chooses to lock it. This includes the screen for a new
passphrase after the recovery key was entered. The period SHALL be 5 minutes by
default, and the user SHALL be able to choose 1, 5, 15 or 60 minutes. Locking
SHALL NOT wait for a backup or export that is being written. Notes SHALL
disappear from the screen about 1 second after locking starts, even if the page
hangs or another task has not finished.

#### Scenario: Inactivity
- **WHEN** the app lock is on and the chosen period passes without input
- **THEN** the vault locks and no note data stays visible

#### Scenario: Computer sleeps
- **WHEN** the app lock is on and the computer sleeps or its screen locks
- **THEN** the vault is locked when the user returns

#### Scenario: Page hangs
- **WHEN** the vault locks while the page does not respond
- **THEN** the page is replaced by the unlock screen

#### Scenario: Another task is waiting
- **WHEN** the vault locks while a task waits, for example for an answer to a
  question of the Keychain
- **THEN** no note stays visible, and the key is wiped when the task ends

#### Scenario: Backup is being written
- **WHEN** the vault locks while a backup is being written
- **THEN** it locks at once, and the backup is still finished

#### Scenario: Export is being written
- **WHEN** the vault locks while an export is being written
- **THEN** it locks at once, the export stops, its files are deleted, and the
  app says so

#### Scenario: App lock is off
- **WHEN** the app lock is off and the period passes or the computer sleeps
- **THEN** the vault stays open

#### Scenario: Unsaved changes when locking
- **WHEN** the vault locks while a note has unsaved changes
- **THEN** the changes are kept as an encrypted draft and offered after the
  next unlock

### Requirement: Regain access with the recovery key

After opening a vault with the recovery key, the user SHALL have to set a new
passphrase. The old passphrase SHALL stop opening the vault, and all notes
SHALL be kept.

#### Scenario: Forgotten passphrase
- **WHEN** the user enters a valid recovery key and sets a new passphrase
- **THEN** the vault opens with all notes, and only the new passphrase and
  the recovery key are accepted from then on

#### Scenario: Invalid recovery key
- **WHEN** the user enters an invalid recovery key
- **THEN** the vault does not open and no passphrase can be set

### Requirement: Change the passphrase and recovery key

In an open vault with a passphrase, the user SHALL be able to change the
passphrase or replace the recovery key. While the app lock is on, this SHALL
require the current passphrase. The app SHALL state that earlier backups
still open with the credentials that were valid when they were made.

#### Scenario: Passphrase is changed
- **WHEN** the user sets a valid new passphrase
- **THEN** the old passphrase is no longer accepted and the recovery key
  stays valid

#### Scenario: Recovery key is replaced
- **WHEN** the user replaces the recovery key and confirms the new one
- **THEN** the old recovery key no longer opens the vault

#### Scenario: Forgotten passphrase while the app lock is off
- **WHEN** the app lock is off and the user sets a new passphrase
- **THEN** the current passphrase is not required

#### Scenario: Current passphrase is wrong
- **WHEN** the app lock is on and the user enters a wrong current passphrase
- **THEN** neither the passphrase nor the recovery key changes
