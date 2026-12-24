## Context

The API is one Express app without background jobs. What matters here:

- `common/outbound/fetch-public-page.js` and `public-url.guard.js` protect
  server requests against private addresses, at every redirect and at connect
  time. `fetchPublicPage` hides the redirect chain, treats pages over 2 MB as
  errors and downloads the page.
- Bookmarks have a unique index on `location` + `userId`, and the validator
  allows only one public bookmark per `location` across all users.
- `PUT /api/admin/bookmarks/:id` already lets administrators edit public
  bookmarks, but without an audit entry. It stays as it is.
- Bookmark lists come from many queries (search, feed, collections, MCP).
- `cleanupDeletedBookmarks` runs for most deletes, but not for
  `deletePrivateBookmarksByTag`.

In a sample of 250 public links, 3 worked with GET but not with HEAD. Of 10
unknown host names, 7 had a living parent domain or gave no clear answer.

## Goals / Non-Goals

**Goals:**

- One checker for administrators and users that survives restarts.
- Wrong results lean towards "can't tell", never towards "dead".
- No harm to other sites, to Codever's reputation, or to the running app.

**Non-Goals:**

- A general job system, a schedule, checks from the user's browser, or
  private bookmarks.
- Recognizing parked domains or pages that lost their content.

## Decisions

### Collections

| Collection | One document per | Main fields |
|---|---|---|
| `link_check_results` | bookmark | `bookmarkId`, `userId`, `location`, `result`, `reason`, `newLocation`, `clash`, `failures[]`, `checkedAt`, `previousLocation`, `rejectedLocations[]`, `excluded`, `admin` |
| `link_check_runs` | check | `scope` (`all` or `user`), `userId`, `reportOnly`, `startedBy`, `state`, counts, `bookmarkIds[]`, `cursor`, `leaseUntil` |
| `link_check_excluded_sites` | user | `userId`, `hosts[]` |
| `link_check_domains` | domain | `nextRequestAt`, `requests[]`, `refusals`, `blockedUntil` |

- A result whose `location` differs from the bookmark's current link counts as
  not checked. That covers edits during and after a check.
- `admin` holds what the latest administrator's check found. Without it, the
  admin area would show results of checks that users started themselves.
- `requests[]` holds the times of the requests of the last 24 hours. A counter
  per day would allow 600 requests around midnight.
- Making a bookmark private deletes its result.
- `failures[]` holds the dates of suspect checks, at least 24 hours apart. Dead
  needs 3 entries spanning 14 days. A dead link stays dead when a later check
  can't tell.
- Partial unique indexes allow one active check per user and one for
  administrators.
- Results are per bookmark, not per link. Only one public bookmark can have a
  given link, so there is nothing to share.

### A flag on the bookmark for the badge

`linkMayBeDead` on the bookmark, set only while the link is dead. It reaches
every list without touching the queries. Updates use `timestamps: false`, as in
the moderation service.

- The request mapper drops the field, so clients can't set it.
- `updateBookmark` (personal and admin) removes it when `location` changes or
  the bookmark becomes private; so does unpublish.
- A check only touches bookmarks that are public at that moment: the filter of
  each update contains `public: true` and the old `location`.

*Alternative:* join the results in each query. Too many places, slower lists.

### Worker inside the API process

`bin/www` starts a worker; `app.js` doesn't, so tests stay free of it. It polls
every 30 seconds for active checks and takes a lease of 2 minutes on one,
renewed while it works. After a restart, the lease expires and the check goes
on from `cursor`. With several API processes, the lease prevents double work.

- At most 5 links at the same time, over all checks.
- The check stores its bookmarks when it starts, longest unchecked first, and
  works through them in batches of 100.
- Up to 20 checks run side by side and share the 5 slots, so an administrator's
  check doesn't hold up users.
- Links of the same domain wait in one queue, others go ahead.
- Right before each request, the worker makes sure that the bookmark is still
  public, has the same link and isn't excluded, because links can wait for
  minutes.
- While a check is paused, none of its links is requested. The worker
  cancels a reservation if a pause started while it was being acquired.
  A replacement worker resumes the pause with the stored `lookupDeadline`. If
  that is over, it tries the lookup once more before the check fails.

*Alternatives:* a cron job outside the app (no progress or start button without
more plumbing), or a job library such as Agenda (a new dependency for one job).
A schedule can later simply create a check.

### Opening a link

`common/outbound/check-link.js`, next to `fetchPublicPage`, uses the same guard
and agents:

1. Rule out internal and unsupported links by their text: private IP address,
   no dot, private ending, not `http(s)`, port other than 80 or 443.
2. GET with redirects off, up to 5 hops, 10 seconds each. Repeat step 1 for each
   target. The connection is closed as soon as the headers arrive. HEAD is not
   used, because some sites answer it wrongly.
3. Return the chain of status codes and addresses. A separate pure function
   turns it into a result, so all rules can be unit tested without a network.

A blocked private address (`EBLOCKEDADDRESS`) is "internal". The user agent is
`CodeverLinkCheck/1.0 (+https://www.codever.dev/link-check)`, a short public
page.

### Is the whole domain gone?

Only for a host the DNS reports as not existing:

1. Look up name servers for each parent with at least two labels. If one
   exists or the answer is unclear (`SERVFAIL`, timeout), it is "can't tell".
