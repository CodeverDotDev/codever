# Proposal

## Why

Codever's Terms of Service are a generic website template that users are
"assumed" to accept by visiting the site. Nothing shows that a user ever
agreed to them, so their liability limits ("as is", no guarantee that data
is preserved) are hard to rely on. Users should explicitly accept the
current Terms before using their account, and Codever should keep a record
of that.

The new v2.0 Terms of Service and Privacy Policy are drafted in
`documentation/legal/` and need to replace the current pages.

## What Changes

- Each Terms of Service version has a version number and an effective date,
  set on the server. `GET /api/public/terms` returns the current one.
- After signing in, a user who has not accepted the current version sees a
  dialog that cannot be dismissed. It has an unticked "I agree to the Terms
  of Service" checkbox, links to the Terms and the Privacy Policy, an
  "Accept and continue" button that is enabled only when the box is ticked,
  and a "Decline and sign out" button. This applies to new users on first
  sign-in and to existing users when the version changes. Declining signs
  the user out and explains how to request account deletion.
- New personal endpoints `GET` and `POST
  /api/personal/users/:userId/terms-acceptance` read the user's acceptance
  status and record an acceptance of the current version.
- Every acceptance is stored as a permanent record (user, version, time,
  first or repeat acceptance). Users cannot change or delete these records
  through the API.
- **BREAKING** for clients of users who have not accepted the current
  version, until they accept it:
  - Personal REST requests that change data (`POST`, `PUT`, `PATCH`,
    `DELETE`) are refused with HTTP 403 and the error code
    `TERMS_NOT_ACCEPTED`. This also affects the browser extensions and
    bookmarklets.
  - `GET` requests keep working, so users can still read and export their
    own data.
  - The exceptions are creating the initial user data on first sign-in,
    recording an acceptance, and deleting the user data.
  - MCP requests are refused with HTTP 403 and a JSON-RPC error.
- If a request fails with `TERMS_NOT_ACCEPTED` during a session (for
  example because the version changed), the UI opens the acceptance dialog.
- The `/terms-and-conditions` and `/privacy-policy` pages show the v2.0
  text from `documentation/legal/`, with version and effective date, once its
  placeholders are filled in.
- Out of scope (tracked in the legal review notes, kept outside the repo):
  - complete account deletion;
  - access-log and feedback retention;
  - consent for the DeepSeek transfer;
  - replacing the Gravatar default avatar.

## Capabilities

### New Capabilities

- `terms-acceptance`: versioned Terms of Service, the acceptance dialog,
  acceptance records, and refusal of personal writes and MCP requests until
  the current version is accepted.
- `legal-pages`: content and version display of the Terms of Service and
  Privacy Policy pages.

### Modified Capabilities

None. No existing spec covers sign-in, user data or the legal pages; the
refusal of personal writes is defined in `terms-acceptance`.

## Impact

- **Apps**: both `codever-api` and `codever-ui`.
- **Routes**: new public route `GET /api/public/terms`. New personal routes
  `GET` and `POST /api/personal/users/:userId/terms-acceptance`. All
  personal routes below `/api/personal/users/:userId` and the authenticated
  MCP endpoint `POST /api/mcp` gain the acceptance check.
- **APIs**: new HTTP 403 response with `TERMS_NOT_ACCEPTED` and the current
  version on personal write requests and MCP; new 400 response when
  accepting a version that is not current. OpenAPI documents both new
  endpoints and the new 403.
- **Mongoose models**: new `TermsAcceptance` model (collection of permanent
  acceptance records with an index on user and version). The `User` model
  is unchanged.
- **Configuration**: the current Terms version and effective date are set
  in the API code, and the UI shows the same values on
  `/terms-and-conditions`.
- **Dependencies**: none added.
- **Docs**: `documentation/legal/` drafts become the page content;
  `documentation/mcp/mcp-auth.md` mentions the new 403.
