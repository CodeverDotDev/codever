## Context

`app.component` shows "What's New" when its fixed key is missing from
`acknowledgedNotifications` in the user's data. Got it adds the key through
`PATCH /api/personal/users/:userId/acknowledge-notification/:key`. Nothing
checks the age of the account, so new users see it too. The box disappears
even if saving fails.

The admin area has tabs, a permanent audit log and `ROLE_ADMIN` checks that
this change can reuse.

## Goals / Non-Goals

**Goals:**

- Publish a message to users without a deployment.
- Don't show new users news from before their time.
- Keep a record of what users were told and when, because some notices are
  legally relevant.

**Non-Goals:** emails, targeting of single users, planned starts, statistics,
and replacing the welcome message, which contains more than text.

## Decisions

### 1. A notification moves in one direction

Store `title`, `text`, `audience` (`existing` or `all`), `endsAt`,
`publishedAt`, `withdrawnAt` and timestamps in a `notifications` collection.
Derive the status instead of storing it: no `publishedAt` is a draft,
`withdrawnAt` is withdrawn, `endsAt` in the past is ended, otherwise it is
published.

A withdrawn or ended notification can't be published again; the administrator
writes a new one. This keeps `publishedAt` meaningful and the history true.
Only drafts can be deleted, because they were never shown to anyone.

Publish and withdraw with conditional updates, so that two administrators
can't both succeed.

### 2. Correct, but don't repeat

Title, text and end of a published notification can be corrected. Users who
dismissed it don't see it again. For news that everybody must see, the
administrator publishes a new notification; the form says so. The audience is
fixed on publication, because changing it later would show old news to people
who were deliberately left out.

### 3. "Existing" means the account is older than the publication

Compare `createdAt` of the user's data with `publishedAt`. Data without
`createdAt` is older than the timestamps, as in `terms-acceptance.service.js`.

Accepting the Terms of Service is not enough as a criterion: it says nothing
about which news the user has missed. A user from before the publication who
accepts the Terms afterwards sees both. That repeats little and misses nobody.

### 4. Reuse the stored dismissals

Use the notification ID as the key in `acknowledgedNotifications` and keep
the existing `PATCH` route. Dismissals then work on all devices, need no new
personal data and disappear with the account. Old keys stay and do no harm.

Hide the box only after the dismissal is saved. On failure keep it, show an
error and let the user try again.

### 5. The server decides who sees what

`GET /api/personal/users/:userId/notifications` returns the notifications
this user should see, oldest first. It uses `keycloak.protect()` and
`UserIdValidator.validateUserId(request)`, and returns only ID, title and
text. Audience, dates and the administrator stay in the admin API.

Load it with plain `HttpClient` and `Cache-Control: no-store`, not through
`HttpClientLocalStorageService`: a withdrawn notification must not come back
from a cache. Load it once per page load, after the Terms of Service are
accepted. Before that, the dialog has priority and the `PATCH` would be
refused with `TERMS_NOT_ACCEPTED`. If loading fails, show nothing and don't
disturb the user.

If the welcome message is also open, show only that one first.

### 6. Markdown, rendered as everywhere else

Use the existing `MarkdownService`, which sanitizes the HTML, for the box and
the preview. Both use the same component, so the preview is what users get.
Links to other sites open in a new tab. Links to Codever pages use the router,
so the app isn't reloaded. In the preview all links open in a new tab, so that
they can't discard the form.

### 7. Admin routes and audit log

Follow Router -> Service -> Model in a new `admin-notifications.router.js`
with `keycloak.protect('realm:ROLE_ADMIN')`, mounted below `/api/admin`.

Extend the audit actions with `publish-notification`,
`update-notification` and `withdraw-notification`, and the types with
`notification`. Record the title, but not the text, as for entries. Such
entries have no owner, so the audit log page must not show an empty owner
link. Drafts aren't recorded.

### 8. Remove the old box

Remove "What's New" from June 2026 together with its key. Whoever hasn't
dismissed it yet no longer sees it. It can be published again as a
notification if it is still wanted.

## Risks / Trade-offs

- **A mistake reaches all users at once.** Preview before publishing, a
  confirmation that names the audience, and withdrawal as the way back.
- **Users with an open tab see it only after the next page load.** That is
  enough for "when you next sign in".
- **A user who never signs in is never told.** The Privacy Policy allows this.
- **Two administrators edit the same notification.** The last save wins.
  Acceptable with one or two administrators.
- **Overlap with PR #177.** Both change the admin tabs, the audit entry model
  and the audit log page. PR #177 is merged and this change builds on it.

## Migration Plan

1. Deploy the API, then the UI. Nothing is shown until something is published.
2. Write the notice about the Privacy Policy as a draft and check the preview.
3. Publish it once version 2.1 is live, not before. Suggested text:

   > **We've updated our Privacy Policy**
   >
   > Version 2.1 explains what we store when public entries are reported or
   > moderated, and how we check the links of public bookmarks. You don't
   > need to do anything. [Read the Privacy Policy](/privacy-policy)

Rollback: deploy the previous version. The collection is then unused, and
dismissals are kept.
