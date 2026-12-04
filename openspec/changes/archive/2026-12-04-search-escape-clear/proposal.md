# Proposal

## Why

Many apps use Escape to clear a search box (browser search inputs, VS Code
find, Slack, Spotlight). In Codever's desktop header search, Escape only
closes the suggestions panel. To clear the text, users have to reach for the
mouse or select and delete it. Supporting Escape the way people expect makes
the header search quicker to use from the keyboard.

## What Changes

- On desktop (992px and wider), pressing Escape repeatedly in the header
  search steps through these actions:
  1. With the suggestions panel open, Escape closes it and keeps the text
     (unchanged).
  2. With the panel closed and text in the box, Escape clears the text. The
     panel stays closed and the cursor stays in the input.
  3. With the panel closed and an empty box, Escape moves focus out of the
     input.
- Clearing with Escape does not open the panel again. Typing afterwards
  opens it as it does today.
- Escape in the header search does not close anything else on the page.
- Mobile is out of scope: phones have no Escape key, and the mobile search
  panel keeps its current behaviour.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `search-box-layout`: adds a requirement that defines what Escape does in
  the desktop header search.

## Impact

- **Apps**: codever-ui only (`shared/search/searchbar.component`). No change
  to codever-api.
- **Routes**: no public or personal (authenticated) API routes change.
- **APIs**: none.
- **Mongoose models**: none.
- **Dependencies**: none added or removed.
- **Tests**: new Vitest cases in `searchbar.component.spec.ts`.
