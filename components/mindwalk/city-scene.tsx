"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { CityDir, CityFile, CityMap } from "@/lib/mindwalk/types";
import type { FileState } from "@/lib/mindwalk/playback";

interface CitySceneProps {
  city: CityMap;
  state: Map<number, FileState>;
  locHeights?: boolean;
  selectedPath?: string;
  onSelect?: (path?: string) => void;
  recentPaths?: string[];
}

// Frost palette (blue main / green active / orange warn / red error)
const COLORS: Record<string, THREE.Color> = {
  unvisited: new THREE.Color("#42506e"),
  ghost: new THREE.Color("#2b364f"),
  hit: new THREE.Color("#60a5fa"),
  read: new THREE.Color("#7dd3fc"),
  edit: new THREE.Color("#34d399"),
  selected: new THREE.Color("#f1f5f9"),
};
const TILE_H = 0.14;
const GHOST_H = 0.3;
const LOC_MIN_H = 0.3;
const LOC_MAX_H = 15;
const LOC_GAMMA = 2.2;

function attentionHeight(touch: string, visits: number): number {
  const base = touch === "edit" ? 7.2 : touch === "read" ? 4.2 : 1.6;
  return base * (1 + 0.35 * Math.log2(Math.max(visits, 1)));
}

function locHeight(lines: number, maxLog: number): number {
  if (maxLog <= 0) return LOC_MIN_H;
  const t = Math.min(1, Math.log2(Math.max(lines, 1)) / maxLog);
  return LOC_MIN_H + Math.pow(t, LOC_GAMMA) * (LOC_MAX_H - LOC_MIN_H);
}

function locColor(t: number): THREE.Color {
  const ramp = [
    { at: 0, color: new THREE.Color("#42506e") },
    { at: 0.4, color: new THREE.Color("#3b82f6") },
    { at: 0.75, color: new THREE.Color("#fb923c") },
    { at: 1, color: new THREE.Color("#f87171") },
  ];
  for (let i = 1; i < ramp.length; i++) {
    if (t <= ramp[i].at) {
      const span = ramp[i].at - ramp[i - 1].at;
      const k = span > 0 ? (t - ramp[i - 1].at) / span : 0;
      return ramp[i - 1].color.clone().lerp(ramp[i].color, k);
    }
  }
  return ramp[ramp.length - 1].color.clone();
}

