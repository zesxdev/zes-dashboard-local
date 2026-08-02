"use client";

import React from "react";
import DashboardPageLayout from "@/components/dashboard/layout";
import ServiceCard from "@/components/dashboard/service-card";
import DashboardCard from "@/components/dashboard/card";
import { Badge } from "@/components/ui/badge";
import { Users, Terminal, MessageSquare, Bot, ExternalLink } from "lucide-react";

const AGENTS = [
  {
    key: "codex",
    name: "Codex",
    frost: "blue" as const,
    role: "Primary coder — build, test, deploy",
    detail: "amux session · bitrouter provider · deepseek-v4-flash",
    icon: Terminal,
  },
  {
    key: "hermes",
    name: "Hermes",
    frost: "green" as const,
    role: "Orchestrator & memory curator",
    detail: "amux session · hermes_zes profile · opencode-zen",
    icon: MessageSquare,
  },
  {
    key: "claude",
    name: "Claude",
    frost: "orange" as const,
    role: "Secondary coder — review, UI, parallel",
    detail: "amux session · :5905 proxy → BitRouter",
    icon: Bot,
  },
];

export default function TeamsPage() {
  return (
    <DashboardPageLayout
      header={{
        title: "Teams",
        description: "amux agent control plane · :8822",
        icon: Users,
      }}
    >
      <ServiceCard
        url="http://localhost:8822"
        title="amux — Teams Control Plane"
        description="amux multi-agent orchestration. Manage parallel agent sessions across Codex, Hermes, and Claude with self-healing watchdogs — start, stop, peek, and attach from one board."
        port={8822}
        icon={Users}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {AGENTS.map((a) => {
          const Icon = a.icon;
          return (
            <DashboardCard key={a.key} title={a.name} frost={a.frost} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-accent/50">
                    <Icon className="size-4 text-muted-foreground" />
                  </div>
                  <div>
                    <div className="font-mono text-xs text-blue-200">{a.key}</div>
                  </div>
                </div>
                <Badge className="bg-emerald-500/20 text-emerald-300">session</Badge>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{a.role}</p>
              <p className="mt-1 text-xs text-muted-foreground/70">{a.detail}</p>
              <a
                href="http://localhost:8822"
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-blue-100"
              >
                Open in amux <ExternalLink className="size-3" />
              </a>
            </DashboardCard>
          );
        })}
      </div>
    </DashboardPageLayout>
  );
}
