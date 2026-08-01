"use client";

import React, { useEffect, useState, useCallback } from "react";
import DashboardPageLayout from "@/components/dashboard/layout";
import DashboardCard from "@/components/dashboard/card";
import { GlassStatCard } from "@/components/dashboard/glass-stat";
import { Badge } from "@/components/ui/badge";
import { Activity, BrainCircuit, Gauge, Zap, ArrowDownUp, RefreshCw, Radio } from "lucide-react";
import { cn } from "@/lib/utils";

interface UsageData {
  live: boolean;
  collectedAt: string;
  totals: {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    avgLatencyMs: number;
    p50: number | null;
    p95: number | null;
  };
  byModel: {
    key: string;
    requests: number;
    input: number;
    output: number;
    avgLatencyMs: number;
  }[];
  seriesCount: number;
}

const fmt = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : Math.round(n).toLocaleString();

export default function UsagePage() {
  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/usage", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as UsageData;
      setData(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load usage");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const t = data?.totals;
  const status = data?.live ? "green" : "red";
  const statusLabel = data?.live ? "Live" : "Offline";

  return (
    <DashboardPageLayout
      header={{
        title: "Usage",
        description: "BitRouter telemetry · OTLP → Collector :4319",
        icon: Activity,
      }}
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <GlassStatCard label="Requests" value={t ? fmt(t.requests) : "—"} change={data?.live ? "live" : "waiting"} icon={Zap} frost="blue" />
        <GlassStatCard label="Input Tokens" value={t ? fmt(t.inputTokens) : "—"} change={t ? `${fmt(t.inputTokens / Math.max(t.requests, 1))}/req` : "—"} icon={ArrowDownUp} frost="green" />
        <GlassStatCard label="Output Tokens" value={t ? fmt(t.outputTokens) : "—"} change={t ? `${fmt(t.outputTokens / Math.max(t.requests, 1))}/req` : "—"} icon={BrainCircuit} frost="blue" />
        <GlassStatCard label="Avg Latency" value={t ? `${Math.round(t.avgLatencyMs)}ms` : "—"} change={t && t.p95 ? `p95 ${Math.round(t.p95)}ms` : "—"} icon={Gauge} frost="orange" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <DashboardCard title="Pipeline" frost="blue" className="lg:col-span-1" addon={<Badge className={cn(status === "green" ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300")}>{statusLabel}</Badge>}>
          <div className="space-y-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-2"><Radio className="size-4 text-blue-300" /> BitRouter :4356 → telemetry</div>
            <div className="flex items-center gap-2 pl-5"><span className="text-xs">OTLP/HTTP · traces + metrics</span></div>
            <div className="flex items-center gap-2 pl-5"><span className="text-xs">dispatcher :4318 → collector :4320</span></div>
            <div className="flex items-center gap-2"><Gauge className="size-4 text-emerald-300" /> Collector → Prometheus :4319</div>
            <div className="pt-2 text-xs">
              {data ? `Scraped ${data.seriesCount} series · ${new Date(data.collectedAt).toLocaleTimeString()}` : "Waiting for collector…"}
            </div>
          </div>
        </DashboardCard>

        <DashboardCard title="By Model" frost="blue" className="lg:col-span-2">
          {!data || data.byModel.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No traffic recorded yet. Send a request through BitRouter (e.g. Codex, Claude or Hermes) to see usage.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground text-xs border-b border-border/40">
                    <th className="py-2 pr-3">Model · Provider</th>
                    <th className="py-2 pr-3 text-right">Requests</th>
                    <th className="py-2 pr-3 text-right">Input</th>
                    <th className="py-2 pr-3 text-right">Output</th>
                    <th className="py-2 text-right">Avg Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byModel.map((m) => (
                    <tr key={m.key} className="border-b border-border/20 last:border-0">
                      <td className="py-2 pr-3 text-blue-200">{m.key}</td>
                      <td className="py-2 pr-3 text-right">{fmt(m.requests)}</td>
                      <td className="py-2 pr-3 text-right">{fmt(m.input)}</td>
                      <td className="py-2 pr-3 text-right">{fmt(m.output)}</td>
                      <td className="py-2 text-right">{Math.round(m.avgLatencyMs)}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DashboardCard>
      </div>

      {error && (
        <div className="text-sm text-red-300 flex items-center gap-2">
          <RefreshCw className="size-4" /> {error} — check the otelcol service (`sv status otelcol`)
        </div>
      )}
      {loading && <p className="text-xs text-muted-foreground">Refreshing…</p>}
    </DashboardPageLayout>
  );
}
