# search-box-layout Specification

## Purpose

Define the header search layout on mobile and desktop: the full-width
mobile panel, the scope chip row that mirrors the search text, and how
anonymous users are guided to log in.

## Requirements

### Requirement: Mobile search opens a full-width panel

On screens narrower than 992px, the navbar SHALL show a search icon button
instead of the search input. Tapping it, or pressing Ctrl/Cmd+K, SHALL open
a search panel that spans the full width below the navbar and focuses the
input. The panel SHALL contain a close button, the input, a clear button
(when there is text), a save button, the scope chip row, and recent
searches for the selected domain. Submitting a search SHALL close the
panel and show the results. Closing the panel SHALL keep the typed text.
On the search results page, the navbar SHALL show a compact box with the
current query in place of the icon, and tapping it SHALL open the panel.

#### Scenario: Open search on a phone

- **WHEN** a user on a 375px-wide screen taps the search icon
- **THEN** a full-width search panel opens with the cursor in the input
  and the chip row visible

#### Scenario: Submit closes the panel

- **WHEN** the user types `docker` in the panel and presses Enter
- **THEN** the panel closes and the search results for `docker` are shown

#### Scenario: Query visible on results page

- **WHEN** a user on a phone views results for `react in:pinned`
- **THEN** the navbar shows a compact box reading `react in:pinned`, and
  tapping it opens the panel with that text

#### Scenario: Navbar fits on a small phone

- **WHEN** any page is shown on a 360px-wide screen
- **THEN** the logo, search icon, and menu button fit on one line without
  horizontal scrolling

### Requirement: Desktop search shows chips on focus

On screens 992px and wider, the header search SHALL show a search button,
the input, a clear button (when there is text), and a save button. The
domain dropdown and the "add to search query" dropdown SHALL no longer be
shown. Focusing the input by clicking it, pressing ArrowUp or ArrowDown in
it, or pressing Ctrl/Cmd+K SHALL open a panel under it with the scope chip
row above the recent searches for the selected domain. The automatic focus
the input receives when a page loads, or gets back when the user returns to
the browser tab or window, SHALL NOT open the panel. Ctrl/Cmd+K SHALL open
the panel also when the input already has focus. While the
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

#### Scenario: Returning to the tab keeps the panel closed

- **WHEN** the header search has focus on a desktop screen, the user
  switches to another browser tab or app and then comes back
- **THEN** the cursor is in the input and no panel is shown

#### Scenario: Ctrl/Cmd+K opens the panel when the input has focus

- **WHEN** the header search has focus from page load or from returning
  to the tab and the user presses Ctrl/Cmd+K
- **THEN** the panel opens with the search text selected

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
  a key combination, other than Ctrl/Cmd+K, that does not change the search
  text
- **THEN** no panel is shown

#### Scenario: Chips keep the panel open

- **WHEN** the user clicks the Pinned chip in the panel
- **THEN** the panel stays open and the cursor stays in the input

#### Scenario: Panel with no recent searches

- **WHEN** a user with no recent searches focuses the input
- **THEN** the panel still opens and shows the chip row

### Requirement: Scope chip row mirrors the search text

The chip row SHALL show, in order: Personal and Public (one of them
selected), Pinned, History, Read later, and Favorites (each on or off),
and a "+ Tag" action.

- Selecting Personal or Public SHALL set the search domain and SHALL NOT
  change the text.
- Turning a scope chip on SHALL append the matching `in:` token to the
  text without changing the domain. Turning it off SHALL remove that
  token.
- Typing or deleting an `in:` token in the input SHALL turn the matching
  chip on or off.
- "+ Tag" SHALL open the existing tag filter dialog and append the chosen
  tags to the text.

No chip SHALL run a search.

#### Scenario: Turn on a scope in Public

- **WHEN** the text is `react` with Public selected and a signed-in user
  taps History
- **THEN** the text becomes `react in:history`, Public stays selected,
  and History is on

#### Scenario: Turn off a scope

- **WHEN** the text is `react in:history in:pinned` and the user taps
  History
- **THEN** the text becomes `react in:pinned` and History is off

#### Scenario: Typing a token updates chips

- **WHEN** the user types `in:read-later` in the input
- **THEN** the Read later chip turns on and the domain is unchanged

#### Scenario: Switch to public keeps scopes

- **WHEN** the text is `vue in:pinned` with Personal selected and the user
  taps Public
- **THEN** the text stays `vue in:pinned`, Public is selected, and Pinned
  stays on

#### Scenario: Add a tag

- **WHEN** the user taps "+ Tag" and picks `angular`
- **THEN** `[angular]` is appended to the text and no search runs

#### Scenario: Turn on Favorites

- **WHEN** the text is `kotlin` with Personal selected and a signed-in
  user taps Favorites
- **THEN** the text becomes `kotlin in:favorites` and Favorites is on

### Requirement: Domain is visible without opening the panel

The search input placeholder SHALL read "Search personal (Ctrl/Cmd+K)" when
Personal is selected and "Search public (Ctrl/Cmd+K)" when Public is
selected. The existing personal background tint of the input SHALL be
kept.

#### Scenario: Signed-in default

- **WHEN** a signed-in user loads any page with an empty search box
- **THEN** the placeholder reads "Search personal (Ctrl/Cmd+K)"

### Requirement: Anonymous users are prompted to log in

For anonymous visitors, the chip row SHALL show Public selected. Tapping
Personal or any scope chip SHALL show the login-required dialog and SHALL
NOT change the text or domain.

#### Scenario: Anonymous taps Pinned

- **WHEN** an anonymous visitor taps the Pinned chip
- **THEN** the login-required dialog is shown and the text is unchanged

### Requirement: Scoped search buttons open the mobile panel

When a tab page "Search history", "Search pinned", or "Search read later"
button is used on a screen narrower than 992px, the web UI SHALL open the
search panel with the token prefilled, the matching chip on, and the
cursor at the end of the text.

#### Scenario: Search pinned on a phone

- **WHEN** a signed-in user on a phone taps "Search pinned" on `/pinned`
- **THEN** the search panel opens with `in:pinned ` in the input, the
  Pinned chip on, and the keyboard ready for typing

### Requirement: Scope chips look disabled for anonymous users

For anonymous users the scope chips SHALL look disabled (muted, with
`aria-disabled="true"`) and SHALL show a "Login to search in …" hint.
Tapping one SHALL open the login-required dialog and SHALL NOT change the
text. The domain chips and "+ Tag" SHALL work as for signed-in users.

#### Scenario: Anonymous scope tap

- **WHEN** an anonymous visitor taps Pinned
- **THEN** the login-required dialog opens and the text is unchanged

#### Scenario: Anonymous tag

- **WHEN** an anonymous visitor taps "+ Tag" and picks `css`
- **THEN** `[css]` is appended to the text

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
