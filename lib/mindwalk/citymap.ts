// ZES Mindwalk — deterministic repository citymap (squarified treemap).
// Ported from cosmtrek/mindwalk internal/citymap (MIT).

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import type { CityDir, CityFile, CityMap, Rect, Trace } from "./types";

const execFileP = promisify(execFile);

const BINARY_EXTS = new Set([
  ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".zip",
  ".gz", ".tgz", ".mp4", ".mov", ".mp3", ".woff", ".woff2", ".ttf",
  ".otf", ".pyc", ".sqlite", ".db",
]);

const SKIP_DIRS = new Set([".git", "node_modules", ".venv", "dist", "build", ".next"]);

async function gitOutput(root: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileP("git", ["-C", root, ...args], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      timeout: 20000,
    });
    return stdout;
  } catch {
    return null;
  }
}

async function listFiles(root: string): Promise<string[]> {
  const out = await gitOutput(root, ["ls-files", "-co", "--exclude-standard", "-z"]);
  if (out && out.length > 0) {
    return out.split("\0").filter(Boolean).map((p) => p.split(path.sep).join("/"));
  }
  const files: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name));
      } else {
        files.push(path.relative(root, path.join(dir, e.name)).split(path.sep).join("/"));
      }
    }
  };
  walk(root);
  files.sort();
  return files;
}

function isBinaryLike(abs: string, rel: string): boolean {
  const ext = path.extname(rel).toLowerCase();
  if (BINARY_EXTS.has(ext)) return true;
  try {
    const buf = fs.readFileSync(abs);
    return buf.subarray(0, 8192).includes(0);
  } catch {
    return false;
  }
}

function countLines(abs: string): number {
  try {
    const data = fs.readFileSync(abs);
    let lines = 0;
    let i = 0;
    while (i < data.length) {
      if (data[i] === 10) lines++;
      i++;
    }
    if (data.length > 0 && data[data.length - 1] !== 10) lines++;
    return lines;
  } catch {
    return 0;
  }
}

function langForPath(p: string): string {
  const ext = path.extname(p).slice(1).toLowerCase();
  switch (ext) {
    case "go": return "go";
    case "ts": case "tsx": return "typescript";
    case "js": case "jsx": return "javascript";
    case "md": case "mdx": return "markdown";
    case "py": return "python";
    case "json": return "json";
    case "yaml": case "yml": return "yaml";
    case "css": return "css";
    case "html": return "html";
    case "": return "text";
    default: return ext;
  }
}

async function repoState(root: string): Promise<{ commit: string; dirty: boolean }> {
  const commit = (await gitOutput(root, ["rev-parse", "--short", "HEAD"]))?.trim() ?? "";
  const status = await gitOutput(root, ["status", "--porcelain"]);
  return { commit, dirty: status !== null && status.trim().length > 0 };
}

interface Node {
  name: string;
  path: string;
  children: Map<string, Node>;
  files: number[];
  weight: number;
  rect: Rect;
  fileCount: number;
  lines: number;
}

function splitPath(p: string): string[] {
  const parts = p.split("/").filter((s) => s !== "" && s !== ".");
  return parts.length ? parts : [p];
}

function buildTree(files: CityFile[]): Node {
  const root: Node = { name: "", path: "", children: new Map(), files: [], weight: 0, rect: { x: 0, z: 0, w: 120, d: 120 }, fileCount: 0, lines: 0 };
  for (let i = 0; i < files.length; i++) {
    const parts = splitPath(files[i].path);
    let cur = root;
    for (const part of parts.slice(0, -1)) {
      let next = cur.children.get(part);
      if (!next) {
        next = {
          name: part,
          path: cur.path ? `${cur.path}/${part}` : part,
          children: new Map(),
          files: [],
          weight: 0,
          rect: { x: 0, z: 0, w: 0, d: 0 },
          fileCount: 0,
          lines: 0,
        };
        cur.children.set(part, next);
      }
      cur = next;
    }
    cur.files.push(i);
  }
  computeWeight(root, files);
  return root;
}

