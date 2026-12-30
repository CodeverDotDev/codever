## ADDED Requirements

### Requirement: Sidebar note entries have a new-tab icon

Each note entry in the sidebar's Pinned and History lists SHALL show an "Open
in new tab" icon after its title, without needing hover. Clicking the icon
SHALL open the note's details page in a new browser tab and SHALL leave the
current page unchanged. A plain left click elsewhere on the entry SHALL keep
opening the note in the current tab. Bookmark and collection entries SHALL
NOT get this icon.

#### Scenario: Open a pinned note with the icon
- **WHEN** a user left-clicks the "Open in new tab" icon of a pinned note in
  the sidebar
- **THEN** the note's details page opens in one new tab
- **AND** the current page does not change

#### Scenario: Open a recently visited note with the icon
- **WHEN** a user left-clicks the "Open in new tab" icon of a note in the
  sidebar's History list
- **THEN** the note's details page opens in one new tab
- **AND** the current page does not change

#### Scenario: Middle-click the icon
- **WHEN** a user middle-clicks the "Open in new tab" icon of a sidebar note
- **THEN** the note's details page opens in one new tab
- **AND** the current page does not change

#### Scenario: Plain click on the entry
- **WHEN** a user left-clicks the title of a sidebar note without a modifier
  key
- **THEN** the note's details page opens in the current tab

#### Scenario: Long note title
- **WHEN** a sidebar note's title is too long to be shown in full
- **THEN** the title is shortened and the icon stays visible

#### Scenario: Bookmark and collection entries unchanged
- **WHEN** a user views bookmark and collection entries in the sidebar
- **THEN** they have no "Open in new tab" icon
- **AND** a bookmark's "Jump to main link" icon still opens its URL, and a
  collection's "Show collection contents" icon still opens its dialog
