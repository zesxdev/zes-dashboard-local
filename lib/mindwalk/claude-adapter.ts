// ZES Mindwalk — Claude Code session adapter (list + parse JSONL traces).
// Semantics ported from cosmtrek/mindwalk internal/adapter/claudecode (MIT).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { actionFor, sessionKey, targetsFor } from "./codex-adapter";
import { computeStats } from "./stats";
import type { Event, Mark, SessionMeta, Trace } from "./types";

export const CLAUDE_DIR = path.join(os.homedir(), ".claude", "projects");

function isInjectedUserMessage(text: string): boolean {
  const t = text.trim();
  if (t.startsWith("# AGENTS.md instructions")) return true;
  return t.startsWith("<") && t.endsWith(">");
}

function truncate(text: string, max: number): string {
  const t = text.trim();
  return t.length > max ? t.slice(0, max) + "…" : t;
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((item: any) => {
        if (typeof item === "string") return item;
        if (item?.type === "text") return item.text ?? "";
        if (item?.type === "tool_result") {
          const c = item.content;
          return typeof c === "string" ? c : Array.isArray(c) ? c.map((x: any) => x?.text ?? "").join("\n") : "";
        }
        return "";
      })
      .filter((s) => s.trim() !== "")
      .join("\n");
  }
  if (content && typeof content === "object") {
    const c = content as any;
    if (typeof c.text === "string") return c.text;
  }
  return "";
}

function summarizeTool(tool: string, input: Record<string, any>, targets: { path: string }[], isError: boolean): string {
  const names = targets.map((t) => t.path).join(", ");
  const command = input.command ?? input.file_path ?? input.pattern ?? "";
  if (names) return `${tool}: ${names}${isError ? " (error)" : ""}`;
  return `${tool}: ${truncate(String(command), 120)}${isError ? " (error)" : ""}`;
}

export async function summarizeClaudeSession(filePath: string): Promise<SessionMeta | null> {
  const id = path.basename(filePath, ".jsonl");
  const meta: SessionMeta = {
    key: sessionKey("claude", filePath),
    id,
    harness: "claude",
    path: filePath,
    title: "",
    cwd: "",
    model: "",
    startedAt: "",
    endedAt: "",
    eventCount: 0,
    userTurns: 0,
    auxiliary: false,
    gitBranch: "",
  };
  let recognized = false;
  const pending = new Set<string>();
  try {
    const data = fs.readFileSync(filePath, "utf8");
    for (const raw of data.split("\n")) {
      if (!raw.trim()) continue;
      let line: any;
      try {
        line = JSON.parse(raw);
      } catch {
        continue;
      }
      if (line.type === "ai-title") {
        recognized = true;
        if (line.aiTitle && !meta.title) meta.title = String(line.aiTitle).trim();
        continue;
      }
      if (line.type === "summary") {
        recognized = true;
        continue;
      }
      if (line.timestamp) {
        if (!meta.startedAt) meta.startedAt = line.timestamp;
        meta.endedAt = line.timestamp;
      }
      if (line.cwd && !meta.cwd) meta.cwd = line.cwd;
      if (line.gitBranch && !meta.gitBranch) meta.gitBranch = line.gitBranch;
      if (line.type === "user" || line.type === "assistant") recognized = true;
      const msg = line.message;
      if (!msg) continue;
      if (msg.model && !meta.model) meta.model = msg.model;
      const content = msg.content;
      if (line.type === "user") {
        const text = contentText(content);
        if (text && !isInjectedUserMessage(text)) meta.userTurns++;
      }
      if (Array.isArray(content)) {
        for (const item of content) {
          if (item?.type === "tool_use" && item.id && !pending.has(item.id)) {
            pending.add(item.id);
            meta.eventCount++;
          }
        }
      }
    }
  } catch {
    return null;
  }
  if (!recognized) return null;
  if (!meta.title) meta.title = id;
  return meta;
}

export async function listClaudeSessions(): Promise<SessionMeta[]> {
  const metas: Promise<SessionMeta | null>[] = [];
  if (!fs.existsSync(CLAUDE_DIR)) return [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".jsonl")) metas.push(summarizeClaudeSession(p));
    }
  };
  walk(CLAUDE_DIR);
  const resolved = (await Promise.all(metas)).filter((m): m is SessionMeta => m !== null && !m.auxiliary);
  resolved.sort((a, b) => (a.endedAt < b.endedAt ? 1 : -1));
  return resolved;
}

