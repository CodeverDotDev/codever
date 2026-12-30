## 1. Collection page

- [x] 1.1 In `collection-detail.component.html`, add an `open-new-tab` link
  after the note title, with the title's `routerLink`, `target="_blank"`,
  `rel="noopener"`, the tooltip "Open in new tab" and an `aria-label` that
  includes the note title. Verify with component tests for the link's href
  (own note and another user's note), target and label, for the unchanged
  title link, and for bookmark rows without the control.
- [x] 1.2 In `collection-detail.component.scss`, show the control on row
  hover, on keyboard focus and always under `@media (hover: none)`, matching
  `hot-keys-dialog.component.scss`. Verify in the running app by hovering,
  tabbing and emulating a touch device.

## 2. Collection contents dialog

- [x] 2.1 Move `isPlainPrimaryClick`, now duplicated in
  `hot-keys-dialog.component.ts` and `quick-access-resources.component.ts`,
  to one shared utility used by both. Verify that their existing tests pass.
- [x] 2.2 In the dialog component, replace `mat-dialog-close` on the note
  title with a click handler that closes the dialog only when
  `isPlainPrimaryClick(event)` is true, and mention Ctrl/Cmd+click in the
  title's tooltip. Verify with component tests that a plain click closes the
  dialog, and that Ctrl+click and Cmd+click do not.
- [x] 2.3 Add the same `open-new-tab` link to the dialog's note rows, without
  closing the dialog, and the matching styles. Verify with component tests
  for href, target and label, that clicking it leaves the dialog open, and
  that bookmark rows have no control; check visibility in the running app.

## 3. Verification

- [x] 3.1 From `apps/codever-ui`, run `npm test`, `npm run lint` and
  `npm run build`, and verify that all three pass.
- [x] 3.2 In the running app, open a note from both places with a plain
  click, the control, Ctrl/Cmd+click and middle-click, and verify the tab and
  dialog behavior in the `quick-access-new-tab` delta spec.
- [x] 3.3 When archiving, extend the Purpose of
  `openspec/specs/quick-access-new-tab/spec.md` to name the collection page
  and the collection contents dialog, and verify with
  `openspec validate quick-access-new-tab --type spec --strict`.
