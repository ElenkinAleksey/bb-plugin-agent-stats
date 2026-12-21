# Agent Stats specification

## Start here

Agent Stats is a bb plugin for people who want to inspect an agent turn without leaving the composer. Version 0.2.0 replaces effective turn throughput with estimated generation speed. Marketplace indexing is not confirmed here. Read this specification, [README.md](README.md), the implementation and tests before changing behavior. Treat current behavior below as the baseline; proposed work is not implemented.

## Current architecture

- `server.ts` registers settings and a validated stats RPC. It reads selected bb thread events, retains only metric fields, and maintains a bounded in-memory cache.
- `stats.ts` derives turn statistics and estimated generation speed. `app.tsx` renders composer actions, a banner and a details popup; `style.css` styles them.
- `stats.test.ts` checks calculation edge cases; `integration.test.mjs` uses the SDK fake host to check incremental reads. `package.json` declares the SDK and bb compatibility requirements. `PLUGIN_OVERVIEW.md` describes the public listing.
- The action appears before voice/submit controls; bb can hide it in compact layout or place it in More. The banner is above the composer. Settings choose placement and visible compact metrics.

## Metric semantics and limits

The latest root `turn/started` is the current turn. Turn number is the count of root starts only when retained matching history is complete. Distinct supported tool-start item IDs count tool calls; they are not provider steps. A maximum of 2,000 matching events is retained per thread. Further requests read newer events; results are cached for 2.5 seconds and at most 64 threads.

Output and other turn token counts use the difference between cumulative counters when a valid baseline exists. For supported Claude-style providers, a matching turn-scoped per-turn count can supply a missing baseline. Missing or reset counters are unavailable, never inferred from message text. Ambiguous zero cache and reasoning counts appear unavailable. Codex input includes cached tokens; Claude input excludes cache reads and writes. Reasoning is part of output, not an additional total.

**Generation speed** (tok/s) uses the sum of reported output tokens divided by the sum of measured response durations in retained thread history. Each duration runs from the first text fragment received by bb to completion of the same assistant message. This excludes initial waiting and tool execution. Buffering and network delays can affect the estimate. The value stays fixed until another measurable response arrives. A dash means no usable sample.

Codex supplies last-request counts. For Claude Code and Polza, turn counts are usable only for a single response without tools. Steps with reported reasoning tokens, missing timestamps or missing counts are skipped. Other providers, including DeepSeek via ACP, have no speed reading until their token accounting is supported.

Context is the latest reported used/maximum context, marked as an estimate when reported so. Codex, Claude Code and DeepSeek Harness have been exercised through bb; DeepSeek Harness supplied context in the observed ACP session but not output usage. Other provider plugins can supply metrics through standard bb events. Actual availability depends on the bridge. Provider-native step count remains unavailable. Optional provider-reported session cost is shown only when available; estimated and fully billed values are distinguished.

## Privacy and trust

The plugin requests selected event records through the local bb SDK. It retains metric fields in memory and does not send message text, tool arguments or paths to the UI, persist them in plugin storage, or log them. It does not read provider session files, request credentials or make external network requests. bb plugins run as trusted server code; these properties describe this implementation, not a sandbox guarantee.

## Requirements and acceptance

1. **R1, placement:** Provide an action and a selectable banner, scoped to a thread. Acceptance: select each setting in bb and verify position and details popup; see `app.tsx`.
2. **R2, honest usage:** Show unavailable data as a dash; do not manufacture token counts or steps. Acceptance: missing-baseline, reset and scoped-usage tests in `stats.test.ts`.
3. **R3, generation speed:** Replace effective speed in the existing compact field and popup with estimated generation speed (tok/s). Divide summed reported output by summed first observed output delta to matching message completion durations over measurable steps in retained root turns. Use Codex last-step usage, or a single unambiguous turn output for turn counters. Exclude tools, pre-stream waiting, missing or mismatched timing, hidden reasoning and invalid samples. Never substitute elapsed turn throughput. Acceptance: test weighted aggregation, waiting, concurrent tools, missing counts, nested turns, zero duration, and real bb event replay. Verify both views show one decimal and tok/s without an approximation sign. Show a dash without valid samples.
4. **R4, isolation and bounds:** Derive statistics per thread, cap retained events, and fetch subsequent events incrementally. Acceptance: `integration.test.mjs` checks the incremental cursor; inspect `server.ts` for limits and test concurrent threads before changing the cache.
5. **R5, context and cost:** Display only reported context and optional session cost, marking estimates. Acceptance: context and cost tests in `stats.test.ts`.
6. **R6, lifecycle and privacy:** Do not create external requests or persist conversation content. Acceptance: review event projection and RPC output in `server.ts`; no claim of automatic privacy-test coverage.

## Development history

The work began by comparing existing bb plugins with the requested compact status line. The first implementation used bb events, followed by local installation and a UI check. The details view was redesigned after feedback. Existing provider sessions exposed a missing-baseline case, which was corrected and tested. A long-running tool showed why effective speed must be labeled and measured at the last usage update. The first GitHub release was then published with an explicitly illustrative preview.

## Proposed next work

1. **Provider-native generation speed:** Investigate provider timing contracts. Done when authoritative boundaries and token counts are documented, tested for waiting and concurrent tools, and unavailable otherwise. Do not equate text streaming rate with provider inference speed.
2. **ACP and DeepSeek metrics:** Investigate a safe supported association and provider-reported token/step fields. Done when identity, privacy, missing-data and restart cases are tested without reading conversation contents or guessing sessions.
3. **Correctness and performance:** Test parallel threads, subagent accounting, event retention/reset and cache limits. Done when focused tests and a measured resource check cover those cases.
4. **Release readiness:** Validate clean Git installation, accessibility and provider-specific semantics; update docs and compatibility requirements with evidence.

## Spec-first workflow

Before a behavior change, update the relevant requirement and acceptance criteria, identify affected contracts, then implement and test. Mark unverified proposals as proposed. Run:

```sh
npm run typecheck
npm test
bb plugin types --check
bb plugin build
node --test integration.test.mjs
```

For UI or provider behavior, perform an appropriate live check and report what was not verified. Keep `README.md` and this file consistent. Releases use new semver tags; never move an existing tag. Any remote publication requires the applicable release approval and checks.
