# Agent Stats

For project context, requirements and the roadmap, see [SPEC.md](SPEC.md).

**See how an agent turn is progressing, without leaving the composer.**

Agent Stats adds a compact line beside the microphone in [bb](https://getbb.app/). Click it to open a fuller view of the turn, including token counts, elapsed time, tool calls and context usage when bb receives those values from the provider. You can move the line above the composer in the plugin settings.

![Agent Stats component preview](screenshots/agent-stats-demo-v2.png)

*Illustrative sample data. This preview shows the older speed label.*

## At a glance

```text
⚡ 42.8 tok/s · Turn 12
```

The expanded view can show output, input, cached and reasoning tokens; elapsed time; tool calls; context usage. A dash means bb has not provided enough information to calculate a value. Provider-native step count is unavailable.

## What the speed means

**Generation speed** (tok/s) uses the sum of reported output tokens divided by the sum of measured response durations in retained thread history. Each duration runs from the first text fragment received by bb to completion of the same assistant message. This excludes initial waiting and tool execution. Buffering and network delays can affect the estimate. The value stays fixed until another measurable response arrives. A dash means no usable sample.

Codex supplies last-request counts. For Claude Code and Polza, turn counts are usable only for a single response without tools. Steps with reported reasoning tokens, missing timestamps or missing counts are skipped. Other providers, including DeepSeek via ACP, have no speed reading until their token accounting is supported.

## Providers and availability

| Provider | What Agent Stats can read |
| --- | --- |
| Codex | bb turn events and provider-reported token usage |
| Claude Code | bb turn events and provider-reported token usage |
| DeepSeek Harness | bb turn events and context usage when reported by the ACP bridge; output tokens depend on the bridge |

Other providers, including custom provider plugins, can work when they publish standard bb events. Available metrics depend on what each provider reports. Availability varies by provider, session and bb version. The plugin does not estimate token counts from visible text, read provider session files, or infer native provider steps. A long history is bounded: if older events fall outside the 2,000-event window, the turn number is unavailable.

Providers account for input and cached tokens differently: Codex includes cache in input, while Claude's input excludes cached reads and writes. Reasoning tokens are already part of output; do not add them a second time. bb can normalize absent cache and reasoning counts to zero, so Agent Stats displays ambiguous zeros as unavailable. Context values may be estimates.

## Install

Requires bb **0.52 or later** and Plugin SDK **0.6.255 or later**. The chosen agent provider and any required accounts or model access are separate from this plugin.

Install from bb's Plugins page or from the GitHub source:

```sh
bb plugin install 'git:https://github.com/ElenkinAleksey/bb-plugin-agent-stats.git@^0.2.0'
```

For development, clone the repository, install dependencies, and register the local directory:

```sh
npm install --include=dev
bb plugin install .
bb plugin dev
```

In **Settings → Plugins → Agent Stats**, choose **Inside composer** or **Above composer**, and select which metrics appear in the compact line. bb may hide action-row extensions in compact layouts or place additional plugin actions in its More menu.

## Privacy and operation

Agent Stats uses the local bb SDK. It makes no external network requests, does not ask for API keys, and does not read provider session files. It requests selected bb event records and keeps only the fields needed for metrics in memory. It does not send message text, tool arguments or paths to the plugin UI, write them to its own storage, or log them. As with other bb plugins, its code runs with full trust in the bb server process.

## Development and checks

```sh
npm install --include=dev
npm run typecheck
npm test
bb plugin types --check
bb plugin build
node --test integration.test.mjs
```

The integration test uses the bb SDK fake host and checks that subsequent reads request only new events.
