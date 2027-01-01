# Design

## Context

See `proposal.md` for motivation. `AdminModerationService` already enforces
public-only unpublish and delete. It records actions separately from entry
writes and uses `AdminDeletedSnapshot` and shared reference cleanup for
deletes. `AdminAuditEntry` describes an action, not a finding. The existing
MongoDB deployment is standalone; multi-document transactions are not an
assumption we can make.

## Goals / Non-Goals

**Goals:** Separate allegations from decisions, review only current public
content, and make duplicate submissions and stale browser tabs safe.

**Non-Goals:** Do not reinterpret old audit records, collect copies of entry
content for review, change existing publication or sharing rules, or create
a second enforcement service. There is no model or training dataset here.

## Decisions

### 1. One authenticated reporting path

Mount a personal reports router from `user.router.js`, like share links.
Run `keycloak.protect()` and `UserIdValidator.validateUserId(request)` before
the report service. Derive the reporter from the token. Flag for review uses
the same operation under the admin's own user ID, not the entry owner's ID.
Moderate is a distinct admin action, not a report or a vote.
Accept only the contracted fields. Select a bookmark or note by type, ID and
`public: true`; never use a shared token or an owner-inclusive query.

Use a MongoDB fixed-minute counter with a unique scope, subject and UTC
window key, atomic increment and TTL cleanup. Count attempts after identity
checks, including invalid bodies and repeats. Ten per minute is an initial
limit, not a voting threshold. This trades bursts at minute boundaries for
simplicity. In-memory limits would multiply across API processes. Reuse a
shared rate-window helper if present when implemented, without depending on
another planned change.

### 2. Keep case records outside bookmarks and notes

Use a `ModerationCase` with target type and ID, opening time, first revision,
state, closure time and optional decision. Embed the single decision, not a
growing list of allegations. Use a partial unique index on target type and
ID for active cases, including cases being resolved. Index active cases by
opening time and ID. Separate `ModerationReport` records contain case ID,
subject, revision, reason, optional details and time. Uniqueness on case,
subject and revision rejects duplicate votes without replacing evidence.

Upsert the active case, joining the winner on a concurrent first insert.
Insert reports idempotently; map only the matching duplicate key to 204.
Recheck case membership and public status before acknowledgment. If closure
wins, discard the unaccepted insert and retry against the current public
entry or return not found. Do not list empty cases. Reconcile abandoned
report inserts without discarding direct reviews in progress or completed
`admin_initiated` cases with zero reports. Derive counts from accepted
reports rather than incrementing a separate total that could drift.

This avoids both an unbounded embedded array and exposing report metadata
through entry serialization, search, previews, sharing or exports.

### 3. Read live content and bind decisions to it

Add case endpoints to `admin.router.js` under `keycloak.protect` with
`realm:ROLE_ADMIN`. Use the existing admin pagination wrapper around
`PaginationQueryParamsHelper.getPageAndLimit(request)`. Join active cases
to public targets and report aggregates before counting and paging. Return
only row fields; project public content for review details only. Never
return raw documents, reporter IDs, owner-only metadata or sharing tokens.

Derive an opaque revision from a stable representation of the reviewable
fields: title or name, URL and description, note text or notebook content,
reference, tags, copyable fields and other public content fields. Exclude
access counters, likes and transient checker badges. Do not rely solely on
`updatedAt`: admin unpublish explicitly suppresses timestamps. Compare each
report's revision with the current one, not just the latest report's time.
The first revision stays fixed across edits. Identical content is treated
as the same revision within an open case.

On submission, load the current public entry again and compare its revision.
For enforcement, include public status and the observed content fields in
the final conditional mutation, not just an earlier check. For keep, make
the final conditional public read the review point. A failed match means
reload: return 409 if changed and still public, 404 if gone or private.
Never replay a decision against newer content.

### 4. Start from a card or a case, resolve through one service

Protect both entry-based routes exactly like the queue. A direct GET
looks up the current public entry and any active case by type and ID.
Reuse the case detail projection, returning a null case ID and no reports
if none exists. Opening or cancelling the dialog writes nothing. Creating
an empty case on open would pollute the queue and distort report counts.

Bind the direct review token to the content revision and case state
(active case ID or absence plus last decision ID). Keep this separate
from the content revision used for report deduplication. On POST compare
the token and expected case ID with server state. Use the existing case
if it still matches; never trust an unrelated case ID from a card. Reject
changed state with 409 rather than silently acting on unseen reports.

