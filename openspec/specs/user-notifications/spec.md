# user-notifications Specification

## Purpose

Administrators write, publish, correct and withdraw messages to users and
visitors of Codever without a deployment. They are shown one at a time until
they are dismissed: to signed-in users at the top of the page, to visitors at
the bottom of the window.

## Requirements

### Requirement: Administrators manage notifications

The admin dashboard SHALL have a Notifications area at
`/admin/notifications` that lists all notifications, newest first, with
title, status (draft, published, ended or withdrawn), audience, publication
and end. Every endpoint below `/api/admin/notifications` SHALL respond with
HTTP 403 and change nothing when the token or the `ROLE_ADMIN` realm role is
missing. `GET /api/admin/notifications` SHALL return HTTP 200 and
`{items, page, limit, total}`.

#### Scenario: Open the area
- **WHEN** an administrator opens Notifications in the admin dashboard
- **THEN** all notifications are listed with their status and audience

#### Scenario: Regular user
- **WHEN** a user without `ROLE_ADMIN` calls any of these endpoints
- **THEN** the API responds with HTTP 403 and returns no notification

### Requirement: Write and preview a draft

`POST /api/admin/notifications` SHALL create a draft and return HTTP 201 with
it. It SHALL accept only a title of 1 to 120 characters, a Markdown text of 1
to 2000 characters, an audience of `existing`, `all` or `visitors` (`existing`
if missing) and an optional end. Lengths SHALL count after trimming.
`PUT /api/admin/notifications/:id` SHALL change a draft and return HTTP 200.
`DELETE /api/admin/notifications/:id` SHALL delete a draft and return HTTP
204. Users SHALL NOT see drafts. The form SHALL offer a preview that looks
like the notification users will see.

#### Scenario: Save a draft
- **WHEN** an administrator saves a title and a text with a link
- **THEN** a draft for existing users is listed and no user sees it
- **AND** the preview shows the formatted text with the link

#### Scenario: Invalid input
- **WHEN** the title or text is blank or too long, the audience is unknown,
  the end is not a date, or other fields are sent
- **THEN** the API returns `ValidationError`/HTTP 400 and saves nothing

#### Scenario: Unknown notification
- **WHEN** an endpoint receives an ID that doesn't exist or is malformed
- **THEN** it returns `NotFoundError`/HTTP 404

### Requirement: Publish and withdraw

`POST /api/admin/notifications/:id/publish` SHALL publish a draft and
`POST /api/admin/notifications/:id/withdraw` SHALL withdraw a published
notification, both with HTTP 200 and the notification. Publishing SHALL
require a confirmation that names the audience. Withdrawn and ended
notifications SHALL NOT be shown to users or published again. Any other
change of status, and deleting anything but a draft, SHALL return HTTP 409
and change nothing. Publishing with an end in the past SHALL return
`ValidationError`/HTTP 400.

#### Scenario: Publish
- **WHEN** an administrator publishes a draft and confirms
- **THEN** it is shown to its audience from their next page load
- **AND** no deployment is needed

#### Scenario: Cancel the confirmation
- **WHEN** the administrator cancels the confirmation
- **THEN** the notification stays a draft

#### Scenario: Withdraw
- **WHEN** an administrator withdraws a published notification
- **THEN** users who haven't dismissed it no longer see it after their next
  page load
- **AND** it stays in the list as withdrawn

#### Scenario: End reached
- **WHEN** the end of a published notification has passed
- **THEN** users no longer see it and the list shows it as ended

#### Scenario: Two administrators publish at once
- **WHEN** two administrators publish the same draft at the same time
- **THEN** one succeeds, the other gets HTTP 409, and it is published once

### Requirement: Correct a published notification

`PUT /api/admin/notifications/:id` SHALL allow changes to title, text and end
of a published notification. Changing its audience, or anything in an ended or
withdrawn notification, SHALL return HTTP 409 and change nothing. An end in the
past SHALL return `ValidationError`/HTTP 400; withdrawing is the way to stop a
notification. A correction SHALL NOT show the notification again to users who
dismissed it, and the form SHALL say so.

#### Scenario: Fix a typo
- **WHEN** an administrator corrects the text of a published notification
- **THEN** users who haven't dismissed it see the new text
- **AND** users who dismissed it don't see it again

### Requirement: Record notification changes in the audit log

The system SHALL add an entry to the audit log when a notification is
published, withdrawn or corrected after publication, with the action, its ID
and title, the administrator and the time. The audit log SHALL be filterable
by these actions and by the type `notification`. Changes to drafts SHALL NOT
be recorded.

#### Scenario: Publication is logged
- **WHEN** an administrator publishes a notification
- **THEN** the audit log shows its title, the administrator and the time,
  without an owner

