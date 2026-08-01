"use client";

import { useMemo } from "react";
import { Pause, Play, SkipBack, SkipForward, RotateCcw, RotateCw } from "lucide-react";
import type { Event, Mark } from "@/lib/mindwalk/types";
import { bucketEvents, bucketIndexFor } from "@/lib/mindwalk/playback";
import { cn } from "@/lib/utils";

interface PlaybackDeckProps {
  events: Event[];
  marks: Mark[];
  playhead: number;
  playing: boolean;
  speed: number;
  onPlayhead: (n: number) => void;
  onTogglePlay: () => void;
  onSpeed: (s: number) => void;
  onJumpMark: (seq: number) => void;
}

const SPEEDS = [1, 2, 4, 8, 16, 32];

export function PlaybackDeck({ events, marks, playhead, playing, speed, onPlayhead, onTogglePlay, onSpeed, onJumpMark }: PlaybackDeckProps) {
  const buckets = useMemo(() => bucketEvents(events), [events]);
  const total = events.length;
  const maxCount = useMemo(() => Math.max(...buckets.map((b) => b.observation + b.mutation), 1), [buckets]);
  const activeBucket = bucketIndexFor(playhead, buckets);

  const step = (delta: number) => {
    onPlayhead(Math.max(0, Math.min(total, playhead + delta)));
  };
  const toStart = () => onPlayhead(0);
  const toEnd = () => onPlayhead(total);

  return (
    <div className="pointer-events-auto rounded-2xl glass-frost-blue border border-white/10 p-3 shadow-2xl shadow-black/40">
      {/* histogram */}
      <div className="flex items-end gap-[2px] h-12 mb-1 cursor-pointer" onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        onPlayhead(Math.round(frac * total));
      }}>
        {buckets.map((b, i) => {
          const count = b.observation + b.mutation;
          const h = Math.max(2, (count / maxCount) * 100);
          return (
            <div key={i} className="relative flex-1 h-full flex items-end min-w-0">
              <div className="w-full rounded-t-[2px] bg-sky-400/50" style={{ height: `${h}%` }} />
              <div className="absolute bottom-0 w-full rounded-t-[2px] bg-orange-400/80" style={{ height: `${(b.mutation / maxCount) * 100}%` }} />
              {i === activeBucket && <div className="absolute inset-y-0 w-full bg-white/30 rounded-sm" />}
            </div>
          );
        })}
      </div>

      {/* marks */}
      <div className="relative h-3 mb-1">
        {marks.map((m, i) => {
          if (total === 0) return null;
          const left = (m.seq / total) * 100;
          return (
            <button
              key={i}
              title={m.type}
              onClick={() => onJumpMark(m.seq)}
              className={cn(
                "absolute -translate-x-1/2 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full",
                m.type === "compaction" && "bg-purple-400",
                m.type === "subagent" && "bg-cyan-300",
                m.type === "user-message" && "bg-slate-300"
              )}
              style={{ left: `${left}%` }}
            />
          );
        })}
      </div>

      {/* scrub */}
      <input
        type="range"
        min={0}
        max={total}
        value={playhead}
        onChange={(e) => onPlayhead(Number(e.target.value))}
        className="w-full h-1.5 accent-sky-400 cursor-pointer mb-2"
        aria-label="Playback position"
      />

      {/* controls */}
      <div className="flex items-center gap-1.5">
        <button onClick={toStart} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300" title="Start">
          <SkipBack className="w-4 h-4" />
        </button>
        <button onClick={() => step(-10)} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300" title="Back 10">
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          onClick={onTogglePlay}
          className="p-2 rounded-xl bg-emerald-400/20 border border-emerald-400/40 text-emerald-300 hover:bg-emerald-400/30"
          title={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
        </button>
        <button onClick={() => step(10)} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300" title="Forward 10">
          <RotateCw className="w-4 h-4" />
        </button>
        <button onClick={toEnd} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300" title="End">
          <SkipForward className="w-4 h-4" />
        </button>
        <div className="flex-1 text-center text-[11px] font-mono text-slate-400 tabular-nums truncate">
          {playhead.toLocaleString()} / {total.toLocaleString()}
        </div>
        <div className="flex items-center gap-1">
          {SPEEDS.map((s) => (
            <button
              key={s}
              onClick={() => onSpeed(s)}
              className={cn(
                "px-1.5 py-0.5 rounded-md text-[10px] font-semibold",
                speed === s ? "bg-sky-400/25 text-sky-200 border border-sky-400/40" : "text-slate-400 hover:bg-white/10"
              )}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
