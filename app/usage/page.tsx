"use client";

import React, { useEffect, useState, useCallback } from "react";
import DashboardPageLayout from "@/components/dashboard/layout";
import DashboardCard from "@/components/dashboard/card";
import { GlassStatCard } from "@/components/dashboard/glass-stat";
import { Badge } from "@/components/ui/badge";
import { Activity, BrainCircuit, Gauge, Zap, ArrowDownUp, RefreshCw, Radio } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Bar,
  BarChart,
  Area,
  AreaChart,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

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
  latencyDist: { range: string; count: number }[];
  history: {
    ts: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    avgLatencyMs: number;
  }[];
  seriesCount: number;
}

const distChartConfig = {
  count: { label: "Requests", color: "var(--chart-1)" },
} satisfies ChartConfig;

const historyChartConfig = {
  requests: { label: "Requests", color: "var(--chart-1)" },
  inputTokens: { label: "Input Tokens", color: "var(--chart-2)" },
  outputTokens: { label: "Output Tokens", color: "var(--chart-3)" },
} satisfies ChartConfig;

const timeFmt = (ts: string) => {
  const d = new Date(ts);
  return isNaN(d.getTime()) ? ts : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <DashboardCard title="Latency Distribution" frost="blue" className="lg:col-span-2" addon={<Badge className="bg-blue-500/20 text-blue-300">histogram</Badge>}>
          {!data || data.latencyDist.length === 0 ? (
            <p className="text-sm text-muted-foreground">No latency samples recorded yet. Traffic through BitRouter will populate the histogram.</p>
          ) : (
            <ChartContainer config={distChartConfig} className="h-56 w-full">
              <BarChart accessibilityLayer data={data.latencyDist} margin={{ left: -8, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="range" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" tickFormatter={(v) => v.replace("s", "s")} />
                <YAxis tickLine={false} axisLine={false} tickMargin={8} />
                <ChartTooltip cursor={false} content={<ChartTooltipContent nameKey="count" />} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} fill="var(--chart-1)" />
              </BarChart>
            </ChartContainer>
          )}
        </DashboardCard>

        <DashboardCard title="Latency Stats" frost="orange" className="lg:col-span-1">
          {!data ? (
            <p className="text-sm text-muted-foreground">Waiting for collector…</p>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Avg</span>
                <span className="font-mono text-blue-200">{Math.round(data.totals.avgLatencyMs)}ms</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">p50</span>
                <span className="font-mono text-blue-200">{data.totals.p50 === null ? "—" : `${Math.round(data.totals.p50)}ms`}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">p95</span>
                <span className="font-mono text-orange-200">{data.totals.p95 === null ? "—" : `${Math.round(data.totals.p95)}ms`}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Samples</span>
                <span className="font-mono text-emerald-200">{data.latencyDist.reduce((a, b) => a + b.count, 0)}</span>
              </div>
            </div>
          )}
        </DashboardCard>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <DashboardCard title="Usage History" frost="blue" addon={<Badge className="bg-emerald-500/20 text-emerald-300">last 12h · 5-min snapshots</Badge>}>
          {!data || data.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No history yet. The <span className="font-mono text-xs">usage-snapshot</span> daemon records a snapshot every 5 minutes from the collector.
            </p>
          ) : (
            <ChartContainer config={historyChartConfig} className="h-64 w-full">
              <AreaChart accessibilityLayer data={data.history} margin={{ left: -8, right: 8, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="fillRequests" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fillInput" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fillOutput" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-3)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--chart-3)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="ts" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" tickFormatter={timeFmt} />
                <YAxis yAxisId="req" tickLine={false} axisLine={false} tickMargin={8} width={44} />
                <YAxis yAxisId="tok" orientation="right" tickLine={false} axisLine={false} tickMargin={8} width={52} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, payload) => {
                        const first = payload[0] as { payload?: { ts?: string } } | undefined;
                        return timeFmt(first?.payload?.ts ?? "");
                      }}
                    />
                  }
                />
                <Area yAxisId="req" dataKey="requests" type="monotone" stroke="var(--chart-1)" fill="url(#fillRequests)" strokeWidth={2} name="Requests" />
                <Area yAxisId="tok" dataKey="inputTokens" type="monotone" stroke="var(--chart-2)" fill="url(#fillInput)" strokeWidth={1.5} name="Input Tokens" />
                <Area yAxisId="tok" dataKey="outputTokens" type="monotone" stroke="var(--chart-3)" fill="url(#fillOutput)" strokeWidth={1.5} name="Output Tokens" />
              </AreaChart>
            </ChartContainer>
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
