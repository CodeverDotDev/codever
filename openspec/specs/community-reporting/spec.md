# community-reporting Specification

## Purpose

Let signed-in readers privately bring public bookmarks and notes to an
administrator's attention without changing how others see those entries.

## Requirements

### Requirement: Report a public entry

Signed-in users SHALL have a Report action on other users' entries in
ordinary public bookmark and note lists and details, not on their own or
private entries or share-link views. The
dialog SHALL require a reason, allow optional plain-text details and say
that an administrator will review the report. It SHALL distinguish success
from failure and allow cancellation without submitting.

#### Scenario: Submit a report
- **WHEN** a reader selects Spam or advertising on a public note and submits
- **THEN** the reader sees confirmation only after the report is accepted
- **AND** the note remains available to everyone

#### Scenario: Cancel or encounter an error
- **WHEN** the reader cancels the dialog
- **THEN** no report is sent
- **WHEN** a submission fails instead
- **THEN** the dialog shows the error and retains the reader's input

#### Scenario: Unavailable actions
- **WHEN** a guest visits public content or a signed-in user opens a private
  entry or follows a share link
- **THEN** the entry offers no Report action in that view

#### Scenario: Own entry
- **WHEN** a user, including an administrator, views their own public entry
  on an ordinary card or details page
- **THEN** it offers no Report action, since they can edit, unpublish or
  delete it themselves

### Requirement: Authenticated report submission

`POST /api/personal/users/:userId/content-reports` SHALL accept only `type`
(`bookmark` or `note`), `id` (entry ID), `reason` (`spam`, `misleading`,
`inappropriate`, `off_topic` or `other`) and optional `details` (string,
at most 500 characters after trimming). It SHALL return HTTP 204 with no
body on acceptance. The signed-in subject MUST match `userId`.

#### Scenario: Report a bookmark without details
- **WHEN** the authenticated user submits their own request with a public
  bookmark ID and reason `off_topic`
- **THEN** the API returns HTTP 204 and records an off-topic report, not spam

#### Scenario: Unauthorized submission
- **WHEN** the request lacks a valid sign-in
- **THEN** access is denied with HTTP 403 and no report is created
- **WHEN** the signed-in subject differs from the path user
- **THEN** the API returns `UseridValidationError`/HTTP 401 without a report

#### Scenario: Invalid input
- **WHEN** the body has a missing required field, invalid type, malformed
  ID, unknown reason, invalid details or extra fields such as reporter ID
- **THEN** the API returns `ValidationError`/HTTP 400 without a report

#### Scenario: Entry is no longer public
- **WHEN** a well-formed ID is missing, private or of the wrong resource type
- **THEN** the API returns the same `NotFoundError`/HTTP 404 in each case
- **AND** it reveals no entry details and creates no report

### Requirement: Consolidate reports without affecting publication

All reports on the same entry SHALL share one open case, including
concurrent submissions. Each user SHALL contribute at most one report per
content revision in that case. Repeats SHALL return HTTP 204 without
replacing the original report or counting it again. No number of reports
SHALL change visibility, ranking, likes or sharing.

#### Scenario: Concurrent reports
- **WHEN** two different readers report the same public note concurrently
- **THEN** one case contains two reports with their respective reasons
- **AND** the note remains in public search with its original ranking

#### Scenario: Duplicate submission
- **WHEN** a reader reports an unchanged bookmark twice with different reasons
- **THEN** only that reader's first report counts and its reason is retained

#### Scenario: Report after an edit
- **WHEN** the same reader reports the edited public content
- **THEN** the new revision can receive a report in the same open case
- **AND** older reports remain distinguishable from current ones

### Requirement: Limit reporting attempts

The API SHALL allow ten authenticated, user-matched submission attempts
per account per UTC minute across all entries and API processes. Further
attempts SHALL return `ReportRateLimitError`/HTTP 429 with `Retry-After`
in seconds and no new report. The dialog SHALL explain when to retry.

#### Scenario: A burst from one account
- **WHEN** the same account makes an eleventh attempt within a UTC minute
- **THEN** that attempt is refused even if sent to another API process
- **AND** another account's allowance is unaffected
- **AND** the first account can submit again in the next minute

### Requirement: Confidentiality and retention of reports

Reports, counts and decisions SHALL stay out of ordinary entry responses,
exports and public views. Only administrators SHALL see report details;
review responses SHALL omit reporter identities. The privacy notice SHALL
describe collection, access and retention. Case data SHALL expire 90 days
after closure, independently of the existing enforcement audit.

#### Scenario: Owner checks a reported entry
- **WHEN** the owner views or exports an entry after someone reports it
- **THEN** the owner sees no report, reporter, case status or count

#### Scenario: Case retention expires
- **WHEN** 90 days have passed since a case closed
- **THEN** its reports and decision are no longer available
- **AND** any existing permanent admin action record remains unchanged
