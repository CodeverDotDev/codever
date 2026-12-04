## Purpose

Keep Codever's AI features (note refine, bookmark refine and the assistant)
private, affordable and hard to abuse: model calls use only zero-retention
providers, each user has a monthly spend allowance shown as a percentage,
and requests are gated and rate limited on the server.

## ADDED Requirements

### Requirement: Zero-retention AI providers

Every model request made for note refine, bookmark refine or the assistant
SHALL be sent through the configured AI gateway with zero data retention
required, providers that store or train on request data excluded, and
routing limited to the configured provider allowlist. If no eligible
provider can serve the request, the call SHALL fail without falling back to
a provider outside these constraints. No AI feature SHALL send user content
to the DeepSeek hosted API directly.

#### Scenario: Request constraints are always applied
- **WHEN** any of the three AI features makes a model request
- **THEN** the request requires zero data retention, denies data
  collection, and allows only the configured providers

#### Scenario: No eligible provider
- **WHEN** no allowed zero-retention provider can serve a request
- **THEN** the endpoint returns HTTP 503 with a generic "AI service is
  unavailable" message
- **AND** no other provider receives the content and no usage is recorded

#### Scenario: Missing gateway configuration
- **WHEN** the gateway API key or the provider allowlist is not configured
- **THEN** AI endpoints return HTTP 500 with a message that does not
  reveal key or configuration values, and no model request is made

### Requirement: Server-side AI feature access

The note refine and bookmark refine endpoints SHALL require the user to be
enabled for the `aiNoteRefine` feature, and the assistant endpoint SHALL
require the `aiAssistant` feature, in addition to the existing
authentication and user-ID checks. A user who is not enabled SHALL receive
HTTP 403. No model request SHALL be made, and no usage or rate-limit count
SHALL be recorded, for a refused request.

#### Scenario: Refine called directly by a user who is not enabled
- **WHEN** an authenticated user not enabled for `aiNoteRefine` calls the
  note or bookmark refine endpoint for their own user ID
- **THEN** the endpoint returns HTTP 403 and no model request is made

#### Scenario: Enabled user
- **WHEN** an authenticated user enabled for the feature calls a refine or
  assistant endpoint for their own user ID with a valid body
- **THEN** the request proceeds to the rate-limit and allowance checks

#### Scenario: Another user's ID
- **WHEN** a user calls an AI endpoint with another user's ID in the path
- **THEN** the existing user-ID check returns HTTP 401 and no model
  request is made

### Requirement: Monthly AI usage recording

For every model request that the gateway reports as charged, the system
SHALL add the reported cost to the user's usage for the current calendar
month in UTC, together with the token counts and the feature used. Usage
SHALL be recorded even when the response cannot be used (for example,
invalid JSON from the model). A request the gateway reports as not charged
SHALL add no cost. Concurrent requests SHALL NOT lose updates.

#### Scenario: Successful call is recorded
- **WHEN** an enabled user's assistant request succeeds and the gateway
  reports a cost
- **THEN** that cost is added to the user's usage for the current UTC month

#### Scenario: Charged call with unusable output
- **WHEN** a refine request is charged but the model output cannot be
  parsed
- **THEN** the endpoint returns its existing failure response and the cost
  is still recorded

#### Scenario: Concurrent calls
- **WHEN** two charged requests for the same user complete at the same time
- **THEN** the recorded monthly usage equals the sum of both costs

#### Scenario: New month
- **WHEN** the first request of a new UTC month is made
- **THEN** it is counted against a new month starting from zero

### Requirement: Monthly AI allowance

Each user SHALL have a monthly AI allowance, by default USD 2.00 of model
spend, set in configuration. Before a model request, if the user's
recorded usage for the current UTC month has reached the allowance, the
endpoint SHALL return HTTP 429 with `allowanceExhausted: true`, the time
the allowance resets (the start of the next UTC month), and a message
saying the monthly AI allowance is used up. No model request SHALL be made.
A request admitted below the allowance MAY finish above it; later requests
in that month are then refused.

#### Scenario: Allowance used up
- **WHEN** a user whose usage this month has reached the allowance calls
  any AI endpoint
- **THEN** the endpoint returns HTTP 429 with `allowanceExhausted: true`
  and the reset time, and no model request is made

