import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { summarize } from "./stats";

const result = z.object({ turn: z.number().nullable(), start: z.number().nullable(), end: z.number().nullable(), output: z.number().nullable(), input: z.number().nullable(), cached: z.number().nullable(), reasoning: z.number().nullable(), generationSpeed: z.number().nullable(), contextUsed: z.number().nullable(), contextLimit: z.number().nullable(), contextEstimated: z.boolean().nullable(), costRub: z.number().nullable(), costEstimated: z.boolean().nullable(), tools: z.number().nullable(), completeHistory: z.boolean() });
export const rpcContract = defineRpcContract({ stats: { input: z.object({ threadId: z.string().min(1).max(200) }), output: result } });
export default function plugin(bb: BbPluginApi) {
  bb.settings.define({
    placement: { type: "select", label: "Placement", options: ["action", "banner"], experimental_optionLabels: { action: "Inside composer", banner: "Above composer" }, default: "action" },
    showSpeed: { type: "boolean", label: "Show generation speed", default: true },
    showTurn: { type: "boolean", label: "Show turn", default: true },
    showElapsed: { type: "boolean", label: "Show elapsed time", default: false },
    showTools: { type: "boolean", label: "Show tool calls", default: false },
  });
  type Row = Parameters<typeof summarize>[0][number];
  type Entry = { rows: Row[]; initialized: boolean; complete: boolean; providerId?: string; expires: number; pending?: Promise<ReturnType<typeof summarize>> };
  const cache = new Map<string, Entry>();
  const types = ["turn/started", "turn/completed", "item/started", "item/completed", "item/agentMessage/delta", "thread/tokenUsage/updated", "thread/contextWindowUsage/updated", "thread/extensionState/updated"] as const;
  async function load(threadId: string, entry: Entry) {
    const initial = !entry.initialized;
    if (initial) entry.providerId = (await bb.sdk.threads.get({ threadId })).providerId;
    const incoming: Row[] = [];
    let cursor = initial ? undefined : Math.max(0, ...entry.rows.map(row => row.seq));
    let complete = entry.complete;
    for (let page = 0; page < 20; page++) {
      const batch = await bb.sdk.threads.events.list({ threadId, ...(initial ? { beforeSeq: cursor, order: "desc" as const } : { afterSeq: cursor, order: "asc" as const }), limit: 100, types });
      for (const row of batch) {
        let data: unknown = {};
        if (row.type === "turn/started") data = { parentToolCallId: row.data.parentToolCallId };
        if (row.type === "item/agentMessage/delta" && row.data.delta) data = { itemId: row.data.itemId };
        if (row.type === "item/started") data = { item: { id: row.data.item.id, type: row.data.item.type } };
        if (row.type === "item/completed") data = { item: { id: row.data.item.id, type: row.data.item.type } };
        if (row.type === "thread/tokenUsage/updated") data = { tokenUsage: { total: row.data.tokenUsage.total, last: row.data.tokenUsage.last } };
        if (row.type === "thread/contextWindowUsage/updated") { const c = row.data.contextWindowUsage; data = { used: c.usedTokens, limit: c.modelContextWindow, estimated: c.estimated }; }
        if (row.type === "thread/extensionState/updated" && row.data.kind === "polza/cost") { const p = row.data.payload; if (p && typeof p === "object" && !Array.isArray(p)) { const billed = p.billed; data = { kind: "polza/cost", rub: p.rub, unpriced: p.unpriced, billed: billed && typeof billed === "object" && !Array.isArray(billed) ? { rub: billed.rub, pending: billed.pending } : null }; } }
        incoming.push({ seq: row.seq, type: row.type, createdAt: row.createdAt, scope: row.scope, data });
      }
      if (batch.length < 100) { if (initial) complete = true; break; }
      cursor = batch[batch.length - 1]!.seq;
    }
    const rows = [...entry.rows, ...incoming].sort((a, b) => a.seq - b.seq);
    if (rows.length > 2000) { rows.splice(0, rows.length - 2000); complete = false; }
    entry.rows = rows;
    entry.initialized = true;
    entry.complete = complete;
    entry.expires = Date.now() + 2500;
    return summarize(rows, complete, ["polza", "claude-code"].includes(entry.providerId ?? ""), entry.providerId);
  }
  bb.rpc.register(rpcContract, { stats: async ({ threadId }) => {
    let entry = cache.get(threadId);
    if (!entry) {
      if (cache.size >= 64) cache.delete(cache.keys().next().value!);
      entry = { rows: [], initialized: false, complete: false, expires: 0 };
      cache.set(threadId, entry);
    } else { cache.delete(threadId); cache.set(threadId, entry); }
    if (entry.pending) return entry.pending;
    if (entry.expires > Date.now()) return summarize(entry.rows, entry.complete, ["polza", "claude-code"].includes(entry.providerId ?? ""), entry.providerId);
    const current = entry;
    const pending = load(threadId, current);
    current.pending = pending;
    try { return await pending; } finally { if (current.pending === pending) current.pending = undefined; }
  }});


}
