## See the current turn at a glance

The preview uses illustrative sample data. This preview shows the older speed label.

Agent Stats puts a compact status line beside the microphone in the bb composer. Click it for a fuller view, or move the line above the composer in plugin settings. Choose which metrics appear in the compact line.

When bb receives the data from your provider, the details can show output, input, cached and reasoning tokens, elapsed time, tool calls and context usage. Missing values appear as a dash.

## Understand the speed

**Generation speed** (tok/s) uses the sum of reported output tokens divided by the sum of measured response durations in retained thread history. Each duration runs from the first text fragment received by bb to completion of the same assistant message. This excludes initial waiting and tool execution. Buffering and network delays can affect the estimate. The value stays fixed until another measurable response arrives. A dash means no usable sample.

Codex supplies last-request counts. For Claude Code and Polza, turn counts are usable only for a single response without tools. Steps with reported reasoning tokens, missing timestamps or missing counts are skipped. Other providers, including DeepSeek via ACP, have no speed reading until their token accounting is supported.

## Providers and privacy

Codex and Claude Code can supply token usage through bb. DeepSeek Harness supplies only the metrics its ACP bridge reports; context can be available even when output tokens are not. Custom provider plugins can also work when they publish standard bb events. Provider accounts and model access are separate.

Agent Stats uses the local bb SDK, does not request API keys or read provider session files, and makes no external network requests. Like other bb plugins, it runs as trusted code in the bb server. Requires bb 0.52 or later and Plugin SDK 0.6.255 or later.
