# Spec Delta

## ADDED Requirements

### Requirement: Administrator flagging and review access

The admin dashboard SHALL add Review queue at `/admin/review-queue` and
Flag for review in Public content. Flagging SHALL use the same authenticated
report operation, reasons and limits as community reporting. Only
`ROLE_ADMIN` SHALL access the queue, direct moderation and admin moderation
routes. All report, review and notice responses SHALL use
`Cache-Control: no-store` and MUST NOT be persisted in browser caches.

#### Scenario: Administrator initiates review
- **WHEN** an administrator flags a public bookmark from Public content
- **THEN** it appears once in Review queue even without a community report
- **AND** nothing is unpublished or deleted

#### Scenario: Unauthorized access
- **WHEN** a caller without a valid admin token lists, reads or resolves cases
- **THEN** the API returns HTTP 403 without reading or changing case data
- **AND** the existing dashboard access rules apply to the queue

### Requirement: Moderate directly from public entry cards

Only admins viewing another user's public bookmark or note SHALL see a
prominent Moderate button in the ordinary card footer instead of Edit and
Delete. This applies in search, feeds, lists, profiles and details. It
SHALL open the queue's decision dialog in place without requiring a report.
Private entries and share-link views SHALL NOT offer Moderate.

#### Scenario: Administrator owns the entry
- **WHEN** an admin views their own public or private bookmark or note
  on an ordinary card or details page
- **THEN** Edit and Delete are available and Report and Moderate are absent
- **AND** the usual `e` shortcut remains available on the details page

#### Scenario: Administrator views someone else's public entry
- **WHEN** an admin views another user's public bookmark or note
- **THEN** the card offers Moderate without direct Edit or Delete actions
- **AND** pressing `e` on the details page does not open the edit form
- **AND** deletion from the card requires a confirmed moderation decision

#### Scenario: No access via private or shared views
- **WHEN** an admin follows a share link or encounters another user's
  private entry
- **THEN** none of Edit, Delete or Moderate is available in that view

#### Scenario: Dashboard actions are independent of card controls
- **WHEN** an admin uses the dedicated admin dashboard
- **THEN** its existing single-entry and bulk actions remain available
  with their original inputs and confirmations

#### Scenario: Moderate while browsing
- **WHEN** an admin chooses Moderate on a feed bookmark or a search result
  note with no reports
- **THEN** the dialog shows the current entry, classification, required
  rationale and permitted actions without navigating to the dashboard
- **AND** cancelling creates no report, case, decision or audit action

#### Scenario: Inspect an existing report
- **WHEN** an admin chooses Moderate on an entry with an open case
- **THEN** the dialog shows the same reports and revision markers as the queue
- **AND** confirming resolves that case once, not as `handled_elsewhere`

#### Scenario: Ordinary access
- **WHEN** a non-admin views a public card or calls either direct review API
- **THEN** the card has no Moderate button and the API denies access with 403

### Requirement: Direct review without a prior report

`GET /api/admin/moderation/entries/:type/:id` SHALL return HTTP 200 with
the current public entry, `revision`, `caseId` and reports as for queue
detail. Without an open case it SHALL return `caseId: null` and an empty
report list without recording anything. The review revision SHALL bind
the decision to the content and case state shown, including no open case.

#### Scenario: Invalid or unavailable direct target
- **WHEN** either direct endpoint receives a type other than `bookmark` or
  `note`, or a malformed entry ID
- **THEN** it returns `ValidationError`/HTTP 400 without a change
- **WHEN** a valid target is missing or no longer public
- **THEN** it returns `NotFoundError`/HTTP 404 without revealing content

### Requirement: Record a direct decision once

`POST /api/admin/moderation/entries/:type/:id/decision` SHALL accept the
reviewed `caseId` (nullable) plus the queue decision fields. It SHALL use
the same authorization, validation, conflicts, enforcement, HTTP 200 body
and failure rules as a queue decision. On confirmation without a case it
SHALL record one `admin_initiated` case and decision without a report.

