# admin-moderation Specification

## Purpose

Gives administrators a dashboard at `/admin` to watch recent platform
activity and to moderate public bookmarks and notes safely: unpublish or
delete them one by one or in bulk, see every moderation action in an audit
log, and restore entries deleted by mistake.

## Requirements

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

### Requirement: Admin bookmark API covers public bookmarks only

The existing admin bookmark endpoints SHALL require the `ROLE_ADMIN` realm
role and SHALL read, change or delete only public bookmarks:

- `GET /api/admin/bookmarks/:bookmarkId` SHALL respond with HTTP 403 to
  callers without the role, and with HTTP 404 when the bookmark does not
  exist or is private;
- `GET /api/admin/bookmarks` SHALL return only public bookmarks, whatever
  its `public` query parameter says;
- `PUT /api/admin/bookmarks/:bookmarkId` SHALL respond with HTTP 404 and
  change nothing when the bookmark is private;
- `DELETE /api/admin/bookmarks?location=` SHALL delete only the public
  bookmarks with that URL and leave private ones unchanged.

`DELETE /api/admin/bookmarks?userId=` SHALL keep deleting all bookmarks of
that user; it returns no bookmark data.

#### Scenario: Regular user reads a private bookmark through the admin API

- **WHEN** a logged-in user without `ROLE_ADMIN` requests
  `GET /api/admin/bookmarks/:bookmarkId` for another user's private bookmark
- **THEN** the API responds with HTTP 403 and returns no bookmark data

#### Scenario: Administrator reads a public bookmark

- **WHEN** an administrator requests `GET /api/admin/bookmarks/:bookmarkId`
  for an existing public bookmark
- **THEN** the API responds with HTTP 200 and the bookmark

#### Scenario: Administrator requests a private bookmark

- **WHEN** an administrator requests `GET /api/admin/bookmarks/:bookmarkId`
  for a private bookmark
- **THEN** the API responds with HTTP 404 and returns no bookmark data

#### Scenario: Filter without the public parameter

- **WHEN** an administrator requests `GET /api/admin/bookmarks?userId=...`
  without `public=true` for a user with public and private bookmarks
- **THEN** only that user's public bookmarks are returned

#### Scenario: Administrator edits a private bookmark

- **WHEN** an administrator sends `PUT /api/admin/bookmarks/:bookmarkId` for
  a private bookmark
- **THEN** the API responds with HTTP 404 and the bookmark is unchanged

#### Scenario: Delete by URL spares private copies

- **WHEN** an administrator deletes bookmarks by a URL that two users saved
  as public and one user saved as private
- **THEN** the two public bookmarks are deleted and the private one remains

### Requirement: Platform overview

The admin dashboard SHALL show an overview of recent activity, served by
`GET /api/admin/overview` with HTTP 200:

- the number of new users, and of new bookmarks and new notes split into
  public and private, created in the last 24 hours, 7 days and 30 days;
- the 10 most used tags of public bookmarks created in the last 7 days, with
  their counts;
- the 10 users who created the most public bookmarks and notes in the last
  7 days, with their display name and the number of public entries created.

The overview SHALL count from the current server time at the moment of the
request. Private bookmarks and notes SHALL appear only as these totals per
window; no figure SHALL be broken down by user, tag or any other property of
private entries.

#### Scenario: Overview counts recent public activity

- **WHEN** an administrator opens the dashboard after 3 users signed up and
  5 bookmarks, 2 of them public, were created in the last 24 hours
- **THEN** the 24-hour figures show 3 new users, 2 new public bookmarks and
  3 new private bookmarks
- **AND** no title, URL, tag or owner of the private bookmarks is shown

#### Scenario: Entries older than a window are not counted

- **WHEN** a public note was created 10 days ago
- **THEN** it is counted in the 30-day figures and not in the 24-hour or
  7-day figures

#### Scenario: Most active users point to likely spam

- **WHEN** one user created 40 public bookmarks in the last 7 days
- **THEN** that user appears in the most active users list with 40 public
  entries created

#### Scenario: Private activity does not make a user most active

- **WHEN** a user created 100 private notes and no public entries in the
  last 7 days
- **THEN** that user does not appear in the most active users list

### Requirement: No insight into private entries

The admin dashboard SHALL NOT show the title, content, URL, tags or owner
of any private bookmark or note, and the admin endpoints it uses SHALL NOT
return them. The only information about private entries SHALL be the
overview's total counts per time window. Admin actions on a single entry
SHALL respond to a private entry in the same way as to an unknown id,
except where a requirement below says otherwise.

#### Scenario: Admin acts on a private entry

- **WHEN** an administrator calls unpublish for a note that is private
- **THEN** the API responds with HTTP 404 and returns no note data

### Requirement: Find public bookmarks and notes

