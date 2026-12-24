# bookmark-link-check Specification

## Purpose

Finds bookmarks whose links moved or no longer work, repairs the safe cases
automatically, and lets owners decide about everything else, without
mistaking links that only work in a private network for dead ones.

## Requirements

### Requirement: Only public bookmarks are checked

Checks SHALL cover public bookmarks only, whoever starts them. The link of a
private bookmark SHALL NOT be requested, looked up, updated or shown in any
result, and a private bookmark SHALL have no badge from a check.

#### Scenario: User has private bookmarks
- **WHEN** a user with public and private bookmarks starts a check
- **THEN** only the public ones are checked

#### Scenario: Bookmark becomes private
- **WHEN** the owner makes a bookmark with a dead link private
- **THEN** its badge disappears and it is no longer in any result

### Requirement: Users check their own public links

A logged-in user SHALL be able to start a check of their own public bookmarks
from the "Check my public links" page, through
`POST /api/personal/users/:userId/link-checks/runs`. The API SHALL respond with
HTTP 202 and the state of the check, and the check SHALL continue in the
background.

- While a check of the user is running, or less than 24 hours after the last
  one started, the API SHALL respond with HTTP 409 and start nothing.
- A request for another user's id SHALL be rejected with HTTP 401.

#### Scenario: Start a check
- **WHEN** a user starts a check
- **THEN** the API responds with HTTP 202
- **AND** the user's public bookmarks are checked, and nobody else's

#### Scenario: Start again too soon
- **WHEN** a user starts a second check an hour after the first
- **THEN** the API responds with HTTP 409 and no link is requested
- **AND** the page shows when the next check is possible

### Requirement: Progress of a check

The state of the latest check SHALL be available through
`GET /api/personal/users/:userId/link-checks/runs/latest`: whether it is
running, paused, finished, stopped or failed, when it started, how many
bookmarks it covers, how many are done, and the count per result. The page
SHALL show it and update it while the check is running. The user SHALL be able
to stop a running check through `POST .../runs/latest/stop`; results found so
far SHALL be kept. A check SHALL continue where it left off after a restart of
the server.

#### Scenario: Leave and come back
- **WHEN** a user starts a check, closes the page and opens it again later
- **THEN** the page shows the current progress or the finished results

#### Scenario: Server restarts during a check
- **WHEN** the server restarts while a check is running
- **THEN** the check continues with the bookmarks not checked yet

#### Scenario: No check yet
- **WHEN** a user who never started a check opens the page
- **THEN** the API responds with HTTP 200 and no check
- **AND** the page explains what a check does and offers to start one

### Requirement: Results of a check

Each checked bookmark SHALL get exactly one result, with a reason in plain
words:

| Result | When |
|---|---|
| works | the page loads, directly or with a temporary redirect |
| moved, same address | see "Same-address redirects are repaired" |
| moved, different address | all redirects are permanent, any other target |
| suspect | 404, 410, or the whole domain no longer exists |
| dead | see "A link is dead only after repeated failures" |
| internal | see "Links into private networks" |
| can't tell | everything else |

- HTTP 301 and 308 SHALL count as permanent redirects, all others as temporary.
- A redirect that ends in 404 or 410 SHALL be suspect.
- 401, 403, 429, 5xx, timeouts, connection and certificate errors, failed name
  lookups and redirect loops SHALL be "can't tell".
- Links that are not `http` or `https` SHALL be "can't tell" and SHALL NOT be
  requested.

#### Scenario: Site blocks the checker
- **WHEN** a site answers a check with HTTP 403
- **THEN** the result is "can't tell" with the reason that the site refused
  the check

#### Scenario: Temporary redirect
- **WHEN** a link redirects with HTTP 302 to a page that loads
- **THEN** the result is "works" and no new link is suggested

#### Scenario: Permanent redirect to a missing page
- **WHEN** a link redirects with HTTP 301 to a page that answers 404
- **THEN** the result is "suspect"

### Requirement: Links into private networks