#### Scenario: Direct decision without reports
- **WHEN** an admin confirms Make private on an unreported spam bookmark
- **THEN** one resolved admin-initiated case and one unpublish are recorded
- **AND** no report is counted and no pending queue item is left

#### Scenario: New case while reviewing
- **WHEN** a report opens a case after the admin loaded a no-case review
- **THEN** submission returns `ModerationConflictError`/HTTP 409
- **AND** the admin must see the new case before deciding

#### Scenario: Stay in the current list
- **WHEN** unpublish or delete succeeds from a public list
- **THEN** the entry disappears without reloading or losing the current query
- **AND** keeping an entry leaves it visible
- **AND** a failed decision is not presented as a successful removal

### Requirement: List open cases for public entries

`GET /api/admin/moderation/cases` SHALL return HTTP 200 and
`{items, page, limit, total}` for open cases on currently public entries,
oldest first with case ID as a tie-breaker. It SHALL support `page` and
`limit` as in Public content. Each row SHALL include case ID, entry type,
entry ID, current title, opening time, report count, counts by reason and
whether content changed since the first report.

#### Scenario: Consolidated cases
- **WHEN** two readers report a bookmark for spam and one for being off-topic
- **THEN** the queue shows one row with three reports and separate counts
- **AND** private, deleted and resolved targets are excluded before pagination

#### Scenario: Queue cannot load
- **WHEN** the queue request fails
- **THEN** the dashboard shows an error and retry, not an empty queue

### Requirement: Review the current public revision

`GET /api/admin/moderation/cases/:caseId` SHALL return HTTP 200 with the
queue row, current public entry, opaque revision and reports with reason,
details, time and whether each refers to that revision. The queue SHALL
keep edited public entries open, mark them changed and show the latest
content alongside the reports. It SHALL display report details as text.

#### Scenario: The owner edits a reported note
- **WHEN** an owner changes a reported note while keeping it public
- **THEN** the admin sees the new content and a changed marker
- **AND** reports on the earlier text are marked as referring to an older
  version without exposing the old text

#### Scenario: Unavailable case
- **WHEN** a requested case is unknown, closed or targets a non-public entry
- **THEN** detail returns `NotFoundError`/HTTP 404 without case or entry data

### Requirement: Record an administrator's decision

`POST /api/admin/moderation/cases/:caseId/decision` SHALL require the
reviewed `revision`, `classification`, `action` and plain-text `rationale`
(1 to 500 characters after trimming). Success SHALL return HTTP 200 with
`{caseId, classification, action, rationale, adminId, decidedAt}` and close
the case, recording those values and the reviewed revision separately from
the reports. The server SHALL supply the administrator and time.

#### Scenario: Dismiss a false report
- **WHEN** the admin classifies a reported tutorial as `legitimate`, selects
  `keep` and explains why
- **THEN** the case leaves the queue with the administrator's decision
- **AND** the tutorial stays public with no enforcement audit action

#### Scenario: Incomplete or forged decision
- **WHEN** a decision omits a required field, has a blank or overlong reason,
  uses unknown values or includes extra fields such as `adminId`
- **THEN** the API returns `ValidationError`/HTTP 400 without changes

### Requirement: Separate curation from enforcement

Both review paths SHALL allow only `keep` for `legitimate`, only
`unpublish` for `off_topic`, and `unpublish` or `delete` for `spam`,
`misleading`, `inappropriate` or `other_violation`. Make private SHALL be
the default when offered. Enforcement SHALL require explicit confirmation
and preserve existing audit, cleanup and restore behavior. Reports alone
SHALL NOT determine the classification or action. The dialog SHALL offer
Delete as a button beside the main button, which is Keep public for
`legitimate` and Make private otherwise. Each SHALL be enabled only when
allowed and the required fields are valid. Delete SHALL stay visible while
disabled, with a hint naming the classifications that allow it.

