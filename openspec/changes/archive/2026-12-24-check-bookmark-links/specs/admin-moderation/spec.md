## ADDED Requirements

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
SHALL also list the domains that refused the checker.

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
  Links and Audit log areas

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

The system SHALL record an audit entry for every unpublish, delete and
restore done through the admin API, including deletes started from ordinary
bookmark lists, with the time, the administrator's id and display name, the
action, the entry type and id, the owner id, and the entry's title and, for
bookmarks, URL. It SHALL also record an entry for every link an
administrator's link check updates, with the previous and the new URL and the
administrator who started the check. Audit entries SHALL be kept permanently
and SHALL NOT be changed by later actions except to mark a delete as restored.
The dashboard SHALL list them through `GET /api/admin/audit-log`, newest
first, paginated, with optional `action` and `type` filters; an unknown filter
value SHALL be rejected with HTTP 400.

#### Scenario: Unpublish is logged

- **WHEN** an administrator unpublishes a note
- **THEN** the audit log shows an unpublish entry with the administrator,
  the note title, its owner and the time

#### Scenario: Delete from an ordinary list is logged

- **WHEN** an administrator deletes another user's bookmark from search
  results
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
