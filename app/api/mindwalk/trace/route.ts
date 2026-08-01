import { NextResponse } from "next/server";
import path from "node:path";
import { CODEX_DIR, parseCodexTrace } from "@/lib/mindwalk/codex-adapter";
import { CLAUDE_DIR, parseClaudeTrace } from "@/lib/mindwalk/claude-adapter";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const filePath = searchParams.get("path") || "";
  const harness = searchParams.get("harness") || "codex";
  if (!filePath) return NextResponse.json({ error: "missing path" }, { status: 400 });
  const abs = path.resolve(filePath);
  const root = harness === "claude" ? path.resolve(CLAUDE_DIR) : path.resolve(CODEX_DIR);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    return NextResponse.json({ error: "invalid path" }, { status: 403 });
  }
  const trace = harness === "claude" ? await parseClaudeTrace(abs) : await parseCodexTrace(abs);
  if (!trace) return NextResponse.json({ error: "unparseable session" }, { status: 422 });
  return NextResponse.json(trace);
}
