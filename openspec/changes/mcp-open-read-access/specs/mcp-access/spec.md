## Purpose

Define who may use Codever's MCP endpoint and how its use is limited, so
read-only MCP can be offered to every signed-in user while abusive accounts
can be blocked and request volume per user stays bounded.

## ADDED Requirements

### Requirement: MCP endpoint access modes

Access to the MCP endpoint SHALL be decided per user, on every request, by
the `mcpServer` configuration in one of two modes. In open mode, every
authenticated user SHALL have access unless their user ID is in the
blocklist. In allowlist mode, only listed user IDs SHALL have access. A
missing, malformed or unreadable configuration SHALL deny access. A user
without access SHALL receive HTTP 403 with the existing JSON-RPC error
body. The existing token, audience and `mcp:read` scope checks SHALL still
apply first. Changing the configuration SHALL take effect for the next
request without a restart.

#### Scenario: Open mode, ordinary user
- **WHEN** open mode is configured and a signed-in user not on the
  blocklist connects with a valid `mcp:read` token
- **THEN** the endpoint serves the request and the read tools are available

#### Scenario: Open mode, blocked user
- **WHEN** open mode is configured and the user's ID is on the blocklist
- **THEN** the endpoint returns HTTP 403 and no tool runs

#### Scenario: Allowlist mode
- **WHEN** allowlist mode is configured and the user is not listed
- **THEN** the endpoint returns HTTP 403, as it does today

#### Scenario: Broken configuration
- **WHEN** the `mcpServer` configuration is missing or cannot be parsed
- **THEN** every MCP request returns HTTP 403

#### Scenario: Switching back to allowlist mode
- **WHEN** an administrator switches from open mode to allowlist mode
- **THEN** the next request from a user who is not listed returns HTTP 403
  without restarting the API

### Requirement: MCP writing stays separately gated

Opening read access SHALL NOT grant MCP writing. `create_note` and
`update_note` SHALL remain available only as defined by the
`mcp-note-creation` capability (the `mcpCreateNotes` toggle and the
`mcp:write` scope), in addition to access under this capability. A blocked
user SHALL NOT be able to write even if listed in `mcpCreateNotes`.

#### Scenario: Open-mode user without creation access
- **WHEN** a signed-in user not in `mcpCreateNotes` connects in open mode
  with both scopes
- **THEN** only the four read tools are listed and a direct `create_note`
  call returns an MCP error without saving

#### Scenario: Blocked writer
- **WHEN** a user in `mcpCreateNotes` is added to the blocklist
- **THEN** the endpoint returns HTTP 403 and no note is created or updated

### Requirement: Per-user MCP rate limit

The system SHALL limit each user to a configured number of MCP requests per
minute (by default 60), counted across all MCP methods and all running API
processes. A request over the limit SHALL receive HTTP 429 with a
`Retry-After` header in seconds and a JSON-RPC error body whose message says
the rate limit was exceeded, and SHALL NOT run any tool. Requests refused
for authentication, scope or access reasons SHALL NOT count.

#### Scenario: Burst over the limit
- **WHEN** a user sends 61 MCP requests within one minute with the default
  limit
- **THEN** the 61st returns HTTP 429 with `Retry-After` and no tool runs

#### Scenario: Limit is per user
- **WHEN** one user is over the limit
- **THEN** another user's requests in the same minute are served

#### Scenario: Next minute
- **WHEN** the rate-limit window has passed
- **THEN** the user's next request is served

#### Scenario: Denied requests do not count
- **WHEN** a blocked user sends many requests
- **THEN** each returns HTTP 403, and none counts toward any rate limit

### Requirement: Discoverable MCP availability

The feature-toggle response SHALL report `mcpServer` as enabled exactly
when the user would have MCP endpoint access, so the UI shows the MCP
navigation entry and how-to link to those users only. The public MCP how-to
page and the MCP connection documentation SHALL state that read-only MCP
is available to every Codever account, that writing requires separate
enablement and the `mcp:write` scope, and that requests are rate limited.

#### Scenario: Toggle reflects open mode
- **WHEN** open mode is configured and a signed-in, non-blocked user loads
  the feature toggles
- **THEN** the response contains `mcpServer: true`

#### Scenario: Toggle reflects a block
- **WHEN** the user is on the blocklist
- **THEN** the response contains `mcpServer: false` and the UI hides the
  MCP entry

#### Scenario: How-to page wording
- **WHEN** a visitor opens the MCP how-to page
- **THEN** it says read-only access is available to every account and no
  longer says access must be enabled per account
