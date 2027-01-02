## Why

Many people probably meet Codever through a public note, a bookmark or a
shared link. They see the content, but little tells them what Codever is or
that they can have a free account. Administrators can already write
notifications, but only for signed-in users.

## What Changes

- Notifications get a third audience: **Visitors (not signed in)**. Writing,
  preview, publication, correction, end and withdrawal work as today.
- Visitors see one such notification at a time, in a box at the bottom of the
  window, so the page they came to read doesn't move.
- Got it hides the notification in that browser.
- Signed-in users never see notifications for visitors, and visitors never
  see those for users.
- A new public endpoint returns the published notifications for visitors.

**Not included**: different messages per page, planned start dates, counting
views or clicks, and a notification for visitors and users at once.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-notifications`: a new audience, a public endpoint, and how visitors
  see and dismiss notifications

## Impact

- **codever-api**: a new value for the audience, a public route
  `GET /api/public/notifications`, and a stricter filter for signed-in users.
- **codever-ui**: a third choice in the form and list, and a box for visitors.
- **Dependencies and data migration**: none.
- **Privacy**: the browser stores the IDs of dismissed notifications. Codever
  learns nothing new about visitors. See the design for the policy wording.
- **Release**: builds on `add-admin-notifications` (PR #178). Merge and
  archive that change first.
