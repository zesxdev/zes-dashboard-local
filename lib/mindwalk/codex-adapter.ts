// ZES Mindwalk — Codex CLI session adapter (list + parse JSONL traces).
// Semantics ported from cosmtrek/mindwalk internal/adapter/codex (MIT).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { computeStats } from "./stats";
import type { Event, Harness, Mark, SessionMeta, Target, Touch, Trace } from "./types";

export const CODEX_DIR = path.join(os.homedir(), ".codex", "sessions");

const INJECTED_RE = /^<[\s\S]*>$/;
const MAX_NOTE = 2000;

export function sessionKey(harness: Harness, filePath: string): string {
  const abs = path.resolve(filePath);
  const sum = createHash("sha256").update(`${harness}\0${abs}`).digest("hex").slice(0, 24);
  return `${harness}-${sum}`;
}

function truncate(text: string, max: number): string {
  const t = text.trim();
  return t.length > max ? t.slice(0, max) + "…" : t;
}

function isInjectedUserMessage(text: string): boolean {
  const t = text.trim();
  if (t.startsWith("# AGENTS.md instructions")) return true;
  return t.startsWith("<") && t.endsWith(">");
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((item: any) => (typeof item === "string" ? item : typeof item?.text === "string" ? item.text : typeof item?.content === "string" ? item.content : ""))
      .filter((s) => s.trim() !== "")
      .join("\n");
  }
  if (content && typeof content === "object") {
    const c = content as any;
    if (typeof c.text === "string") return c.text;
  }
  return "";
}

