## Context

See proposal.md for motivation and specs/note-link-copy/spec.md for the
required behavior.

- `NoteDetailsComponent` (`apps/codever-ui/src/app/shared/note-details`)
  renders notes in search results, lists, details pages and shared pages.
- Its title link already picks `/my-notes/<id>/details` for the owner and
  `/notes/<id>/details` for everyone else, in the template.
- "Copy markdown content" sits in the top-right action row. It is a `<span>`
  with a click handler, shows "Copied" for 1.3 seconds and ignores failures.
- `copyTextToClipboard` (`shared/share-details/share-details.ts`) rejects
  when the clipboard is unavailable, so callers can report an error.
- The component already shows failures through
  `DeleteNotificationService.showErrorNotification`, a general error toast
  despite its name.

## Goals / Non-Goals

**Goals:**

- One implementation for all places that show a note card.
- The copied link and the title link always lead to the same page.

**Non-Goals:**

- A shared copy-button component, or changes to the existing copy buttons.
- Any API, authentication or `localStorage` cache change. The link is built
  from data already on the card; no request is made.

## Decisions

### Place the button after the title

It goes inside the title heading, after the Public/Private badge, and is
rendered only when `isSharedView` is false. The title is the link to the
note, so an icon beside it reads as "copy this link". It follows the small
copy icon beside a bookmark's URL, and wraps with long titles.

Alternatives:

- The top-right action row, next to "Copy markdown content". Rejected: the
  row already holds several larger icons, which act on the note itself.
- Next to the date and reference line. Rejected: beside the reference it
  would look like it copies the reference.

### Use the bookmark copy icon and a real button

The icon is `far fa-copy`, small and grey, the same as beside a bookmark's
URL, so users recognize it. "Copy markdown content" uses the same icon, but
larger and in the top-right action row; place, size and tooltip tell the two
apart.

Alternative: a chain icon (`fas fa-link`), to differ from "Copy markdown
content". Rejected after trying it: it wasn't recognized as a copy button.

A `<button type="button">` gives keyboard support, with `title` and
`aria-label` set to "Copy link to note". It gets its own small style without
the browser's button border and background; `note-action-btn` has too much
padding for this place.

"Copied" is shown beside the icon in an element with `role="status"` that is
always present, so screen readers announce the change.

### Build the URL in one place

A small method takes the note and the current user id and returns the path:
`/my-notes/<id>/details` or `/notes/<id>/details`. The title link and the
copy button both use it, so they can't drift apart. The two title-link
branches in the template collapse into one. It returns a string, not an array
of route segments: a method would create a new array on every change
detection and make the router link recompute each time.

The absolute URL is `environment.HOST` followed by the path, the
same base the Share dialogs use. Alternative: `window.location.origin`.
Rejected for consistency; both give the same result in production.

### Report the result

Copying uses `copyTextToClipboard`. On success a `linkCopied` flag, separate
from `markdownCopied`, is set for 1.3 seconds. The timer is restarted on
repeated clicks and cleared on destroy. `markForCheck()` is called on both
changes, because the parent lists use OnPush. On failure the flag is reset
and `showErrorNotification('Link could not be copied')` is called.

Each card has its own component instance, so "Copied" stays on one note.

## Risks / Trade-offs

- [An owner sends a `/my-notes/...` link to someone else, who can't open it]
  → Accepted in the proposal; Share remains the action for other people.
- [On narrow screens or with long titles, the icon or the brief "Copied" can
  wrap to a new line] → Keep both small and on one line together; check a
  phone-width viewport manually.
- [Merging the two title-link branches changes existing markup] → Tests cover
  the title link for the owner and for another user.
- [The user id is still loading when the card first renders] → The URL is
  built on click from the current id, as the title link already does.
