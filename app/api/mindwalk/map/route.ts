import { NextResponse } from "next/server";
import path from "node:path";
import fs from "node:fs";
import { buildCityMap } from "@/lib/mindwalk/citymap";
import { CODEX_DIR, parseCodexTrace } from "@/lib/mindwalk/codex-adapter";
import { CLAUDE_DIR, parseClaudeTrace } from "@/lib/mindwalk/claude-adapter";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const repo = searchParams.get("repo") || path.join(process.env.HOME || "/data/data/com.termux/files/home", "Zes-System");
  const tracePath = searchParams.get("trace");
  const harness = searchParams.get("harness") || "codex";
  const root = path.resolve(repo);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    return NextResponse.json({ error: `repo not found: ${root}` }, { status: 404 });
  }

  let trace = null;
  if (tracePath) {
    const abs = path.resolve(tracePath);
    const sessionRoot = harness === "claude" ? path.resolve(CLAUDE_DIR) : path.resolve(CODEX_DIR);
    if (abs === sessionRoot || abs.startsWith(sessionRoot + path.sep)) {
      trace = harness === "claude" ? await parseClaudeTrace(abs) : await parseCodexTrace(abs);
    }
  }
  try {
    const city = await buildCityMap(root, trace);
    return NextResponse.json(city);
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