The admin dashboard SHALL list public bookmarks and notes of all users,
served by `GET /api/admin/public-entries`, with these optional query
parameters:

- `q`: search text; when present, the results are the entries matching the
  same search as the public search, best matches first; when absent, the
  newest public entries come first;
- `type`: `bookmark`, `note` or `all` (default `all`);
- `userId`: only entries owned by this user;
- `page` and `limit`: pagination, as in other list endpoints.

Each result SHALL include its type, id, title (the bookmark name or note
title), the URL for bookmarks, tags, owner id and display name, and creation
date. Only public entries SHALL be returned. An invalid `type` SHALL be
rejected with HTTP 400.

#### Scenario: Latest public entries

- **WHEN** an administrator opens the Public content area without a search
- **THEN** public bookmarks and notes of all users are listed, newest first
- **AND** private entries are not listed

#### Scenario: Search public entries

- **WHEN** an administrator searches for "casino"
- **THEN** public bookmarks and notes matching "casino" are listed, best
  matches first

#### Scenario: Filter by owner and type

- **WHEN** an administrator filters by a user and by type `note`
- **THEN** only that user's public notes are listed

#### Scenario: Invalid type filter

- **WHEN** `GET /api/admin/public-entries?type=snippet` is requested
- **THEN** the API responds with HTTP 400

### Requirement: Unpublish a public entry

An administrator SHALL be able to unpublish a public bookmark or note, through
`PATCH /api/admin/bookmarks/:bookmarkId/unpublish` or
`PATCH /api/admin/notes/:noteId/unpublish`. Unpublishing SHALL make the entry
private and leave all its other content, its owner and its references
unchanged, and SHALL respond with HTTP 200 with the entry's type and id
only. The owner SHALL be able to make the entry public again. An unknown id,
or an entry that is already private, SHALL respond with HTTP 404 without
changing it and without an audit entry.

#### Scenario: Unpublish a spam note

- **WHEN** an administrator unpublishes a public note
- **THEN** the note is private and no longer appears in public lists or
  public search
- **AND** the owner still has the note with unchanged content

#### Scenario: Owner publishes again

- **WHEN** the owner of an unpublished bookmark makes it public again
- **THEN** the bookmark is public again

#### Scenario: Unpublish an unknown entry

- **WHEN** an administrator unpublishes a bookmark id that does not exist
- **THEN** the API responds with HTTP 404

### Requirement: Delete an entry as administrator

An administrator SHALL be able to delete any public bookmark or note, through
`DELETE /api/admin/bookmarks/:bookmarkId` or `DELETE /api/admin/notes/:noteId`,
which respond with HTTP 204 on success, and with HTTP 404 without deleting
anything for an unknown id or a private entry. An
admin delete SHALL remove the same references as the owner's own delete: it
SHALL revoke the entry's share links, and remove the entry from every user's
favorites, pinned entries and history, and for bookmarks also from likes and
read-later lists.

#### Scenario: Delete a public bookmark

- **WHEN** an administrator deletes a public bookmark
- **THEN** the API responds with HTTP 204
- **AND** the bookmark no longer appears in any list or search

#### Scenario: References of other users are removed

- **WHEN** an administrator deletes a bookmark that another user has in
  their read-later list and history
- **THEN** that user's read-later list and history no longer contain it

#### Scenario: Delete an unknown note

- **WHEN** an administrator deletes a note id that does not exist
- **THEN** the API responds with HTTP 404

#### Scenario: Delete a private bookmark

- **WHEN** an administrator deletes a bookmark that is private, including
  one the administrator unpublished earlier
- **THEN** the API responds with HTTP 404 and the bookmark is unchanged

### Requirement: Bulk moderation

An administrator SHALL be able to select several public entries in the Public
content area and unpublish or delete them in one action, after a single
confirmation that states the action and the number of entries. The API SHALL
offer `POST /api/admin/moderation/bulk` with an `action` (`unpublish` or
`delete`) and a list of 1 to 100 entries given by `type` and `id`. Each entry
SHALL be processed like the single-entry action, independently of the others,
and the API SHALL respond with HTTP 200 and the ids that succeeded and those
that failed with a reason. A missing or unknown action, an empty list, more
than 100 entries, or an entry with an unknown type SHALL be rejected with
HTTP 400 before any entry is changed.

#### Scenario: Bulk delete selected spam

- **WHEN** an administrator selects 12 public bookmarks, chooses Delete and
  confirms
- **THEN** the 12 bookmarks are deleted
- **AND** they disappear from the list without reloading the page

#### Scenario: Cancel a bulk action

- **WHEN** an administrator chooses a bulk action and cancels the
  confirmation
- **THEN** no entry is changed

#### Scenario: Partial failure