2. If none exists, look up two domains that surely exist
   (`LINK_CHECK_CONTROL_DOMAINS`, by default `wikipedia.org` and `iana.org`).
   If either fails, pause the check and try again every 5 minutes, for up to an
   hour.
3. Otherwise the link is suspect.

`co.uk` counts as an existing parent, so a dead `example.co.uk` stays "can't
tell". That errs on the safe side and avoids a dependency on the public suffix
list. A company domain that isn't registered publicly looks the same as a dead
one; only excluding the site helps there.

### Not looking like an attacker

A company firewall that sees many requests from one address may block it. The
website and the checker share that address, so a block could also cut off the
company's employees from Codever. Therefore:

- Unknown host names cause a name lookup but no connection, and clearly
  internal ones cause neither. Most intranet links never reach the company.
- The pause, the daily limit and refusals are stored in `link_check_domains`.
  They count per domain, over all checks and restarts, because one firewall
  usually stands before all subdomains.
- "Domain" is the last two labels, or three for a short list of shared endings
  such as `co.uk` and `github.io`.
- A timeout, reset or refused connection counts as a refusal, because firewalls
  often drop requests silently.
- One ordinary GET per hop, no retries, no other ports, no guessed addresses.
- `LINK_CHECK_BLOCKED_DOMAINS` in the configuration lists domains that are never
  requested, for sites that ask for it.

*Alternative:* send checks from a second IP address. That protects the website
best, but needs a second server or proxy. It can be added later without other
changes, because all requests go through one module.

### Updating a link

One function applies an automatic update, a replacement or an undo: check for a
clash (own bookmark, private ones included, or public bookmark of anybody),
update with a filter on the old `location`, and treat a duplicate key error as a
clash. Automatic updates and undo keep `updatedAt`; a replacement by the owner
changes it, like any edit. In an administrator's check, each automatic update
writes an audit entry with the new action `update-link` and
`summary.previousLocation`.

An automatic update stores the undo information and the audit entry before it
changes the bookmark. A crash in between leaves at most an audit entry for an
update that didn't happen, never an update that nobody can trace or undo.
The result's unique bookmark id and `repairRunId` let one run claim a repair.
Another run checking the old address cannot overwrite or remove that claim.
A leftover result about an old link, for example after an edit during a check,
is cleared by the next check, unless an active run is repairing the link.

An undone or dismissed address goes into `rejectedLocations`.
Exclusions hide undo without clearing `previousLocation`. Removing the last
applicable exclusion makes undo available again if the link hasn't changed.

A report-only check skips this function and the flag, and stores the new address
in the result. The owner then sees it as a suggestion and can already accept it.

### Routes

Router -> Service -> Model, with services in `routes/users/link-checks/` and
`routes/admin/`:

- Personal: `/api/personal/users/:userId/link-checks`, with
  `keycloak.protect()`, `UserIdValidator.validateUserId` and the terms guard
  like the other personal routes.
- Results are read per group (`dead`, `suspect`, `suggestions`, `updated`,
  `unclear`), as the page shows them. Links that work are in no group, because
  a list of them would only be noise.
- Admin: `/api/admin/link-checks`, with `ROLE_ADMIN`. Results are joined with
  bookmarks that are public now.
- Conflicts use a new `LinkCheckConflictError`, mapped to 409 in `app.js`.

### UI and caching

- Lazy-loaded page `/dashboard/link-check` and admin tab `links`.
- Progress is polled every 5 seconds while a check runs and the tab is visible.
- None of the new GET calls is cached in localStorage. After an action, and when
  a check finishes, the page calls `invalidateEntryCaches('bookmark')`, because
  the history is cached and contains links.
- Links from results open with `rel="noopener noreferrer"`.

## Risks / Trade-offs

- **A firewall may still block Codever.** The limits make it unlikely, not
  impossible. The first administrator's check is report-only and lists the
  domains that refused. Known company domains go into
  `LINK_CHECK_BLOCKED_DOMAINS` before it.
- **Checks take long.** At 5 seconds per request, 300 links of one domain need
  25 minutes. The page says so and doesn't have to stay open.
- **Dead links need several manual checks** until a schedule exists.
- **A public link can still trigger an action when opened.** Anyone can open it
  already, so the check adds little.
- **The server may be refused more often than a home connection.** This only
  leads to more "can't tell".
- **Privacy Policy**: decided with the owner on 2026-12-23 not to change it with
  this release, because version 2.0 was published the day before. The text below
  is added with the next change of the policy. A new policy version alone
  doesn't ask users to accept the Terms again; only a new Terms version does.

  > **Link checks:** We open the links of public bookmarks to find pages that
  > moved or no longer exist, and store the result with the bookmark. The sites
  > see our server's address, but not who saved the link. If an administrator's
  > check updates a link, we record the old and the new link.

## Migration Plan

1. Run the index script for the new collections, then deploy the API and UI.
2. Put known company domains into `LINK_CHECK_BLOCKED_DOMAINS`.
3. Try "Check my public links" with one account, then run the administrator's
   check as report-only and look at the results before the first real one.
4. Rollback: deploy the previous version. The new collections and the flag are
   ignored. Updated links can be restored from `previousLocation`.