For a confirmed direct decision with no case, claim an `admin_initiated`
case in resolving state using the active-target uniqueness constraint.
Recheck the prior decision after claiming to catch a concurrent review
that already finished. If another case won the race, return a conflict.
Discard a new, reportless claim on a known pre-action failure; never
discard an existing reported case. No synthetic report is needed.

Use a case service behind the router, with the actor from `getAdmin`.
Validate the classification/action matrix and rationale server-side before
claiming. For an existing case, conditionally move open to resolving. Store
the proposed decision and a stable operation ID with that claim. A competing
review gets a conflict. A keep decision closes the case without an audit
action. Only finalize a removal after the matching action succeeds.

```text
open --> resolving --> decided
  |          |
  |          +<-- confirmed direct review without a report
  |          |
  |          +--> open (rejected before action; still public)
  |
  +--> handled_elsewhere (external admin action)
  +--> unavailable       (owner withdrawal)
```

Extend the existing unpublish and delete methods with optional internal
review context, not a second copy of cleanup or snapshot logic. Scope a
delete snapshot to the reviewed document. If the conditional delete loses,
discard its unused snapshot. Correlate case enforcement with the existing
audit action via a unique optional operation ID. Leave the ordinary audit
response and permanent summary unchanged; never copy reports into the log.

On a known pre-write failure, release the claim. If the outcome is unclear,
return an error and retain the claim for reconciliation. A matching audit
record allows finalization without replay. Where an entry changed but
completion cannot be established, surface an operational error for manual
reconciliation; do not infer success from absence or blindly run the
mutation again. Check unresolved claims on startup and every five minutes.
Leave claims younger than five minutes to the worker that may still hold
them. Without an audit record, release an older claim if the entry is public,
since it then needs a review whatever happened before, or if the decision was
keep, which changes no entry. Otherwise leave it to an operator. Without
this, one failed write would block reports and reviews of a public entry
until someone edited the database. This is preferable
to pretending the entry, audit and case writes commit as one transaction.

### 5. Close cases at existing lifecycle boundaries

After successful legacy admin actions close only the associated active
case, including individual successes inside bulk operations. Pass the
origin through shared cleanup so a case's own enforcement cannot close
it as handled elsewhere. Include legacy admin deletion paths. Close cases
on owner withdrawal, including full and partial updates and bulk deletion.
Use affected IDs, not a later broad query by owner or URL. Check current
public status on every queue read even if cleanup failed. Never revive a
closed case on restore or republication.

Keep report text and subject references out of application logs. Set case
and report expiry to 90 days from closure and enforce that cutoff on reads
independently of TTL deletion. Reconcile missing report expiry after a
partial write. Disclose this new retention rule in the privacy notice;
it does not extend existing snapshot retention or change audit retention.

Unpublishing leaves pages open that still show the entry as public, and a
full `PUT` from such a page would publish it again and end the notice. Let the
client state what it showed: `ifPublic=true` adds `public: true` to the
update's filter, so the check and the write are one operation. Do not compare
`updatedAt`: unpublish leaves it unchanged. Do not refuse every publication
of a moderated entry: the owner may republish after seeing the notice. The
parameter prevents accidents, not deliberate republication, and also covers
legacy admin actions and the owner's other tabs. Older website tabs and other
clients that omit it are not protected.

### 6. Keep reporting separate from the shared decision dialog

Hide Report on the user's own cards; they can fix or withdraw the entry
themselves. Do not reject such a report in the API: it is harmless, and an
admin may flag their own entry from the dashboard for a second opinion.

Use a shared dialog from `bookmark-list-element`, `note-details` and
admin Public content. Check authenticated state, public visibility and
non-shared view explicitly. Display spam or advertising separately from
off-topic. Keep failed submissions editable and show the retry delay on
429. No public badge or report count.

Add a guarded queue route and tab alongside the existing four admin areas.
In `bookmark-list-element` and `note-details`, resolve the signed-in user
and entry owner before showing management controls. Do not infer ownership
or non-ownership from missing IDs. Exclude share-link views. On ordinary
cards the owner gets Edit and Delete regardless of role or visibility.
Use the same owner check for the details-page `e` shortcut, including
`canEditBookmark()`. Keep owner deletion on the personal path.

For a different owner, show `ROLE_ADMIN` a visible shield and Moderate
label with a warning outline in the footer only if the entry is public.
Remove the direct admin-delete branch from the bookmark card so removal
requires a decision. This changes ordinary card controls, not API permissions
or the dedicated admin dashboard's single-entry and bulk actions.

