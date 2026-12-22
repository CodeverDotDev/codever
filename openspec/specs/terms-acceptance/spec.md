# terms-acceptance Specification

## Purpose

Users explicitly accept the current version of the Terms of Service before
they can change data in their account, and Codever keeps a permanent
record of every acceptance.

## Requirements

### Requirement: The Terms of Service have a current version

The Terms of Service SHALL have exactly one current version, identified by
a version string (for example `2.0`) and an effective date. `GET
/api/public/terms` SHALL work without authentication and return HTTP 200
with `{ "version": "<version>", "effectiveDate": "<YYYY-MM-DD>" }`.

#### Scenario: Read the current version

- **WHEN** an anonymous client sends `GET /api/public/terms`
- **THEN** the response is HTTP 200 with the current version and effective
  date

### Requirement: Users can read their acceptance status

`GET /api/personal/users/:userId/terms-acceptance` SHALL return HTTP 200
with `currentVersion`, `effectiveDate`, `accepted` (true when the user has
accepted the current version), `acceptedVersion` and `acceptedAt` of the
user's latest acceptance, which are `null` if the user has never accepted,
and `existingUser`, which is true when the user accepted an earlier version
or their account data was created before acceptances were recorded (or has
no creation time). It SHALL require a valid access token for that user: no token
gives HTTP 401, and a token for another user gives HTTP 401
(`UseridValidationError`). It SHALL work whether or not the current
version is accepted.

#### Scenario: New user

- **WHEN** a user who has never accepted the Terms reads their status
- **THEN** `accepted` is `false`, `acceptedVersion` and `acceptedAt`
  are `null`, and `existingUser` is `false`

#### Scenario: User from before acceptances were recorded

- **WHEN** a user whose account data was created before acceptances were
  recorded, and who has never accepted, reads their status
- **THEN** `accepted` is `false`, `acceptedVersion` is `null` and
  `existingUser` is `true`

#### Scenario: Version changed since acceptance

- **WHEN** a user accepted version `2.0` and the current version is `2.1`
- **THEN** `accepted` is `false`, `acceptedVersion` is `2.0` and
  `currentVersion` is `2.1`

#### Scenario: Another user's status

- **WHEN** a user requests the status of a different `userId`
- **THEN** the response is HTTP 401 and no status is returned

### Requirement: Users accept the current version explicitly

`POST /api/personal/users/:userId/terms-acceptance` with body
`{ "version": "<version>" }` SHALL record that the user accepted that
version at the current server time and return HTTP 201 with the same body
as the status endpoint. It SHALL apply the same authentication rules as
the status endpoint. If `version` is missing or is not the current
version, it SHALL return HTTP 400 (`ValidationError`) and record nothing.
Accepting a version the user has already accepted SHALL return HTTP 200
with the status and SHALL NOT add a second record.

#### Scenario: Accept the current version

- **WHEN** a user posts `{ "version": "2.0" }` and `2.0` is current
- **THEN** the response is HTTP 201 with `accepted: true`,
  `acceptedVersion: "2.0"` and the time of acceptance

#### Scenario: Accept an outdated version

- **WHEN** a user posts `{ "version": "1.0" }` and `2.0` is current
- **THEN** the response is HTTP 400 and the user's status is unchanged

#### Scenario: Accept twice

- **WHEN** a user who already accepted `2.0` posts `{ "version": "2.0" }`
- **THEN** the response is HTTP 200, and the recorded acceptance time is
  the first one

### Requirement: Acceptances are kept as permanent records

Each acceptance SHALL be kept as a record of the user ID, the version, the
time of acceptance, and whether it was the user's first acceptance or the
acceptance of a newer version. The API SHALL offer no way to change or
delete these records, and deleting a user's data through the API SHALL NOT
delete them.

#### Scenario: Re-acceptance keeps the history

- **WHEN** a user accepted `2.0` and later accepts `2.1`
- **THEN** both acceptances are kept, the second marked as the acceptance
  of a newer version

#### Scenario: User data deleted

- **WHEN** a user deletes their user data with `DELETE
  /api/personal/users/:userId`
- **THEN** their acceptance records still exist

### Requirement: Personal changes require the current version

Until the user has accepted the current version, every personal request
below `/api/personal/users/:userId` that uses `POST`, `PUT`, `PATCH` or
`DELETE` SHALL be refused with HTTP 403 and the body
`{ "httpStatus": 403, "code": "TERMS_NOT_ACCEPTED", "message": "...",
"currentVersion": "<version>" }`, and SHALL change nothing. These requests
SHALL be allowed without acceptance:

