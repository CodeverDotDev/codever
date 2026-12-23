## 1. Note URL

- [x] 1.1 Add the method that returns a note's path for the current
  user to `NoteDetailsComponent`, and use it for the title link in lists.
  Verify with Vitest: the title link is `/my-notes/<id>/details` for the
  owner's public and private notes, and `/notes/<id>/details` for another
  user's note and for a guest.

## 2. Copy link button

- [x] 2.1 Add the copy method: build the absolute URL from
  `environment.HOST`, copy it with `copyTextToClipboard`, show "Copied" for
  1.3 seconds and an error toast on failure; clear the timer on destroy.
  Verify with Vitest: the exact clipboard text for owner, other user and
  guest; "Copied" disappears after 1.3 seconds; a rejected and a missing
  clipboard show the error and no "Copied".
- [x] 2.2 Add the "Copy link to note" button as a small copy icon after the
  title and Public/Private badge, with its style and status element. Verify
  with Vitest: it is a `<button>` with an accessible name inside the title
  heading; it is present in lists, search results and on the details page,
  and for notebook notes; it is absent on shared-link pages.

## 3. Final checks

- [x] 3.1 Run `npm test -- --watch=false`, `npm run lint` and
  `npm run build` in `apps/codever-ui`; verify that all three succeed.
- [x] 3.2 Check in the running app: copy a link from search results and from
  a details page, paste each into the address bar and verify that the note
  opens; press `Enter` on the focused button and verify that it copies; at
  phone width and with a long title, verify that the icon and "Copied" stay
  together and nothing overflows.
