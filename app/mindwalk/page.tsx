"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { List, BarChart3, Map as MapIcon, Activity } from "lucide-react";
import type { CityMap, SessionMeta, Trace } from "@/lib/mindwalk/types";
import { cumulativeUpTo, formatWhen } from "@/lib/mindwalk/playback";
import { CityScene } from "@/components/mindwalk/city-scene";
import { PlaybackDeck } from "@/components/mindwalk/playback-deck";
import { SessionRail } from "@/components/mindwalk/session-rail";
import { Hud } from "@/components/mindwalk/hud";
import { Inspector } from "@/components/mindwalk/inspector";
import { cn } from "@/lib/utils";

const DEFAULT_REPO = "/data/data/com.termux/files/home/Zes-System";

export default function MindwalkPage() {
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [city, setCity] = useState<CityMap | null>(null);
  const [cityLoading, setCityLoading] = useState(true);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [selectedSession, setSelectedSession] = useState<SessionMeta | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(8);
  const [selectedPath, setSelectedPath] = useState<string | undefined>();
  const [railOpen, setRailOpen] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const playheadRef = useRef(0);
  playheadRef.current = playhead;

  // ── load session list + default repo map ────────────────────────────
  useEffect(() => {
    fetch("/api/mindwalk/sessions")
      .then((r) => r.json())
      .then((d) => setSessions(d.sessions ?? []))
      .finally(() => setLoadingSessions(false));
    fetch(`/api/mindwalk/map?repo=${encodeURIComponent(DEFAULT_REPO)}`)
      .then((r) => r.json())
      .then((d) => setCity(d.files ? d : null))
      .finally(() => setCityLoading(false));
  }, []);

  // ── load trace + map for a session ──────────────────────────────────
  const loadSession = useCallback(async (s: SessionMeta) => {
    setSelectedSession(s);
    setTraceLoading(true);
    setPlayhead(0);
    setPlaying(true);
    setSelectedPath(undefined);
    setRailOpen(false);
    setShowStats(false);
    try {
      const [t, m] = await Promise.all([
        fetch(`/api/mindwalk/trace?harness=${s.harness}&path=${encodeURIComponent(s.path)}`).then((r) => r.json()),
        fetch(`/api/mindwalk/map?repo=${encodeURIComponent(s.cwd || DEFAULT_REPO)}&harness=${s.harness}&trace=${encodeURIComponent(s.path)}`).then((r) => r.json()),
      ]);
      if (t.events) setTrace(t);
      if (m.files) setCity(m);
    } finally {
      setTraceLoading(false);
    }
  }, []);

  const totalEvents = trace?.events.length ?? 0;

  // ── playback advance ────────────────────────────────────────────────
  useEffect(() => {
    if (!playing || totalEvents === 0) return;
    const iv = setInterval(() => {
      setPlayhead((p) => {
        const next = p + speed / 4;
        if (next >= totalEvents) {
          setPlaying(false);
          return totalEvents;
        }
        return next;
      });
    }, 250);
    return () => clearInterval(iv);
  }, [playing, speed, totalEvents]);

  // ── keyboard shortcuts ──────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        setPlayhead((p) => Math.min(totalEvents, p + (e.shiftKey ? 50 : 5)));
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        setPlayhead((p) => Math.max(0, p - (e.shiftKey ? 50 : 5)));
      } else if (e.code === "Home") {
        setPlayhead(0);
      } else if (e.code === "End") {
        setPlayhead(totalEvents);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [totalEvents]);

  const cumulative = useMemo(
    () => (trace && city ? cumulativeUpTo(city.files, trace.events.slice(0, Math.floor(playhead))) : new Map()),
    [trace, city, playhead]
  );

  const recentPaths = useMemo(() => {
    if (!trace || !city) return [];
    const idx = new Map(city.files.map((f) => [f.path, f.id]));
    const out: string[] = [];
    for (let i = Math.floor(playhead) - 1; i >= 0 && out.length < 3; i--) {
      for (const t of trace.events[i]?.targets ?? []) {
        if (idx.has(t.path) && !out.includes(t.path)) {
          out.push(t.path);
          break;
        }
      }
    }
    return out;
  }, [trace, city, playhead]);

  const selectedFile = useMemo(() => city?.files.find((f) => f.path === selectedPath), [city, selectedPath]);
  const selectedState = selectedPath ? cumulative.get(city?.files.find((f) => f.path === selectedPath)?.id ?? -1) : undefined;

  const legend = [
    { label: "Seen", cls: "bg-blue-400" },
    { label: "Read", cls: "bg-sky-300" },
    { label: "Edited", cls: "bg-emerald-400" },
    { label: "Unvisited", cls: "bg-[#42506e]" },
    { label: "Ghost", cls: "bg-[#2b364f]" },
  ];

  return (
    <div
      className="fixed inset-0 z-40 bg-[#020617] overflow-hidden"
      style={{ top: "var(--header-mobile, 0px)", height: "calc(100vh - var(--header-mobile, 0px) - var(--bottom-nav-h, 0px))" }}
    >
      {city && (
        <CityScene
          city={city}
          state={cumulative}
          locHeights={!trace}
          selectedPath={selectedPath}
          onSelect={setSelectedPath}
          recentPaths={recentPaths}
        />
      )}
      {cityLoading && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
          Building citymap…
        </div>
      )}

      {/* top overlay */}
      <div className="absolute top-0 inset-x-0 p-3 flex items-start gap-2 pointer-events-none">
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setRailOpen(true)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl glass-frost-blue border border-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-100"
            >
              <List className="w-3.5 h-3.5 text-sky-300" />
              {traceLoading ? "Loading…" : selectedSession ? "Sessions" : "Map"}
            </button>
            <button
              onClick={() => setShowStats((v) => !v)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl glass-frost-blue border border-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-100"
            >
              <BarChart3 className="w-3.5 h-3.5 text-sky-300" />
              Stats
            </button>
          </div>
          <div className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-black/40 border border-white/5 px-2 py-1">
            {trace ? (
              <>
                <Activity className="w-3 h-3 text-emerald-400 shrink-0" />
                <span className="text-[11px] text-slate-300 truncate">{trace.session.title}</span>
                <span className="text-[9px] text-slate-500 shrink-0 font-mono">{formatWhen(trace.session.startedAt)}</span>
              </>
            ) : (
              <>
                <MapIcon className="w-3 h-3 text-sky-400 shrink-0" />
                <span className="text-[11px] text-slate-300 truncate">Map · {city?.repo.root ?? "…"}</span>
                {city?.repo.commit && (
                  <span className="text-[9px] text-slate-500 shrink-0 font-mono">{city.repo.commit}{city.repo.dirty ? "*" : ""}</span>
                )}
              </>
            )}
          </div>
        </div>
        {/* legend */}
        <div className="hidden sm:flex flex-wrap gap-1.5 justify-end">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1 rounded-md bg-black/40 px-1.5 py-0.5 text-[9px] text-slate-400">
              <span className={cn("w-2 h-2 rounded-sm", l.cls)} /> {l.label}
            </span>
          ))}
        </div>
      </div>

      {/* stats panel */}
      {showStats && trace && (
        <div className="absolute top-14 right-3 left-3 sm:left-auto sm:w-[min(92vw,420px)] max-h-[60%] overflow-y-auto pointer-events-auto">
          <Hud stats={trace.stats} filesInRepo={city?.files.filter((f) => !f.ghost).length ?? 0} onClose={() => setShowStats(false)} />
        </div>
      )}

      {/* inspector + deck */}
      <div className="absolute bottom-0 inset-x-0 p-3 flex flex-col gap-2 pointer-events-none sm:items-center">
        <div className="w-full max-w-2xl space-y-2">
          {selectedFile && (
            <Inspector file={selectedFile} state={selectedState} events={trace?.events ?? []} onClose={() => setSelectedPath(undefined)} />
          )}
          {trace && trace.events.length > 0 && (
            <PlaybackDeck
              events={trace.events}
              marks={trace.marks}
              playhead={Math.floor(playhead)}
              playing={playing}
              speed={speed}
              onPlayhead={(n) => {
                setPlayhead(n);
                setPlaying(false);
              }}
              onTogglePlay={() => setPlaying((p) => !p)}
              onSpeed={setSpeed}
              onJumpMark={(seq) => {
                setPlayhead(seq);
                setPlaying(false);
              }}
            />
          )}
          {!trace && (
            <div className="pointer-events-auto mx-auto w-fit rounded-xl bg-black/50 border border-white/10 px-3 py-1.5 text-[11px] text-slate-300">
              Pick a session to replay it as light moving through the map.
            </div>
          )}
        </div>
      </div>

      <SessionRail
        sessions={sessions}
        loading={loadingSessions}
        selectedKey={selectedSession?.key}
        open={railOpen}
        onSelect={loadSession}
        onClose={() => setRailOpen(false)}
      />
    </div>
  );
}