A link that can only work inside a private network SHALL get the result
"internal", which SHALL never lead to "dead", a badge or a suggestion.

- Links to private or local IP addresses, `localhost`, host names without a
  dot, and host names with an ending reserved or commonly used for private
  networks (at least `.local`, `.internal`, `.corp`, `.lan`, `.home`,
  `.intranet` and `.private`) SHALL be "internal" without being requested or
  looked up.
- A host name that leads to a private or local IP address SHALL be "internal"
  and SHALL NOT be connected to. The same SHALL apply to every redirect target.
- When a host name is unknown but a parent domain exists, the result SHALL be
  "can't tell" with the reason "Not found on the internet. It may only work in
  your company network", and the page SHALL offer to exclude the site right
  there.

#### Scenario: Intranet host name
- **WHEN** a bookmark links to `http://wiki/start`
- **THEN** the result is "internal" and no request or name lookup is made

#### Scenario: Company wiki known only inside the company
- **WHEN** `wiki.example.com` is unknown on the internet and `example.com`
  exists
- **THEN** the result is "can't tell" with the company network reason
- **AND** repeated checks never make it "dead"

#### Scenario: Public name with a private address
- **WHEN** a host name leads to `10.1.2.3`
- **THEN** the result is "internal" and the server does not connect to it

### Requirement: Broken name lookup doesn't produce results

Before a link is recorded as suspect because its whole domain is unknown, the
checker SHALL confirm that it can look up a domain known to exist. If it
can't, the check SHALL pause, SHALL NOT start further requests, SHALL NOT
record results for unknown host names, and SHALL try again later. If lookups
don't recover within an hour, the check SHALL end as failed and keep the
results found before. A server restart SHALL NOT reset this deadline.

#### Scenario: Server restarts during a pause
- **WHEN** the server restarts 55 minutes into a lookup outage
- **THEN** no requests start while the outage continues
- **AND** the check fails after 5 more minutes if lookups still fail

#### Scenario: Server restarts after the deadline
- **WHEN** the server restarts more than an hour after a lookup outage began
- **THEN** the check goes on if lookups work, and fails if they don't

#### Scenario: The server's name lookup breaks during a check
- **WHEN** every name lookup starts to fail while a check is running
- **THEN** the check is shown as paused
- **AND** no bookmark becomes suspect because of it

#### Scenario: Name lookup recovers
- **WHEN** name lookups work again after 10 minutes
- **THEN** the check continues with the links it could not judge

### Requirement: A link is dead only after repeated failures

A link SHALL become "dead" only when at least 3 checks found it suspect, at
least 24 hours apart from each other and with at least 14 days between the
first and the latest. A check that finds the link working or moved SHALL reset
this. "Can't tell" SHALL neither count as a failure nor reset it.

#### Scenario: Three failures over two weeks
- **WHEN** checks on days 1, 8 and 15 find a link suspect
- **THEN** it is "dead" after the third check

#### Scenario: Failures in quick succession
- **WHEN** three checks within one day find a link suspect
- **THEN** it stays "suspect"

#### Scenario: Link works again
- **WHEN** a dead link works in a later check
- **THEN** its result is "works" and the badge disappears

### Requirement: Same-address redirects are repaired

When all redirects are permanent, the page loads, and the new link differs
only by `https` instead of `http`, by a leading `www.` or by a trailing slash,
the bookmark's link SHALL be updated automatically. This SHALL apply to the
user's own public bookmarks in their check, and to public bookmarks of all
users in an administrator's check, unless that check is report-only.

- The part after `#` in the old link SHALL be kept.
- The previous link SHALL be kept for undo.
- The bookmark's last-edited date and all its other content SHALL stay the
  same.
- When the owner already has a bookmark with the new link, or any other public
  bookmark has it, nothing SHALL be updated. The owner SHALL get a suggestion
  that states the clash.
- When the owner changed the link while the check was running, nothing SHALL be
  updated.

#### Scenario: http becomes https
- **WHEN** `http://example.com/a#top` redirects with HTTP 301 to
  `https://www.example.com/a/`, which loads
