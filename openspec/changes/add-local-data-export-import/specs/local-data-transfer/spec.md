## Purpose

Lets people who run Codever locally move their development data between
MongoDB versions, Docker volumes and computers with one export and one import.

## ADDED Requirements

### Requirement: Export the local data

The export command SHALL write the complete local Codever database, including
its indexes, to one new compressed file in a folder that Git ignores. It MUST
NOT change the database or overwrite an existing file.

#### Scenario: Successful export

- **WHEN** the local database is running and the user runs the export command
- **THEN** a new file with the date and time in its name is created
- **AND** the command prints its path and the command that imports it

#### Scenario: Database is not running

- **WHEN** the user runs the export command and the local database isn't
  running
- **THEN** the command fails with a non-zero exit code and says how to start it
- **AND** no file is left behind

#### Scenario: Export fails midway

- **WHEN** the export stops with an error
- **THEN** the command fails with a non-zero exit code and shows the error
- **AND** the incomplete file is removed

### Requirement: Import replaces the local data

The import command SHALL replace the complete local Codever database with the
content of an export file. Data that isn't in the file MUST NOT remain.

#### Scenario: Successful import

- **WHEN** the user imports an export file and confirms
- **THEN** the local database has the same documents and indexes as the
  database had at the time of the export
- **AND** the app can log in to the database without further setup

#### Scenario: Import into a newer MongoDB version

- **WHEN** a file exported from a supported older MongoDB version is imported
  into the version of the dev stack
- **THEN** document counts, indexes and text search results are the same as
  before the export

#### Scenario: File is missing or damaged

- **WHEN** the given file doesn't exist, is damaged or isn't a Codever export
- **THEN** the command fails with a non-zero exit code and names the problem
- **AND** the local database is unchanged

### Requirement: Protection against accidental data loss

Before an import changes anything, the command SHALL ask for confirmation and
export the current data.

#### Scenario: User doesn't confirm

- **WHEN** the user answers the question with anything but yes
- **THEN** the local database is unchanged

#### Scenario: Confirmation without a terminal

- **WHEN** the import runs without an interactive terminal and without the
  option that confirms it
- **THEN** the command fails and the local database is unchanged

#### Scenario: Safety export fails

- **WHEN** the current data can't be exported
- **THEN** the import stops and the local database is unchanged

#### Scenario: Import fails midway

- **WHEN** the import stops after the current data was removed
- **THEN** the command fails with a non-zero exit code
- **AND** prints the command that brings the previous data back

### Requirement: Local databases only

Both commands SHALL work only on the database of the local development stack.
They MUST NOT accept another server, database or password.

#### Scenario: Not the development database

- **WHEN** the running database doesn't accept the development login
- **THEN** the command fails and changes nothing

### Requirement: Same commands on all systems

Both commands SHALL work on macOS, Linux and Windows without locally installed
MongoDB tools.

#### Scenario: Windows PowerShell

- **WHEN** the user exports and imports in Windows PowerShell
- **THEN** the file isn't changed by the shell and the import succeeds

### Requirement: Old data survives a new major version

A new MongoDB major version in the dev stack SHALL start without errors on a
computer with data from an older version, and MUST NOT change or delete that
data.

#### Scenario: Update after an export

- **WHEN** the user exports, pulls the new version, starts the dev stack and
  imports the file
- **THEN** their data is available in the new version

#### Scenario: Export was forgotten

- **WHEN** the user starts the new version without an export
- **THEN** the dev stack starts with the initial data
- **AND** the documented steps recover the data from the old volume
