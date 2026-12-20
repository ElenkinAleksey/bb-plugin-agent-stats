## See the current turn at a glance

The preview uses illustrative sample data. Generation speed and provider step are not available in this version.

Agent Stats puts a compact status line beside the microphone in the bb composer. Click it for a fuller view, or move the line above the composer in plugin settings. Choose which metrics appear in the compact line.

When bb receives the data from your provider, the details can show output, input, cached and reasoning tokens, elapsed time, tool calls and context usage. Missing values appear as a dash.

## Understand the speed

Effective speed is output tokens divided by elapsed turn time, including waiting and tool execution. It is not the model's raw generation speed. During a turn the number is a snapshot through the last usage update; after completion it covers the full turn. Pure generation speed and provider-native step count are not available in this version.

## Providers and privacy

Codex and Claude Code can supply token usage through bb. DeepSeek Harness supplies only the metrics its ACP bridge reports; context can be available even when output tokens are not. Custom provider plugins can also work when they publish standard bb events. Provider accounts and model access are separate.

Agent Stats uses the local bb SDK, does not request API keys or read provider session files, and makes no external network requests. Like other bb plugins, it runs as trusted code in the bb server. Requires bb 0.52 or later and Plugin SDK 0.6.255 or later.