#### Scenario: Find Delete before classifying
- **WHEN** an admin opens the dialog and has not chosen a classification
- **THEN** Delete and Make private are visible but disabled, and a hint says
  that Delete is available for spam, misleading, inappropriate and other
  violations
- **AND** both are enabled after choosing one of these and entering a rationale

#### Scenario: Confirm or go back
- **WHEN** an admin chooses Delete or Make private
- **THEN** the dialog states the consequences and offers Back and a button
  that confirms this action, and nothing has changed yet
- **AND** for Delete it says that a restore brings back the entry but not its
  share links or its place in users' lists, and if an entered owner message
  will not be sent
- **AND** Back returns to the decision with all input kept

#### Scenario: A genuine travel diary
- **WHEN** an admin classifies a note as `off_topic`
- **THEN** the UI offers only Make private, not a misconduct penalty
- **AND** a forced keep or delete decision returns
  `ValidationError`/HTTP 400 and changes nothing

#### Scenario: Off-topic is a curation decision
- **WHEN** an administrator confirms Make private for an off-topic note
- **THEN** the note leaves public discovery and its ordinary public URL
  no longer exposes the note
- **AND** the owner keeps the note, active share links and ability to republish
- **AND** no spam finding or account penalty is recorded

#### Scenario: Confirm advertising
- **WHEN** an admin confirms `unpublish` for a `spam` bookmark
- **THEN** it becomes private and the audit log records one unpublish
- **AND** its owner retains the bookmark and can publish it again

#### Scenario: Delete a public violation
- **WHEN** an admin confirms `delete` for an `inappropriate` note
- **THEN** normal deletion removes its references and sharing links
- **AND** the one audited delete is eligible for the existing 90-day restore

### Requirement: Prevent stale or competing decisions

The system SHALL apply at most one decision per case, only to the current
public revision. A stale revision or a competing or completed decision
SHALL return `ModerationConflictError`/HTTP 409 without another action.
An unknown case or non-public target SHALL return `NotFoundError`/HTTP
404 without details. On conflict the UI SHALL require a fresh review.

#### Scenario: Edit after opening review
- **WHEN** a bookmark URL changes after an admin opens the case but before
  the admin submits a decision
- **THEN** the API returns HTTP 409, leaves the case open and changes nothing
- **AND** the admin must review the new URL before submitting again

#### Scenario: Simultaneous administrators
- **WHEN** two administrators try to resolve the same public case at once
- **THEN** only one decision succeeds and at most one action is audited
- **AND** the losing request reports a conflict or a now-unavailable target

#### Scenario: Failed enforcement
- **WHEN** a storage failure prevents completion of an enforcement request
- **THEN** the API returns HTTP 503 and the UI does not show success
- **AND** recovery does not repeat an already applied action

#### Scenario: Interrupted decision on a public entry
- **WHEN** a decision is interrupted and nothing proves that it was applied
- **THEN** within ten minutes the reported case is back in the queue for a
  fresh review and the entry accepts new reports
- **AND** the interrupted decision is not applied

#### Scenario: Interrupted decision on an entry that is not public
- **WHEN** an unpublish or delete is interrupted without proof that it was
  applied, and the entry is private or gone
- **THEN** no decision or owner notice is recorded and an operator is alerted
- **AND** if the owner publishes the entry again, it can be reported and
  reviewed within ten minutes

### Requirement: Preview a separate message to the owner

For `unpublish` only, both decision routes SHALL accept optional plain-text
`ownerMessage` of at most 500 characters after trimming, treating blank
text as absent. Both dialogs SHALL distinguish the required internal
rationale from this optional message and offer a preview of the complete
owner notice. Only successful confirmation SHALL save the message with
the decision. The preview MUST NOT expose internal fields.

#### Scenario: Preview a spam warning
- **WHEN** an admin selects Make private and adds a message to the owner
- **THEN** the preview shows the standard warning followed by that message
- **AND** it shows neither the internal rationale nor any report details
- **AND** cancelling leaves the entry and case unchanged

