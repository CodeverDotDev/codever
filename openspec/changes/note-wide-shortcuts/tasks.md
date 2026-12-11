## 1. Keyboard handling

- [x] 1.1 Handle `w` (toggle) and Esc (leave) in the note details
      component, only where the wide toggle is offered and shown, with the
      guards of the `e` shortcut (editable target, modifiers, repeat,
      already handled, open dialog) and not in fullscreen
- [x] 1.2 Mark Esc as handled in the code-block fullscreen directive so it
      does not also leave wide mode
- [x] 1.3 Name the keys in the wide toggle's title
- [x] 1.4 Tests: `w` on and off, Esc leaves, Esc already handled, typing in
      an input, modifier, dialog open, fullscreen, list view

## 2. Verification

- [x] 2.1 `npm test` and `npm run lint` in `apps/codever-ui`
