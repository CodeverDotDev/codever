## MODIFIED Requirements

### Requirement: Set up a passphrase and recovery key when needed

The app SHALL ask for a passphrase the first time the user creates an
encrypted backup or turns on the app lock, and for the recovery key setup the
first time the user does either of these or turns on sync. The passphrase
SHALL have at least 12 characters, be entered twice, and apply to this
computer only.

If the vault has no recovery key yet, the app SHALL show a randomly generated
one that the user can copy or save, and finish only after the user re-enters
a requested part of it. A vault that already has a recovery key, for example
on another connected computer, SHALL keep it. The app SHALL state that
Codever cannot reset either of them, and MUST NOT store them in readable form.

#### Scenario: Setup is completed
- **WHEN** the user enters a valid passphrase twice and the requested part of
  the recovery key
- **THEN** both are active, the recovery key is no longer shown, and the
  backup or app lock continues

#### Scenario: Sync is turned on without a recovery key
- **WHEN** the user turns on sync and the vault has no recovery key
- **THEN** the app sets up the recovery key without asking for a passphrase

#### Scenario: Recovery key already exists
- **WHEN** the user sets up a passphrase and the vault has a recovery key
- **THEN** only the passphrase is asked for, and the recovery key stays valid

#### Scenario: Input is not valid
- **WHEN** the passphrase is too short, its entries differ, or the part of
  the recovery key is wrong
- **THEN** the app explains the problem and setup does not finish

#### Scenario: Setup is cancelled
- **WHEN** the user cancels before finishing
- **THEN** nothing that was being set up is active, no backup is made, and
  the app lock and sync stay off
