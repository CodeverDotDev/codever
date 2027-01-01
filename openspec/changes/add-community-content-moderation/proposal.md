# Proposal

## Why

Readers need a way to flag unsuitable public entries. Admins need to record
consistent decisions both when reviewing reports and when they spot an
entry themselves while browsing.

## What Changes

- Let signed-in users report public bookmarks and notes with a reason and
  optional explanation. Let admins flag entries from Public content.
- Combine reports into one open case per entry. Limit submissions, suppress
  duplicates and keep reports confidential. No report changes visibility,
  ranking or sharing.
- Add a Review queue to `/admin`. Keep edited entries queued, mark changes
  and require review of the latest public version before acting.
- On other users' public bookmark and note cards, show admins a prominent
  Moderate button instead of Edit and Delete, including in search and feeds.
  Open the queue's decision dialog in place without requiring a report.
  Admins keep Edit and Delete, not Moderate, on their own public and private
  entries.
- Record classification, internal rationale and action separately from
  allegations. Off-topic entries become private without a misconduct
  finding or deletion.
- Explain each structured unpublish to the owner: a badge in personal
  lists and a full notice on details and beside Public when editing.
  Distinguish off-topic information from spam and other policy warnings.
  Let admins preview the notice and add an optional message to the owner
  without exposing the internal rationale. Let owners dismiss the badge and
  the notice on details; the edit form keeps it.
- Reuse existing unpublish and delete behavior. Only the new Moderate and
  queue flows require structured decisions. Existing admin dashboard and
  bulk actions need no new inputs and close cases as handled elsewhere.
- Keep publication and enforcement human-controlled. No AI, new roles,
  automatic screening, publishing holds, republication tracking, strikes
  or account restrictions.

## Capabilities

### New Capabilities

- `community-reporting`: authenticated reporting of public entries,
  consolidation, submission limits and confidentiality.

### Modified Capabilities

- `admin-moderation`: add flagging, queue and direct decisions on current
  public revisions, classification-specific owner notices and closure on
  existing actions. Outdated pages cannot republish an entry.
- `bookmark-quick-delete`: offer Delete on cards to owners only.
- `undo-last-save`: drop admin edits of other users' bookmarks, which cards
  no longer offer. Undo cannot republish an entry made private meanwhile.

## Impact

- `codever-ui`: public entry actions, report and admin decision dialogs,
  Public content and Review queue, notice preview, private list badges,
  owner notices on details and edit forms, and privacy disclosure.
- `codever-api`: personal (authenticated) reporting and owner notice routes
  and admin-only case and direct review routes. Personal bookmark and note
  updates accept an optional `ifPublic` parameter. No new anonymous endpoints
  or changes to public responses. Document the new contracts in OpenAPI.
- Mongoose: store cases, reports and decisions with a separate optional
  owner message, plus short-lived rate counters. Integrate with public
  entry edits, visibility changes, deletion, restoration and the existing
  enforcement audit. No historical backfill.
- Dependencies: use the existing MongoDB and Keycloak deployment. No new
  service, model provider or CAS project dependency.