- `POST /api/personal/users/:userId` (creating the initial user data),
- `POST /api/personal/users/:userId/terms-acceptance`,
- `DELETE /api/personal/users/:userId` (deleting the user data).

`GET` requests SHALL work without acceptance, so users can always read and
export their own data. Public routes SHALL NOT be affected.

#### Scenario: Save a bookmark before accepting

- **WHEN** a user who has not accepted the current version creates a
  bookmark, from the web app, an extension or a bookmarklet
- **THEN** the response is HTTP 403 with `code: "TERMS_NOT_ACCEPTED"` and
  no bookmark is created

#### Scenario: Export before accepting

- **WHEN** a user who has not accepted the current version lists their
  bookmarks or notes
- **THEN** the response is HTTP 200 with their entries

#### Scenario: First sign-in

- **WHEN** a new user signs in for the first time
- **THEN** their initial user data is created even though they have not
  accepted the Terms yet

#### Scenario: Save after accepting

- **WHEN** the user accepts the current version and then creates a
  bookmark
- **THEN** the bookmark is created

### Requirement: MCP requires the current version

Until the user has accepted the current version, `POST /api/mcp` SHALL be
refused with HTTP 403 and a JSON-RPC error whose message says the Terms of
Service must be accepted at https://www.codever.dev, and SHALL run no
tool. This SHALL apply after the existing scope and access checks, so
their errors are unchanged.

#### Scenario: MCP before accepting

- **WHEN** a user with MCP access who has not accepted the current version
  calls `search_entries`
- **THEN** the response is HTTP 403 with the JSON-RPC error and no search
  runs

### Requirement: The web app asks for acceptance after sign-in

After sign-in, if the user has not accepted the current version, the web
app SHALL show a dialog that cannot be closed with Escape, a click outside,
or navigation. It SHALL contain:

- a heading: "Welcome to Codever" for a new user, or "We've updated our
  Terms of Service and Privacy Policy" for an existing user
  (`existingUser`), with a sentence saying they were rewritten to be
  clearer and in line with data protection law (GDPR, FADP);
- the version and effective date;
- the Terms of Service and the Privacy Policy, shown inside the dialog in
  two tabs with a scrollable area, so the user does not leave the dialog to
  read them; a link from one document to the other switches the tab;
- an unticked checkbox "I have read and agree to the Terms of Service";
- the sentence "Our Privacy Policy explains how we handle your data.";
- an "Accept and continue" button, disabled until the checkbox is ticked;
- a "Decline and sign out" button.

Accepting SHALL record the acceptance and close the dialog. Declining
SHALL sign the user out after telling them that they can request deletion
of their account at the contact address in the Privacy Policy. The existing
welcome message SHALL appear only after the Terms are accepted.

#### Scenario: New user signs in

- **WHEN** a user signs in for the first time
- **THEN** the dialog with the "Welcome to Codever" heading is shown, and
  "Accept and continue" is disabled

#### Scenario: Accept

- **WHEN** the user ticks the checkbox and clicks "Accept and continue"
- **THEN** the acceptance is recorded, the dialog closes, and the user can
  use Codever

#### Scenario: Read the documents in the dialog

- **WHEN** the dialog is open and the user clicks the "Privacy Policy" tab
  or a link to the Privacy Policy in the Terms
- **THEN** the Privacy Policy is shown in the dialog, which stays open, and
  the page behind it does not change

#### Scenario: Escape does not close the dialog

- **WHEN** the dialog is open and the user presses Escape or clicks outside
  it
- **THEN** the dialog stays open

#### Scenario: Decline

- **WHEN** the user clicks "Decline and sign out"
- **THEN** no acceptance is recorded, the user is told how to request
  account deletion, and the user is signed out

#### Scenario: Existing user after a version change

- **WHEN** a user who accepted `2.0` signs in and `2.1` is current
- **THEN** the dialog with the "We've updated our Terms of Service and
  Privacy Policy" heading and version `2.1` is shown

#### Scenario: Accepted user

- **WHEN** a user who accepted the current version signs in
- **THEN** no dialog is shown

#### Scenario: Version changes during a session

- **WHEN** a signed-in user's request fails with HTTP 403
  `TERMS_NOT_ACCEPTED`
- **THEN** the dialog opens with the current version
