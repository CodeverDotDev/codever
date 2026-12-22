## Why

Exporting and importing are only reachable from the bookmarks and notes
section pages, and nothing in the app tells users how to have their
account deleted or which Terms of Service they accepted. The new Privacy
Policy promises that users can export their data themselves and request
account deletion; the dashboard should make both easy to find. The notes
export also fetches every note before its dialog opens, with no progress
or error shown.

## What Changes

- **codever-ui:** a new "Your data & account" tile on the `/dashboard`
  landing page, in two parts:
  - **Export & import:** "Export bookmarks" (the existing export dialog,
    Codever JSON or browser HTML), "Export notes" and "Import bookmarks"
    (the existing import dialog). Importing from the dashboard updates
    history and the latest bookmarks like on the bookmarks page.
  - **Account:** the accepted Terms of Service version and date, links to
    the Terms of Service and the Privacy Policy, and "Delete my account…".
- **codever-ui:** "Delete my account…" opens a confirmation dialog that
  explains what is deleted and what is kept, then opens a pre-filled email
  to the contact address. Deletion stays a manual request answered within
  30 days, as the Privacy Policy states; self-service deletion is out of
  scope.
- **codever-ui:** the notes export dialog opens at once, fetches the notes
  itself, and shows a loading state and an error message. This applies on
  the dashboard and on `/dashboard/notes`. The exported content is
  unchanged.
- **codever-ui:** the export files are named
  `codever_bookmarks_<time>.json`, `codever_bookmarks_<time>.html` and
  `codever_notes_<time>.json`, so their source is clear.
- **codever-ui:** the Terms of Service acceptance dialog offers "Export
  bookmarks" and "Export notes", so users can take their data before they
  accept or decline. A user's right to a copy of their data does not
  depend on accepting new Terms.
- **codever-ui:** "Your content" keeps its plain links; the section pages
  keep their own export and import buttons.
- No API change. Only personal (authenticated) UI routes are touched.

## Capabilities

### New Capabilities

- `account-data-self-service`: from the dashboard, exporting bookmarks and
  notes, importing bookmarks, seeing the accepted Terms of Service, and
  requesting account deletion; exporting from the Terms acceptance dialog
  before accepting; the notes export dialog's loading behaviour.

### Modified Capabilities

- `dashboard-navigation`: the landing page gains a fourth group, "Your data
  & account", next to "Your content", "Search" and "Community".

## Impact

- **Apps:** codever-ui only.
- **Routes:** personal `/dashboard` and `/dashboard/notes`; no public route.
- **APIs:** none added or changed. Uses the existing personal endpoints for
  bookmarks, notes, bookmark import and the Terms acceptance status
  (`GET /api/personal/users/:userId/terms-acceptance`).
- **Mongoose models:** none.
- **Dependencies:** no new packages. Depends on the `terms-acceptance`
  change (branch `feat/terms-acceptance`): the acceptance status endpoint,
  the Terms and Privacy Policy pages, the contact address constant and the
  acceptance dialog. Implement after it is merged into `master`, or on a
  branch made from it, and release both together: without this change the
  acceptance dialog offers no way to export before accepting.