- **THEN** the link becomes `https://www.example.com/a/#top`
- **AND** the bookmark's last-edited date is unchanged

#### Scenario: Switch from https to http
- **WHEN** `https://example.com` redirects permanently to `http://example.com`
- **THEN** the link is not updated automatically and the new link is suggested

#### Scenario: Owner already has the new link
- **WHEN** the owner has one bookmark with the old and one with the new link
- **THEN** both stay unchanged
- **AND** the page shows the clash

#### Scenario: Two checks repair the same link
- **WHEN** an administrator and the owner check the same permanent move
  concurrently
- **THEN** only one update takes effect
- **AND** the owner can undo it

### Requirement: Moves to a different address are only suggested

For "moved, different address", the page SHALL show the old and the new link
in full, and the owner SHALL be able to accept or dismiss the suggestion. The
bookmark SHALL NOT change until the owner accepts. A dismissed link SHALL NOT
be suggested again for that bookmark.

#### Scenario: Domain was sold
- **WHEN** a link redirects permanently to a page on an unrelated domain
- **THEN** the bookmark keeps its link and the owner sees the suggestion

#### Scenario: Dismiss a suggestion
- **WHEN** the owner dismisses a suggestion and checks again later
- **THEN** the same new link is not suggested again

### Requirement: Owners handle the results

`GET /api/personal/users/:userId/link-checks/results` SHALL return the results
of the user's own public bookmarks, paginated, with an optional `result` filter;
an unknown filter value SHALL be rejected with HTTP 400. The page SHALL group
them by what needs attention: dead, suspect, suggestions, updated links, and
links that could not be checked. Links that work SHALL only be counted, not
listed, unless they were updated and can be undone. When all links work, the
page SHALL say so.

The title of each listed bookmark, including excluded ones, SHALL open the
bookmark on Codever in a new tab, marked with an icon.

For each listed result, the owner SHALL be able to open the link in a new tab,
edit or delete the bookmark, and:

- replace the link, through `PATCH .../results/:bookmarkId/link` with a
  `location`: HTTP 200 on success, HTTP 400 for a link that is not `http` or
  `https`, and HTTP 409 when it clashes with an existing bookmark;
- dismiss a suggested link, through `POST .../results/:bookmarkId/dismiss`:
  HTTP 204;
- undo the last replacement or automatic update, through
  `POST .../results/:bookmarkId/undo`: HTTP 200, or HTTP 409 when the previous
  link clashes or the link was changed since. The undone link SHALL NOT be
  applied automatically again.

A bookmark that doesn't exist or belongs to someone else SHALL be answered
with HTTP 404. The page SHALL state that checks run from the internet, so
links into a company network can't be judged.

#### Scenario: Most links work

- **WHEN** a check found 40 links that work and 1 that is suspect
- **THEN** the page lists only the suspect link
- **AND** it shows how many links work

#### Scenario: Accept a suggestion
- **WHEN** the owner accepts a suggested link
- **THEN** the bookmark has the new link everywhere in the app
- **AND** the owner can undo it

#### Scenario: Undo an automatic update
- **WHEN** the owner undoes an update made by an administrator's check
- **THEN** the bookmark has its previous link again
- **AND** later checks don't apply the same update

#### Scenario: Result of another user's bookmark
- **WHEN** a user calls one of these actions with another user's bookmark id
- **THEN** the API responds with HTTP 404 and nothing changes

### Requirement: Exclude links and sites from checks

The owner SHALL be able to exclude a single bookmark ("works for me") and a
whole site ("don't check this site"), and to reverse both on the page.

- A site SHALL be a host name including its subdomains, so excluding
  `example.com` also covers `wiki.example.com`. The page SHALL offer the host
  name of the link and let the owner shorten it to the domain.
- It SHALL apply to all current and future bookmarks of that owner, not to
  other users.
- Excluded links SHALL NOT be requested by any check, including an
  administrator's, and SHALL have no badge, result or suggestion. This SHALL
  also apply to exclusions made while a check is running.
