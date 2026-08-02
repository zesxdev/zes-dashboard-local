import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join } from "path";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const PROM_URL = process.env.PROMETHEUS_URL || "http://localhost:4319/metrics";
const HISTORY_FILE = join(
  process.env.HOME || "/data/data/com.termux/files/home",
  ".zes",
  "usage-history.jsonl",
);

interface Series {
  name: string;
  labels: Record<string, string>;
  value: number;
}

function parsePrometheus(text: string): Series[] {
  const out: Series[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)\{(.*?)\}\s+([0-9.eE+-]+)/);
    if (!m) continue;
    const labels: Record<string, string> = {};
    if (m[2]) {
      for (const pair of m[2].split(",")) {
        const kv = pair.match(/([a-zA-Z_][a-zA-Z0-9_]*)=\"([^\"]*)\"/);
        if (kv) labels[kv[1]] = kv[2];
      }
    }
    out.push({ name: m[1], labels, value: parseFloat(m[3]) });
  }
  return out;
}

const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

export async function GET() {
  let live = false;
  let raw = "";
  try {
    const res = await fetch(PROM_URL, { signal: AbortSignal.timeout(3000), cache: "no-store" });
    if (res.ok) {
      raw = await res.text();
      live = true;
    }
  } catch {
    raw = "";
  }

  const series = parsePrometheus(raw);

  const requests = series.filter((s) => s.name === "zes_bitrouter_requests_total");
  const tokenSum = series.filter((s) => s.name === "zes_gen_ai_client_token_usage_sum");
  const durSum = series.filter((s) => s.name === "zes_gen_ai_client_operation_duration_seconds_sum");
  const durCount = series.filter((s) => s.name === "zes_gen_ai_client_operation_duration_seconds_count");
  const durBuckets = series.filter((s) => s.name === "zes_gen_ai_client_operation_duration_seconds_bucket");

  const totalRequests = sum(requests.map((s) => s.value));
  const inputTokens = sum(tokenSum.filter((s) => s.labels.gen_ai_token_type === "input").map((s) => s.value));
  const outputTokens = sum(tokenSum.filter((s) => s.labels.gen_ai_token_type === "output").map((s) => s.value));
  const latencySum = sum(durSum.map((s) => s.value));
  const latencyCount = sum(durCount.map((s) => s.value));
  const avgLatencyMs = latencyCount > 0 ? (latencySum / latencyCount) * 1000 : 0;

  function percentile(pct: number): number | null {
    if (durBuckets.length === 0 || latencyCount === 0) return null;
    const buckets = durBuckets
      .map((s) => ({ le: s.labels.le, v: s.value }))
      .filter((b) => b.le !== "+Inf")
      .sort((a, b) => parseFloat(a.le) - parseFloat(b.le));
    const target = (pct / 100) * latencyCount;
    let prevLe = 0;
    let prevCum = 0;
    for (const b of buckets) {
      const le = parseFloat(b.le);
      if (b.v >= target) {
        if (prevCum === b.v || b.v === 0) return le * 1000;
        const ratio = (target - prevCum) / (b.v - prevCum);
        return (prevLe + (le - prevLe) * ratio) * 1000;
      }
      prevLe = le;
      prevCum = b.v;
    }
    return parseFloat(buckets[buckets.length - 1].le) * 1000;
  }

  const p50 = percentile(50);
  const p95 = percentile(95);

  // per-bucket delta counts for the latency distribution chart
  const distBuckets = durBuckets
    .map((s) => ({ le: s.labels.le, v: s.value }))
    .filter((b) => b.le !== "+Inf")
    .sort((a, b) => parseFloat(a.le) - parseFloat(b.le));
  const latencyDist: { range: string; count: number }[] = [];
  let prevLe = 0;
  let prevV = 0;
  for (const b of distBuckets) {
    const le = parseFloat(b.le);
    const count = b.v - prevV;
    if (count > 0) {
      latencyDist.push({ range: prevLe === 0 ? `0-${le}s` : `${prevLe}-${le}s`, count });
    }
    prevLe = le;
    prevV = b.v;
  }

  let history: {
    ts: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    avgLatencyMs: number;
  }[] = [];
  try {
    const raw = await readFile(HISTORY_FILE, "utf-8");
    history = raw
      .split("\n")
      .filter(Boolean)
      .slice(-144) // last 12h at 5-min snapshots
      .map((line) => {
        const e = JSON.parse(line);
        return {
          ts: e.ts,
          requests: e.requests ?? 0,
          inputTokens: e.inputTokens ?? 0,
          outputTokens: e.outputTokens ?? 0,
          avgLatencyMs: e.avgLatencyMs ?? 0,
        };
      });
  } catch {
    history = [];
  }

  const modelMap = new Map<string, { requests: number; input: number; output: number; latencySum: number; latencyCount: number }>();
  const keyOf = (s: Series) => `${s.labels.gen_ai_response_model || "unknown"} · ${s.labels.gen_ai_provider_name || "unknown"}`;
  for (const s of requests) {
    const k = keyOf(s);
    const e = modelMap.get(k) || { requests: 0, input: 0, output: 0, latencySum: 0, latencyCount: 0 };
    e.requests += s.value;
    modelMap.set(k, e);
  }
  for (const s of tokenSum) {
    const e = modelMap.get(keyOf(s));
    if (e) {
      if (s.labels.gen_ai_token_type === "input") e.input += s.value;
      if (s.labels.gen_ai_token_type === "output") e.output += s.value;
    }
  }
  for (const s of durSum) {
    const e = modelMap.get(keyOf(s));
    if (e) e.latencySum += s.value;
  }
  for (const s of durCount) {
    const e = modelMap.get(keyOf(s));
    if (e) e.latencyCount += s.value;
  }

  const byModel = Array.from(modelMap.entries()).map(([key, v]) => ({
    key,
    requests: v.requests,
    input: v.input,
    output: v.output,
    avgLatencyMs: v.latencyCount > 0 ? (v.latencySum / v.latencyCount) * 1000 : 0,
  }));

  return NextResponse.json({
    live,
    collectedAt: new Date().toISOString(),
    totals: {
      requests: totalRequests,
      inputTokens,
      outputTokens,
      avgLatencyMs: Math.round(avgLatencyMs * 100) / 100,
      p50: p50 === null ? null : Math.round(p50 * 100) / 100,
      p95: p95 === null ? null : Math.round(p95 * 100) / 100,
    },
    byModel,
    latencyDist,
    history,
    seriesCount: series.length,
  });
}
