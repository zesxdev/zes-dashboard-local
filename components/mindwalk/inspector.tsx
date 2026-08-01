"use client";

import { useMemo } from "react";
import { X } from "lucide-react";
import type { CityFile, Event } from "@/lib/mindwalk/types";
import type { FileState } from "@/lib/mindwalk/playback";
import { cn } from "@/lib/utils";

interface InspectorProps {
  file: CityFile;
  state: FileState | undefined;
  events: Event[];
  onClose: () => void;
}

const TOUCH_LABEL: Record<string, string> = {
  unvisited: "Unvisited",
  ghost: "Ghost",
  hit: "Seen",
  read: "Read",
  edit: "Edited",
};

export function Inspector({ file, state, events, onClose }: InspectorProps) {
  const visits = useMemo(() => {
    if (!state) return [];
    return state.events
      .map((seq) => events[seq])
      .filter(Boolean)
      .map((e) => ({ seq: e.seq, tool: e.tool, action: e.action, isError: e.isError }));
  }, [state, events]);

  return (
    <div className="pointer-events-auto rounded-2xl glass-frost-blue border border-white/10 p-3 shadow-2xl shadow-black/40">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            {file.lang ?? "text"} · {file.lines} lines · {(file.bytes / 1024).toFixed(1)} KB
          </div>
          <div className="font-mono text-[11px] text-slate-100 break-all leading-snug mt-0.5">{file.path}</div>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex items-center gap-2 mt-2">
        <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-semibold", {
          "bg-emerald-400/20 text-emerald-300 border border-emerald-400/40": state?.touch === "edit",
          "bg-sky-400/20 text-sky-300 border border-sky-400/40": state?.touch === "read",
          "bg-blue-400/20 text-blue-300 border border-blue-400/40": state?.touch === "hit",
          "bg-slate-500/20 text-slate-400 border border-slate-500/40": !state || state.touch === "unvisited" || state.touch === "ghost",
        })}>
          {TOUCH_LABEL[state?.touch ?? "unvisited"]}
        </span>
        <span className="text-[11px] text-slate-400">{state?.visits ?? 0} visits</span>
        {state && state.editEvents.length > 0 && (
          <span className="text-[11px] text-orange-300">{state.editEvents.length} edits</span>
        )}
      </div>
      {visits.length > 0 && (
        <div className="mt-2 max-h-28 overflow-y-auto space-y-0.5">
          {visits.slice(0, 40).map((v) => (
            <div key={v.seq} className="flex items-center gap-2 text-[10px] font-mono">
              <span className="text-slate-500 tabular-nums w-12 shrink-0">#{v.seq}</span>
              <span className={cn("w-14 shrink-0", {
                "text-emerald-300": v.action === "edit",
                "text-sky-300": v.action === "read",
                "text-blue-300": v.action === "search",
                "text-orange-300": v.action === "verify",
                "text-slate-400": v.action === "exec" || v.action === "other",
                "text-red-400": v.isError,
              })}>
                {v.action}{v.isError ? " ✗" : ""}
              </span>
              <span className="text-slate-500 truncate">{v.tool}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
