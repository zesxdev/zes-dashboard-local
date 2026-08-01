// ZES Mindwalk — session stats. Ported from cosmtrek/mindwalk model.ComputeStats.

import type { Event, Stats, Target, Trace } from "./types";

const TOUCH_RANK: Record<string, number> = { hit: 1, read: 2, edit: 3 };

function countAction(counts: Stats["actions"], action: string) {
  switch (action) {
    case "search": counts.search++; break;
    case "read": counts.read++; break;
    case "edit": counts.edit++; break;
    case "exec": counts.exec++; break;
    case "verify": counts.verify++; break;
    default: counts.other++;
  }
}

export function computeStats(trace: Trace, filesInRepo: number): Stats {
  const state = new Map<string, string>();
  const lastReadVersion = new Map<string, number>();
  const editVersion = new Map<string, number>();
  let readEvents = 0;
  let weakReads = 0;
  let repeatedReads = 0;
  let errors = 0;
  let firstEdit = -1;

  const stats: Stats = {
    filesInRepo,
    fovea: 0,
    parafovea: 0,
    edited: 0,
    eventsBeforeFirstEdit: 0,
    regressionRate: 0,
    errorRate: 0,
    actions: { search: 0, read: 0, edit: 0, exec: 0, verify: 0, other: 0 },
    errors: { search: 0, read: 0, edit: 0, exec: 0, verify: 0, other: 0 },
    maxEditsPerFile: 0,
    churnFiles: 0,
    userTurns: 0,
    compactions: 0,
    subagents: 0,
    resultBytes: 0,
    editsAfterLastVerify: 0,
  };

  for (const event of trace.events) {
    countAction(stats.actions, event.action);
    if (event.isError) {
      errors++;
      countAction(stats.errors, event.action);
    }
    stats.resultBytes += event.resultBytes;
    if (event.action === "verify") stats.editsAfterLastVerify = 0;
    if (event.action === "edit") stats.editsAfterLastVerify++;
    for (const target of event.targets) {
      if (!target.path) continue;
      const prev = state.get(target.path) ?? "";
      if ((TOUCH_RANK[target.touch] ?? 0) > (TOUCH_RANK[prev] ?? 0)) {
        state.set(target.path, target.touch);
      }
      if (target.touch === "edit") {
        editVersion.set(target.path, (editVersion.get(target.path) ?? 0) + 1);
      }
      if (target.touch === "read") {
        readEvents++;
        if (target.weak) weakReads++;
        const ev = editVersion.get(target.path) ?? 0;
        if ((lastReadVersion.get(target.path) ?? -1) === ev) repeatedReads++;
        lastReadVersion.set(target.path, ev);
      }
      if (target.touch === "edit" && firstEdit === -1) firstEdit = event.seq;
    }
  }

  stats.eventsBeforeFirstEdit = firstEdit >= 0 ? firstEdit : trace.events.length;

  for (const touch of state.values()) {
    if (touch === "edit") {
      stats.edited++;
      stats.fovea++;
    } else if (touch === "read") {
      stats.fovea++;
    } else if (touch === "hit") {
      stats.parafovea++;
    }
  }
  for (const count of editVersion.values()) {
    if (count > stats.maxEditsPerFile) stats.maxEditsPerFile = count;
    if (count >= 3) stats.churnFiles++;
  }
  for (const mark of trace.marks) {
    if (mark.type === "user-message") stats.userTurns++;
    else if (mark.type === "compaction") stats.compactions++;
    else if (mark.type === "subagent") stats.subagents++;
  }
  if (readEvents > 0) stats.regressionRate = repeatedReads / readEvents;
  if (trace.events.length > 0) stats.errorRate = errors / trace.events.length;
  return stats;
}

export function mergeTargets(a: Target[], b: Target[]): Target[] {
  const out = [...a];
  for (const t of b) {
    const existing = out.find((x) => x.path === t.path);
    if (existing) {
      if ((TOUCH_RANK[t.touch] ?? 0) > (TOUCH_RANK[existing.touch] ?? 0)) existing.touch = t.touch;
      if (t.lines) existing.lines = [...(existing.lines ?? []), ...t.lines];
    } else {
      out.push({ ...t });
    }
  }
  return out;
}
