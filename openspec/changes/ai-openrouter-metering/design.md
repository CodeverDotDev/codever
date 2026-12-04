# Design

## Context

See proposal.md for motivation and specs/ai-usage-controls/spec.md for the
required behavior.

Current state:

- Three services call `https://api.deepseek.com/v1/chat/completions`
  directly with `superagent`: `ai-refine.service.js` (notes),
  `ai-refine-bookmark.service.js` and `assistant.service.js`. Each one
  repeats the key check, the request and the same error mapping
  (`isUnreachable`, `isAuthError`, `isRateLimit`), and the routers repeat
  the matching HTTP mapping inline.
- Routes: `POST /api/personal/users/:userId/notes/ai-refine`,
  `POST /api/personal/users/:userId/bookmarks/ai-refine` and
  `POST /api/personal/users/:userId/assistant/chat` (in `user.router.js`).
  All three use `keycloak.protect()` and the user-ID validator, then check
  a feature toggle inline and return 403: `aiNoteRefine` for both refine
  routes (added ahead of this change) and `aiAssistant` for the assistant.
- Production runs pm2 in cluster mode (`instances: max`), so any limit kept
  in process memory would apply separately in each process.
- Feature toggles are per-user ID lists in `feature-toggles.json`, read by
  `feature-toggle.service.js`.

## Goals / Non-Goals

**Goals:**
- One gateway client and one place for request admission (toggle, rate
  limit, allowance), so a fourth AI feature only has to call them.
- Enforcement that is atomic across pm2 processes, using MongoDB, which is
  already available.
- Keep prompts, response shapes and existing failure flags unchanged.

**Non-Goals:**
- Exact enforcement under concurrency: a few in-flight requests may take a
  user slightly above the allowance (see Risks).
- Plans, billing, or changing who is on the allowlists.
- Choosing a different model family or rewriting prompts.

## Decisions

### D1: One gateway service for all model calls

Add `src/routes/ai/ai-gateway.service.js` with
`chatCompletion(userId, feature, { messages, temperature, maxTokens,
responseFormat, timeoutMs })`. It posts to OpenRouter's OpenAI-compatible
endpoint with:

```json
{
  "model": "<config.ai.model>",
  "provider": {
    "zdr": true,
    "data_collection": "deny",
    "only": ["<config.ai.providers...>"],
    "require_parameters": true
  },
  "usage": { "include": true }
}
```

`require_parameters` makes routing skip providers that ignore
`response_format`, which the refine features rely on. The service maps
transport and HTTP failures to the existing flags (`isUnreachable`,
`isAuthError`, `isRateLimit`), plus a new `isNoProvider` for "no eligible
provider". It records usage (D3) for every charged response before
returning or throwing. The three feature services keep their prompts and
parsing, and call the gateway instead of DeepSeek.

- Alternative: OpenRouter's SDK or the `openai` package. Rejected: no new
  dependency is needed, and `superagent` with the current timeouts already
  works.
- Alternative: keep three copies and only change the URL. Rejected: the
  metering and provider constraints would have to be repeated three times.

### D2: Admission in one service, called from the routers

Add `src/routes/ai/ai-access.service.js` with
`admit(userId, feature)`, called in each AI route right after the user-ID
validator. In order, it:

1. Checks the toggle (`aiNoteRefine` for both refine features,
   `aiAssistant` for the assistant). If not enabled → 403, with nothing
   counted.
2. Increments the rate-limit window (D4). If over the limit → 429 with
   `rateLimited`.
3. Reads monthly usage (D3). At or above the allowance → 429 with
   `allowanceExhausted` and `resetsAt`.

It throws a new `AiAccessError` carrying `status` and flags. A shared
helper, `sendAiError(response, err)` in `src/routes/ai/ai-error.mapper.js`,
replaces the three inline mappings. This keeps the existing inline
response style of the AI routes and adds no controller layer.

- Alternative: Express middleware on each route. Rejected: the routers
  call the user-ID validator inside the handler, and admission must run
  after it.

### D3: `AiUsage` model with atomic upserts

`src/model/ai-usage.js`: `{ userId, month: 'YYYY-MM' (UTC), costMicroUsd,
promptTokens, completionTokens, calls: { noteRefine, bookmarkRefine,
assistant } }`, with a unique index on `{ userId, month }`. Recording uses
a single `updateOne(..., { $inc }, { upsert: true })`, which is atomic
across processes. Cost is stored in integer micro-USD
(`Math.round(cost * 1e6)`) to avoid floating-point drift. The allowance
comes from `config.ai.monthlyAllowanceUsd` (default 2.00).

If a charged response has no `usage.cost`, the cost is estimated from the
token counts using `config.ai.fallbackPricePerMillionTokens`
(`{ input, output }`), and a warning is logged. This means metering never
silently records zero.