#### Scenario: No custom message
- **WHEN** the admin confirms unpublishing without an owner message
- **THEN** the owner receives only the standard notice for the classification
- **AND** the internal rationale is never substituted for the missing message

#### Scenario: Invalid or inapplicable message
- **WHEN** the message is not a string, exceeds the limit or is supplied
  for `keep` or `delete`
- **THEN** the API returns `ValidationError`/HTTP 400 without a decision
- **AND** switching away from Make private in the UI omits the message

### Requirement: Suggest texts for a decision

For each classification, both dialogs SHALL offer a suggested internal
rationale and, unless it is `legitimate` or `other_violation`, a suggested
message to the owner. A suggestion SHALL be inserted only on request and only
into an empty field. Suggested rationales SHALL contain `…` in place of the
actual reason, and no decision SHALL be possible while the rationale contains
it.

#### Scenario: Use a suggested rationale
- **WHEN** an admin chooses `spam` and then the suggested rationale
- **THEN** it is inserted with `…` selected, and the dialog asks for details
- **AND** Make private and Delete are disabled until `…` is replaced

#### Scenario: Change the classification
- **WHEN** an admin changes the classification after inserting suggestions
- **THEN** unedited suggestions are removed and edited or own text is kept

#### Scenario: Ignore the suggestions
- **WHEN** an admin decides without using the suggested message
- **THEN** no message is sent to the owner

### Requirement: Private owner notice after structured unpublishing

`GET /api/personal/users/:userId/moderation-notices/:type/:id` SHALL
return HTTP 200 with only `reason` (the unpublish classification) and
`ownerMessage` if present for the owner's current private period following
a confirmed structured unpublish. Otherwise it SHALL return HTTP 204 for
an owned entry. Notices SHALL end on republication or 90 days after case
closure, whichever comes first.

#### Scenario: Notice remains current during editing
- **WHEN** the owner saves edits to a moderated entry while keeping it private
- **THEN** its unexpired notice remains available
- **AND** publishing and later making it private does not revive that notice

#### Scenario: Acknowledged notice
- **WHEN** the owner has acknowledged the current notice
- **THEN** the response also contains `acknowledged: true`

#### Scenario: No structured unpublish
- **WHEN** the owner makes an entry private, or an admin uses an existing
  bulk action without a classification
- **THEN** no classification is inferred and no notice is shown
- **AND** a report alone, Keep public or Delete creates no notice

#### Scenario: Protect owner notices
- **WHEN** a request is unauthenticated or uses another user's path
- **THEN** it returns HTTP 403 or `UseridValidationError`/HTTP 401 respectively
- **WHEN** the type or ID is malformed
- **THEN** it returns `ValidationError`/HTTP 400
- **WHEN** the entry is missing or not owned by the caller
- **THEN** it returns `NotFoundError`/HTTP 404 without a notice

### Requirement: Republish only on purpose

A page that loaded an entry while it was public SHALL NOT make it public
again after it was made private elsewhere. `PUT` on a personal bookmark or
note SHALL accept the query parameter `ifPublic=true`. If the stored entry is
then private, it SHALL return `EntryNotPublicError`/HTTP 409, with that name
as `type` in the body, and save nothing. The website SHALL send it whenever
the entry was shown as public and is saved as public. This applies to both
editors, checklists on note details and Undo last save. Requests without the
parameter SHALL keep their existing behavior.

#### Scenario: Save from an editor opened before the decision
- **WHEN** an owner edits their public note, an admin makes it private, and
  the owner saves
- **THEN** the note stays private and its notice remains available
- **AND** the editor keeps the owner's changes, clears Make Public, shows the
  notice and explains that nothing was saved yet

#### Scenario: Publish after seeing the notice
- **WHEN** the owner then selects Make Public and saves
- **THEN** the note becomes public with the changes and its notice ends

#### Scenario: Change a checklist or undo on an outdated page
- **WHEN** the owner ticks a checklist item or chooses Undo last save on a
  page that still shows the entry as public
