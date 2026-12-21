// Only the selected BB event types are processed; no message or session files are read.
type Row = { seq: number; type: string; createdAt: number; scope: { kind: string; turnId?: string }; data: unknown };
const toolTypes = new Set(["toolCall", "commandExecution", "fileChange", "fileRead", "imageGeneration", "imageView", "search", "webFetch", "webSearch"]);
const obj = (x: unknown): Record<string, any> => x && typeof x === "object" ? x as Record<string, any> : {};
const outputOf = (r: Row): number | null => {
  const n = obj(obj(obj(r.data).tokenUsage).total).outputTokens;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
};
export function summarize(input: readonly Row[], completeHistory: boolean, perTurnUsage = false, providerId = "") {
  const rows = [...input].sort((a,b) => a.seq - b.seq);
  const starts = rows.filter(r => r.type === "turn/started" && r.scope.kind === "turn" && !obj(r.data).parentToolCallId);
  const start = starts.at(-1);
  const context = rows.filter(r => r.type === "thread/contextWindowUsage/updated").at(-1);
  const contextData = obj(context?.data);
  const nonnegative = (n: unknown): number | null => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
  const costEvent = rows.filter(r => r.type === "thread/extensionState/updated" && obj(r.data).kind === "polza/cost").at(-1);
  const costData = obj(costEvent?.data), billed = obj(costData.billed);
  const billedAmount = billed.pending === 0 ? nonnegative(billed.rub) : null;
  const costRub = billedAmount ?? (costData.unpriced === false ? nonnegative(costData.rub) : null);
  const common = { generationSpeed: generationSpeed(rows, providerId), contextUsed: nonnegative(contextData.used), contextLimit: nonnegative(contextData.limit), contextEstimated: typeof contextData.estimated === "boolean" ? contextData.estimated : null, costRub, costEstimated: costRub == null ? null : billedAmount == null };
  if (!start) return { turn: null, start: null, end: null, output: null, input: null, cached: null, reasoning: null, tools: null, completeHistory, ...common };
  const turnId = start.scope.turnId;
  const relevant = rows.filter(r => r.seq >= start.seq);
  const end = relevant.find(r => r.type === "turn/completed" && r.scope.kind === "turn" && r.scope.turnId === turnId);
  const usage = relevant.filter(r => r.type === "thread/tokenUsage/updated" && (r.scope.kind !== "turn" || r.scope.turnId === turnId) && (!end || r.seq <= end.seq));
  const previous = rows.filter(r => r.type === "thread/tokenUsage/updated" && r.seq < start.seq).at(-1);
  const total = usage.length ? outputOf(usage[usage.length - 1]!) : null;
  const baseline = previous ? outputOf(previous) : completeHistory && starts.length === 1 ? 0 : null;
  const last = usage.at(-1);
  const reportedLast = last && last.scope.kind === "turn" && last.scope.turnId === turnId ? obj(obj(obj(last.data).tokenUsage).last).outputTokens : undefined;
  const validLast = typeof reportedLast === "number" && Number.isFinite(reportedLast) && reportedLast >= 0 ? reportedLast : null;
  const output = total !== null && baseline !== null && total >= baseline ? total - baseline : perTurnUsage ? validLast : null;
  const metric = (key: string) => {
    const current = nonnegative(obj(obj(obj(last?.data).tokenUsage).total)[key]);
    const prior = previous ? nonnegative(obj(obj(obj(previous.data).tokenUsage).total)[key]) : completeHistory && starts.length === 1 ? 0 : null;
    if (current !== null && prior !== null && current >= prior) return current - prior;
    return perTurnUsage && last?.scope.kind === "turn" && last.scope.turnId === turnId ? nonnegative(obj(obj(obj(last.data).tokenUsage).last)[key]) : null;
  };
  const ids = new Set<string>();
  for (const row of relevant) {
    if (end && row.seq > end.seq) break;
    if (row.type !== "item/started" || row.scope.kind !== "turn" || row.scope.turnId !== turnId) continue;
    const item = obj(obj(row.data).item);
    if (toolTypes.has(item.type) && typeof item.id === "string") ids.add(item.id);
  }
  return { turn: completeHistory ? starts.length : null, start: start.createdAt, end: end?.createdAt ?? null, output, input: metric("inputTokens"), cached: metric("cachedInputTokens") || null, reasoning: metric("reasoningOutputTokens") || null, tools: ids.size, completeHistory, ...common };
}

/** Estimate session decode rate from completed, timed responses only.
 * Codex last is per request. Claude-style last can cover a whole turn.
 */
function generationSpeed(rows: readonly Row[], providerId: string): number | null {
  const stepUsage = providerId === "codex";
  if (!stepUsage && !["claude-code", "polza"].includes(providerId)) return null;
  let tokens = 0, milliseconds = 0;
  let root: string | undefined;
  let message: { id: string; first?: number; end?: number } | undefined;
  let ambiguous = false;
  const tools = new Set<string>();
  for (const row of rows) {
    if (row.scope.kind !== "turn") continue;
    if (row.type === "turn/started" && !obj(row.data).parentToolCallId) {
      root = row.scope.turnId;
      tools.clear();
      message = undefined;
      ambiguous = false;
      continue;
    }
    if (!root || row.scope.turnId !== root) continue;
    const data = obj(row.data);
    const item = obj(data.item);
    switch (row.type) {
      case "turn/completed":
        root = undefined;
        break;
      case "item/started":
        if (toolTypes.has(item.type)) {
          tools.add(item.id);
          message = undefined;
          ambiguous = !stepUsage;
        } else if (item.type === "agentMessage" && typeof item.id === "string") {
          if (message || tools.size) ambiguous = true;
          message = { id: item.id };
        } else if (item.type === "reasoning") ambiguous = true;
        break;
      case "item/agentMessage/delta":
        if (message && message.id === data.itemId) message.first ??= row.createdAt;
        break;
      case "item/completed":
        if (toolTypes.has(item.type)) tools.delete(item.id);
        if (message && item.type === "agentMessage" && message.id === item.id) message.end ??= row.createdAt;
        break;
      case "thread/tokenUsage/updated": {
        const last = obj(obj(data.tokenUsage).last);
        if (!ambiguous && message?.first != null && message.end != null &&
            message.end > message.first && message.end <= row.createdAt &&
            Number.isSafeInteger(last.outputTokens) && last.outputTokens > 0 &&
            (last.reasoningOutputTokens ?? 0) === 0) {
          tokens += last.outputTokens;
          milliseconds += message.end - message.first;
        }
        message = undefined;
        ambiguous = !stepUsage;
        break;
      }
    }
  }
  return milliseconds > 0 ? tokens * 1000 / milliseconds : null;
}