export async function parseClaudeTrace(filePath: string): Promise<Trace | null> {
  const id = path.basename(filePath, ".jsonl");
  const trace: Trace = {
    version: 1,
    session: { id, harness: "claude", eventCount: 0, path: filePath },
    events: [],
    marks: [],
    stats: {
      filesInRepo: 0, fovea: 0, parafovea: 0, edited: 0, eventsBeforeFirstEdit: 0,
      regressionRate: 0, errorRate: 0,
      actions: { search: 0, read: 0, edit: 0, exec: 0, verify: 0, other: 0 },
      errors: { search: 0, read: 0, edit: 0, exec: 0, verify: 0, other: 0 },
      maxEditsPerFile: 0, churnFiles: 0, userTurns: 0, compactions: 0, subagents: 0,
      resultBytes: 0, editsAfterLastVerify: 0,
    },
  };

  let recognized = false;
  const pending = new Map<string, { id: string; name: string; input: Record<string, any>; ts?: string }>();
  const pendingOrder: string[] = [];

  const buildEvent = (call: { id: string; name: string; input: Record<string, any>; ts?: string }, isError: boolean, resultText: string) => {
    const action = actionFor(call.name, call.input, resultText);
    const { targets, outside } = targetsFor(trace.session.cwd || "", call.name, call.input, resultText);
    const event: Event = {
      seq: trace.events.length,
      ts: call.ts,
      tool: call.name,
      action,
      targets,
      outside,
      resultBytes: Buffer.byteLength(resultText),
      isError,
      summary: summarizeTool(call.name, call.input, targets, isError),
    };
    trace.events.push(event);
  };

  try {
    const data = fs.readFileSync(filePath, "utf8");
    for (const raw of data.split("\n")) {
      if (!raw.trim()) continue;
      let line: any;
      try {
        line = JSON.parse(raw);
      } catch {
        continue;
      }
      if (line.timestamp) {
        if (!trace.session.startedAt) trace.session.startedAt = line.timestamp;
        trace.session.endedAt = line.timestamp;
      }
      if (line.cwd && !trace.session.cwd) trace.session.cwd = line.cwd;
      if (line.type === "ai-title") {
        recognized = true;
        if (line.aiTitle && !trace.session.title) trace.session.title = String(line.aiTitle).trim();
        continue;
      }
      if (line.type === "summary") {
        recognized = true;
        continue;
      }
      if (line.type === "user" || line.type === "assistant") recognized = true;
      if (line.type === "user") {
        const text = contentText(line.message?.content);
        if (text && !isInjectedUserMessage(text)) {
          trace.marks.push({ seq: trace.events.length, type: "user-message", note: truncate(text, 2000) });
        }
        continue;
      }
      const msg = line.message;
      if (!msg || !Array.isArray(msg.content)) continue;
      if (msg.model && !trace.session.model) trace.session.model = msg.model;
      for (const item of msg.content) {
        if (item?.type === "tool_use") {
          const call = { id: item.id, name: item.name, input: (item.input ?? {}) as Record<string, any>, ts: line.timestamp };
          if (call.name === "Task" || call.name === "Agent") {
            trace.marks.push({ seq: trace.events.length, type: "subagent", note: call.name });
          }
          if (!pending.has(call.id)) {
            pendingOrder.push(call.id);
            pending.set(call.id, call);
          }
        } else if (item?.type === "tool_result") {
          const call = pending.get(item.tool_use_id);
          if (!call) continue;
          pending.delete(item.tool_use_id);
          const text = contentText(item.content);
          buildEvent(call, item.is_error === true, text);
        }
      }
    }
  } catch {
    return null;
  }

  for (const callID of pendingOrder) {
    const call = pending.get(callID);
    if (call) buildEvent(call, false, "");
  }
  trace.events.sort((a, b) => (a.seq < b.seq ? -1 : 1));
  trace.events.forEach((e, i) => (e.seq = i));
  // compaction marks from summary lines are rare; keep them simple
  const marks: Mark[] = trace.marks;
  trace.marks = marks;
  if (!trace.session.title) {
    const firstUser = trace.marks.find((m) => m.type === "user-message")?.note;
    trace.session.title = firstUser ? truncate(firstUser.replace(/\s+/g, " "), 90) : id;
  }
  trace.session.eventCount = trace.events.length;
  trace.stats = computeStats(trace, 0);
  if (!recognized) return null;
  return trace;
}