- **THEN** the entry stays private and unchanged, and a message says why

### Requirement: Show a private moderation badge in personal lists

`POST /api/personal/users/:userId/moderation-notices/badges` SHALL accept
`{entries: [{type, id}]}` for 1 to 100 bookmarks or notes, returning HTTP
200 with `{entries: [{type, id}]}` only for owned entries with a current
notice that the owner has not acknowledged. Personal lists SHALL label those
entries "Made private by moderator" without including the reason or message
in the badge response.

#### Scenario: Personal list includes unrelated private entries
- **WHEN** the owner loads a list containing moderated and self-private items
- **THEN** only items with current, unacknowledged notices show the badge
- **AND** missing and foreign IDs are omitted without disclosing existence

#### Scenario: Invalid badge lookup
- **WHEN** the list size, shape, type or ID is invalid
- **THEN** the API returns `ValidationError`/HTTP 400
- **WHEN** authentication is missing or the path user does not match
- **THEN** it returns HTTP 403 or `UseridValidationError`/HTTP 401 respectively

### Requirement: Let the owner dismiss a notice

The notice on private details SHALL offer Got it.
`POST /api/personal/users/:userId/moderation-notices/:type/:id/acknowledgment`
SHALL record the time and return HTTP 204, also when repeated or when the
owned entry has no current notice. Details and list badges SHALL then omit
the notice on all devices, while the edit form SHALL keep showing it, without
Got it, until the notice ends. Acknowledging SHALL NOT change the entry or
the decision, or affect whether the owner can publish. Access and input
errors SHALL be the same as for reading the notice.

#### Scenario: Dismiss a notice
- **WHEN** the owner chooses Got it on the details of a moderated entry
- **THEN** the notice disappears and stays hidden after a reload
- **AND** personal lists no longer show the badge for that entry

#### Scenario: Edit after dismissing
- **WHEN** the owner opens the edit form of that entry
- **THEN** the reason and moderator message are shown beside Public

#### Scenario: New decision after republication
- **WHEN** the owner republishes the entry and a moderator makes it private
  again
- **THEN** the new notice and badge are shown until acknowledged

#### Scenario: Dismissing fails
- **WHEN** the acknowledgment cannot be saved
- **THEN** the notice stays visible with an error and can be dismissed again

### Requirement: Explain the classification to the owner

The owner's private details, until acknowledged, and edit form beside Public
SHALL show the same full notice as the preview, with optional owner text
rendered as plain text. Notices SHALL name the reason and distinguish
information, warning and serious warning by words as well as color. They
SHALL NOT expose reports, internal rationale, reviewer identity or history,
impose strikes, restrict accounts or block publication.

#### Scenario: Off-topic information
- **WHEN** the reason is `off_topic`
- **THEN** a blue informational notice explains Codever's public topic
  scope, private use, separate sharing and the option to republish
- **AND** it explicitly states this is not a Terms violation

#### Scenario: Spam or advertising warning
- **WHEN** the reason is `spam`
- **THEN** an orange warning identifies spam or advertising, asks the owner
  to address it before republishing and links to the Terms of Service
- **AND** it explains repeated violations may lead to account suspension
  without claiming a penalty was applied

#### Scenario: Misleading content
- **WHEN** the reason is `misleading`
- **THEN** an orange corrective notice asks the owner to check the title,
  description, tags and any linked content before republishing

#### Scenario: Inappropriate content
- **WHEN** the reason is `inappropriate`
- **THEN** a red serious warning links to the Terms, asks the owner to review
  acceptable use and explains that serious or repeated violations may
  result in suspension or termination

#### Scenario: Other violation
- **WHEN** the reason is `other_violation`
- **THEN** an orange policy warning links to the Terms and asks the owner to
  resolve the issue before republishing without inventing a specific offense

#### Scenario: Shared or public access
- **WHEN** anyone opens a share link, public view or export
- **THEN** neither the badge nor the notice or owner message is included

### Requirement: Close cases handled by existing admin shortcuts

