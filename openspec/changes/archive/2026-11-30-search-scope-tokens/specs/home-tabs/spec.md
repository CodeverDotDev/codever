## ADDED Requirements

### Requirement: Tab pages start a scoped search

For signed-in users, the History, Pinned, and Read Later pages SHALL show a
button labeled "Search history", "Search pinned", or "Search read later",
on every screen size. Clicking it SHALL set the header search text to
`in:history `, `in:pinned `, or `in:read-later ` respectively, select the
Personal domain, and put the cursor at the end of the text, without running
a search. The Feed page SHALL NOT show such a button. Anonymous visitors
SHALL NOT see the button.

#### Scenario: Start a pinned search

- **WHEN** a signed-in user on `/pinned` clicks "Search pinned"
- **THEN** the header search contains `in:pinned ` with the cursor after
  it and Personal selected, and no search has run yet

#### Scenario: Search from the mobile layout

- **WHEN** a signed-in user on a phone-sized screen opens `/history` and
  clicks "Search history"
- **THEN** the header search contains `in:history ` and is ready for typing

#### Scenario: Anonymous visitor

- **WHEN** an anonymous visitor opens `/read-later`
- **THEN** no "Search read later" button is shown
