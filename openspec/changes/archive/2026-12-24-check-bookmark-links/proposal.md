## Why

Links rot, and Codever doesn't notice. In a random sample of 250 links from
the public bookmarks repository, 14% seemed gone (404, 410 or an unknown host
name) and 29% redirected permanently. Owners only find out when they click,
and links of inactive users are never repaired.

## What Changes

**Checking links**

- A new link checker in **codever-api** works through links slowly in the
  background. It gives each link one of these results:
  - *works*
  - *moved, same address*: every redirect is permanent, and only `https`,
    `www` or a trailing slash differ
  - *moved, different address*: every redirect is permanent, but the address
    differs in any other way
  - *suspect*: 404, 410 or the whole domain no longer exists
  - *dead*: suspect in at least 3 checks spread over at least 2 weeks
  - *can't tell*: for example 401, 403, 429, 5xx, timeouts and certificate
    errors. This never leads to *dead*.
  - *internal*: the link can only work inside a private network (see below).
    This never leads to *dead* either.
- Administrators start a check of all public bookmarks from a new "Links" area
  in `/admin`, and see its progress and results there.
  The first check can be report-only: it shows what it would update without
  changing any bookmark.
- Users start a check of their own public bookmarks from a new "Check my public
  links" page in their dashboard, and handle the results there.
- Private bookmarks are never checked.
- Before the checker treats a domain as gone, it looks up a domain that surely
  exists. If that fails too, the server's own name lookup is broken: the check
  pauses and records nothing.

**Links that only work in a company network**

The check runs on the Codever server, which can't see a company's intranet. A
link that fails there may work fine on the owner's work computer.

- Addresses that are clearly internal are not requested or looked up at all,
  and are shown as *internal*: private IP addresses, `localhost`, names without
  a dot (`http://wiki/`) and endings such as `.local`, `.internal` or `.corp`.
- A name that leads to a private IP address is also *internal*.
- An unknown host name only counts as *suspect* if its whole domain is gone. If
  `example.com` exists but `wiki.example.com` is unknown, the result is *can't
  tell*, because the name may exist only inside the company.
- Each result says why. In the case above, that is "Not found on the internet.
  It may only work in your company network", with a button right there to
  exclude the site.
- Some internal links can still look wrong, for example when a company answers
  404 to visitors from outside. The owner can therefore exclude a single link
  ("works for me") or a whole site ("don't check this site"). Excluded links
  are not requested again and get no badge or suggestions.
- "Check my public links" explains that the check runs from the internet, and
  lets the owner open each link to try it from their own computer.

**Repairing links**

- *Moved, same address*: the link is updated automatically, in an admin check
  also in other users' public bookmarks. The old link is kept, so the change
  can be undone. Admin checks log every update.
- *Moved, different address*: the new link is only suggested, and the owner
  accepts or dismisses it. Sold domains and general landing pages also use
  permanent redirects, so these are never applied automatically.
- If the owner already has a bookmark with the new link, or another user has a
  public one, nothing is updated. The owner gets it as a suggestion that says
  what it clashes with.
- An automatic update doesn't change when a bookmark was last edited.

**Dead links**

- Bookmarks with a dead link stay, because title, description and tags are
  still useful. They show a "link may be dead" badge.
- The owner can replace the link, exclude the link or its site from checks, or
  delete the bookmark.

Out of scope:

- Private bookmarks and copies from the Wayback Machine. Both are planned in
  the change `extend-link-check`.
- Checks on a schedule. Until that follows, a link becomes *dead* only if
  somebody starts checks again over the 2 weeks.
- Checking internal links from the owner's own browser. Browsers hide most
  results of requests to other sites, so this would need a browser extension.
- Links inside notes and descriptions, and source code links.
- Pages that load but lost their content, such as parked domains.
- Deleting or unpublishing bookmarks automatically, and ranking dead links
  lower in search.
- Emails or other notifications.

## Capabilities

### New Capabilities

- `bookmark-link-check`: checking the links of bookmarks, the possible
  results, internal links, automatic and suggested repairs, undo, the dead link
  badge, excluding links and sites, and what owners can do about each result

### Modified Capabilities

- `admin-moderation`: a new "Links" area to start a check of public bookmarks
  and see its results; an administrator's check may update the link of a public
  bookmark for same-address redirects, recorded in the audit log
- `dashboard-navigation`: a link to the new "Check my public links" page, with
  its own URL behind the login

## Impact

- **codever-api**: the checker, a background queue that survives a restart,
  and a variant of `fetchPublicPage` that reports each redirect. It keeps the
  existing protection against private network addresses.
- **API routes**: new admin routes below `/api/admin` (`ROLE_ADMIN`) and new
  personal routes below `/api/personal/users/:userId` (own user only). Public
  routes stay the same, but public bookmarks also say whether their link may
  be dead.
- **codever-ui**: the "Links" admin area, the "Check my public links" page and
  the badge on bookmark cards. Cached bookmarks must show an updated link.
- **Mongoose models**: new collections for the results (one per bookmark), the
  state of a check, and the sites each user excluded. Bookmarks get an optional
  "link may be dead" flag. The audit log gets a new action. No migration of
  existing bookmarks, but the new collections need indexes.
- **Dependencies**: none planned.
- **Privacy**: only links that are already public are opened. Check whether the
  Privacy Policy should mention the checks.
- **Risks**:
  - A company can reuse a public name for an internal site, and then the server
    sees a different page than the owner. Only the owner can notice this, which
    is another reason to keep every update undoable.
  - Many requests can look like an attack. A company firewall could then block
    the server, and because the website runs on the same address, its employees
    might no longer reach Codever at all. The checker therefore stays slow for
    each domain, leaves a domain alone for 30 days after a few refusals, uses
    only the standard web ports, and says who it is. This lowers the risk but
    can't rule it out.
  - More sites may block the server than in the sample, which was taken from a
    home connection. Those links end up as *can't tell*.