- **WHEN** a bulk delete includes an entry that another administrator has
  already deleted
- **THEN** the other entries are deleted
- **AND** the response and the dashboard report that entry as failed because
  it was not found

#### Scenario: Too many entries

- **WHEN** a bulk request lists 101 entries
- **THEN** the API responds with HTTP 400 and no entry is changed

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

### Requirement: Restore a deleted entry

For 90 days after an admin delete, the system SHALL keep a full copy of the
deleted entry, and the audit log SHALL offer Restore on that delete. Restore,
through `POST /api/admin/audit-log/:entryId/restore`, SHALL re-create the
entry with its original id, owner, content, visibility and dates, SHALL mark
the delete as restored, SHALL record a restore audit entry, and SHALL respond
with HTTP 201 and the restored entry. Restore SHALL NOT bring back share
links, favorites, likes, pins, read-later or history references.

- If a public bookmark with the same URL now exists for another user, the
  bookmark SHALL be restored as private and the response SHALL say so.
- The API SHALL respond with HTTP 409 and restore nothing when the owner
  already has a bookmark with the same URL again, when an entry with the
  same id exists, when the owner no longer exists, or when the delete was
  already restored.
- The API SHALL respond with HTTP 404 when the audit entry does not exist,
  is not a delete, or its copy is older than 90 days; the audit log SHALL NOT
  offer Restore in these cases.

#### Scenario: Restore a mistaken delete

- **WHEN** an administrator restores a bookmark deleted 3 days ago
- **THEN** the bookmark exists again with its original id, owner, content,
  visibility, and creation and update dates
- **AND** the audit log shows the delete as restored and a new restore entry

#### Scenario: Restored as private because the URL is public elsewhere

- **WHEN** an administrator restores a public bookmark whose URL another
  user has meanwhile saved as public
- **THEN** the bookmark is restored as private
- **AND** the dashboard tells the administrator it was restored as private

#### Scenario: Owner saved the URL again

- **WHEN** an administrator restores a bookmark whose owner has since saved
  the same URL again
- **THEN** the API responds with HTTP 409 and the owner's newer bookmark is
  unchanged

#### Scenario: Restore twice

- **WHEN** an administrator restores a delete that was already restored
- **THEN** the API responds with HTTP 409

#### Scenario: Copy expired

- **WHEN** an audit entry is for a delete made more than 90 days ago
- **THEN** the audit log shows no Restore action for it
- **AND** a restore request for it responds with HTTP 404

#### Scenario: References stay removed

- **WHEN** a restored bookmark had been in another user's read-later list
  before the delete
- **THEN** it is not in that user's read-later list after the restore

### Requirement: Check the links of public bookmarks

The admin dashboard SHALL have a "Links" area where an administrator can
start a check of all public bookmarks, follow its progress, stop it and see
the results, with the results and repairs described in the
`bookmark-link-check` capability:

- `POST /api/admin/link-checks/runs` SHALL start a check and respond with HTTP
  202, or with HTTP 409 when an administrator's check is already running. With
  `reportOnly: true`, the check SHALL record results but change no bookmark:
  no link is updated and no badge is added or removed;
- `GET /api/admin/link-checks/runs/latest` SHALL return the state of the latest
  check, and `POST /api/admin/link-checks/runs/latest/stop` SHALL stop it;
- `GET /api/admin/link-checks/results` SHALL return the results of public
  bookmarks, paginated, with an optional `result` filter; an unknown filter
  value SHALL be rejected with HTTP 400.

The results SHALL show the bookmark's title, link, owner and result, and for
moved links the new link. They SHALL NOT include any bookmark that is private at
that time, or anything about checks users started themselves. When an update was
left out because of a clash, they SHALL only say so, without naming the other
bookmark, because it can be private. The area SHALL preselect report-only until
an administrator's check has finished once. Without report-only, it SHALL ask
for confirmation and state that same-address redirects are updated in other
users' public bookmarks. Suggestions SHALL be left to the owners. The results
SHALL also list the domains that refused the checker. Each title SHALL open the
public bookmark on Codever in a new tab, marked with an icon.

#### Scenario: Start a check of public bookmarks

- **WHEN** an administrator confirms the start of a check
- **THEN** all public bookmarks are checked, except those excluded by their
  owners
- **AND** no private bookmark is checked or changed

#### Scenario: First check only reports

- **WHEN** an administrator runs a report-only check
- **THEN** the results show which links would be updated
- **AND** no bookmark has changed and no link update is in the audit log

#### Scenario: Check already running

- **WHEN** a second administrator starts a check while one is running
- **THEN** the API responds with HTTP 409 and the area shows the running check

#### Scenario: Bookmark became private

- **WHEN** an owner makes a bookmark private after an administrator's check
- **THEN** its result is no longer in the admin results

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
