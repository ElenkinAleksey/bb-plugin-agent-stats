import { useCallback, useEffect, useState } from "react";
import { definePluginApp, useComposer, useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import { effectiveSpeed } from "./stats";
import "./style.css";

type Stats = { turn: number | null; start: number | null; end: number | null; output: number | null; input: number | null; cached: number | null; reasoning: number | null; usageAt: number | null; contextUsed: number | null; contextLimit: number | null; contextEstimated: boolean | null; costRub: number | null; costEstimated: boolean | null; tools: number | null; completeHistory: boolean };
function StatsBar({ placement }: { placement: "action" | "banner" | "popup" }) {
  const composer = useComposer();
  const { values, isLoading } = useSettings();
  const rpc = useRpc<typeof rpcContract>();
  const threadId = composer.scope.kind === "thread" ? composer.scope.threadId : null;
  const enabled = !isLoading && (placement === "popup" || (values?.placement ?? "action") === placement);
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(Date.now());
  const refresh = useCallback(async () => {
    if (!threadId) return;
    try { const result = await rpc.call("stats", { threadId }); setData(result); setError(false); }
    catch { setError(true); }
  }, [rpc, threadId]);
  useEffect(() => {
    let active = true;
    if (!enabled) return;
    setData(null); setError(false);
    const poll = async () => {
      if (!threadId) return;
      try { const result = await rpc.call("stats", { threadId }); if (active) { setData(result); setError(false); } }
      catch { if (active) setError(true); }
    };
    void poll();
    const timer = window.setInterval(() => { setNow(Date.now()); void poll(); }, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [rpc, threadId, enabled]);
  if (!threadId || !enabled) return null;
  const elapsed = !error && data?.start != null ? Math.max(0, ((data.end ?? now) - data.start) / 1000) : null;
  const speed = data ? effectiveSpeed(data.start, data.end, data.usageAt, data.output) : null;
  const parts: string[] = [];
  if (error && placement !== "popup") return <button type="button" className="agent-stats-trigger" onClick={() => void refresh()}>Stats unavailable · retry</button>;
  if (values?.showSpeed !== false) parts.push(speed == null ? "— effective tok/s" : `${speed.toFixed(1)} effective tok/s${data?.end == null ? " (last update)" : ""}`);
  if (values?.showTurn !== false) parts.push(data?.turn == null ? "Turn —" : `Turn ${data.turn}`);
  if (values?.showElapsed === true) parts.push(elapsed == null ? "— s" : `${elapsed.toFixed(0)} s`);
  if (values?.showTools === true) parts.push(data?.tools == null ? "Tools —" : `Tools ${data.tools}`);
  const formatElapsed = (seconds: number | null) => {
    if (seconds == null) return "—";
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  };
  const number = (value: number | null | undefined) => value == null ? "—" : new Intl.NumberFormat().format(value);
  if (placement === "popup") return <section className="agent-stats-details" aria-label="Agent Stats details">
      <header className="agent-stats-header"><strong>Agent Stats</strong><button type="button" className="agent-stats-close" onClick={() => composer.experimental_closePopup()} aria-label="Close">×</button></header>
      {error ? <p>Could not load BB events. <button type="button" onClick={() => void refresh()}>Retry</button></p> : <>
      <div className="agent-stats-grid">
        <div><span>Effective speed</span><strong>{speed == null ? "—" : `${speed.toFixed(1)} tok/s`}</strong></div>
        <div><span>Turn</span><strong>{number(data?.turn)}</strong></div>
        <div><span>Elapsed</span><strong>{formatElapsed(elapsed)}</strong></div>
        <div><span>Output tokens</span><strong>{number(data?.output)}</strong></div>
        <div><span>Tool calls</span><strong>{number(data?.tools)}</strong></div>
        <div><span>Input tokens</span><strong>{number(data?.input)}</strong></div>
        <div><span>Cached tokens</span><strong>{number(data?.cached)}</strong></div>
        <div><span>Reasoning tokens</span><strong>{number(data?.reasoning)}</strong></div>
        <div><span>Context</span><strong>{data?.contextUsed != null && data.contextLimit ? `${data.contextEstimated ? "≈" : ""}${(100 * data.contextUsed / data.contextLimit).toFixed(1)}%` : "—"}</strong></div>
        {data?.costRub != null && <div><span>Session cost</span><strong>{`${data.costEstimated ? "≈" : ""}₽${data.costRub.toFixed(2)}`}</strong></div>}
        <div><span>Generation speed</span><strong>—</strong></div>
        <div><span>Provider step</span><strong>—</strong></div>
      </div>
      <p className="agent-stats-note">{data?.end == null ? "Running: effective speed through the last usage update; includes waiting and tool time." : "Effective speed includes waiting and tool time."}</p>
      {data && !data.completeHistory && <p className="agent-stats-note">Older events omitted; turn count is unavailable.</p>}
      </>}
    </section>;
  return <div className="agent-stats-wrap"><button className="agent-stats-trigger" type="button" onClick={() => composer.experimental_openPopup("details")} title="Agent Stats: effective speed over the whole turn">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-13h-7z"/></svg>
      <span>{parts.length ? parts.join(" · ") : "Agent Stats"}</span>
    </button></div>;
}
function Action() { return <StatsBar placement="action"/>; }
function Banner() { return <StatsBar placement="banner"/>; }
function Details() { return <StatsBar placement="popup"/>; }
export default definePluginApp(app => { app.composer.customize({ id: "agent-stats", scopes: ["thread"], experimental_popups: [{ id: "details", label: "Agent Stats details", component: Details }], actions: [{ id: "stats", component: Action }], banners: [{ id: "stats-banner", chrome: "bare", component: Banner }] }); });
