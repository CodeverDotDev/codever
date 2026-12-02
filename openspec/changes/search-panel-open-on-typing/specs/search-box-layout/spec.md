## MODIFIED Requirements

### Requirement: Desktop search shows chips on focus

On screens 992px and wider, the header search SHALL show a search button,
the input, a clear button (when there is text), and a save button. The
domain dropdown and the "add to search query" dropdown SHALL no longer be
shown. Focusing the input by clicking it, pressing ArrowUp or ArrowDown in
it, or pressing Ctrl/Cmd+K SHALL open a panel under it with the scope chip
row above the recent searches for the selected domain. The automatic focus
the input receives when a page loads SHALL NOT open the panel. While the
input has focus and the panel is closed, any change to the search text
(typing, deleting or pasting) SHALL open the panel; keys that do not change
the text SHALL NOT open it. The panel SHALL stay open while the user clicks
chips, and SHALL close on Escape, on submit, or when focus leaves the
search.

#### Scenario: Focus shows chips

- **WHEN** a signed-in user on a desktop screen clicks into the header
  search
- **THEN** a panel opens under the input showing the chip row and their
  recent personal searches

#### Scenario: Page load keeps the panel closed

- **WHEN** a user loads any page on a desktop screen and the header search
  receives focus automatically
- **THEN** the cursor is in the input and no panel is shown

#### Scenario: Typing after page load opens the panel

- **WHEN** a signed-in user loads a page on a desktop screen and, without
  clicking, types `react` into the automatically focused header search
- **THEN** the panel opens showing the chip row and their recent searches
  that match `react`

#### Scenario: Typing after Escape reopens the panel

- **WHEN** the panel is open, the user presses Escape, and then types
  another character in the header search
- **THEN** the panel opens again with the cursor still in the input

#### Scenario: Shortcut keys do not open the panel

- **WHEN** the header search has focus from page load and the user presses
  a key combination that does not change the search text
- **THEN** no panel is shown

#### Scenario: Chips keep the panel open

- **WHEN** the user clicks the Pinned chip in the panel
- **THEN** the panel stays open and the cursor stays in the input

#### Scenario: Panel with no recent searches

- **WHEN** a user with no recent searches focuses the input
- **THEN** the panel still opens and shows the chip row
