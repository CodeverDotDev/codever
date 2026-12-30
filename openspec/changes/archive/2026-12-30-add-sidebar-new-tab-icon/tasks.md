## 1. Sidebar note entries

- [x] 1.1 In `quick-access-resources.component.ts`, add a click handler for
  the icon that calls `stopOuterLink(event)` and opens `detailsHref(note)`
  with `window.open` in a new tab, with `noopener`. Verify with component
  tests that a click opens the right page once, for a private and a public
  note, and does not navigate the current tab.
- [x] 1.2 In `quick-access-resources.component.html`, show the icon for notes
  in both the pinned and the history branch, as a span inside the entry's
  link like `jump-to-main-link-icon`, titled "Open in new tab". Leave
  middle-clicks to the entry's link, which already opens the same page.
  Verify with component tests that notes have the icon in both lists, and
  that bookmarks and collections do not.
- [x] 1.3 In `quick-access-resources.component.scss`, give the icon the size
  and spacing of `jump-to-main-link-icon`. Verify in the running app that it
  stays visible next to a long title in both lists.

## 2. Verification

- [x] 2.1 Add a Playwright test in `e2e/personal` with mocked pinned and
  history data that covers left click and middle-click on the icon and a
  plain click on the entry, and verify that it passes.
- [x] 2.2 From `apps/codever-ui`, run `npm test`, `npm run lint` and
  `npm run build`, and verify that all three pass.
