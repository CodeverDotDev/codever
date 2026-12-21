## Context

- `shared/dialog/history-dialog/hot-keys-dialog.component` renders both
  the Pinned and History dialogs. Note and collection titles are
  `<a [routerLink] [mat-dialog-close]>`; `RouterLink` already leaves
  modifier and middle clicks to the browser, but `mat-dialog-close`
  closes the dialog on every `click` (including Ctrl/Cmd+click).
  Middle-click fires `auxclick`, not `click`, so it already keeps the
  dialog open. Bookmark titles are `href` + `target="_blank"`.
- `left-navigation-menu/quick-access-resources.component` renders the
  sidebar badges as `<a>` without `href`; `(click)` calls
  `navigateToDetails()` (router navigation, with the bookmark or note in
  router state for instant rendering; bookmarks are promoted in history
  there) and `(auxclick)` on bookmarks calls `goToMainLink()`. The
  "Jump to main link" and "Show collection contents" icons are spans
  inside the link that stop propagation.
- Note details pages promote the note in history on load; bookmark
  details pages do not, so the sidebar promotes bookmarks itself.

## Goals / Non-Goals

**Goals:**
- Use real links so the browser's own new-tab gestures and context menu
  work, instead of re-implementing them.

**Non-Goals:**
- Changing search results, note lists or bookmark title behavior.
- A keyboard shortcut for "open the only match in a new tab" from the
  dialog filter.
- A user setting for the default target.

## Decisions

### Dialog: close only on a plain click

Replace `[mat-dialog-close]` on note and collection titles with a
`(click)` handler that closes the dialog only for a plain primary click
(`button === 0` and no Ctrl, Meta, Shift or Alt). `routerLink` keeps
handling plain clicks and leaving modified ones to the browser. Shift is
counted as a modifier because Shift+click opens a new window.

### Dialog: hover/focus "Open in new tab" icon

Next to note and collection titles add
`<a class="open-new-tab" [href]="link" target="_blank" rel="noopener"
title="Open in new tab" aria-label="Open <title> in new tab">` with
`fa-external-link-alt`. CSS shows it on `.mat-expansion-panel-header:hover`
and `:focus-within`, and always on touch-only devices
(`@media (hover: none)`), where hover does not exist. Its click stops
propagation so the expansion panel does not toggle, and it never closes
the dialog. The href is built with `Router.serializeUrl(createUrlTree())`
so it matches the routerLink target (the app's base href included).

Alternative: `window.open` from a button (rejected: loses the browser's
link context menu and middle-click on the icon itself).

### Sidebar: badges become links

Give each badge `[href]` for its details page (same paths as
`navigateToDetails`). In the `(click)` handler: when the click has a
modifier, do not `preventDefault` and let the browser open the new tab,
but still promote bookmarks in history; for a plain click, `preventDefault`
and keep the current router navigation (with router state). Replace the
bookmark `(auxclick)` → `goToMainLink` with: middle-click → let the
browser open the details link, and promote bookmarks in history. Remove
the badge's `target="_blank"`, which is wrong once the link has an href
(a plain click is intercepted anyway).

The "Jump to main link" and "Show collection contents" spans are inside
the link: they `preventDefault` and `stopPropagation` on `click` and
`auxclick` so the outer link does not navigate or open a tab. "Jump to
main link" handles middle-click as well (opens the URL).

## Risks / Trade-offs

- [Nested interactive content: icons inside an `<a>`] → Already the case
  today; the spans keep role-less click handlers. Accepted as is; out of
  scope to restructure.
- [A new tab loses the router-state note, so it renders after the fetch]
  → The details pages already fetch the entry; only the instant
  placeholder is missing.
- [Hover icon invisible on touch screens] → Always shown with
  `@media (hover: none)`.

## Migration Plan

UI-only; ships with a normal deploy. Rollback is a revert.
