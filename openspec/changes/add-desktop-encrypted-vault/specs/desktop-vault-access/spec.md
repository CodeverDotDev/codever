## Purpose

Lets a user create a vault on their own computer that only they can open,
keeps it locked when they are away, and lets them regain access without
Codever being able to.

## ADDED Requirements

### Requirement: Create a vault without an account

On first start the app SHALL let the user create a vault by choosing a
passphrase of at least 12 characters and entering it twice. It MUST NOT
require a Codever account or an internet connection. It SHALL state that
Codever cannot reset the passphrase.

#### Scenario: Vault is created offline
- **WHEN** a user without an internet connection enters the same valid
  passphrase twice and completes setup
- **THEN** an empty vault is created and unlocked

#### Scenario: Passphrase is too short or does not match
- **WHEN** the passphrase has fewer than 12 characters or the two entries
  differ
- **THEN** the app explains the problem and creates no vault

### Requirement: Recovery key at setup

Setup SHALL show a randomly generated recovery key that the user can copy or
save to a file. Setup SHALL finish only after the user re-enters a requested
part of the key. The app MUST NOT store the key in readable form.

#### Scenario: User confirms the recovery key
- **WHEN** the user enters the requested part of the key correctly
- **THEN** setup finishes and the key is no longer shown

#### Scenario: User enters the wrong part
- **WHEN** the entered part does not match
- **THEN** setup does not finish and the user can view the key again

### Requirement: Unlock with the passphrase

A locked vault SHALL open only with the current passphrase or recovery key.
While it is locked, the app MUST NOT show titles, tags, content or the
number of notes.

#### Scenario: Correct passphrase
- **WHEN** the user enters the current passphrase
- **THEN** the vault opens and shows its notes

#### Scenario: Wrong passphrase
- **WHEN** the user enters a wrong passphrase
- **THEN** the vault stays locked, its data is unchanged, and the app says
  that the passphrase is wrong

### Requirement: Regain access with the recovery key

The user SHALL be able to open the vault with the recovery key, and SHALL
then have to set a new passphrase. The old passphrase SHALL stop opening the
vault, and all notes SHALL be kept.

#### Scenario: Forgotten passphrase
- **WHEN** the user enters a valid recovery key and sets a new passphrase
- **THEN** the vault opens with all notes, and later unlocks accept only the
  new passphrase or the recovery key

#### Scenario: Invalid recovery key
- **WHEN** the user enters an invalid recovery key
- **THEN** the vault stays locked and no passphrase can be set

### Requirement: Change the passphrase and recovery key

In an unlocked vault, the user SHALL be able to change the passphrase or
replace the recovery key after entering the current passphrase. The app
SHALL state that earlier backups still open with the credentials that were
valid when they were made.

#### Scenario: Passphrase is changed
- **WHEN** the user enters the current passphrase and a valid new one
- **THEN** only the new passphrase opens the vault from then on, and the
  recovery key stays valid

#### Scenario: Recovery key is replaced
- **WHEN** the user replaces the recovery key and confirms the new one
- **THEN** the old recovery key no longer opens the vault

#### Scenario: Current passphrase is wrong
- **WHEN** the user enters a wrong current passphrase
- **THEN** neither the passphrase nor the recovery key changes

### Requirement: Lock automatically

The vault SHALL lock after a period without input in the app, when the
computer sleeps, when its screen locks, when the app quits, and when the
user chooses to lock it. The period SHALL be 5 minutes by default, and the
user SHALL be able to choose 1, 5, 15 or 60 minutes.

#### Scenario: Inactivity
- **WHEN** the chosen period passes without input in the app
- **THEN** the vault locks and no note data stays visible

#### Scenario: Computer sleeps
- **WHEN** the computer sleeps or its screen locks while the vault is open
- **THEN** the vault is locked when the user returns

#### Scenario: Unsaved changes when locking
- **WHEN** the vault locks while a note has unsaved changes
- **THEN** the changes are kept as an encrypted draft and offered after the
  next unlock
