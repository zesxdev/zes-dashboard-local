// ZES Mindwalk — ported model contracts from cosmtrek/mindwalk (MIT).

export type Harness = "codex" | "claude";
export type Touch = "hit" | "read" | "edit";

export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface CityFile {
  id: number;
  path: string;
  dir: string;
  lines: number;
  bytes: number;
  lang?: string;
  rect: Rect;
  ghost?: boolean;
}

export interface CityDir {
  path: string;
  depth: number;
  rect: Rect;
  fileCount: number;
  lines: number;
}

export interface CityMap {
  version: number;
  repo: {
    root: string;
    commit: string;
    dirty: boolean;
    generatedAt: string;
  };
  files: CityFile[];
  dirs: CityDir[];
  layout: { algorithm: string; weight: string };
}

export interface Target {
  path: string;
  fileId?: number;
  touch: Touch;
  lines?: [number, number][];
  weak?: boolean;
}

export interface OutsideTouch {
  scope: string;
  path: string;
}

export interface Event {
  seq: number;
  ts?: string;
  tool: string;
  action: string;
  targets: Target[];
  outside?: OutsideTouch[];
  resultBytes: number;
  isError: boolean;
  summary: string;
}

export interface Mark {
  seq: number;
  type: string; // user-message | compaction | subagent
  note?: string;
}

export interface ActionCounts {
  search: number;
  read: number;
  edit: number;
  exec: number;
  verify: number;
  other: number;
}

export interface Stats {
  filesInRepo: number;
  fovea: number;
  parafovea: number;
  edited: number;
  eventsBeforeFirstEdit: number;
  regressionRate: number;
  errorRate: number;
  actions: ActionCounts;
  errors: ActionCounts;
  maxEditsPerFile: number;
  churnFiles: number;
  userTurns: number;
  compactions: number;
  subagents: number;
  resultBytes: number;
  editsAfterLastVerify: number;
}

export interface Trace {
  version: number;
  session: {
    id: string;
    harness: Harness;
    model?: string;
    title?: string;
    cwd?: string;
    commit?: string;
    startedAt?: string;
    endedAt?: string;
    eventCount: number;
    path?: string;
  };
  events: Event[];
  marks: Mark[];
  stats: Stats;
}

export interface SessionMeta {
  key: string;
  id: string;
  harness: Harness;
  path: string;
  title: string;
  cwd: string;
  model: string;
  startedAt: string;
  endedAt: string;
  eventCount: number;
  userTurns: number;
  auxiliary: boolean;
  gitBranch: string;
}
