## Why

The "What's New" box is part of the main page template. Every new message
needs a code change and a deployment, and the box also greets brand-new users
with old news.

The first use is waiting: version 2.1 of the Privacy Policy comes with PR
#177, and section 11 promises to tell users about material changes "when you
next sign in or by email". Keycloak can't send such an email, and Proton isn't
made for bulk mail, so a notice in Codever is the simplest way.

## What Changes

- Administrators get a Notifications area at `/admin/notifications` to
  write, preview, publish, correct and withdraw notifications.
- A notification has a title, a text in Markdown, an optional end and an
  audience: existing users (default) or all users, including new ones.
  Existing users are those whose account is older than the publication, so
  new users don't get news from before their time.
- Signed-in users see one notification at a time at the top of the page and
  dismiss it with Got it, on all their devices. It waits until they have
  accepted the current Terms of Service.
- Publishing, withdrawing and correcting a published notification are
  recorded in the audit log.
- The hard-coded "What's New" box is removed. The welcome message for new
  users stays in the code.

Out of scope:

- Emails, push messages and notifications for single users or groups.
- Notifications for visitors who are not signed in.
- Statistics about who has seen or dismissed a notification.
- A planned start: an administrator publishes when it is time.

## Capabilities

### New Capabilities

- `user-notifications`: administrators manage notifications, and signed-in
  users see and dismiss them

### Modified Capabilities

None. `add-community-content-moderation` already modifies the access
and audit log requirements of `admin-moderation`, so this change only adds its
own.

## Impact

- **codever-api**: new admin routes below `/api/admin/notifications` and one
  new personal route, `GET /api/personal/users/:userId/notifications`. The
  existing route for acknowledging a notification is reused. No public routes.
- **codever-ui**: a new admin area, a notification box in the main page and
  new action and type filters in the audit log.
- **Mongoose models**: a new `Notification` model, and new values for the
  action and type of audit entries. No data migration.
- **Dependencies**: none.
- **Privacy**: no new personal data. Codever already stores which notices a
  user has dismissed, and the Privacy Policy says so.
- **Release**: builds on `add-community-content-moderation` (PR #177, merged).
  Deploy both together, so the notice about the Privacy Policy can be
  published right after.
