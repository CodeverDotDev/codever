# Tasks

## 1. Configuration and models

- [ ] 1.1 Add the `ai` section (`baseUrl`, `model`, `providers`,
  `monthlyAllowanceUsd`, `requestsPerMinute`,
  `fallbackPricePerMillionTokens`) to each environment in
  `env.json.example`. Replace `DEEPSEEK_API_KEY` with `OPENROUTER_API_KEY`
  in `nodemon.json.example` and `pm2-process.example.json`. Verify that
  `env.json.example` still parses and the existing config-based unit tests
  pass.
- [ ] 1.2 Add the `AiUsage` model (unique `{ userId, month }`). Add the
  generic `RateWindow` model (unique `{ scope, userId, windowStart }`, TTL
  on `expiresAt`) and `rate-window.service.js` `hit(scope, userId, limit)`,
  unless they already exist from `mcp-open-read-access`. Verify the index
  definitions and `hit` (allowed, refused, `retryAfterSeconds`) with unit
  tests.

## 2. Metering and admission services

- [ ] 2.1 Implement `ai-usage.service.js`: `recordUsage` (an atomic
  `$inc` upsert in micro-USD, with the fallback token price when
  `usage.cost` is missing), `getMonthlyUsage` (`percentUsed` capped at 100,
  `resetsAt`) and the UTC month key. Verify with unit tests: cost
  rounding, missing cost, 25%, over 100%, no usage, and the December →
  January rollover.
- [ ] 2.2 Implement `ai-access.service.js` `admit(userId, feature)`: toggle
  → rate window → allowance, throwing `AiAccessError` with the status,
  flags, `Retry-After` and `resetsAt`. Verify with unit tests that a
  refused toggle check increments nothing, that request 11 of 10 is
  refused with a correct `Retry-After`, that features share one limit, and
  that usage at the allowance is refused while usage just below it is
  admitted.
- [ ] 2.3 Add `ai-error.mapper.js` `sendAiError(response, err)`, mapping
  `AiAccessError`, `isUnreachable`, `isNoProvider`, `isAuthError` and
  `isRateLimit` to the spec's statuses and flags, with generic messages.
  Verify with unit tests that each case maps correctly and that no error
  detail or key appears in the body.

## 3. Gateway and feature services

- [ ] 3.1 Implement `ai-gateway.service.js` `chatCompletion`, sending
  `zdr`, `data_collection: "deny"`, `only`, `require_parameters` and
  `usage.include`, and recording usage for every charged response
  (including when the caller later fails to parse it). Verify with unit
  tests on the request body and headers, usage recording, the
  missing-key and empty-provider-list errors, and the 401/429/timeout/
  no-provider mapping.
- [ ] 3.2 Switch `ai-refine.service.js`, `ai-refine-bookmark.service.js`
  and `assistant.service.js` to the gateway, keeping prompts, parameters,
  timeouts and response shapes. Update their existing unit tests to mock
  the gateway instead of DeepSeek, and verify they pass unchanged
  otherwise.

## 4. Routes

- [ ] 4.1 Call `admit` and `sendAiError` in the note refine, bookmark
  refine and assistant routes after the user-ID validator, replacing the
  inline error mapping and the inline toggle checks of all three routes.
  Verify that `ai-refine-gate.router.test.js` still passes (403 for users
  who are not enabled, no AI call), extend it to the assistant route, and
  add cases that the 429 flags are passed through.
- [ ] 4.2 Add `GET /api/personal/users/:userId/ai-usage` to
  `user.router.js` and document it in `docs/openapi/openapi.yaml`, along
  with the new 403/429 responses on the AI routes. Verify with a route
  unit test, and by checking `/api/docs` renders the endpoint.
- [ ] 4.3 Add `*.integration-test.js` coverage against local MongoDB, with
  the gateway HTTP call stubbed: usage accumulates across concurrent
  requests, the rate limit holds across two parallel requests at the
  limit, and `ai-usage` returns 401 for another user's ID. Verify with
  `npm run test:integration` in `apps/codever-api`.

## 5. UI

- [ ] 5.1 Add `AiUsageService` (plain `HttpClient`, no localStorage cache,
  refreshed after each AI call) and `AiUsageIndicatorComponent`. Show it on
  the assistant page and next to the note and bookmark refine buttons when
  the matching toggle is enabled. Verify with Vitest specs: rendering the
  percentage, and refreshing after an AI call completes.
- [ ] 5.2 Handle `allowanceExhausted` (a message with the reset date) and
  `rateLimited` (wait and retry) in the assistant component and both refine
  handlers. Replace the two "powered by DeepSeek" texts. Verify with Vitest
  specs for both messages, and with `npm run lint`.
- [ ] 5.3 Add the AI processing section to the privacy policy page: what
  each feature sends, OpenRouter and the allowed providers, zero retention,
  no training, and that AI runs only when triggered. Verify with the
  existing privacy-policy component spec, extended to assert the section
  is present.

## 6. Verification

- [ ] 6.1 Run `npm test` in `apps/codever-api` and `npm test` and
  `npm run build` in `apps/codever-ui`, and confirm all pass.
- [ ] 6.2 Run a local check with a real OpenRouter key and the configured
  providers: run each AI feature once, confirm that the response includes
  `usage.cost` and is recorded, that `percentUsed` increases in the UI,
  and that lowering `monthlyAllowanceUsd` below current usage produces the
  exhausted message. Record the results in the change; unavailable checks
  are not passes.