Successful existing admin unpublish and delete actions SHALL close open
cases on those targets as `handled_elsewhere` without requiring new inputs
or inventing a classification. Owner deletion or a switch to private SHALL
close the case as `unavailable`. Restoration or republication SHALL NOT
reopen the case or block a new report.

#### Scenario: Bulk moderation partly succeeds
- **WHEN** an admin unpublishes two reported entries outside the queue and
  only one succeeds while the other stays public
- **THEN** only the successful target's case closes as handled elsewhere
- **AND** the existing bulk response and audit behavior are unchanged

#### Scenario: Owner withdraws the entry
- **WHEN** the owner makes a reported entry private during review
- **THEN** the case leaves the queue and a pending decision returns HTTP 404
- **AND** a report after republication starts a separate case

## MODIFIED Requirements

### Requirement: Admin-only access

The system SHALL show the admin dashboard at `/admin` only to logged-in
users with the `ROLE_ADMIN` realm role, and SHALL show an "Admin" link only
to those users, both in the user menu and in the sidebar directly under
"Dashboard". Every admin API endpoint in this capability
SHALL reject a request without a valid token or without the `ROLE_ADMIN`
realm role with HTTP 403 and SHALL NOT change any data.

#### Scenario: Administrator opens the dashboard

- **WHEN** a logged-in user with `ROLE_ADMIN` opens `/admin`
- **THEN** the admin dashboard is shown with the Overview, Public content,
  Review queue, Links, Notifications and Audit log areas

#### Scenario: Anonymous visitor opens the dashboard

- **WHEN** a visitor who is not logged in opens `/admin`
- **THEN** the visitor is sent to the login page
- **AND** returns to `/admin` after logging in

#### Scenario: Regular user opens the dashboard

- **WHEN** a logged-in user without `ROLE_ADMIN` opens `/admin`
- **THEN** the user is sent to the home page and the dashboard is not shown

#### Scenario: Admin link visibility

- **WHEN** a logged-in user without `ROLE_ADMIN` views the user menu and the
  sidebar
- **THEN** no "Admin" link is shown
- **AND** a user with `ROLE_ADMIN` sees an "Admin" link to `/admin` in the
  user menu and in the sidebar directly under "Dashboard"

#### Scenario: Admin API called without the role

- **WHEN** a request without a token, or with the token of a user without
  `ROLE_ADMIN`, calls any admin endpoint of this capability
- **THEN** the API responds with HTTP 403 and no data is read or changed

### Requirement: Audit log of admin actions

The system SHALL record an audit entry for every unpublish, delete and restore
done through the admin API, including those confirmed as a moderation decision
from the queue or an ordinary public card, with the time, the administrator's
id and display name, the action, the entry type and id, the owner id, and the
entry's title and, for bookmarks, URL. It SHALL also record an entry for every
link an administrator's link check updates, with the previous and the new URL
and the administrator who started the check. Audit entries SHALL be kept
permanently and SHALL NOT be changed by later actions except to mark a delete
as restored. The dashboard SHALL list them through `GET /api/admin/audit-log`,
newest first, paginated, with optional `action` and `type` filters; an unknown
filter value SHALL be rejected with HTTP 400.

#### Scenario: Unpublish is logged

- **WHEN** an administrator unpublishes a note
- **THEN** the audit log shows an unpublish entry with the administrator,
  the note title, its owner and the time

#### Scenario: Delete from an ordinary list is logged

- **WHEN** an administrator chooses Moderate on another user's bookmark in
  search results, selects Delete as the decision and confirms
- **THEN** the audit log shows a delete entry for that bookmark

#### Scenario: Filter the audit log

- **WHEN** an administrator filters the audit log by action `delete` and
  type `note`
- **THEN** only note deletes are listed, newest first

#### Scenario: Updated link is logged

- **WHEN** a link check started by an administrator updates the link of a
  public bookmark
- **THEN** the audit log shows a link update with the bookmark's title, its
  owner, both links, the administrator and the time