function contentToString(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

function commandOutputFailed(output: string): boolean {
  const trimmed = output.trim();
  try {
    const env = JSON.parse(trimmed);
    if (env && typeof env === "object") {
      if (typeof env.exit_code === "number") return env.exit_code !== 0;
      if (env.metadata && typeof env.metadata.exit_code === "number") return env.metadata.exit_code !== 0;
      if (env.timed_out === true) return true;
    }
  } catch {
    /* not a JSON envelope */
  }
  if (/^apply_patch verification failed/i.test(trimmed)) return true;
  const firstLine = trimmed.split("\n")[0].toLowerCase();
  return /^(error|fatal|failed|exception|traceback)/.test(firstLine);
}

function firstString(input: Record<string, any>, keys: string[]): string {
  for (const k of keys) {
    const v = input[k];
    if (typeof v === "string") return v;
    if (v != null) return String(v);
  }
  return "";
}

const SEARCH_PROGRAMS = new Set(["rg", "grep", "egrep", "find", "ls", "glob", "ag", "ack", "locate", "fd", "tree"]);
const READ_PROGRAMS = new Set(["cat", "head", "tail", "less", "more", "sed", "wc", "xxd", "od", "nl", "stat", "file", "diff"]);

function splitSegments(command: string): string[] {
  return command
    .replace(/2>&1|2>\/dev\/null|>\/dev\/null|> \/dev\/null/g, " ")
    .split(/[|;&\n]/)
    .filter(Boolean);
}

function verifyCommand(command: string): boolean {
  return /(npm run (test|build|typecheck|lint|check)|make (test|check|build)|pytest|go test|node .*\.test\.|jest|vitest run|playwright)/i.test(command);
}

function searchCommand(command: string): boolean {
  for (const segment of splitSegments(command)) {
    if (segment.includes(">")) return false;
    const fields = segment.trim().split(/\s+/);
    while (fields.length && /^[A-Za-z_]+=/.test(fields[0])) fields.shift();
    if (!fields.length) continue;
    const program = path.basename(fields[0]).toLowerCase();
    if (program === "git" && fields.length > 1 && (fields[1] === "grep" || fields[1] === "ls-files")) return true;
    if (SEARCH_PROGRAMS.has(program)) {
      if (program === "find" && (segment.includes("-exec") || segment.includes("-delete"))) return false;
      return true;
    }
  }
  return false;
}

const READ_FLAGS = new Set(["-n", "-q", "-s", "-z"]);

function readCommand(command: string): boolean {
  const reads = commandReadPaths(command);
  if (!reads.length) return false;
  for (const segment of splitSegments(command)) {
    if (segment.includes(">") || segment.includes("|")) return false;
    const fields = segment.trim().split(/\s+/);
    while (fields.length && /^[A-Za-z_]+=/.test(fields[0])) fields.shift();
    if (!fields.length) continue;
    const program = path.basename(fields[0]).toLowerCase();
    if (!READ_PROGRAMS.has(program) && program !== "git") return false;
    if (program === "sed" && !fields.slice(1).some((f) => f.startsWith("-n"))) {
      // sed without -n is a transform, not a read
      if (fields.some((f) => f.startsWith("s/") || f.startsWith("s "))) return false;
    }
    if (program === "wc" && fields.some((f) => f.startsWith("-c"))) return false;
  }
  return true;
}

const EXT_RE = /\.(ts|tsx|js|jsx|py|go|rs|java|rb|php|md|mdx|json|ya?ml|toml|css|scss|html|sh|bash|sql|c|h|cpp|hpp|txt|env|toml|cfg|conf|ini|lock)$/i;

function commandReadPaths(command: string): string[] {
  const paths: string[] = [];
  const segments = splitSegments(command);
  for (const segment of segments) {
    if (segment.includes(">") || segment.includes("|")) continue;
    const fields = segment.trim().split(/\s+/);
    if (!fields.length) continue;
    const program = path.basename(fields[0]).toLowerCase();
    if (program === "cat" || program === "head" || program === "tail" || program === "less" || program === "more") {
      for (const f of fields.slice(1)) {
        if (f.startsWith("-") || f.startsWith("/dev/")) continue;
        if (EXT_RE.test(f) || f.startsWith("~") || f.startsWith(".") || f.startsWith("/")) paths.push(f);
      }
    }
  }
  return paths;
}

function execPatchPaths(input: Record<string, any>): string[] {
  const out: string[] = [];
  const commands = execCommands(input);
  for (const c of commands) {
    if (/apply_patch|git apply|patch /.test(c.command)) out.push(c.command);
  }
  return out;
}

function execCommands(input: Record<string, any>): { command: string }[] {
  if (typeof input.command === "string") return [{ command: input.command }];
  if (Array.isArray(input.commands)) return input.commands.filter((c: any) => typeof c?.command === "string");
  if (typeof input.script === "string") return [{ command: input.script }];
  return [];
}

function execHasOnlyStaticCommands(input: Record<string, any>, count: number): boolean {
  const commands = execCommands(input);
  if (commands.length !== count) return false;
  return commands.every((c) => typeof c.command === "string");
}

export function actionFor(tool: string, input: Record<string, any>, result: string): string {
  switch (tool) {
    case "Read":
      return "read";
    case "Write":
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
    case "apply_patch":
      return "edit";
    case "Grep":
    case "Glob":
    case "LS":
    case "view_image":
      return "search";
    case "Bash":
    case "exec_command":
    case "write_stdin":
    case "js":
    case "js_repl": {
      const command = firstString(input, ["command", "cmd", "code", "chars", "script", "_raw"]);
      if (verifyCommand(command)) return "verify";
      if (searchCommand(command)) return "search";
      if (readCommand(command)) return "read";
      return "exec";
    }
    case "exec": {
      if (execPatchPaths(input).length > 0) return "edit";
      const commands = execCommands(input);
      if (commands.length === 0 || !execHasOnlyStaticCommands(input, commands.length)) return "exec";
      const allVerify = commands.every((c) => verifyCommand(c.command));
      const allSearch = commands.every((c) => searchCommand(c.command));
      const allRead = commands.every((c) => readCommand(c.command));
      if (allVerify) return "verify";
      if (allSearch) return "search";
      if (allRead) return "read";
      return "exec";
    }
    default:
      return "other";
  }
}

const ABS_PATH_RE = /(\/(?:data|root|home|Users|usr|opt|srv|tmp|var|etc)[^\s"'`\\):]*)/g;
const REL_PATH_RE = /((?:\.{1,2}\/)?[\w@.-]+\/[\w@./-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|md|mdx|json|ya?ml|toml|css|scss|html|sh|sql|c|h|cpp|hpp|txt|lock))\b/gi;

function extractPaths(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(ABS_PATH_RE)) {
    const p = m[1];
    if (!/[ \n\r"'`,)]$/.test(p)) out.add(p);
  }
  for (const m of text.matchAll(REL_PATH_RE)) {
    let p = m[1];
    if (p.startsWith("./")) p = p.slice(2);
    if (p.split("/").some((seg) => seg.startsWith(".") && seg !== "..")) continue;
    out.add(p);
  }
  return [...out];
}

function parsePathHits(result: string): { path: string; lines: [number, number][] }[] {
  const out: { path: string; lines: [number, number][] }[] = [];
  const seen = new Set<string>();
  const re = /([^\s:]+):(\d+)(?:-(\d+))?/g;
  for (const m of result.matchAll(re)) {
    const p = m[1];
    if (!EXT_RE.test(p) && !p.includes("/")) continue;
    if (seen.has(p)) continue;
    seen.add(p);
    const start = parseInt(m[2], 10);
    const end = m[3] ? parseInt(m[3], 10) : start;
    out.push({ path: p, lines: [[start, end]] });
  }
  return out;
}

function normalizePath(cwd: string, base: string, p: string): { rel: string; outside: string | null } {
  let abs: string;
  if (path.isAbsolute(p)) {
    abs = path.normalize(p);
  } else if (base) {
    abs = path.resolve(base, p);
  } else {
    abs = path.resolve(cwd, p);
  }
  const cwdAbs = path.resolve(cwd);
  if (abs === cwdAbs) return { rel: "", outside: null };
  const rel = path.relative(cwdAbs, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return { rel: "", outside: abs };
  }
  return { rel: rel.split(path.sep).join("/"), outside: null };
}

function repoPathExists(cwd: string, rel: string): boolean {
  try {
    return fs.existsSync(path.join(cwd, rel));
  } catch {
    return false;
  }
}

export function targetsFor(cwd: string, tool: string, input: Record<string, any>, result: string): { targets: Target[]; outside: { scope: string; path: string }[] } {
  const targets: Target[] = [];
  const outside: { scope: string; path: string }[] = [];
  const add = (p: string, touch: Touch, weak: boolean, base: string) => {
    const { rel, outside: out } = normalizePath(cwd, base, p);
    if (out) {
      outside.push({ scope: "outside", path: out });
      return;
    }
    if (!rel) return;
    if (weak && !repoPathExists(cwd, rel)) return;
    const existing = targets.find((t) => t.path === rel);
    if (existing) {
      const rank: Record<string, number> = { hit: 1, read: 2, edit: 3 };
      if ((rank[touch] ?? 0) > (rank[existing.touch] ?? 0)) existing.touch = touch;
      return;
    }
    targets.push({ path: rel, touch, weak });
  };

  switch (tool) {
    case "Read": {
      const p = input.file_path;
      if (typeof p === "string") add(p, "read", false, "");
      break;
    }
    case "Write":
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit": {
      const p = input.file_path ?? input.notebook_path;
      if (typeof p === "string") add(p, "edit", false, "");
      break;
    }
    case "Grep": {
      for (const hit of parsePathHits(result)) add(hit.path, "hit", false, "");
      if (!targets.length && typeof input.path === "string") add(input.path, "hit", true, "");
      break;
    }
    case "Glob":
    case "LS": {
      for (const hit of parsePathHits(result)) add(hit.path, "hit", false, "");
      if (typeof input.path === "string" && !targets.length) add(input.path, "hit", true, "");
      break;
    }
    case "Bash": {
      const command = firstString(input, ["command", "cmd"]);
      for (const p of commandReadPaths(command)) add(p, "read", true, "");
      for (const p of extractPaths(command)) add(p, "hit", true, "");
      for (const p of extractPaths(`${command}\n${result}`)) add(p, "hit", true, "");
      break;
    }
    case "exec_command":
    case "js":
    case "js_repl": {
      const command = firstString(input, ["command", "cmd", "script", "code"]);
      for (const p of extractPaths(`${command}\n${result}`)) add(p, "hit", true, "");
      break;
    }
    case "apply_patch": {
      const text = firstString(input, ["patch", "input", "_raw"]);
      for (const p of extractPaths(text)) add(p, "edit", true, "");
      break;
    }
    default:
      break;
  }
  return { targets, outside };
}

function summarizeTool(tool: string, input: Record<string, any>, targets: Target[], isError: boolean): string {
  const names = targets.map((t) => t.path).join(", ");
  const command = firstString(input, ["command", "cmd", "file_path", "patch", "script"]);
  if (names) return `${tool}: ${names}${isError ? " (error)" : ""}`;
  return `${tool}: ${truncate(command, 120)}${isError ? " (error)" : ""}`;
}

interface RawLine {
  type?: string;
  timestamp?: string;
  payload?: any;
  id?: string;
  role?: string;
  content?: any;
}

interface SessionMetaPayload {
  id?: string;
  session_id?: string;
  timestamp?: string;
  cwd?: string;
  git?: { branch?: string; commit_hash?: string };
}

interface TurnContextPayload {
  cwd?: string;
  model?: string;
}

interface ResponseItemPayload {
  type: string;
  id?: string;
  name?: string;
  arguments?: any;
  input?: any;
  call_id?: string;
  output?: any;
  role?: string;
  content?: any;
}

function isSubagent(payload: SessionMetaPayload & { thread_source?: string; source?: any }): boolean {
  if (payload.thread_source === "subagent") return true;
  if (!payload.source) return false;
  const sub = payload.source?.subagent;
  if (sub == null) return false;
  const s = typeof sub === "string" ? sub : JSON.stringify(sub);
  return s.trim() !== "" && s.trim() !== "null";
}

function readLines(input: Record<string, any>): [number, number][] {
  const v = input.lines;
  if (Array.isArray(v)) {
    return v
      .map((l: any) => (Array.isArray(l) && l.length === 2 ? [Number(l[0]), Number(l[1])] as [number, number] : null))
      .filter(Boolean) as [number, number][];
  }
  return [];
}

export async function summarizeCodexSession(filePath: string): Promise<SessionMeta | null> {
  const id = path.basename(filePath, ".jsonl");
  const meta: SessionMeta = {
    key: sessionKey("codex", filePath),
    id,
    harness: "codex",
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
  let sawSessionMeta = false;
  const seenCalls = new Set<string>();
  try {
    const data = fs.readFileSync(filePath, "utf8");
    for (const raw of data.split("\n")) {
      if (!raw.trim()) continue;
      let line: RawLine;
      try {
        line = JSON.parse(raw);
      } catch {
        continue;
      }
      if (line.timestamp) {
        if (!meta.startedAt) meta.startedAt = line.timestamp;
        meta.endedAt = line.timestamp;
      }
      switch (line.type) {
        case "session_meta": {
          recognized = true;
          const payload: SessionMetaPayload = line.payload ?? {};
          if (!sawSessionMeta) {
            sawSessionMeta = true;
            meta.auxiliary = isSubagent(payload as any);
            if (payload.id) meta.id = payload.id;
            else if (payload.session_id) meta.id = payload.session_id;
          }
          if (payload.cwd && !meta.cwd) meta.cwd = payload.cwd;
          if (payload.git?.branch && !meta.gitBranch) meta.gitBranch = payload.git.branch;
          break;
        }
        case "turn_context": {
          recognized = true;
          const payload: TurnContextPayload = line.payload ?? {};
          if (payload.cwd && !meta.cwd) meta.cwd = payload.cwd;
          if (payload.model && !meta.model) meta.model = payload.model;
          break;
        }
        case "response_item": {
          recognized = true;
          const payload: ResponseItemPayload = line.payload ?? {};
          if (payload.type === "function_call" || payload.type === "custom_tool_call") {
            const callID = payload.call_id || payload.id || "";
            if (callID && payload.name && !seenCalls.has(callID)) {
              seenCalls.add(callID);
              meta.eventCount++;
            }
          }
          if (payload.type === "message" && payload.role === "user") {
            const text = contentText(payload.content);
            if (text && !isInjectedUserMessage(text)) meta.userTurns++;
          }
          break;
        }
        case "event_msg":
          recognized = true;
          break;
        case "message": {
          recognized = true;
          if (line.role === "user") {
            const text = contentText(line.content);
            if (text && !isInjectedUserMessage(text)) meta.userTurns++;
          }
          break;
        }
        case "": {
          if (line.id) {
            recognized = true;
            meta.id = line.id;
          }
          break;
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

export async function listCodexSessions(): Promise<SessionMeta[]> {
  const metas: Promise<SessionMeta | null>[] = [];
  if (!fs.existsSync(CODEX_DIR)) return [];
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
      else if (e.name.endsWith(".jsonl")) metas.push(summarizeCodexSession(p));
    }
  };
  walk(CODEX_DIR);
  const resolved = (await Promise.all(metas)).filter((m): m is SessionMeta => m !== null && !m.auxiliary);
  resolved.sort((a, b) => (a.endedAt < b.endedAt ? 1 : -1));
  return resolved;
}

export async function parseCodexTrace(filePath: string): Promise<Trace | null> {
  const id = path.basename(filePath, ".jsonl");
  const trace: Trace = {
    version: 1,
    session: { id, harness: "codex", eventCount: 0, path: filePath },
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
  const calls = new Map<string, { id: string; name: string; input: Record<string, any>; ts?: string; source: string }>();
  const callOrder: string[] = [];
  const results = new Map<string, { content: string; isError: boolean }>();
  const directPatches = new Set<string>();
  const patchResults = new Map<string, { success?: boolean; changes?: Record<string, any> }>();

  try {
    const data = fs.readFileSync(filePath, "utf8");
    for (const raw of data.split("\n")) {
      if (!raw.trim()) continue;
      let line: RawLine;
      try {
        line = JSON.parse(raw);
      } catch {
        continue;
      }
      if (line.timestamp) {
        if (!trace.session.startedAt) trace.session.startedAt = line.timestamp;
        trace.session.endedAt = line.timestamp;
      }
      switch (line.type) {
        case "session_meta": {
          recognized = true;
          const payload: SessionMetaPayload = line.payload ?? {};
          if (payload.id) trace.session.id = payload.id;
          if (payload.cwd && !trace.session.cwd) trace.session.cwd = payload.cwd;
          if (payload.git?.commit_hash && !trace.session.commit) trace.session.commit = payload.git.commit_hash;
          if (!trace.session.startedAt && payload.timestamp) trace.session.startedAt = payload.timestamp;
          break;
        }
        case "turn_context": {
          recognized = true;
          const payload: TurnContextPayload = line.payload ?? {};
          if (payload.cwd && !trace.session.cwd) trace.session.cwd = payload.cwd;
          if (payload.model && !trace.session.model) trace.session.model = payload.model;
          break;
        }
        case "response_item": {
          recognized = true;
          const payload: ResponseItemPayload = line.payload ?? {};
          if (payload.type === "function_call" || payload.type === "custom_tool_call") {
            const callID = payload.call_id || payload.id || "";
            if (!callID || !payload.name || calls.has(callID)) break;
            let input: Record<string, any> = {};
            try {
              const rawArgs = payload.type === "function_call" ? payload.arguments : payload.input;
              input = typeof rawArgs === "string" ? JSON.parse(rawArgs) : (rawArgs ?? {});
            } catch {
              input = { _raw: String(payload.arguments ?? "") };
            }
            calls.set(callID, { id: callID, name: payload.name, input, ts: line.timestamp, source: payload.type });
            callOrder.push(callID);
            if (payload.type === "custom_tool_call" && payload.name === "apply_patch") directPatches.add(callID);
            if (payload.name === "spawn_agent") {
              trace.marks.push({ seq: callOrder.length - 1, type: "subagent", note: payload.name });
            }
          } else if (payload.type === "function_call_output" || payload.type === "custom_tool_call_output") {
            const callID = payload.call_id || "";
            if (!callID || !calls.has(callID) || results.has(callID)) break;
            const out = contentToString(payload.output);
            results.set(callID, { content: out, isError: commandOutputFailed(out) });
          } else if (payload.type === "message" && payload.role === "user") {
            const text = contentText(payload.content);
            if (text && !isInjectedUserMessage(text)) {
              trace.marks.push({ seq: callOrder.length, type: "user-message", note: truncate(text, MAX_NOTE) });
            }
          }
          break;
        }
        case "message": {
          recognized = true;
          if (line.role === "user") {
            const text = contentText(line.content);
            if (text && !isInjectedUserMessage(text)) {
              trace.marks.push({ seq: callOrder.length, type: "user-message", note: truncate(text, MAX_NOTE) });
            }
          }
          break;
        }
        case "event_msg": {
          recognized = true;
          const payload = line.payload ?? {};
          if (payload.type === "context_compacted") {
            trace.marks.push({ seq: callOrder.length, type: "compaction" });
            break;
          }
          if (payload.type !== "patch_apply_end" || !payload.call_id) break;
          if (!directPatches.has(payload.call_id)) break;
          if (!patchResults.has(payload.call_id)) {
            patchResults.set(payload.call_id, { success: payload.success, changes: payload.changes });
          }
          break;
        }
        case "": {
          if (line.id) {
            recognized = true;
            trace.session.id = line.id;
          }
          break;
        }
      }
    }
  } catch {
    return null;
  }

  for (const callID of callOrder) {
    const call = calls.get(callID)!;
    let result = results.get(callID) ?? { content: "", isError: false };
    const patch = patchResults.get(callID);
    if (patch) {
      if (patch.success !== undefined) result = { ...result, isError: !patch.success };
      if (patch.changes && call.name === "apply_patch") {
        const files = Object.keys(patch.changes);
        call.input = { ...call.input, _files: files };
      }
    }
    const action = actionFor(call.name, call.input, result.content);
    const { targets, outside } = targetsFor(trace.session.cwd || "", call.name, call.input, result.content);
    const event: Event = {
      seq: trace.events.length,
      ts: call.ts,
      tool: call.name,
      action,
      targets,
      outside,
      resultBytes: Buffer.byteLength(result.content),
      isError: result.isError,
      summary: summarizeTool(call.name, call.input, targets, result.isError),
    };
    trace.events.push(event);
  }
  trace.events.forEach((e, i) => (e.seq = i));
  if (!trace.session.title) {
    const firstUser = trace.marks.find((m) => m.type === "user-message")?.note;
    trace.session.title = firstUser ? truncate(firstUser.replace(/\s+/g, " "), 90) : id;
  }
  trace.session.eventCount = trace.events.length;
  trace.stats = computeStats(trace, 0);
  if (!recognized) return null;
  return trace;
}
