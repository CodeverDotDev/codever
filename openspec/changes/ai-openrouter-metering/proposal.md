# Proposal

## Why

All AI features (note refine, bookmark refine and the "Ask Codever"
assistant) send users' private notes, bookmarks and fetched page text to
the DeepSeek hosted API, with no per-user spending limit. The two refine
endpoints are not gated on the server at all: any signed-in user can call
them directly, and Codever pays for every call. Before AI becomes a paid
tier, model calls need a provider with zero data retention and a data
processing agreement, a per-user spend ceiling, and abuse protection. These
lower cost and risk today, independently of billing.

The missing server-side check on the refine endpoints was fixed ahead of
this change: both now return 403 unless the user is enabled for
`aiNoteRefine`. This change keeps that behavior and moves it into the
shared admission step.

## What Changes

- Route all three AI features through OpenRouter's OpenAI-compatible API
  instead of the DeepSeek hosted API. Every request requires zero data
  retention, denies providers that store or train on data, and is limited
  to a configured allowlist of providers. The model and providers are
  configuration, not code.
- Record the actual cost of every successful AI call per user and calendar
  month (UTC).
- Enforce a monthly AI allowance per user, by default USD 2.00 of model
  spend. When it is used up, AI calls are refused until the next month
  starts. Users see their usage as a percentage, never as tokens or money.
- Add a per-user rate limit on the AI endpoints, shared across API
  processes.
- Move the existing server-side toggle checks (`aiNoteRefine` for both
  refine endpoints, `aiAssistant` for the assistant) into one admission
  step that runs before the rate limit and allowance checks. The 403
  behavior is unchanged.
- Show the monthly usage percentage in the assistant page and the refine
  areas, and a clear message when the allowance or rate limit is reached.
- Replace "powered by DeepSeek" UI text, and add an AI processing section to
  the privacy policy naming OpenRouter and the allowed providers.
- Out of scope: plans, payments, trials, semantic search, MCP changes, and
  any change to who is on the AI allowlists.

## Capabilities

### New Capabilities

- `ai-usage-controls`: the provider data-handling requirements, server-side
  access gating, per-user monthly allowance with percentage reporting, and
  rate limiting for the AI note refine, bookmark refine and assistant
  features.

### Modified Capabilities

None. No existing spec covers the AI features.

## Impact

- **Apps**: `codever-api` and `codever-ui`.
- **Routes**: personal (authenticated) routes only:
  `POST /api/personal/users/:userId/notes/ai-refine`,
  `POST /api/personal/users/:userId/bookmarks/ai-refine`, the assistant
  endpoint in `user.router.js`, and a new
  `GET /api/personal/users/:userId/ai-usage`. No public route changes. MCP
  is unaffected.
- **APIs**: existing AI response bodies are unchanged on success. New
  failure responses: 429 with `allowanceExhausted: true` or
  `rateLimited: true`. The existing 403 for users who are not enabled and
  the existing 429 for provider rate limits stay.
- **Mongoose models**: new `AiUsage` (per user and month: cost, tokens and
  call counts) and a generic `RateWindow` (per scope, user and minute, with
  a TTL index), shared with other per-user limits. No change to existing
  models.
- **Configuration**: `OPENROUTER_API_KEY` replaces `DEEPSEEK_API_KEY` in
  environment examples; a new `ai` section in `env.json` holds the model,
  provider allowlist, monthly allowance and rate limit.
- **Dependencies**: none added. The existing `superagent` client is reused.
- **Docs**: privacy policy page; environment examples
  (`nodemon.json.example`, `pm2-process.example.json`,
  `env.json.example`).