- A redirect to an excluded site SHALL NOT be followed. The result SHALL be
  "can't tell".
- The page SHALL also have a field to exclude any site, whether or not a check
  has found a link on it, so that it can be excluded before the first check.
- The page SHALL list what is excluded. An exclusion that was just removed SHALL
  stay in the list, marked as removed, with a way to set it again.
- An invalid host name SHALL be rejected with HTTP 400.
- Changing the link of an individually excluded bookmark SHALL end its
  exclusion.

#### Scenario: Exclude a company site
- **WHEN** a user excludes `wiki.example.com` from the result of one bookmark
- **THEN** the results of all the user's bookmarks on that site disappear
- **AND** later checks don't request any of them

#### Scenario: Re-include a repaired link
- **WHEN** an owner excludes a repaired bookmark or its site
- **THEN** undo is unavailable while any applicable exclusion remains
- **AND** removing the last exclusion restores undo for the unchanged link

#### Scenario: Exclude a site before the first check

- **WHEN** a user who never checked their links enters `wiki.example.com` in
  the field and then starts a check
- **THEN** no link on `wiki.example.com` is requested

#### Scenario: Administrator's check respects exclusions
- **WHEN** an administrator starts a check and an owner excluded the site of a
  public bookmark
- **THEN** that bookmark is skipped

### Requirement: Badge for dead links

A public bookmark with a dead link SHALL show a "link may be dead" badge to
everyone, wherever bookmark cards are shown. Dead bookmarks SHALL NOT be
deleted, unpublished or hidden automatically. The badge SHALL disappear when
the link works again, is changed, or is excluded.

#### Scenario: Visitor sees a dead public bookmark
- **WHEN** a visitor opens a list with a public bookmark whose link is dead
- **THEN** its card shows the badge, and the link still opens

#### Scenario: Owner fixes the link
- **WHEN** the owner edits the bookmark and saves another link
- **THEN** the badge is gone

### Requirement: Considerate requests

The checker SHALL NOT behave like a scanner, so that sites and company
firewalls have no reason to block Codever. All limits SHALL count for a domain
together with its subdomains, and across all checks running at the same time:

- at most one request at a time, with at least 5 seconds in between;
- at most 300 requests within 24 hours; links beyond that SHALL be left for a
  later check, which SHALL start with the links not checked for the longest
  time;
- after 3 refusals in a row (HTTP 401, 403 or 429, or a dropped connection),
  or a single HTTP 429, no request for the next 30 days.

Every link SHALL be opened with one ordinary page request per redirect step,
and never tried again within the same check. Only the standard web ports 80 and
443 SHALL be used; a link with another port SHALL be "can't tell" without being
requested. The checker SHALL identify itself as Codever with a link to a page
that explains the checks and how a site can ask not to be checked. Requests
SHALL NOT carry cookies or any information about the bookmark's owner.
Administrators' checks and users' checks SHALL NOT noticeably slow down the
rest of the app.

A link left out because of these limits SHALL be "can't tell" with that reason.

#### Scenario: Many bookmarks on one site
- **WHEN** a check covers 200 bookmarks of the same domain
- **THEN** they are requested one after the other, at least 5 seconds apart

#### Scenario: Company firewall refuses the checker
- **WHEN** three hosts below `example.com` in a row answer with HTTP 403
- **THEN** no host below `example.com` is requested for 30 days, by any check
- **AND** the links left out are "can't tell", not "suspect"

#### Scenario: Unusual port
- **WHEN** a bookmark links to `https://example.com:8443/admin`
- **THEN** the result is "can't tell" and no request is made

### Requirement: Check data ends with the bookmark

Deleting a bookmark SHALL also delete its check result. Deleting a user's data
SHALL also delete their results, checks and excluded sites.

#### Scenario: Bookmark deleted
- **WHEN** a bookmark with a result is deleted by its owner or an administrator
- **THEN** its result no longer appears anywhere