### D4: Shared `RateWindow` model, fixed one-minute windows

`src/model/rate-window.js`: `{ scope, userId, windowStart (Date, minute
precision), count, expiresAt }`, with a unique index on
`{ scope, userId, windowStart }` and a TTL index on `expiresAt` (window + 2
minutes). A small `src/common/rate-window.service.js`
`hit(scope, userId, limit)` runs `findOneAndUpdate` with
`$inc: { count: 1 }`, `upsert` and `new: true`, and returns
`{ allowed, retryAfterSeconds }`. AI admission uses scope `ai` with
`config.ai.requestsPerMinute` (default 10). The model is generic so other
per-user limits (such as MCP in `mcp-open-read-access`) can reuse it.

- Alternative: `express-rate-limit` with its default memory store.
  Rejected: each pm2 process would keep its own count.
- Alternative: a sliding window. Rejected: fixed windows are simpler, and
  the boundary burst (up to twice the limit across two windows) is
  acceptable given the allowance also applies.

### D5: Configuration

- `OPENROUTER_API_KEY` is an environment variable, like the old
  `DEEPSEEK_API_KEY`, and is never put in `env.json`.
- A new `ai` section in `env.json` for each environment:
  `{ baseUrl, model, providers: [...], monthlyAllowanceUsd,
  requestsPerMinute, fallbackPricePerMillionTokens }`.
- A missing key, or an empty `providers` list, fails with
  `isAuthError`-style HTTP 500 and a generic message before any request.
- Initial values: keep a DeepSeek chat model served through OpenRouter, so
  prompt behavior stays the same, with 2–3 providers from OpenRouter's
  zero-retention list. Only the DeepSeek-operated endpoint is excluded.

### D6: Usage endpoint

`GET /api/personal/users/:userId/ai-usage` in `user.router.js`, with
`keycloak.protect()` and the user-ID validator, backed by
`ai-usage.service.getMonthlyUsage(userId)`. It returns
`{ percentUsed, resetsAt }`. `percentUsed` is
`min(100, floor(cost / allowance * 100))`. It is available to every
authenticated user, so the UI does not depend on the toggle state.

### D7: UI

- `AiUsageService` in `core/` calls the endpoint with plain `HttpClient`,
  **not** `HttpClientLocalStorageService`, because the value changes after
  every AI call. It exposes a `usage$` subject that refreshes after each AI
  request completes or fails.
- `AiUsageIndicatorComponent` in `shared/` shows "N% of this month's AI
  used". It's placed on the assistant page and next to the refine buttons
  in the note editor and the bookmark form, only when the matching toggle
  is enabled.
- The assistant component and the refine handlers map
  `allowanceExhausted` (a message with the reset date) and `rateLimited`
  (wait and retry), alongside the existing `rateLimit` and `unreachable`
  handling.
- "powered by DeepSeek" becomes "AI-assisted; see the privacy policy for
  how content is processed".

### Auth impact

- No change to `keycloak.protect()` or the user-ID validators. The new
  endpoint follows the same pattern.
- The existing inline toggle checks move into `admit` with the same 403
  responses; the order is user-ID check, toggle, rate limit, allowance.
- No localStorage caching of usage. The cached feature-toggle call is
  unchanged.

## Risks / Trade-offs

- [Concurrent requests overshoot the allowance] → The overshoot is bounded
  by the rate limit times the maximum cost of a request (about 10 cents at
  current token caps). Accepted.
- [OpenRouter omits `usage.cost`] → Use fallback token pricing, log a
  warning, and check in a task that the live response includes the cost.
- [Strict routing makes the feature unavailable when every allowed
  provider is down] → Return 503 with the existing `unreachable` UI
  message, and allow 2–3 providers.
- [Model output differs between providers] → Use the same model family,
  and keep `response_format` and parsing. `require_parameters` avoids
  providers that ignore JSON mode.
- [Data passes through a US gateway] → Accepted for now under OpenRouter's
  DPA with zero retention. EU-only routing is a later configuration change
  (`baseUrl`).

## Migration Plan

1. Create the OpenRouter account, sign the DPA, set `OPENROUTER_API_KEY`
   and add the `ai` section to the production `env.json`.
2. Deploy the API and UI together. The new collections and indexes are
   created on first use (Mongoose `autoIndex`, as the other models do).
3. Rollback: revert the deploy. `AiUsage` and `RateWindow` can stay;
   rate windows expire by TTL. Remove `DEEPSEEK_API_KEY` from the
   environment only after the new version has run without problems.

## Open Questions

- The exact model slug and provider allowlist. These are configuration
  values chosen from OpenRouter's zero-retention list at deploy time, and
  don't affect the specs or tasks.
