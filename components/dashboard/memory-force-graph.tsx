"use client";

/**
 * OpenHuman-inspired force-directed memory graph.
 *
 * Renders facts + entities as an Obsidian-style d3-force graph:
 *   - synthetic root hub (purple)  -> every entity (contact, purple)
 *   - entity -> facts that mention it (frost blue by trust)
 *   - fact <-> fact shared-tag links (teal, dashed)
 * Physics is d3-force Barnes-Hut (charge distanceMax 300), node count capped
 * at 1000, pan/zoom/auto-fit + node drag, SVG renderer (mobile-safe).
 */

import React, { useEffect, useRef } from "react";
import {
  forceSimulation, forceManyBody, forceLink, forceCenter, forceCollide,
  type SimulationNodeDatum, type SimulationLinkDatum,
} from "d3-force";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import { drag } from "d3-drag";

export interface GraphFact {
  id: number;
  text: string;
  category: string;
  trust_score: number;
  tags: string[];
  entities: string[];
  has_hrr: boolean;
}

export interface GraphRel {
  from: number | string;
  to: number | string;
  type: "shared_entity" | "shared_tag" | "high_trust_similarity" | "relation";
  predicate?: string;
}

interface MemoryForceGraphProps {
  facts: GraphFact[];
  rels: GraphRel[];
  search: string;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  showRelations?: boolean;
}

/* ── OpenHuman palette, frost-adapted ── */
const ROOT_COLOR = "#8B5CF6";      // purple hub
const ENTITY_COLOR = "#A78BFA";    // purple contact
const LEAF_COLOR = "#94A3B8";      // gray leaf
const ACTIVE_COLOR = "#34C77B";    // frost green (active/selected)
const TRUST_RAMP: Array<[number, string]> = [
  [0.9, "#34C77B"],
  [0.75, "#2DD4BF"],
  [0.6, "#0EA5E9"],
  [0.5, "#3B82F6"],
  [0.4, "#60A5FA"],
];

function trustColor(t: number): string {
  for (const [th, c] of TRUST_RAMP) if (t >= th) return c;
  return LEAF_COLOR;
}

const MAX_NODES = 1000;

type NodeKind = "root" | "entity" | "fact";

interface SimNode extends SimulationNodeDatum {
  id: string;
  kind: NodeKind;
  label: string;
  text: string;
  trust: number;
  radius: number;
  color: string;
  factId?: number;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  kind: "root_entity" | "entity_fact" | "shared_tag" | "relation";
  predicate?: string;
}

function buildGraph(facts: GraphFact[], rels: GraphRel[], showRelations: boolean) {
  const nodes: SimNode[] = [];
  const links: SimLink[] = [];
  const rootId = "__root__";

  nodes.push({
    id: rootId, kind: "root", label: "ZES Memory", text: "",
    trust: 1, radius: 20, color: ROOT_COLOR,
  });

  const factsSlice = facts.slice(0, MAX_NODES - 1);

  // Entity hubs (OpenHuman contacts mode): entity -> its facts
  const entityMap = new Map<string, number[]>();
  factsSlice.forEach(f => f.entities.forEach(e => {
    if (!entityMap.has(e)) entityMap.set(e, []);
    entityMap.get(e)!.push(f.id);
  }));
  for (const [name, ids] of entityMap.entries()) {
    nodes.push({
      id: "e:" + name, kind: "entity", label: name, text: "",
      trust: 0.8, radius: Math.min(9 + ids.length * 1.6, 15), color: ENTITY_COLOR,
    });
    links.push({ source: rootId, target: "e:" + name, kind: "root_entity" });
    ids.slice(0, 60).forEach(fid =>
      links.push({ source: "e:" + name, target: String(fid), kind: "entity_fact" }));
  }

  // Fact nodes
  factsSlice.forEach(f => {
    nodes.push({
      id: String(f.id), kind: "fact", label: f.text, text: f.text,
      trust: f.trust_score, radius: 3.5 + f.trust_score * 4,
      color: trustColor(f.trust_score), factId: f.id,
    });
  });

  // Fact-fact shared-tag links (facts without entities)
  const tagMap = new Map<string, number[]>();
  factsSlice.forEach(f => {
    if (f.entities.length === 0) f.tags.forEach(t => {
      if (!tagMap.has(t)) tagMap.set(t, []);
      tagMap.get(t)!.push(f.id);
    });
  });
  let tagLinks = 0;
  for (const [, ids] of tagMap.entries()) {
    if (ids.length < 2 || tagLinks >= 80) continue;
    for (let i = 0; i < ids.length && tagLinks < 80; i++) {
      for (let j = i + 1; j < ids.length && tagLinks < 80; j++) {
        links.push({ source: String(ids[i]), target: String(ids[j]), kind: "shared_tag" });
        tagLinks++;
      }
    }
  }

  // Legacy explicit relations (kept for compatibility)
  rels.forEach(r => {
    if (r.type === "relation") {
      if (!showRelations) return;
      const s = typeof r.from === "string" ? (r.from.startsWith("e:") ? r.from : "e:" + r.from) : String(r.from);
      const t = typeof r.to === "string" ? (r.to.startsWith("e:") ? r.to : "e:" + r.to) : String(r.to);
      if (s === t) return;
      if (!nodes.some(n => n.id === s) || !nodes.some(n => n.id === t)) return;
      links.push({ source: s, target: t, kind: "relation", predicate: r.predicate });
    } else {
      links.push({ source: String(r.from), target: String(r.to), kind: "shared_tag" });
    }
  });

  return { nodes, links };
}

