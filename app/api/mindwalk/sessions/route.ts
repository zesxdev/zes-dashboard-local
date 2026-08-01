import { NextResponse } from "next/server";
import { listCodexSessions } from "@/lib/mindwalk/codex-adapter";
import { listClaudeSessions } from "@/lib/mindwalk/claude-adapter";

export const runtime = "nodejs";

export async function GET() {
  const [codex, claude] = await Promise.all([listCodexSessions(), listClaudeSessions()]);
  const sessions = [...codex, ...claude].sort((a, b) => (a.endedAt < b.endedAt ? 1 : -1));
  return NextResponse.json({ sessions, codexCount: codex.length, claudeCount: claude.length });
}