function makeLabelTexture(text: string): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 512, 96);
  ctx.font = "600 52px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(2,6,23,0.9)";
  ctx.shadowBlur = 12;
  ctx.fillStyle = "rgba(148,163,184,0.9)";
  const label = text.length > 28 ? text.slice(0, 26) + "…" : text;
  ctx.fillText(label, 256, 48);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function makeGlowTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, "rgba(52,211,153,1)");
  g.addColorStop(0.35, "rgba(52,211,153,0.55)");
  g.addColorStop(1, "rgba(52,211,153,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function CityScene({ city, state, locHeights, selectedPath, onSelect, recentPaths }: CitySceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const highlightRef = useRef<THREE.Mesh | null>(null);
  const glowRef = useRef<THREE.Sprite | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const labelGroupRef = useRef<THREE.Group | null>(null);
  const filesRef = useRef<CityFile[]>([]);
  const selectedRef = useRef<string | undefined>(undefined);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const glowPhaseRef = useRef(0);

  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.65,
        metalness: 0.15,
        vertexColors: false,
      }),
    []
  );

  const bounds = useMemo(() => {
    if (!city || city.files.length === 0) return { cx: 0, cz: 0, size: 120 };
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const f of city.files) {
      minX = Math.min(minX, f.rect.x);
      maxX = Math.max(maxX, f.rect.x + f.rect.w);
      minZ = Math.min(minZ, f.rect.z);
      maxZ = Math.max(maxZ, f.rect.z + f.rect.d);
    }
    return {
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      size: Math.max(maxX - minX, maxZ - minZ, 40),
    };
  }, [city]);

  // ── mount renderer / controls / static scenery ──────────────────────
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    filesRef.current = city.files;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#020617");
    scene.fog = new THREE.Fog("#020617", 260, 520);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, host.clientWidth / Math.max(host.clientHeight, 1), 0.1, 2000);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, Math.max(host.clientHeight, 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 8;
    controls.maxDistance = 500;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight("#94a3b8", 0.9));
    const dir = new THREE.DirectionalLight("#e2e8f0", 1.6);
    dir.position.set(80, 160, 60);
    scene.add(dir);
    const fill = new THREE.DirectionalLight("#3b82f6", 0.5);
    fill.position.set(-80, 60, -80);
    scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshStandardMaterial({ color: "#0b1120", roughness: 0.9, metalness: 0, transparent: true, opacity: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    scene.add(floor);

    const grid = new THREE.GridHelper(600, 60, new THREE.Color("#1e3a5f"), new THREE.Color("#14213d"));
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    grid.position.y = 0;
    scene.add(grid);

    const glowTex = makeGlowTexture();
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(10);
    glow.visible = false;
    scene.add(glow);
    glowRef.current = glow;

    const labels = new THREE.Group();
    scene.add(labels);
    labelGroupRef.current = labels;

    const instMesh = new THREE.InstancedMesh(geometry, material, Math.max(city.files.length, 1));
    instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instMesh.frustumCulled = false;
    scene.add(instMesh);
    meshRef.current = instMesh;

    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: "#f8fafc", wireframe: true, transparent: true, opacity: 0.9 })
    );
    hl.visible = false;
    scene.add(hl);
    highlightRef.current = hl;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };
    const onPointerUp = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      if (Math.hypot(x - pointer.x, y - pointer.y) > 0.06) return; // drag, not tap
      raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
      const hits = raycaster.intersectObject(instMesh);
      const file = hits.length ? filesRef.current[hits[0].instanceId!] : undefined;
      onSelectRef.current?.(file?.path);
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      const w = host.clientWidth;
      const h = Math.max(host.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // initial camera fit
    const dist = bounds.size * 1.9;
    camera.position.set(bounds.cx + dist * 0.55, dist * 0.85, bounds.cz + dist * 0.75);
    controls.target.set(bounds.cx, 0, bounds.cz);
    controls.update();

    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.1);
      controls.update();
      // walker glow: jump toward the last recent path position
      const glow = glowRef.current;
      if (glow) {
        glowPhaseRef.current += dt * 2.4;
        const pulse = 1 + 0.22 * Math.sin(glowPhaseRef.current);
        if (glow.userData.targetPos) {
          glow.position.lerp(glow.userData.targetPos, Math.min(1, dt * 5));
          glow.scale.setScalar(10 * pulse);
        }
      }
      // label visibility by distance
      const labelGroup = labelGroupRef.current;
      if (labelGroup) {
        const distToCenter = camera.position.distanceTo(controls.target);
        const show = distToCenter < bounds.size * 1.15;
        if (labelGroup.visible !== show) labelGroup.visible = show;
      }
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      instMesh.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── rebuild instance transforms when city or touch state changes ────
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const files = city.files;
    const dummy = new THREE.Object3D();
    let maxLog = 0;
    if (locHeights) {
      for (const f of files) maxLog = Math.max(maxLog, Math.log2(Math.max(f.lines, 1)));
    }
    const selectedId = selectedPath ? files.find((f) => f.path === selectedPath)?.id : undefined;
    const recentSet = new Set(recentPaths ?? []);
    let lastTouchedPos: THREE.Vector3 | null = null;

    files.forEach((f, i) => {
      const cx = f.rect.x + f.rect.w / 2;
      const cz = f.rect.z + f.rect.d / 2;
      let height: number;
      let baseColor: THREE.Color;

      if (locHeights) {
        height = locHeight(f.lines, maxLog);
        baseColor = locColor(Math.min(1, Math.log2(Math.max(f.lines, 1)) / Math.max(maxLog, 1)));
      } else {
        const s = state.get(f.id);
        if (f.ghost) {
          height = GHOST_H;
          baseColor = COLORS.ghost;
        } else if (s) {
          height = attentionHeight(s.touch, s.visits);
          baseColor = COLORS[s.touch];
          if (recentSet.has(f.path)) {
            lastTouchedPos = new THREE.Vector3(cx, height, cz);
          }
        } else {
          height = TILE_H;
          baseColor = COLORS.unvisited;
        }
      }

      if (i === selectedId) {
        baseColor = COLORS.selected;
      }

      dummy.position.set(cx, height / 2, cz);
      dummy.scale.set(Math.max(f.rect.w, 0.12), Math.max(height, 0.05), Math.max(f.rect.d, 0.12));
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, baseColor);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    // highlight box
    const hl = highlightRef.current;
    if (hl && selectedId !== undefined) {
      const f = files[selectedId];
      const s = state.get(f.id);
      const h = locHeights ? locHeight(f.lines, maxLog) : s ? attentionHeight(s.touch, s.visits) : f.ghost ? GHOST_H : TILE_H;
      hl.position.set(f.rect.x + f.rect.w / 2, h / 2, f.rect.z + f.rect.d / 2);
      hl.scale.set(f.rect.w + 0.3, h + 0.3, f.rect.d + 0.3);
      hl.visible = true;
    } else if (hl) {
      hl.visible = false;
    }

    // walker glow
    if (glowRef.current) {
      if (lastTouchedPos) {
        glowRef.current.userData.targetPos = lastTouchedPos;
        glowRef.current.visible = true;
      } else {
        glowRef.current.visible = false;
      }
    }

    // dir labels
    const labels = labelGroupRef.current;
    if (labels) {
      while (labels.children.length) {
        const c = labels.children[0] as THREE.Sprite;
        labels.remove(c);
        c.material.map?.dispose();
        c.material.dispose();
      }
      const topDirs = city.dirs
        .filter((d) => d.depth === 1 && d.fileCount >= 2)
        .sort((a, b) => b.fileCount - a.fileCount)
        .slice(0, 14);
      for (const d of topDirs) {
        const tex = makeLabelTexture(d.path);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
        const h = dirHeight(d, state, locHeights);
        sprite.position.set(d.rect.x + d.rect.w / 2, Math.max(h + 1.1, 1.6), d.rect.z + d.rect.d / 2);
        const scale = Math.min(Math.max(d.rect.w, d.rect.d) * 0.055, 6);
        sprite.scale.set(scale * 4.5, scale, 1);
        labels.add(sprite);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, state, selectedPath, recentPaths, locHeights]);

  if (webglFailed) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-6">
        <div className="rounded-2xl glass-frost-orange border border-white/10 p-4 max-w-sm text-center">
          <div className="text-sm font-semibold text-slate-100">3D view unavailable</div>
          <div className="text-xs text-slate-400 mt-1">
            WebGL could not be initialized in this browser. The session data, stats, and playback data still load — only the 3D map is affected.
          </div>
        </div>
      </div>
    );
  }
  return <div ref={hostRef} className="absolute inset-0 touch-none" />;
}

function dirHeight(d: CityDir, state: Map<number, FileState>, locHeights?: boolean): number {
  if (locHeights) return 0.5;
  let max = TILE_H;
  for (const s of state.values()) {
    const h = attentionHeight(s.touch, s.visits);
    if (h > max) max = h;
  }
  void d;
  return max;
}