### Requirement: Show notifications to the right users

`GET /api/personal/users/:userId/notifications` SHALL return HTTP 200 with
`{items: [{id, title, text}]}`: the published notifications for this user that
they haven't dismissed, oldest first. Notifications for existing users SHALL
be included only if the user's account was created before the publication, or
has no creation time. Notifications for visitors SHALL NOT be included.
Without a token the response SHALL be HTTP 403, and
with the token of another user `UseridValidationError`/HTTP 401.

#### Scenario: Existing user
- **WHEN** a user registered before a notification for existing users was
  published and next loads a page
- **THEN** the notification is shown at the top of the page

#### Scenario: New user
- **WHEN** a user registers after that publication
- **THEN** the notification is never shown to them

#### Scenario: Notification for all users, including new ones
- **WHEN** a user registers after a notification for all users was published
- **THEN** it is shown to them as long as it is published

#### Scenario: Visitor
- **WHEN** a visitor who is not signed in opens Codever
- **THEN** no notification for users is shown

#### Scenario: Notification for visitors
- **WHEN** a notification for visitors is published and a user is signed in
- **THEN** it is not shown to them, however old their account is

### Requirement: One notification at a time

For signed-in users, the web app SHALL show only the oldest notification, on
every page, and the next one after it is dismissed. It SHALL wait until the
user has accepted the current Terms of Service and dismissed the welcome
message. Markdown SHALL be shown formatted and without scripts. If
notifications can't be loaded, the page SHALL work as usual without them.

#### Scenario: Two notifications
- **WHEN** two notifications are published for a user
- **THEN** the older one is shown first
- **AND** the other one appears after Got it

#### Scenario: Terms not accepted yet
- **WHEN** the dialog for accepting the Terms of Service is open
- **THEN** no notification is shown until the user has accepted them

### Requirement: Dismiss a notification

For signed-in users, Got it SHALL hide a notification permanently and on all
devices of the user. It SHALL disappear only after the dismissal is saved.

#### Scenario: Got it
- **WHEN** a user chooses Got it
- **THEN** the notification disappears and stays hidden after a reload and on
  other devices

#### Scenario: Saving fails
- **WHEN** the dismissal can't be saved
- **THEN** the notification stays visible with an error, and the user can try
  again

### Requirement: Public notifications for visitors

`GET /api/public/notifications` SHALL return HTTP 200 with
`{items: [{id, title, text}]}`: the published notifications for visitors,
oldest first. It SHALL need no token and SHALL never return drafts, ended or
withdrawn notifications, or those for signed-in users. The response MAY be
cached for up to 60 seconds.

#### Scenario: Only notifications for visitors
- **WHEN** notifications for existing users, all users and visitors are
  published and the endpoint is called
- **THEN** only the one for visitors is returned, with its ID, title and text

#### Scenario: Withdrawn
- **WHEN** a notification for visitors was withdrawn more than a minute ago
- **THEN** it is no longer returned

### Requirement: Show notifications to visitors

The web app SHALL show visitors who are not signed in the oldest notification
for visitors that was not dismissed in this browser, and the next one after
it is dismissed. It SHALL appear at the bottom of the window without moving
the content or taking the focus, and take at most 40% of the window's height.
It SHALL NOT appear on the registration, Terms of Service and Privacy Policy
pages. If notifications can't be loaded, the page SHALL work as usual.

#### Scenario: Visitor reads a public note
- **WHEN** a visitor opens a public note and a notification for visitors is
  published
- **THEN** it is shown at the bottom and the note doesn't move

#### Scenario: Privately shared link
- **WHEN** a visitor opens a link that a user shared privately
- **THEN** the notification is shown there too

#### Scenario: Long text on a phone
- **WHEN** the text needs more than 40% of the window's height
- **THEN** it scrolls inside the box, and Got it stays visible

#### Scenario: Registration page
- **WHEN** the visitor opens the registration page
- **THEN** no notification is shown there

#### Scenario: Visitor signs in
- **WHEN** the visitor signs in
- **THEN** notifications for visitors are no longer shown

### Requirement: Dismiss a notification as a visitor

For visitors, Got it SHALL hide a notification at once and remember its ID in
the browser. The ID SHALL NOT be sent to the server. IDs of notifications that
are no longer published SHALL be removed from the browser.

#### Scenario: Got it
- **WHEN** a visitor chooses Got it and reloads the page
- **THEN** the notification stays hidden in this browser

#### Scenario: Storage is not available
- **WHEN** the browser doesn't allow storage and the visitor chooses Got it
- **THEN** the notification disappears without an error until the next page
  load
