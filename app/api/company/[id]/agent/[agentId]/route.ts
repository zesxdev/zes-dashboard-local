import { NextRequest, NextResponse } from "next/server";
import { homedir } from "os";
import { join } from "path";
import { execSync } from "child_process";
import { readFileSync, existsSync } from "fs";

const ROSTER_PATH = join(homedir(), ".hermes", "roster.json");
const COMPANIES_PATH = join(homedir(), ".hermes", "companies.json");
const PIPE_SCRIPT = join(homedir(), ".hermes", "pipeline_manager.py");
const MEMORY_SCRIPT = join(homedir(), "Zes-System", "scripts", "memory_api.py");

function runScript(script: string, ...args: string[]): any {
  try {
    const cmd = `python3 "${script}" ${args.map(a => `"${a.replace(/"/g, '\\"')}"`).join(" ")}`;
    const out = execSync(cmd, { timeout: 15000, encoding: "utf-8" });
    const lines = out.trim().split("\n").filter(l => l.startsWith("{") || l.startsWith("["));
    return JSON.parse(lines[lines.length - 1]);
  } catch (e: any) {
    return { error: e.message };
  }
}

function findAgent(companyId: string, agentId: string): any | null {
  const decode = (s: string) => s.toLowerCase().replace(/-/g, " ").trim();
  const want = decode(decodeURIComponent(agentId));
  const search = (agents: any[]) => agents.find((a: any) => {
    const id = String(a.id || a.name || "").toLowerCase().replace(/-/g, " ").trim();
    return id === want || String(a.name || "").toLowerCase().trim() === want;
  }) || null;

  if (existsSync(ROSTER_PATH)) {
    const roster = JSON.parse(readFileSync(ROSTER_PATH, "utf-8"));
    if (roster.company?.id === companyId) {
      const hit = search(roster.agents || []);
      if (hit) return { ...hit, isPrimary: true };
    }
  }
  if (existsSync(COMPANIES_PATH)) {
    const data = JSON.parse(readFileSync(COMPANIES_PATH, "utf-8"));
    const company = (data.companies || []).find((c: any) => c.id === companyId);
    if (company) {
      const hit = search(company.agents || []);
      if (hit) return { ...hit, isPrimary: false };
    }
  }
  return null;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; agentId: string }> }
) {
  try {
    const { id: companyId, agentId } = await params;
    const raw = findAgent(companyId, agentId);
    if (!raw) {
      return NextResponse.json({ error: "Agent not found in this company" }, { status: 404 });
    }

    const name = String(raw.name || "");
    const role = String(raw.role || "agent");
    const identity = {
      id: raw.id || name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name,
      role,
      title: raw.title || role,
      is_human: raw.is_human === true || role === "ceo",
      status: raw.status || "active",
      capabilities: raw.capabilities || [],
      reports_to: raw.reports_to || raw.reportsTo || null,
      skills: raw.skills || [],
    };

    // Activity: pipeline items / feedback / decisions mentioning the agent.
    const pipe = runScript(PIPE_SCRIPT, "--json", "get", companyId);
    const events: { kind: string; ts: string; title: string; detail: string }[] = [];
    const lower = name.toLowerCase();

    for (const item of pipe.items || []) {
      const mentions = (item.title || "").toLowerCase().includes(lower) ||
        (item.description || "").toLowerCase().includes(lower) ||
        item.assignee_role === role;
      if (mentions) {
        events.push({
          kind: "item",
          ts: item.created_at || "",
          title: item.title || `Item #${item.id}`,
          detail: `Stage: ${item.stage} · Priority ${item.priority ?? "—"}`,
        });
      }
    }
    for (const f of pipe.feedback || []) {
      if (String(f.author || "").toLowerCase() === lower) {
        events.push({ kind: "feedback", ts: f.created_at || "", title: `Feedback on #${f.item_id}`, detail: f.comment || "" });
      }
    }
    for (const d of pipe.decisions || []) {
      if (String(d.decided_by || "").toLowerCase() === lower) {
        events.push({ kind: "decision", ts: d.date || "", title: `Decision on #${d.item_id}`, detail: `${d.decision} — ${d.execution_status || ""}` });
      }
    }
    events.sort((a, b) => (b.ts || "").localeCompare(a.ts || ""));

    // Company-scoped knowledge mentioning this agent.
    const knowledgeRes = runScript(MEMORY_SCRIPT, "company_facts", companyId, "50");
    const knowledge = (knowledgeRes.facts || []).filter((f: any) =>
      (f.content || "").toLowerCase().includes(lower)
    );

    return NextResponse.json({
      companyId,
      identity,
      stats: {
        items: events.filter(e => e.kind === "item").length,
        feedback: events.filter(e => e.kind === "feedback").length,
        decisions: events.filter(e => e.kind === "decision").length,
        knowledge: knowledge.length,
      },
      events: events.slice(0, 50),
      knowledge,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
