"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import DashboardPageLayout from "@/components/dashboard/layout";
import DashboardCard from "@/components/dashboard/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  User, Bot, ArrowLeft, GitBranch, MessageSquare, CheckCircle2,
  Clock, Zap, BrainCircuit, RefreshCw, BuildingIcon as Building,
} from "lucide-react";
import BuildingIcon from "@/components/icons/building";
import Link from "next/link";

interface AgentProfile {
  companyId: string;
  identity: {
    id: string; name: string; role: string; title: string;
    is_human: boolean; status: string;
    capabilities: string[]; reports_to: string | null; skills: string[];
  };
  stats: { items: number; feedback: number; decisions: number; knowledge: number };
  events: { kind: string; ts: string; title: string; detail: string }[];
  knowledge: { content: string; tags: string[]; source: string; updated_at: number }[];
}

function timeAgo(ts: string | number): string {
  if (!ts) return "—";
  const t = typeof ts === "number" ? ts * 1000 : new Date(ts).getTime();
  const sec = (Date.now() - t) / 1000;
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export default function AgentProfilePage() {
  const params = useParams();
  const companyId = params.id as string;
  const agentId = params.agentId as string;

  const [profile, setProfile] = useState<AgentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/company/${companyId}/agent/${agentId}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Agent not found");
      }
      setProfile(await res.json());
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchProfile(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, agentId]);

  const EVENT_ICON: Record<string, any> = {
    item: GitBranch,
    feedback: MessageSquare,
    decision: CheckCircle2,
  };

  if (loading) {
    return (
      <DashboardPageLayout header={{ title: "Agent Profile", description: "Loading...", icon: Building }}>
        <div className="text-center py-12 text-muted-foreground">
          <RefreshCw className="size-6 mx-auto mb-2 animate-spin opacity-50" />
          Loading profile...
        </div>
      </DashboardPageLayout>
    );
  }

  if (error || !profile) {
    return (
      <DashboardPageLayout header={{ title: "Agent Profile", description: companyId, icon: Building }}>
        <div className="text-center py-12 text-muted-foreground">
          <User className="size-8 mx-auto mb-2 opacity-50" />
          <p>{error || "Agent not found"}</p>
          <div className="mt-4">
            <Button variant="outline" size="sm" asChild className="text-xs">
              <Link href={`/company/${companyId}`}>
                <ArrowLeft className="size-3 mr-1" /> Back to Company
              </Link>
            </Button>
          </div>
        </div>
      </DashboardPageLayout>
    );
  }

  const { identity: a, stats, events, knowledge } = profile;

  return (
    <DashboardPageLayout
      header={{
        title: a.name,
        description: `${a.role} · ${a.status} · ${companyId}`,
        icon: a.is_human ? User : Bot,
        actions: (
          <Button variant="outline" size="sm" onClick={fetchProfile} className="text-xs">
            <RefreshCw className="size-3.5 mr-1" /> Refresh
          </Button>
        ),
      }}
    >
      {/* Identity card */}
      <DashboardCard title="Identity" frost={a.is_human ? "orange" : "blue"} className="mb-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className={cn(
            "size-14 rounded-2xl flex items-center justify-center shrink-0 text-xl font-display font-bold",
            a.is_human ? "bg-rose-500/20 text-rose-300" : "bg-blue-500/20 text-blue-300"
          )}>
            {a.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">{a.name}</h2>
              <Badge variant="outline" className={cn("text-[9px]", a.is_human ? "text-rose-400 border-rose-500/30" : "text-blue-400 border-blue-500/30")}>
                {a.is_human ? <User className="size-2.5 mr-1" /> : <Bot className="size-2.5 mr-1" />}
                {a.is_human ? "Human" : "AI Agent"}
              </Badge>
              <Badge variant="outline" className="text-[9px]">{a.title || a.role}</Badge>
              <span className={cn(
                "inline-flex items-center gap-1.5 text-[10px] font-mono uppercase",
                a.status === "active" || a.status === "online" ? "text-emerald-400" : "text-muted-foreground"
              )}>
                <span className={cn("size-1.5 rounded-full", a.status === "active" || a.status === "online" ? "bg-emerald-400 animate-pulse" : "bg-muted-foreground/40")} />
                {a.status}
              </span>
            </div>
            {a.reports_to && (
              <p className="text-[10px] text-muted-foreground mt-1">Reports to: {a.reports_to}</p>
            )}
            {a.capabilities.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {a.capabilities.map(c => (
                  <Badge key={c} variant="secondary" className="text-[8px]">
                    <Zap className="size-2 mr-0.5" /> {c}
                  </Badge>
                ))}
              </div>
            )}
            {a.skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {a.skills.map(s => (
                  <Badge key={s} variant="outline" className="text-[8px] text-cyan-400 border-cyan-500/30">
                    <BrainCircuit className="size-2 mr-0.5" /> {s}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </DashboardCard>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        {[
          { label: "Pipeline Items", value: stats.items, icon: GitBranch },
          { label: "Feedback", value: stats.feedback, icon: MessageSquare },
          { label: "Decisions", value: stats.decisions, icon: CheckCircle2 },
          { label: "Knowledge", value: stats.knowledge, icon: BrainCircuit },
        ].map(stat => (
          <div key={stat.label} className="glass rounded-xl p-3">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <stat.icon className="size-3.5" />
              <span className="text-[9px] uppercase tracking-wider">{stat.label}</span>
            </div>
            <div className="text-2xl font-display">{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Activity timeline */}
      <DashboardCard title="Activity Timeline" frost="blue" className="mb-4">
        {events.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No activity recorded yet.</p>
        ) : (
          <div className="relative flex flex-col gap-3 pl-5">
            <div className="absolute left-1.5 top-1 bottom-1 w-px bg-border/40" />
            {events.map((e, i) => {
              const Icon = EVENT_ICON[e.kind] || GitBranch;
              return (
                <div key={i} className="relative">
                  <span className={cn(
                    "absolute -left-5 top-0.5 size-3 rounded-full ring-4 ring-background flex items-center justify-center",
                    e.kind === "item" ? "bg-blue-500/70" :
                    e.kind === "feedback" ? "bg-amber-500/70" : "bg-emerald-500/70"
                  )}>
                    <Icon className="size-2 text-background" />
                  </span>
                  <div className="glass rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium">{e.title}</span>
                      <span className="text-[9px] text-muted-foreground ml-auto">{timeAgo(e.ts)}</span>
                    </div>
                    {e.detail && <p className="text-[10px] text-muted-foreground mt-0.5">{e.detail}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DashboardCard>

      {/* Company knowledge mentioning this agent */}
      <DashboardCard
        title="Shared Knowledge"
        addon={<Badge variant="outline" className="text-[9px]">{knowledge.length} company facts</Badge>}
        frost="green"
        className="mb-4"
      >
        {knowledge.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            No company-scoped memory mentions {a.name} yet. Add facts on the Company page — they sync across Codex, Hermes &amp; Claude.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {knowledge.map((k, i) => (
              <div key={i} className="glass rounded-lg px-3 py-2">
                <p className="text-xs leading-relaxed">{k.content}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[9px] text-muted-foreground font-mono">{k.source}</span>
                  <span className="text-[9px] text-muted-foreground ml-auto">{timeAgo(k.updated_at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </DashboardCard>

      {/* Back link */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild className="text-xs">
          <Link href={`/company/${companyId}`}>
            <ArrowLeft className="size-3 mr-1" /> Back to Company
          </Link>
        </Button>
        <Button variant="ghost" size="sm" asChild className="text-xs">
          <Link href={`/company/${companyId}/pipeline`}>
            <GitBranch className="size-3 mr-1" /> Pipeline
          </Link>
        </Button>
      </div>
    </DashboardPageLayout>
  );
}
