## Why

The change `check-bookmark-links` checks public bookmarks only. Links in
private bookmarks die just as well, and only their owners can find out. For
pages that are gone, an archived copy is often the only way to still read them.

This change builds on `check-bookmark-links` and starts after it is released.
Results from its first checks may still change the scope.

## What Changes

**Private bookmarks**

- On the page "Check my public links", which becomes "Check my links", users can
  include their private bookmarks through a checkbox. It is off by default.
- The page explains the risk next to the checkbox: the Codever server opens each
  link, which can use up a one-time link or trigger an action on the other site.
- Results, repairs, undo, exclusions and the badge work as for public
  bookmarks. Only the owner sees the badge and the results.
- Administrators' checks still cover public bookmarks only, and administrators
  never see anything about private ones.

**Archived copies**

- For a public bookmark whose link is suspect or dead, the owner can look for a
  copy in the Wayback Machine, see its date and link, and use it as the new
  link.
- The lookup happens only when the owner asks. It is not offered for private
  bookmarks, because it sends the link to archive.org.

Out of scope:

- Checks on a schedule, notifications, and checks from the user's browser.
- Saving new pages to the Wayback Machine.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `bookmark-link-check`: users' checks can include private bookmarks, and
  owners can use archived copies of public links
- `dashboard-navigation`: the page is called "Check my links"

## Impact

- **codever-api**: an option when a user starts a check, and a lookup at
  archive.org. Only personal routes below `/api/personal/users/:userId/`
  change; public and admin routes stay the same.
- **codever-ui**: the checkbox, the lookup and the new page name.
- **Mongoose models**: a check stores whether it includes private bookmarks. No
  data migration.
- **Dependencies**: none planned.
- **Privacy**: check whether the Privacy Policy must mention archive.org and the
  checks of private links.
- **Risks**: private bookmarks probably contain more links into company networks
  and more links with access tokens. The rules for internal links and the limits
  per domain from `check-bookmark-links` apply unchanged.
