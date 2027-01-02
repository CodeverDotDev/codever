## Context

`add-admin-notifications` stores notifications with an audience of `existing`
or `all`, both for signed-in users. Dismissals are stored in the user's
account, which visitors don't have. The UI knows at startup whether somebody
is signed in, because Keycloak is checked before the app starts.

## Goals / Non-Goals

**Goals:** tell visitors what Codever offers, without disturbing what they
came to read, and manage these messages in the same place as the others.

**Non-Goals:** advertising, tracking, or a general tool for campaigns.

## Decisions

### A third audience instead of a separate feature

`visitors` joins `existing` and `all` in the same model, form, list and audit
log. The audience stays fixed after publication. `all` still means all users
with an account, as its label says.

### The server keeps the audiences apart

The public endpoint asks the database only for `audience: 'visitors'`. It
never loads other notifications and filters them later.

The filter for signed-in users must change too. It now lets everything through
that isn't `all` if the account is older than the publication, so it would
show visitor notifications to existing users. It will name `existing` and
`all` explicitly.

### A public endpoint with a short cache

`GET /api/public/notifications` returns `{items: [{id, title, text}]}`,
oldest first, with `Cache-Control: public, max-age=60`. It needs no token and
ignores one. A withdrawal can therefore take a minute longer to have an
effect. The query is small and there are few notifications, so no further
cache is needed.

### At the bottom of the window

The notification arrives after the page is visible. At the top it would push
the content down while somebody is reading. A box fixed to the bottom avoids
that. It takes at most 40% of the height and scrolls inside, so it can't cover
a phone screen, and the page gets the same space at its end, so nothing stays
hidden behind it. It doesn't take the focus.

The box is sticky, not fixed: it then takes its own space at the end of the
page, and no script has to measure it.

*Alternative:* the top of the page, as for signed-in users. More consistent
and more visible, but the content jumps on every first visit.

### Not on every page

The box isn't shown on the registration, Terms of Service and Privacy Policy
pages. People there are already registering or reading something important.

It is shown on links that somebody shared privately. Those visitors were sent
there by a Codever user and are likely to be interested.

### Dismissals in the browser

Got it stores the ID in localStorage and hides the box at once. IDs that the
API no longer returns are removed, so the list stays short. If storage isn't
available, the box stays hidden until the next page load. Somebody who clears
the browser data or uses another device sees the notification again.

The app clears localStorage when its cache version changes. It keeps this key,
as it keeps drafts, so that dismissed notifications don't come back.

Section 8 of the Privacy Policy says that localStorage keeps preferences and
similar data, but doesn't name dismissed messages. Add "dismissed messages" to
the next policy update instead of publishing a version only for this. The IDs
say nothing about a person and are never sent to the server.

### Not in search results

The box gets `data-nosnippet`, so that Google doesn't show its text as the
description of every public page.

### No counting

Codever doesn't record who sees or clicks a notification. Whether it helps can
only be judged roughly, by comparing registrations before and after.

## Risks / Trade-offs

- **Visitors find it annoying.** One at a time, dismissible, at the bottom,
  and an end date is recommended.
- **Regular visitors see it again on each device.** Accepted without an
  account.
- **Going back to an older API version** would show published visitor
  notifications to existing users. Withdraw them first.
- **A permanent line may work better.** If the message rarely changes, a
  small "What is Codever?" line on public entries needs no upkeep and can't
  be dismissed. That would be a separate change; both can exist.

## Migration Plan

1. Deploy the API, then the UI. Nothing is shown until something is published.
2. Publish a first notification with an end date. Suggested text:

   > **Like what you found? Keep it.**
   >
   > Codever keeps your bookmarks, notes and code snippets in one place, and
   > it's free and open source. [Create an account](/register) or
   > [see how it works](/howto).

**Rollback:** withdraw the visitor notifications, then go back to the older
version.