function computeWeight(n: Node, files: CityFile[]): number {
  n.weight = 0;
  for (const idx of n.files) {
    n.weight += fileWeight(files[idx]);
    n.fileCount++;
    n.lines += files[idx].lines;
  }
  for (const child of sortedChildren(n)) {
    n.weight += computeWeight(child, files);
    n.fileCount += child.fileCount;
    n.lines += child.lines;
  }
  if (n.weight <= 0) n.weight = 1;
  return n.weight;
}

function sortedChildren(n: Node): Node[] {
  return [...n.children.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function fileWeight(file: CityFile): number {
  let units = file.lines;
  const byteUnits = file.bytes / 4096;
  if (byteUnits > units) units = byteUnits;
  if (units < 16) units = 16;
  return Math.sqrt(units);
}

interface LayoutItem {
  name: string;
  kind: "dir" | "file";
  idx: number;
  node?: Node;
  weight: number;
  area: number;
}

interface PlacedItem {
  item: LayoutItem;
  rect: Rect;
}

function worstAspect(row: LayoutItem[], side: number): number {
  if (row.length === 0 || side <= 0) return Infinity;
  let sum = 0;
  let minArea = Infinity;
  let maxArea = 0;
  for (const item of row) {
    sum += item.area;
    minArea = Math.min(minArea, item.area);
    maxArea = Math.max(maxArea, item.area);
  }
  if (sum <= 0 || minArea <= 0) return Infinity;
  const side2 = side * side;
  const sum2 = sum * sum;
  return Math.max((side2 * maxArea) / sum2, sum2 / (side2 * minArea));
}

function layoutRow(rect: Rect, row: LayoutItem[]): { placed: PlacedItem[]; rect: Rect } {
  let sum = 0;
  for (const item of row) sum += item.area;
  if (sum <= 0) return { placed: [], rect };
  const placed: PlacedItem[] = [];
  if (rect.w >= rect.d) {
    const rowD = sum / rect.w;
    let x = rect.x;
    for (let i = 0; i < row.length; i++) {
      let w = row[i].area / rowD;
      if (i === row.length - 1) w = rect.x + rect.w - x;
      placed.push({ item: row[i], rect: { x, z: rect.z, w, d: rowD } });
      x += w;
    }
    rect.z += rowD;
    rect.d -= rowD;
  } else {
    const rowW = sum / rect.d;
    let z = rect.z;
    for (let i = 0; i < row.length; i++) {
      let d = row[i].area / rowW;
      if (i === row.length - 1) d = rect.z + rect.d - z;
      placed.push({ item: row[i], rect: { x: rect.x, z, w: rowW, d } });
      z += d;
    }
    rect.x += rowW;
    rect.w -= rowW;
  }
  if (rect.w < 0) rect.w = 0;
  if (rect.d < 0) rect.d = 0;
  return { placed, rect };
}

function squarify(rect: Rect, items: LayoutItem[]): PlacedItem[] {
  let remaining = { ...rect };
  const placed: PlacedItem[] = [];
  let row: LayoutItem[] = [];
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    if (item.area <= 0) continue;
    const side = Math.min(remaining.w, remaining.d);
    if (row.length < 2 || idx === items.length - 1 || worstAspect([...row, item], side) <= worstAspect(row, side)) {
      row.push(item);
      continue;
    }
    const res = layoutRow(remaining, row);
    placed.push(...res.placed);
    remaining = res.rect;
    row = [item];
  }
  if (row.length > 0) {
    const res = layoutRow(remaining, row);
    placed.push(...res.placed);
  }
  return placed;
}

function inset(rect: Rect, pad: number): Rect {
  if (rect.w > pad * 2) {
    rect.x += pad;
    rect.w -= pad * 2;
  }
  if (rect.d > pad * 2) {
    rect.z += pad;
    rect.d -= pad * 2;
  }
  return rect;
}

function capAspect(rect: Rect, maxRatio: number): Rect {
  if (rect.w <= 0 || rect.d <= 0 || maxRatio <= 1) return rect;
  if (rect.w / rect.d > maxRatio) {
    const newW = rect.d * maxRatio;
    rect.x += (rect.w - newW) / 2;
    rect.w = newW;
  } else if (rect.d / rect.w > maxRatio) {
    const newD = rect.w * maxRatio;
    rect.z += (rect.d - newD) / 2;
    rect.d = newD;
  }
  return rect;
}

function layoutNode(n: Node, rect: Rect, files: CityFile[], dirs: CityDir[]) {
  n.rect = rect;
  if (n.path !== "") {
    dirs.push({
      path: n.path,
      depth: n.path.split("/").length,
      rect: { ...rect },
      fileCount: n.fileCount,
      lines: n.lines,
    });
  }
  const items: LayoutItem[] = [];
  for (const child of sortedChildren(n)) {
    items.push({ name: child.name, kind: "dir", idx: -1, node: child, weight: child.weight, area: 0 });
  }
  for (const idx of n.files) {
    items.push({ name: files[idx].path, kind: "file", idx, weight: fileWeight(files[idx]), area: 0 });
  }
  items.sort((a, b) => (a.weight === b.weight ? (a.name < b.name ? -1 : 1) : b.weight - a.weight));
  let total = 0;
  for (const item of items) total += item.weight;
  if (total <= 0) return;
  const scale = (rect.w * rect.d) / total;
  for (const item of items) item.area = item.weight * scale;
  for (const placed of squarify(rect, items)) {
    const childRect = capAspect(inset({ ...placed.rect }, 0.08), 40);
    if (placed.item.kind === "dir" && placed.item.node) {
      layoutNode(placed.item.node, childRect, files, dirs);
    } else {
      files[placed.item.idx].rect = childRect;
    }
  }
}

export async function buildCityMap(repoRoot: string, trace?: Trace | null): Promise<CityMap> {
  const root = path.resolve(repoRoot);
  const rels = await listFiles(root);
  const seen = new Set<string>();
  const cityFiles: CityFile[] = [];
  for (const rel of rels) {
    const abs = path.join(root, rel);
    let lines = 1;
    let bytes = 0;
    try {
      const st = fs.statSync(abs);
      bytes = st.size;
      if (!isBinaryLike(abs, rel)) lines = countLines(abs);
    } catch {
      continue;
    }
    seen.add(rel);
    cityFiles.push({
      id: 0,
      path: rel,
      dir: path.dirname(rel) === "." ? "" : path.dirname(rel),
      lines,
      bytes,
      lang: langForPath(rel),
      rect: { x: 0, z: 0, w: 0, d: 0 },
    });
  }

  if (trace) {
    for (const event of trace.events) {
      for (const target of event.targets) {
        if (!target.path || seen.has(target.path)) continue;
        if (target.weak) continue;
        seen.add(target.path);
        cityFiles.push({
          id: 0,
          path: target.path,
          dir: path.posix.dirname(target.path) === "." ? "" : path.posix.dirname(target.path),
          lang: langForPath(target.path),
          lines: 0,
          bytes: 0,
          rect: { x: 0, z: 0, w: 0, d: 0 },
          ghost: true,
        });
      }
    }
  }

  cityFiles.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  cityFiles.forEach((f, i) => (f.id = i));

  const rootNode = buildTree(cityFiles);
  const dirs: CityDir[] = [];
  layoutNode(rootNode, { x: 0, z: 0, w: 120, d: 120 }, cityFiles, dirs);
  const state = await repoState(root);
  return {
    version: 1,
    repo: {
      root,
      commit: state.commit,
      dirty: state.dirty,
      generatedAt: new Date().toISOString(),
    },
    files: cityFiles,
    dirs,
    layout: { algorithm: "squarified-treemap-v1", weight: "sqrt(max(lines, bytes/4096, 16))" },
  };
}
