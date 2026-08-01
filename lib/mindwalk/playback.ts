// ZES Mindwalk — playback helpers: cumulative touch state + event histogram.

import type { CityFile, Event, Touch } from "./types";

export type FileTouch = Touch | "unvisited" | "ghost";

export interface FileState {
  touch: FileTouch;
  visits: number;
  events: number[];
  editEvents: number[];
}

const RANK: Record<string, number> = { hit: 1, read: 2, edit: 3 };

export function buildPathIndex(city: CityFile[]): Map<string, number> {
  const idx = new Map<string, number>();
  for (const f of city) idx.set(f.path, f.id);
  return idx;
}

export function cumulativeUpTo(city: CityFile[], events: Event[]): Map<number, FileState> {
  const idx = buildPathIndex(city);
  const state = new Map<number, FileState>();
  for (const ev of events) {
    for (const t of ev.targets) {
      const fid = idx.get(t.path);
      if (fid === undefined) continue;
      let s = state.get(fid);
      if (!s) {
        s = { touch: "unvisited", visits: 0, events: [], editEvents: [] };
        state.set(fid, s);
      }
      if ((RANK[t.touch] ?? 0) > (RANK[s.touch] ?? 0)) s.touch = t.touch;
      s.visits++;
      s.events.push(ev.seq);
      if (t.touch === "edit") s.editEvents.push(ev.seq);
    }
  }
  return state;
}

export interface Bucket {
  start: number;
  end: number;
  observation: number;
  mutation: number;
}

export function bucketEvents(events: Event[], buckets = 44): Bucket[] {
  if (events.length === 0) return [];
  const size = Math.max(1, Math.ceil(events.length / buckets));
  const out: Bucket[] = [];
  for (let start = 0; start < events.length; start += size) {
    const end = Math.min(start + size, events.length);
    let observation = 0;
    let mutation = 0;
    for (let i = start; i < end; i++) {
      const a = events[i].action;
      if (a === "edit" || a === "verify") mutation++;
      else observation++;
    }
    out.push({ start, end, observation, mutation });
  }
  return out;
}

export function bucketIndexFor(playhead: number, buckets: Bucket[]): number {
  if (buckets.length === 0) return -1;
  for (let i = 0; i < buckets.length; i++) {
    if (playhead < buckets[i].end) return i;
  }
  return buckets.length - 1;
}

export function formatWhen(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    " " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export function compactBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
