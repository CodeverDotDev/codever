# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
