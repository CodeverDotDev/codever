# Spec Delta

## ADDED Requirements

### Requirement: Escape clears the desktop header search step by step

On screens 992px and wider, each press of Escape in the header search SHALL
perform the first matching step:

1. If the panel is open, close it and keep the text.
2. If there is text, clear it, keep the panel closed and keep the cursor in
   the input.
3. If the box is empty, remove focus from the input.

Escape in the header search SHALL NOT run a search or close anything else on
the page.

#### Scenario: First Escape closes the panel

- **WHEN** the panel is open and the text is `react`, and the user presses
  Escape
- **THEN** the panel closes, the text stays `react`, and the cursor stays in
  the input

#### Scenario: Second Escape clears the text

- **WHEN** the panel is closed, the text is `react in:pinned`, and the user
  presses Escape
- **THEN** the text is empty, the placeholder is shown, the panel stays
  closed, and the cursor stays in the input

#### Scenario: Escape on an empty box leaves the search

- **WHEN** the header search has focus, the box is empty, the panel is
  closed, and the user presses Escape
- **THEN** the input loses focus and no panel is shown

#### Scenario: Full sequence from an open panel

- **WHEN** the panel is open with the text `docker`, and the user presses
  Escape three times
- **THEN** the first press closes the panel, the second clears the text,
  and the third removes focus from the input

#### Scenario: Typing after clearing opens the panel

- **WHEN** the user has cleared the text with Escape and then types `v`
- **THEN** the panel opens with the cursor still in the input

#### Scenario: Escape does not search

- **WHEN** the user presses Escape in the header search with text
- **THEN** no search runs and the current page stays shown

#### Scenario: Escape in the search keeps an edit form open

- **WHEN** the user is editing an existing bookmark or note, has typed
  `react` into the header search, and presses Escape twice
- **THEN** the panel closes and the text is cleared, and the edit form stays
  open with its unsaved changes

#### Scenario: Ctrl/Cmd+K after leaving the search

- **WHEN** the user has removed focus from the empty search with Escape and
  presses Ctrl/Cmd+K
- **THEN** the cursor is back in the input and the panel opens