Use one decision dialog from both the queue and cards,
without importing the lazy admin dashboard into public lists. Load via
`AdminService` and plain `HttpClient`, no localStorage or offline cache.

Show current content, older-report markers and plain-text details. Require
an explicit classification and rationale. Legitimate means Keep public;
off-topic means Make private only. For violations Make private is the main
button, never Delete. Use buttons rather than an action list: Delete stays
visible, disabled with a hint when not allowed, so admins can find it.
Confirm enforcement in a second step that starts on Back and ignores the
second click of a double-click. On 409 discard the stale
selection and require fresh review; on 404 refresh the originating view.
Show failures separately from empty results.

After success, notify the originating view by type, ID and action. Reuse
the list filtering pattern in `async-search-result-list` and the bookmark
and note lists to remove unpublished or deleted public rows without a
reload. Do not treat unpublishing as deletion of the owner's copy. Leave
kept entries in place and clear unavailable content from public details.

### 7. Separate owner communication from internal evidence

Keep the required internal `rationale` in the decision. Add a distinct,
optional `ownerMessage` only for unpublish. Label the audiences explicitly
in the shared decision dialog. Trim and validate both inputs independently
on the server. Never prefill the message from reports or rationale. Clear it
when switching away from Make private. Preview locally without submitting
or creating a case. Keep the message out of permanent audit data and logs;
it expires with the case. Explain its audience and retention in the privacy
notice.

Use `keycloak.protect()` and `UserIdValidator.validateUserId(request)` on
all personal notice routes, then check actual entry ownership. Resolve
only successful structured unpublishes for the current private period.
End notice eligibility on publication or deletion, not private edits.
A later switch to private or restore must not revive it. Enforce expiry
on reads even before TTL cleanup. This does not count republications or
create review cases. Never infer a reason from a report or audit action.

Let the owner dismiss a notice with Got it, a label the site already uses.
Avoid "I acknowledge", which could read as agreeing with the decision. Store
`noticeAcknowledgedAt` on the case instead of in the browser, so it applies
on all devices, expires with the case and never covers a later decision. Keep
it separate from `noticeEnded`: the edit form still shows the reason where
the owner can publish again. The routes stay no-store, so no cache needs
invalidation.

Project only the reason, optional owner text and acknowledgment for a notice.
For personal lists, collect visible private entries belonging to the user
and request badges together in batches of up to 100. Filter by ownership,
private state and active notice on the server; return type and ID pairs
only. Key the badge set by both fields. Drop stale results on page or
account changes. This avoids per-card requests without adding confidential
fields to ordinary entry responses, share links or exports.

Use a typed personal service with plain `HttpClient` and no-store responses.
Do not persist notices in localStorage, editor drafts or offline caches.
Fetch full notices only for the owner's private details and existing-entry
edit form. Use the saved visibility, not unsaved checkbox changes, so the
warning stays by Public until publication succeeds. Distinguish unavailable
notice data from a successful empty response without blocking editing.

Use one shared notice component and classification-to-copy mapping for the
admin preview and both owner views. Match the admin moderation spec's five
messages and severities. Use explicit text labels, accessible contrast and
the existing `/terms-and-conditions` route. Render optional moderator text
below the standard copy via plain-text interpolation, never HTML or Markdown.
These notices explain decisions; they do not trigger account actions.

## Risks / Trade-offs

- [Multiple submissions] -> Contributions are per revision, not independent
  votes. A count never triggers enforcement.
- [Large notes] -> Keep entry bodies out of list responses and case records;
  load the current public detail only for the selected case.
- [Diverging entry and case writes] -> Conditional actions, live visibility
  checks and reconciliation protect against duplicate or stale enforcement.
- [New personal data] -> Limit text, omit identities from review, restrict
  access and expire records. Reporters can still self-identify in free text;
  warn them not to include personal information.

## Migration Plan

1. Deploy additive collections and indexes before accepting writes. Verify
   uniqueness, expiry and recovery on standalone MongoDB. No backfill.
2. Deploy API and privacy disclosure before exposing report and queue UI.
   Verify with a regular account and an admin using disposable entries.
3. To roll back, disable new submissions and review controls, reconcile
   outstanding claims and roll back the routes. Preserve existing audit
   entries, case expiry and any already completed moderation actions.