#### Scenario: Last request crosses the allowance
- **WHEN** a user just below the allowance makes a request whose cost takes
  usage above it
- **THEN** that request succeeds and the next request that month is
  refused with `allowanceExhausted: true`

#### Scenario: Allowance resets
- **WHEN** a user who used up last month's allowance makes a request in a
  new UTC month
- **THEN** the request is admitted

### Requirement: AI usage reporting

The system SHALL provide an authenticated personal endpoint,
`GET /api/personal/users/:userId/ai-usage`, returning the user's usage for
the current UTC month as `percentUsed` (an integer from 0 to 100, capped at
100) and `resetsAt` (the start of the next UTC month). It SHALL NOT return
money amounts, token counts, or the allowance value. It SHALL be available
to every authenticated user for their own ID, returning 0 for a user with no
usage. Another user's ID SHALL return HTTP 401.

#### Scenario: Partial usage
- **WHEN** a user has used 0.50 of a 2.00 allowance this month
- **THEN** the endpoint returns `percentUsed: 25` and the reset time

#### Scenario: Usage above the allowance
- **WHEN** a user's recorded usage exceeds the allowance
- **THEN** the endpoint returns `percentUsed: 100`

#### Scenario: No usage
- **WHEN** a user has made no charged AI requests this month
- **THEN** the endpoint returns `percentUsed: 0`

### Requirement: AI request rate limit

The system SHALL limit each user to a configured number of AI requests per
minute (by default 10), counted together across note refine, bookmark
refine and the assistant, and across all running API processes. A request
over the limit SHALL return HTTP 429 with `rateLimited: true` and a
`Retry-After` header in seconds. No model request SHALL be made and no cost
recorded for it. Requests refused by the access check SHALL NOT count.

#### Scenario: Burst over the limit
- **WHEN** an enabled user sends 11 AI requests within one minute with the
  default limit
- **THEN** the 11th returns HTTP 429 with `rateLimited: true` and a
  `Retry-After` header, and no model request is made for it

#### Scenario: Limit shared across features
- **WHEN** a user mixes assistant and refine requests within one minute
- **THEN** all of them count toward the same per-minute limit

#### Scenario: Next minute
- **WHEN** the rate-limit window has passed
- **THEN** the user's next request is admitted

### Requirement: Existing AI failure responses

Successful AI responses SHALL keep their existing shape. The existing
failure responses SHALL keep their status codes and flags: HTTP 503 with
`unreachable: true` when the gateway cannot be reached or times out, and
HTTP 429 with `rateLimit: true` when the gateway itself rate limits.
Failure messages SHALL NOT include prompts, user content, API keys, or
provider error details.

#### Scenario: Gateway timeout
- **WHEN** the gateway does not respond within the endpoint's timeout
- **THEN** the endpoint returns HTTP 503 with `unreachable: true`

#### Scenario: Gateway rate limit
- **WHEN** the gateway responds with HTTP 429
- **THEN** the endpoint returns HTTP 429 with `rateLimit: true`, distinct
  from `rateLimited` and `allowanceExhausted`

### Requirement: Usage and limit messages in the UI

For users enabled for an AI feature, the assistant page and the note and
bookmark refine areas SHALL show the current monthly usage as a percentage.
When a request is refused, the UI SHALL show a specific message: for an
exhausted allowance, that the monthly AI allowance is used up and when it
resets; for the per-minute limit, to wait and retry. AI feature text SHALL
NOT name a specific model vendor.

#### Scenario: Usage shown
- **WHEN** an enabled user opens the assistant page
- **THEN** the page shows the percentage of this month's AI allowance used

#### Scenario: Allowance exhausted message
- **WHEN** a refine request returns `allowanceExhausted: true`
- **THEN** the UI states the allowance is used up and shows the reset date

#### Scenario: Usage stays current
- **WHEN** an AI request completes
- **THEN** the displayed percentage reflects the new usage without a page
  reload

### Requirement: AI processing disclosure

The privacy policy SHALL describe that content submitted to AI features is
processed through OpenRouter and the allowed model providers, with zero
data retention and no training on the data, and that AI features run only
when the user triggers them.

#### Scenario: Privacy policy lists AI processing
- **WHEN** a visitor opens the privacy policy page
- **THEN** it names OpenRouter, states what content is sent for each AI
  feature, and states the zero-retention and no-training terms
