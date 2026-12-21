## 1. Pinned and History dialogs

- [x] 1.1 Close the dialog only on a plain primary click on note and
      collection titles (replace `mat-dialog-close`); modified clicks and
      middle-click leave it open
- [x] 1.2 Add the "Open in new tab" link next to note and collection
      titles, shown on hover, focus and on touch devices; it does not
      toggle the panel or close the dialog
- [x] 1.3 Title tooltip mentions Ctrl/Cmd+click
- [x] 1.4 Tests: plain click closes; Ctrl/Cmd/Shift+click and the icon do
      not; icon href matches the details link; no icon on bookmark rows

## 2. Sidebar quick-access entries

- [x] 2.1 Give badges an `href` to their details page; plain click keeps
      the router navigation with state; modified click and middle-click
      fall through to the browser
- [x] 2.2 Middle-click on bookmark badges opens the details page (remove
      the `goToMainLink` auxclick); bookmarks are still promoted in
      history on new-tab opens
- [x] 2.3 "Jump to main link" and "Show collection contents" icons stop
      the outer link on click and middle-click; "Jump to main link" opens
      the URL on middle-click too
- [x] 2.4 Remove `target="_blank"` from the badge; tooltip mentions
      Ctrl/Cmd+click
- [x] 2.5 Tests: href per type; plain click navigates and prevents
      default; modified and middle clicks do not navigate in-app; bookmark
      promotion; icons do not trigger the link

## 3. Verification

- [x] 3.1 `npm test` and `npm run lint` in `apps/codever-ui`
- [x] 3.2 Manual check in the browser: dialogs (Pinned, History) and the
      sidebar, with plain, Ctrl/Cmd, Shift and middle clicks, the hover
      icon, right-click "Open link in new tab", and on a touch device or
      emulation