export default function MemoryForceGraph({
  facts, rels, search, selectedId, onSelect, showRelations = true,
}: MemoryForceGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<any>(null);
  const gRef = useRef<any>(null);
  const simRef = useRef<any>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const nodeElsRef = useRef<any[]>([]);
  const linkElsRef = useRef<any[]>([]);
  const hasRendered = useRef(false);
  const selectedRef = useRef<number | null>(null);
  selectedRef.current = selectedId;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const hasData = facts.length > 0 || rels.length > 0;
    if (!hasData && hasRendered.current) return;
    hasRendered.current = true;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 420;

    container.innerHTML = "";
    const svg = select(container)
      .append("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("viewBox", `0 0 ${width} ${height}`)
      .style("display", "block")
      .style("touch-action", "none")
      .style("cursor", "grab");
    const g = svg.append("g");
    svgRef.current = svg;
    gRef.current = g;

    // Edge defs for glow
    const defs = svg.append("defs");
    const glow = defs.append("filter").attr("id", "fn-glow").attr("x", "-50%").attr("y", "-50%").attr("width", "200%").attr("height", "200%");
    glow.append("feGaussianBlur").attr("stdDeviation", "3").attr("result", "blur");
    const merge = glow.append("feMerge");
    merge.append("feMergeNode").attr("in", "blur");
    merge.append("feMergeNode").attr("in", "SourceGraphic");

    const { nodes, links } = buildGraph(facts, rels, showRelations);

    // Render links
    const linkSel = g.append("g").attr("class", "fn-links").selectAll("line")
      .data(links).join("line")
      .attr("stroke", (l: SimLink) => {
        if (l.kind === "root_entity") return "rgba(167,139,250,0.35)";
        if (l.kind === "entity_fact") return "rgba(96,165,250,0.22)";
        if (l.kind === "relation") return "rgba(52,199,123,0.45)";
        return "rgba(45,212,191,0.18)";
      })
      .attr("stroke-width", (l: SimLink) => l.kind === "relation" ? 1.2 : (l.kind === "entity_fact" ? 1 : 0.6))
      .attr("stroke-dasharray", (l: SimLink) => l.kind === "shared_tag" ? "2 3" : null);

    // Relation predicate labels (shown when zoomed in)
    const relLabels = g.append("g").attr("class", "fn-ellabels").selectAll("text")
      .data(links.filter(l => l.kind === "relation")).join("text")
      .attr("font-size", 8)
      .attr("font-family", "ui-monospace, monospace")
      .attr("fill", "rgba(52,199,123,0.9)")
      .attr("text-anchor", "middle")
      .attr("paint-order", "stroke")
      .attr("stroke", "rgba(2,6,23,0.75)")
      .attr("stroke-width", 2.5)
      .attr("stroke-linejoin", "round")
      .attr("opacity", 0)
      .style("pointer-events", "none")
      .text((l: SimLink) => (l.predicate || "").replace(/_/g, " "));

    // Render nodes
    const nodeSel = g.append("g").attr("class", "fn-nodes").selectAll("g")
      .data(nodes).join("g")
      .attr("class", (n: SimNode) => `fn-node fn-${n.kind}`)
      .style("cursor", (n: SimNode) => (n.kind === "fact" ? "pointer" : "default"));

    nodeSel.append("circle")
      .attr("class", "fn-halo")
      .attr("r", (n: SimNode) => n.radius + 6)
      .attr("fill", "none")
      .attr("stroke", ACTIVE_COLOR)
      .attr("stroke-width", 2)
      .attr("opacity", 0)
      .style("pointer-events", "none");

    nodeSel.append("circle")
      .attr("class", "fn-core")
      .attr("r", (n: SimNode) => n.radius)
      .attr("fill", (n: SimNode) => n.color)
      .attr("stroke", (n: SimNode) => {
        if (n.kind === "root") return "rgba(139,92,246,0.8)";
        if (n.kind === "entity") return "rgba(167,139,250,0.7)";
        return n.color === LEAF_COLOR ? "rgba(148,163,184,0.5)" : "rgba(255,255,255,0.35)";
      })
      .attr("stroke-width", (n: SimNode) => (n.kind === "fact" ? 0.8 : 1.5));

    nodeSel.append("text")
      .attr("class", "fn-label")
      .attr("dy", (n: SimNode) => n.radius + 11)
      .attr("text-anchor", "middle")
      .attr("font-size", (n: SimNode) => (n.kind === "root" ? 11 : 9))
      .attr("fill", "rgba(226,232,240,0.75)")
      .attr("font-family", "ui-monospace, monospace")
      .style("pointer-events", "none")
      .text((n: SimNode) => {
        if (n.kind === "root") return n.label;
        if (n.kind === "entity") return n.label.length > 22 ? n.label.slice(0, 21) + "…" : n.label;
        return "";
      });

    // Simulation (OpenHuman physics)
    const simulation = forceSimulation(nodes)
      .force("charge", forceManyBody<SimNode>()
        .strength(n => n.kind === "root" ? -650 : n.kind === "entity" ? -280 : -140)
        .distanceMax(300))
      .force("link", forceLink<SimNode, SimLink>(links)
        .id(d => d.id)
        .distance(l => {
          const s = l.source as SimNode;
          const t = l.target as SimNode;
          if (s.kind === "root" || t.kind === "root") return 90;
          if (s.kind === "entity" || t.kind === "entity") return 40;
          return 22;
        })
        .strength(0.7))
      .force("center", forceCenter(width / 2, height / 2).strength(0.12))
      .force("collide", forceCollide<SimNode>().radius(n => {
        if (n.kind === "root") return 80;
        if (n.kind === "entity") return 40;
        return n.radius + 2;
      }))
      .alpha(1)
      .alphaMin(0.03);
    simRef.current = simulation;

    simulation.on("tick", () => {
      linkSel
        .attr("x1", d => (d.source as SimNode).x || 0)
        .attr("y1", d => (d.source as SimNode).y || 0)
        .attr("x2", d => (d.target as SimNode).x || 0)
        .attr("y2", d => (d.target as SimNode).y || 0);
      relLabels
        .attr("x", d => (((d.source as SimNode).x || 0) + ((d.target as SimNode).x || 0)) / 2)
        .attr("y", d => (((d.source as SimNode).y || 0) + ((d.target as SimNode).y || 0)) / 2);
      nodeSel.attr("transform", d => `translate(${d.x || 0},${d.y || 0})`);
    });

    simulation.on("end", () => {
      const xs = nodes.map(n => n.x || 0);
      const ys = nodes.map(n => n.y || 0);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const bw = Math.max(maxX - minX, 1);
      const bh = Math.max(maxY - minY, 1);
      const scale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.min((width - 80) / bw, (height - 80) / bh)));
      const tx = width / 2 - scale * (minX + bw / 2);
      const ty = height / 2 - scale * (minY + bh / 2);
      if (zoomRef.current) {
        svg.call(zoomRef.current.transform, zoomIdentity.translate(tx, ty).scale(scale));
      }
    });

    // Pan / zoom
    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([ZOOM_MIN, ZOOM_MAX])
      .on("zoom", (ev: any) => {
        g.attr("transform", ev.transform.toString());
        relLabels.attr("opacity", ev.transform.k >= 1.1 ? 1 : 0);
      });
    zoomRef.current = zoomBehavior;
    svg.call(zoomBehavior);

    // Node drag
    nodeSel.call((drag<SVGGElement, SimNode, SimNode>() as any)
      .on("start", (ev: any, d: SimNode) => {
        ev.sourceEvent.stopPropagation();
        if (!ev.active) simulation.alphaTarget(0.15).restart();
        d.fx = d.x; d.fy = d.y;
      })
      .on("drag", (ev: any, d: SimNode) => {
        d.fx = ev.x; d.fy = ev.y;
      })
      .on("end", (ev: any, d: SimNode) => {
        if (!ev.active) simulation.alphaTarget(0);
        d.fx = null as any; d.fy = null as any;
      })
    );

    // Click to select fact nodes
    nodeSel.on("click", (ev: any, d: SimNode) => {
      ev.stopPropagation();
      if (d.kind === "fact") onSelectRef.current(d.factId ?? null);
      else onSelectRef.current(null);
    });
    svg.on("click", () => onSelectRef.current(null));

    nodeElsRef.current = nodeSel.nodes() as any[];
    linkElsRef.current = linkSel.nodes() as any[];

    // Highlight search + selection
    const applyHighlight = () => {
      const q = (search || "").toLowerCase();
      nodeSel.classed("fn-dim", (n: SimNode) =>
        q !== "" && !(n.kind === "entity" || n.kind === "root") &&
        !n.label.toLowerCase().includes(q) &&
        !n.text.toLowerCase().includes(q));
      nodeSel.selectAll<SVGCircleElement, SimNode>(".fn-halo")
        .attr("opacity", (n: SimNode) =>
          (selectedRef.current != null && n.factId === selectedRef.current) ||
          (q !== "" && n.kind !== "root" && (n.label.toLowerCase().includes(q) || n.text.toLowerCase().includes(q)))
            ? 1 : 0);
    };
    applyHighlight();

    const onResize = () => {
      const w = container.clientWidth || width;
      const h = container.clientHeight || height;
      svg.attr("width", w).attr("height", h).attr("viewBox", `0 0 ${w} ${h}`);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      simulation.stop();
      svg.on(".zoom", null);
      svg.remove();
      simRef.current = null;
      zoomRef.current = null;
      svgRef.current = null;
      gRef.current = null;
    };
  }, [facts, rels, showRelations]);

  // Re-apply highlight when search / selection changes (no re-layout)
  useEffect(() => {
    const g: any = gRef.current;
    if (!g) return;
    const nodeSel = g.selectAll(".fn-node");
    if (nodeSel.empty()) return;
    const q = (search || "").toLowerCase();
    nodeSel.classed("fn-dim", (n: SimNode) =>
      q !== "" && n.kind !== "entity" && n.kind !== "root" &&
      !n.label.toLowerCase().includes(q) && !n.text.toLowerCase().includes(q));
    g.selectAll(".fn-halo")
      .attr("opacity", (n: SimNode) =>
        (selectedRef.current != null && n.factId === selectedRef.current) ||
        (q !== "" && n.kind !== "root" && (n.label.toLowerCase().includes(q) || n.text.toLowerCase().includes(q)))
          ? 1 : 0);
  }, [search, selectedId]);

  return (
    <div ref={containerRef} className="w-full h-full" />
  );
}

const ZOOM_MIN = 0.08;
const ZOOM_MAX = 4;
