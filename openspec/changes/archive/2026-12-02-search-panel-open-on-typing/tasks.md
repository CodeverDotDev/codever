## 1. Open the panel on text changes

- [x] 1.1 In the search bar's search text change handling, open the desktop
      panel whenever the input has focus, not only when scope suggestions
      exist; keep the page-load autofocus suppression and the mobile path
      unchanged. Verify with `npm test` in `apps/codever-ui`, where the
      existing "stays closed after the initial autofocus" spec still passes.

## 2. Unit tests (Vitest)

- [x] 2.1 Add a spec in `searchbar.component.spec.ts`: after render (initial
      autofocus, panel closed), typing `react` opens the panel with the chip
      row and matching recent searches. Verify it fails before 1.1 and passes
      after.
- [x] 2.2 Add a spec: open the panel, press Escape, type another character;
      the panel is shown again. Verify with `npm test`.
- [x] 2.3 Add a spec: after the initial autofocus, a keydown that does not
      change the text (for example Shift) leaves the panel closed. Verify
      with `npm test`.

## 3. End-to-end and checks

- [x] 3.1 Add a case to `cypress/e2e/public/searchbar.cy.ts`: at 1280x800,
      visit `/`, assert no panel, type into the focused combobox without
      clicking, assert the panel is visible. Verify with `npm run cy:run`
      against a served UI.
- [x] 3.2 Run `npm run lint` and `npm run build` in `apps/codever-ui` and
      verify both succeed.
