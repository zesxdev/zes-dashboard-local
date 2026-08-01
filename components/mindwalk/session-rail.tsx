"use client";

import { useMemo, useState } from "react";
import { X, Search } from "lucide-react";
import type { SessionMeta } from "@/lib/mindwalk/types";
import { formatWhen } from "@/lib/mindwalk/playback";
import { cn } from "@/lib/utils";

interface SessionRailProps {
  sessions: SessionMeta[];
  loading: boolean;
  selectedKey?: string;
  open: boolean;
  onSelect: (s: SessionMeta) => void;
  onClose: () => void;
}

function shortCwd(cwd: string): string {
  if (!cwd) return "";
  const parts = cwd.split("/").filter(Boolean);
  if (parts.length < 3) return cwd;
  return parts.slice(0, 2).join("/") + "/…/" + parts[parts.length - 1];
}

export function SessionRail({ sessions, loading, selectedKey, open, onSelect, onClose }: SessionRailProps) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    if (!q.trim()) return sessions;
    const needle = q.toLowerCase();
    return sessions.filter(
      (s) => s.title.toLowerCase().includes(needle) || s.id.toLowerCase().includes(needle) || s.cwd.toLowerCase().includes(needle)
    );
  }, [sessions, q]);

  const codex = filtered.filter((s) => s.harness === "codex");
  const claude = filtered.filter((s) => s.harness === "claude");

  return (
    <div
      className={cn(
        "pointer-events-auto fixed top-[var(--header-mobile,0px)] right-0 bottom-0 z-50 w-[min(92vw,380px)] transition-transform duration-300",
        "border-l border-white/10 bg-[#0b1120]/95 backdrop-blur-xl shadow-2xl",
        open ? "translate-x-0" : "translate-x-full"
      )}
    >
      <div className="flex items-center justify-between p-3 border-b border-white/10">
        <div className="text-sm font-semibold text-slate-100">
          Sessions <span className="text-slate-500 font-normal">({sessions.length})</span>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-2 border-b border-white/10">
        <div className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5">
          <Search className="w-3.5 h-3.5 text-slate-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter sessions…"
            className="bg-transparent outline-none text-xs text-slate-200 w-full placeholder:text-slate-500"
          />
        </div>
      </div>
      <div className="h-[calc(100%-104px)] overflow-y-auto p-2 space-y-3">
        {loading && <div className="text-xs text-slate-400 p-2">Loading sessions…</div>}
        {!loading && codex.length === 0 && claude.length === 0 && (
          <div className="text-xs text-slate-500 p-2">No sessions found.</div>
        )}
        {codex.length > 0 && (
          <div>
            <div className="text-[10px] uppercase tracking-wider text-sky-400/80 px-2 mb-1">Codex CLI · {codex.length}</div>
            <SessionList items={codex} selectedKey={selectedKey} onSelect={onSelect} />
          </div>
        )}
        {claude.length > 0 && (
          <div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-400/80 px-2 mb-1">Claude Code · {claude.length}</div>
            <SessionList items={claude} selectedKey={selectedKey} onSelect={onSelect} />
          </div>
        )}
      </div>
    </div>
  );
}

function SessionList({
  items,
  selectedKey,
  onSelect,
}: {
  items: SessionMeta[];
  selectedKey?: string;
  onSelect: (s: SessionMeta) => void;
}) {
  return (
    <div className="space-y-1">
      {items.slice(0, 60).map((s) => (
        <button
          key={s.key}
          onClick={() => onSelect(s)}
          className={cn(
            "w-full text-left rounded-xl border p-2.5 transition-colors",
            selectedKey === s.key
              ? "glass-frost-blue border-sky-400/40"
              : "border-white/5 bg-white/[0.03] hover:bg-white/[0.07]"
          )}
        >
          <div className="text-[11px] font-medium text-slate-200 line-clamp-1 leading-snug">{s.title}</div>
          <div className="flex items-center gap-1.5 mt-1 text-[9px] text-slate-500 font-mono truncate">
            <span>{formatWhen(s.startedAt)}</span>
            <span>·</span>
            <span>{s.model || "—"}</span>
            <span>·</span>
            <span>{s.eventCount} ev</span>
          </div>
          {s.cwd && <div className="text-[9px] text-slate-600 font-mono truncate mt-0.5">{shortCwd(s.cwd)}</div>}
        </button>
      ))}
    </div>
  );
}
