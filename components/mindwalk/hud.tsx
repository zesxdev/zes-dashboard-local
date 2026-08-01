"use client";

import type { Stats } from "@/lib/mindwalk/types";
import { compactBytes, pct } from "@/lib/mindwalk/playback";
import { cn } from "@/lib/utils";

interface HudProps {
  stats: Stats;
  filesInRepo: number;
  onClose: () => void;
}

function Chip({ label, value, frost }: { label: string; value: string; frost: "blue" | "green" | "orange" | "red" }) {
  return (
    <div className={cn("rounded-xl border p-2.5 min-w-0", {
      "glass-frost-blue": frost === "blue",
      "glass-frost-green": frost === "green",
      "glass-frost-orange": frost === "orange",
      "glass-frost-red": frost === "red",
    })}>
      <div className="text-[9px] uppercase tracking-wider text-slate-400 truncate">{label}</div>
      <div className="text-sm font-bold text-slate-100 tabular-nums truncate">{value}</div>
    </div>
  );
}

export function Hud({ stats, filesInRepo, onClose }: HudProps) {
  const errRate = stats.errorRate;
  const errFrost = errRate > 0.05 ? "red" : errRate > 0.02 ? "orange" : "green";
  const churnFrost = stats.churnFiles >= 3 ? "red" : stats.churnFiles > 0 ? "orange" : "green";
  const editsAfterFrost = stats.editsAfterLastVerify > 3 ? "red" : stats.editsAfterLastVerify > 0 ? "orange" : "green";

  return (
    <div className="relative">
      <button
        onClick={onClose}
        className="absolute -top-1 right-0 text-[11px] px-2 py-0.5 rounded-lg bg-white/10 text-slate-300 hover:bg-white/20"
      >
        Close
      </button>
      <div className="grid grid-cols-3 gap-2 pt-1">
        <Chip label="Files in repo" value={String(filesInRepo)} frost="blue" />
        <Chip label="Fovea (read/edit)" value={String(stats.fovea)} frost="blue" />
        <Chip label="Parafovea (hit)" value={String(stats.parafovea)} frost="blue" />
        <Chip label="Edited" value={String(stats.edited)} frost="green" />
        <Chip label="Error rate" value={pct(errRate)} frost={errFrost} />
        <Chip label="Churn files" value={String(stats.churnFiles)} frost={churnFrost} />
        <Chip label="Max edits / file" value={String(stats.maxEditsPerFile)} frost={stats.maxEditsPerFile >= 3 ? "orange" : "blue"} />
        <Chip label="Before 1st edit" value={String(stats.eventsBeforeFirstEdit)} frost="blue" />
        <Chip label="Edits after verify" value={String(stats.editsAfterLastVerify)} frost={editsAfterFrost} />
        <Chip label="User turns" value={String(stats.userTurns)} frost="blue" />
        <Chip label="Compactions" value={String(stats.compactions)} frost={stats.compactions > 0 ? "orange" : "blue"} />
        <Chip label="Subagents" value={String(stats.subagents)} frost={stats.subagents > 0 ? "green" : "blue"} />
      </div>
      <div className="mt-2 text-[10px] text-slate-400 font-mono truncate">
        actions · S{stats.actions.search} R{stats.actions.read} E{stats.actions.edit} X{stats.actions.exec} V{stats.actions.verify} · {compactBytes(stats.resultBytes)}
      </div>
    </div>
  );
}
