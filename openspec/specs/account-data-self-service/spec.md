# account-data-self-service Specification

## Purpose

Let signed-in users take their data out of Codever, bring bookmarks in,
see which Terms of Service they accepted, and request deletion of their
account, all from one place on the dashboard.

## Requirements

### Requirement: Export and import from the dashboard

The "Your data & account" group on `/dashboard` SHALL offer "Export
bookmarks", "Export notes" and "Import bookmarks". Each SHALL open its
dialog on the dashboard without leaving the page. "Export bookmarks" and
"Import bookmarks" SHALL offer the same choices and produce the same
results as the export and import on the bookmarks section page. The
Codever JSON export of bookmarks, from either place, SHALL be named
`codever_bookmarks_<ISO time>.json` and the browser HTML export
`codever_bookmarks_<ISO time>.html`. After an import that created
bookmarks, the user's history and latest bookmarks SHALL include them,
as after an import on the bookmarks section page.

#### Scenario: Export bookmarks from the dashboard
- **WHEN** a signed-in user clicks "Export bookmarks" on `/dashboard`
- **THEN** the bookmark export dialog opens with the Codever JSON and
  browser HTML formats
- **AND** the dashboard stays open behind it

#### Scenario: Import bookmarks from the dashboard
- **WHEN** a signed-in user imports a Codever JSON file with
  "Import bookmarks" on `/dashboard`
- **THEN** the new bookmarks are created
- **AND** they appear in the user's history and latest bookmarks

#### Scenario: Close without importing
- **WHEN** the user closes the import dialog without importing
- **THEN** nothing is created and the history is unchanged

### Requirement: The notes export dialog opens at once

"Export notes", on `/dashboard` and on `/dashboard/notes`, SHALL open the
notes export dialog immediately, before the notes are loaded. While the
notes load, the dialog SHALL show that the export is being prepared, and
"Download" and "View in browser" SHALL be unavailable. When loading
succeeds, both SHALL become available and produce the same JSON content as
before this change, in a file named `codever_notes_<ISO time>.json`. When
loading fails, the dialog SHALL show an error message and stay open. The
notice that Jupyter notebook notes are exported without their raw
`.ipynb` content SHALL remain.

#### Scenario: Notes load
- **WHEN** a signed-in user clicks "Export notes"
- **THEN** the dialog opens at once and shows that the export is being
  prepared
- **AND** once the notes are loaded, "Download" saves the JSON file of all
  the user's notes

#### Scenario: Loading fails
- **WHEN** loading the notes fails
- **THEN** the dialog shows an error message
- **AND** "Download" and "View in browser" stay unavailable

### Requirement: Export before accepting the Terms of Service

The dialog that asks a signed-in user to accept the current Terms of
Service SHALL offer "Export bookmarks" and "Export notes", with a short
text saying the user can export their data before accepting. Each SHALL
open the same export dialog as on the dashboard, on top of the acceptance
dialog, and SHALL work although the user has not accepted the current
version. Closing an export dialog SHALL return to the acceptance dialog,
which SHALL stay open and blocking until the user accepts or declines. The
acceptance dialog SHALL NOT offer importing.

#### Scenario: Export before accepting
- **WHEN** a user who has not accepted the current version clicks "Export
  notes" in the acceptance dialog
- **THEN** the notes export dialog opens and the user can download the
  JSON file of all their notes

#### Scenario: Back to the acceptance dialog
- **WHEN** the user closes the export dialog
- **THEN** the acceptance dialog is still open
- **AND** it cannot be closed except by accepting or declining

#### Scenario: Export, then decline
- **WHEN** the user exports their bookmarks and then clicks "Decline and
  sign out"
- **THEN** the user is signed out with the exported file saved

#### Scenario: No import before acceptance
- **WHEN** the acceptance dialog is open
- **THEN** it offers no way to import bookmarks

### Requirement: Terms of Service status on the dashboard

The "Your data & account" group SHALL show the version of the Terms of
Service the user accepted and the date of acceptance, and SHALL link to
the Terms of Service and the Privacy Policy pages.

#### Scenario: User accepted the current Terms
- **WHEN** a user who accepted version `2.0` on 21 December 2026 opens
  `/dashboard`
- **THEN** the group shows that Terms of Service version 2.0 was accepted
  on 21 December 2026
- **AND** it links to the Terms of Service and the Privacy Policy

#### Scenario: Status cannot be loaded
- **WHEN** the acceptance status cannot be loaded
- **THEN** the links to the Terms of Service and the Privacy Policy are
  still shown
- **AND** no acceptance date is shown

### Requirement: Request account deletion

The "Your data & account" group SHALL offer "Delete my account…". It SHALL
open a confirmation dialog that states:

- that the request is sent by email to the contact address from the
  Privacy Policy and must come from the account's email address, with
  the address shown as text and a way to copy it;
- that the account, profile, bookmarks, notes, collections and share links
  will be deleted and the user will no longer be able to sign in;
- what is kept: Terms acceptance records (life of the account plus 3
  years), backups (up to 30 days), the user's emails with Codever,
  including the request (2 years after it is handled), access logs and
  login records (up to 30 days), and public content already published in
  the public bookmarks dataset or copied by others;
- that the request is answered within 30 days;
- that exporting bookmarks and notes first is recommended, with a way to
  do so.

"Send request" SHALL open the user's email program with a new message to
the contact address, with a subject naming account deletion and a body
that includes the user's Codever username. "Cancel" SHALL close the dialog.
Neither SHALL delete or change any data in Codever.

#### Scenario: Send a deletion request
- **WHEN** a signed-in user clicks "Delete my account…" and then "Send
  request"
- **THEN** a new email to the contact address opens, with a subject about
  account deletion and the user's username in the body
- **AND** no data is deleted in Codever

#### Scenario: No email program
- **WHEN** the user has no email program set up
- **THEN** the dialog still shows the contact address and lets the user
  copy it

#### Scenario: Cancel
- **WHEN** the user clicks "Cancel" in the confirmation dialog
- **THEN** the dialog closes and nothing else happens
