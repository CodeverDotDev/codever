## ADDED Requirements

### Requirement: Keyboard control of wide mode

Where wide mode is offered, the web UI SHALL turn wide mode on or off when
the user presses `w`, and SHALL turn it off when the user presses Esc while
it is on, with the same result as the wide toggle. Neither key SHALL act
when pressed in an editable control (such as the search box), with Ctrl,
Cmd or Alt held, as a key auto-repeat, while a dialog is open, while the
note is in fullscreen, or when another element has already handled the
key (such as the search box clearing its text or a code block leaving its
own fullscreen view). `w` SHALL NOT act where the wide toggle is not
shown. The wide toggle's title SHALL name the key that applies.

#### Scenario: Turn wide mode on and off with w
- **WHEN** a user on a note details page at least 1000px wide presses `w`
  outside an editable control
- **THEN** wide mode turns on
- **AND** pressing `w` again turns it off and restores the previous zoom

#### Scenario: Leave wide mode with Esc
- **WHEN** a user in wide mode presses Esc outside an editable control
- **THEN** wide mode turns off and the previous zoom is restored

#### Scenario: Esc in the search box
- **WHEN** a user in wide mode has typed text in the search box and presses
  Esc
- **THEN** the search box handles the key as before
- **AND** wide mode stays on

#### Scenario: Esc closes a code block's fullscreen view
- **WHEN** a user in wide mode has opened a code block in its own
  fullscreen view and presses Esc
- **THEN** the code block's view closes
- **AND** wide mode stays on

#### Scenario: Keys in lists and dialogs
- **WHEN** a user presses `w` on a note list, or presses `w` or Esc while a
  dialog is open
- **THEN** wide mode does not change
