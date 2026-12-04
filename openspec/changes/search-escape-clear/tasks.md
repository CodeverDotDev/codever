# Tasks

## 1. Desktop Escape steps in the header search

- [x] 1.1 In `searchbar.component.ts`, move the `valueChanges` side effects
      (update `searchBoxText`, recent searches and scope suggestions, reset
      the active option) into one helper that the subscription and the Escape
      clear both call. Verify that the existing `searchbar.component.spec.ts`
      cases still pass (`ng test`).
- [x] 1.2 Change the desktop `Escape` case in `onSearchBoxKeydown` so it
      closes the panel if it is open, otherwise clears the text without
      opening the panel (`emitEvent: false` plus the helper), otherwise blurs
      the input. It calls `preventDefault()` and `stopPropagation()` in all
      three steps and leaves the mobile branch unchanged. Verify with the
      tests in 1.3.
- [x] 1.3 Add Vitest cases to the `desktop panel` block of
      `searchbar.component.spec.ts`: the second Escape clears the text and
      keeps the panel closed and focus in the input; Escape on an empty box
      blurs the input; three presses from an open panel run all three steps;
      typing after an Escape clear opens the panel; Escape never navigates;
      the Escape event is `defaultPrevented`. Verify with `ng test`.

## 2. Edit forms and documentation

- [x] 2.1 Add a case to `save-bookmark-form.shortcuts.spec.ts` or
      `note-editor.shortcuts.spec.ts` showing that an Escape the search has
      already marked as handled (`defaultPrevented`) does not leave the edit
      form, if the existing "panel handled Escape" case does not already
      cover it. Verify with `ng test`.
- [x] 2.2 In `howto-hotkeys.component.html`, add an entry next to
      `Ctrl/Cmd+K` explaining that Esc in the search box closes suggestions,
      then clears the text, then leaves the box. Verify that
      `howto-hotkeys.component.spec.ts` passes and that the page shows the
      entry.

## 3. Integration check

- [x] 3.1 Run `npm run lint` and `ng test` in `apps/codever-ui`. Then, on a
      desktop-width browser with `npm run frontend`, check the spec
      scenarios by hand, including Escape in the search while editing a
      bookmark (the form must stay open).
