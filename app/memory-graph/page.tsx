"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import DashboardPageLayout from "@/components/dashboard/layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Search, Database, Hash, Layers, Zap, Tag, Network,
  Sparkles, RefreshCw, RotateCcw, Link2,
} from "lucide-react";
import Link from "next/link";
import MemoryForceGraph, { GraphFact, GraphRel } from "@/components/dashboard/memory-force-graph";

/* ────────────── Color Map (legend) ────────────── */

const CAT_COLORS: Record<string, string> = {
  fact:        "#34C77B", // frost green
  decision:    "#A78BFA", // purple
  pattern:     "#F5A623", // amber
  preference:  "#2DD4BF", // teal
  bugfix:      "#E0654A", // red
  insight:     "#C026D3", // pink
};

const EDGE_COLORS: Record<string, string> = {
  root_entity: "rgba(167,139,250,0.35)",
  entity_fact: "rgba(96,165,250,0.22)",
  shared_tag: "rgba(45,212,191,0.18)",
  relation: "rgba(52,199,123,0.45)",
};

function formatTS(ts: string): string {
  if (!ts) return "";
  const d = new Date(ts);
  return isNaN(d.getTime()) ? ts : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/* ────────────── Main Page ────────────── */

export default function MemoryGraphPage() {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [showTriples, setShowTriples] = useState(true);

  const [nodes, setNodes] = useState<GraphFact[]>([]);
  const [rels, setRels] = useState<GraphRel[]>([]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [factsRes, entitiesRes, triplesRes] = await Promise.all([
        fetch("/api/memory?path=facts&limit=100&offset=0&sort=trust_desc"),
        fetch("/api/memory?path=entities"),
        fetch("/api/memory?path=relations"),
      ]);

      const factsData = factsRes.ok ? await factsRes.json() : { facts: [] };
      const entitiesData = entitiesRes.ok ? await entitiesRes.json() : { entities: [] };
      const triplesData = triplesRes.ok ? await triplesRes.json() : { relations: [] };

      const facts: GraphFact[] = (factsData.facts || []).map((f: any) => ({
        id: f.fact_id,
        text: f.content,
        category: f.category,
        trust_score: f.trust_score,
        timestamp: f.created_at,
        tags: f.tags || [],
        entities: (f.entities || []).map((e: any) => e.name),
        has_hrr: f.has_hrr,
      }));

      // Tag-based relations for facts without entities
      const relSet = new Set<string>();
      const relations: GraphRel[] = [];
      const tagMap = new Map<string, number[]>();
      facts.forEach(f => {
        if (f.entities.length === 0) {
          f.tags.forEach(t => {
            if (!tagMap.has(t)) tagMap.set(t, []);
            tagMap.get(t)!.push(f.id);
          });
        }
      });
      for (const [, ids] of tagMap.entries()) {
        if (ids.length < 2) continue;
        for (let i = 0; i < ids.length && relations.length < 80; i++) {
          for (let j = i + 1; j < ids.length && relations.length < 80; j++) {
            const key = `${Math.min(ids[i], ids[j])}-${Math.max(ids[i], ids[j])}`;
            if (!relSet.has(key)) {
              relSet.add(key);
              relations.push({ from: ids[i], to: ids[j], type: "shared_tag" });
            }
          }
        }
      }

      setNodes(facts);
      // Relation triples (Option B) — only edges whose endpoints render as entity hubs
      const entNames = new Set(facts.flatMap(f => f.entities).map(e => e.toLowerCase()));
      (triplesData.relations || []).forEach((r: any) => {
        const s = r.subject, o = r.object;
        if (!s || !o || String(s).toLowerCase() === String(o).toLowerCase()) return;
        if (!entNames.has(String(s).toLowerCase()) || !entNames.has(String(o).toLowerCase())) return;
        relations.push({ from: String(s), to: String(o), type: "relation", predicate: r.predicate || "related_to" });
      });
      setRels(relations);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Derived stats
  const stats = [
    { label: "Facts", value: nodes.length, icon: Database },
    { label: "Categories", value: new Set(nodes.map(n => n.category)).size, icon: Layers },
    { label: "Entities", value: new Set(nodes.flatMap(n => n.entities)).size, icon: Tag },
    { label: "HRR Encoded", value: nodes.filter(n => n.has_hrr).length, icon: Sparkles },
    { label: "Avg Trust", value: `${(nodes.reduce((a, n) => a + n.trust_score, 0) / (nodes.length || 1) * 100).toFixed(0)}%`, icon: Hash },
  ];

  const q = search.toLowerCase();
  const filtered = nodes.filter(n =>
    q === "" || n.text.toLowerCase().includes(q) || n.tags.some(t => t.includes(q)) || n.category.includes(q) || n.entities.some(e => e.toLowerCase().includes(q))
  );
  const filteredIds = new Set(filtered.map(n => n.id));
  const shownRels = showTriples ? rels : rels.filter(r => r.type !== "relation");
  const tripleCount = rels.filter(r => r.type === "relation").length;

  const selected = selectedId != null ? nodes.find(n => n.id === selectedId) ?? null : null;
  const connectedIds = selected
    ? [...new Set([
        ...rels.filter(r => r.from === selected.id).map(r => r.to),
        ...rels.filter(r => r.to === selected.id).map(r => r.from),
      ])]
    : [];

  return (
    <DashboardPageLayout
      header={{
        title: "Memory Graph",
        description: `${nodes.length} facts · ${shownRels.length} edges (${tripleCount} triples) · holographic knowledge graph`,
        icon: Network,
      }}
    >
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4">
        {stats.map(s => (
          <div key={s.label} className="flex items-center gap-2 rounded-lg border border-border/30 bg-accent/5 px-3 py-2">
            <s.icon className="size-3.5 text-muted-foreground shrink-0" />
            <div>
              <div className="text-xs font-semibold">{String(s.value)}</div>
              <div className="text-[9px] text-muted-foreground font-mono uppercase tracking-wider">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Search + Controls */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search facts, entities, tags, types..."
            className="w-full rounded-lg border border-border bg-accent/20 pl-9 pr-3 py-2 text-sm outline-none focus:border-primary transition-colors"
          />
          {search && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-mono">
              {filtered.length}/{nodes.length}
            </span>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={fetchData} title="Reload">
          <RefreshCw className={cn("size-4", loading && "animate-spin")} />
        </Button>
        <Button
          variant={showTriples ? "default" : "ghost"}
          size="sm"
          onClick={() => setShowTriples(v => !v)}
          title="Toggle relation-triple edges"
        >
          <Link2 className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setSelectedId(null);
            setSearch("");
          }}
          title="Reset view & selection"
        >
          <RotateCcw className="size-4" />
        </Button>
      </div>

      {/* Graph + Detail */}
      <div className="flex flex-col lg:flex-row gap-4">
        <div
          className="flex-1 rounded-xl border border-border/40 bg-accent/5 relative overflow-hidden frost-blue"
          style={{ height: "calc(100vh - 320px)", minHeight: "420px", maxHeight: "720px" }}
        >
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center z-10 bg-background/60">
              <div className="flex items-center gap-3">
                <div className="size-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                <span className="text-sm text-muted-foreground">Loading memory graph...</span>
              </div>
            </div>
          )}
          <MemoryForceGraph
            facts={nodes}
            rels={rels}
            search={search}
            selectedId={selectedId}
            onSelect={setSelectedId}
            showRelations={showTriples}
          />
        </div>

        {/* Side panel */}
        {selected ? (
          <div className="w-full lg:w-72 shrink-0 rounded-xl border border-border/40 glass p-4 max-h-[450px] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Selected</span>
              <button onClick={() => setSelectedId(null)} className="text-[10px] text-muted-foreground/50 hover:text-foreground">✕</button>
            </div>
            <div className="flex items-center gap-2 mb-2">
              <span className="inline-block size-2.5 rounded-full shrink-0" style={{ background: CAT_COLORS[selected.category] || "#94A3B8" }} />
              <span className="text-[10px] font-semibold uppercase tracking-wider">{selected.category}</span>
              {selected.has_hrr && (
                <span title="HRR encoded" className="ml-auto">
                  <Sparkles className="size-3 text-emerald-400" />
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed mb-3">{selected.text}</p>

            {selected.entities.length > 0 && (
              <div className="mb-2">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Entities</div>
                <div className="flex flex-wrap gap-1">
                  {selected.entities.map(e => (
                    <Badge key={e} variant="outline" className="text-[9px] text-purple-400 border-purple-500/30">{e}</Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-1 mb-3">
              {selected.tags.map(t => (
                <span key={t} className="text-[9px] px-1.5 py-0.5 rounded bg-accent/30 text-muted-foreground font-mono">#{t}</span>
              ))}
            </div>

            <div className="text-[10px] text-muted-foreground font-mono mb-3">
              Trust: {(selected.trust_score * 100).toFixed(0)}% · {formatTS((selected as any).timestamp)}
            </div>

            {connectedIds.length > 0 && (
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Connected ({connectedIds.length})</div>
                <div className="space-y-1">
                  {connectedIds.slice(0, 10).map(id => {
                    const node = nodes.find(n => n.id === id);
                    if (!node) return null;
                    return (
                      <button
                        key={id}
                        onClick={() => setSelectedId(Number(id))}
                        className="w-full text-left text-[10px] p-1.5 rounded bg-accent/10 hover:bg-accent/20 transition-colors line-clamp-2"
                      >
                        {node.text.slice(0, 80)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full lg:w-72 shrink-0 rounded-xl border border-border/40 glass p-4 max-h-[450px] overflow-y-auto">
            <div className="flex items-center gap-2 mb-3">
              <Network className="size-4 text-muted-foreground" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Legend</span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Node Colors (trust → frost)</div>
              {Object.entries(CAT_COLORS).map(([type, color]) => (
                <div key={type} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full shrink-0" style={{ background: color }} />
                  <span className="text-[10px] font-semibold uppercase tracking-wider">{type}</span>
                </div>
              ))}
              <div className="border-t border-border/30 pt-2 mt-2">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Hub &amp; Edges</div>
                <div className="flex items-center gap-2 text-[10px] mb-1">
                  <span className="size-2.5 rounded-full shrink-0" style={{ background: "#8B5CF6" }} />
                  <span>Memory root</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] mb-1">
                  <span className="size-2.5 rounded-full shrink-0" style={{ background: "#A78BFA" }} />
                  <span>Entity hub</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-4 h-0.5 shrink-0" style={{ background: "rgba(96,165,250,0.4)" }} />
                  <span>entity → fact</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-4 h-0.5 shrink-0" style={{ background: "rgba(45,212,191,0.4)", borderTop: "2px dashed rgba(45,212,191,0.4)", height: 0 }} />
                  <span>shared tag</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-4 h-0.5 shrink-0" style={{ background: "rgba(52,199,123,0.45)" }} />
                  <span>relation triple (predicate)</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-4 h-0.5 shrink-0" style={{ background: "rgba(167,139,250,0.5)" }} />
                  <span>root → entity</span>
                </div>
              </div>
              <div className="border-t border-border/30 pt-2 mt-2">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Active</div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="size-2.5 rounded-full shrink-0 border-2" style={{ borderColor: "#34C77B", background: "transparent" }} />
                  <span>Selected / search match (frost green pulse)</span>
                </div>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground/50 mt-3 leading-relaxed">
              Drag a node to reposition. Drag background to pan. Scroll / pinch to zoom.
              Click a fact node for details. Search dims non-matches.
            </p>
          </div>
        )}
      </div>

      {/* Bottom bar */}
      <div className="flex items-center gap-4 mt-4 text-[10px] text-muted-foreground">
        <span className="font-semibold uppercase tracking-wider">Model:</span>
        <span>d3-force Barnes-Hut · root → entity → fact · relation triples · 1000-node cap · OpenHuman-inspired</span>
        <Button variant="ghost" size="sm" className="text-[10px] ml-auto h-6" asChild>
          <Link href="/memory">
            <Database className="size-3 mr-1" /> Browse Memory Hub
          </Link>
        </Button>
      </div>
    </DashboardPageLayout>
  );
}
