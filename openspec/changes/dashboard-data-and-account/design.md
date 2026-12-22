## Context

- `UserDashboardComponent` (`/dashboard`) is a static page of links in a
  three-column grid (`row-cols-lg-3`). It has no services and no user ID.
- Bookmarks: `UserBookmarksComponent.exportMyBookmarks()` opens
  `ExportBookmarksDialogComponent` with `{ userId }`; the dialog fetches
  only when the user downloads or views. `importBookmarks()` opens
  `ImportBookmarksDialogComponent` with `{ userId }` and, after a
  successful import, updates the history (`UserDataStore`) and the latest
  bookmarks (`MyBookmarksStore`).
- Notes: `MyNotesComponent.exportMyNotes()` first fetches every note
  (`PersonalNotesService.getAllMyNotes`, no localStorage cache), builds a
  JSON blob and only then opens `BackupBookmarksDialogComponent` with the
  blob URL. That dialog is used only for notes; the file is named
  `notes_<ISO time>.json`; the bookmarks JSON export is
  `bookmarks_<ISO time>.json`.
- The Terms acceptance status, the Terms and Privacy Policy pages and
  `LEGAL_CONTACT_EMAIL` come from the `terms-acceptance` change (see
  proposal.md - Impact).
- The username is `preferred_username` from `UserInfoStore`'s OIDC user
  info; the user ID is its `sub`.

## Goals / Non-Goals

**Goals:**
- One code path per action, shared by the dashboard and the section pages.

**Non-Goals:**
- Self-service account deletion (deleting content, the S3 profile image
  and the Keycloak user). The existing `DELETE
  /api/personal/users/:userId` only removes the user-data record and is
  not used here. A later change can add real deletion.
- Changing the export file formats or the import rules.
- Showing the tile to signed-out users (the dashboard requires sign-in).

## Decisions

### Shared `DataPortabilityService` in `core/user`

`openBookmarksExport(userId)`, `openNotesExport(userId)` and
`openBookmarksImport(userId)` open the dialogs with the same
`MatDialogConfig` as today. `openBookmarksImport` also subscribes to
`afterClosed()` and applies the existing history and latest-bookmarks
updates, moved from `UserBookmarksComponent`. `UserBookmarksComponent` and
`MyNotesComponent` call the service; the dashboard does too.

Alternative: navigate to the section page with a query parameter that
opens the dialog (rejected: leaves the dashboard and couples routes to
dialogs).

### Notes export dialog fetches the notes itself

Replace `BackupBookmarksDialogComponent` with `ExportNotesDialogComponent`
in `shared/dialog`, opened with `{ userId }`. On open it calls
`getAllMyNotes(userId)` and keeps a state of `loading`, `ready` (blob URL)
or `error`. "Download" and "View in browser" are disabled until `ready`;
the error text matches the bookmark export dialog's. The JSON content
stays as today; the notebook notice moves over unchanged. The blob
URL is revoked when the dialog closes.

Alternative: keep the old dialog and pass an observable (rejected: the old
dialog has no other user, so a clear name and one responsibility is
simpler).

### Export file names start with `codever_`

The notes file becomes `codever_notes_<ISO time>.json`, the bookmarks
JSON file `codever_bookmarks_<ISO time>.json` and the browser HTML export
`codever_bookmarks_<ISO time>.html` (was `codever-bookmarks_`), so a
downloaded file shows where it came from. Underscores separate source,
type and time; the ISO time keeps its own hyphens. Only the names change;
the import reads the content, not the name.

### Tile layout: a 2 x 2 grid

The landing grid changes from `row-cols-lg-3` to `row-cols-md-2`, so four
cards form two rows of two on medium and wide screens and one column on
small screens. "Your data & account" comes last. Inside it, two
`<section>`s with their own headings: "Export & import" (three buttons)
and "Account" (Terms status, links, "Delete my account…"). The "Your
content" links are not changed.

Alternative: keep three columns and make the fourth card full width
(rejected: an odd single wide card; the buttons would spread out).

### Export from the Terms acceptance dialog

The acceptance dialog (from `terms-acceptance`) gets a short paragraph and
two buttons that call `DataPortabilityService.openBookmarksExport` and
`openNotesExport` with the signed-in user's ID. The export dialogs open as
further `MatDialog`s on top of the blocking one; the acceptance dialog
keeps `disableClose` and `closeOnNavigation: false`, so closing an export
dialog returns to it. No API change: the API's Terms check lets reads
(`GET`, `HEAD`, `OPTIONS`) through before acceptance, which covers both
export endpoints and the collections read by the browser HTML export.
Import is left out because it writes and would be refused with
`TERMS_NOT_ACCEPTED`.

Alternative: offer the exports only after "Decline" (rejected: users who
are unsure would have to decline first to get their data; offering them
next to both choices is clearer).

### Terms status

The dashboard reads `TermsAcceptanceService.getStatus()` once on load
(no localStorage cache; the service never caches). It shows
"Terms of Service version <acceptedVersion>, accepted on <acceptedAt>"
when `acceptedAt` is set; on error or no acceptance it shows only the
links. A user who has not accepted the current version sees the blocking
acceptance dialog anyway, so the tile does not repeat that prompt.

### Deletion request: confirmation dialog and `mailto:`

`DeleteAccountRequestDialogComponent` in `shared/dialog` shows the texts
from the spec and links "Export bookmarks" and "Export notes" to the
service methods. "Send request" sets `window.location.href` to

```
mailto:<LEGAL_CONTACT_EMAIL>?subject=<enc("Codever account deletion
request")>&body=<enc("Please delete my Codever account.\n\nUsername:
<preferred_username>\n")>
```

with `encodeURIComponent`, then closes the dialog. It never calls the API.
The texts on what is kept mirror the Privacy Policy's retention table;
they are kept in the dialog template, next to a comment that names the
policy section to update together.

Alternative: a server-side request form that emails the operator
(rejected for now: needs an email-sending endpoint and abuse protection;
the Privacy Policy already asks for an email from the account address,
which also verifies identity).

## Risks / Trade-offs

- [No email program configured: `mailto:` does nothing] → The dialog also
  shows the contact address as text, with a "Copy address" button, and
  the suggested subject.
- [The dashboard now loads data (user ID, Terms status)] → One small GET
  on load; the export and import requests run only on click.
- [Dialog texts drift from the Privacy Policy] → The comment in the
  template and a task to re-read the policy before release.
- [Auth] → No new API route. Existing calls go through personal routes
  with `keycloak.protect()` and the user-ID validation unchanged.

## Migration Plan

UI-only; ships with a normal deploy in the same release as
`terms-acceptance`, never after it: that change alone gives users who have
not accepted no way to export. Rollback is a revert of both together, or
of this change only if the acceptance dialog keeps an export path.
