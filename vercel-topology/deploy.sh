#!/usr/bin/env bash
# Deploy ONLY the 3D topology as a static site to zes-dash.vercel.app
# Usage: bash vercel-topology/deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

SRC="../public/topology-3d/index.html"

# 1. Copy vendored three.js libs from the dashboard source
mkdir -p libs
cp ../public/topology-3d/libs/three.min.js libs/
cp ../public/topology-3d/libs/OrbitControls.js libs/

# 2. Generate the public copy of index.html (local-only features stripped)
python3 - << PY
src = open('$SRC').read()

src = src.replace("'/topology-3d/libs/three.min.js'", "'libs/three.min.js'")
src = src.replace("'/topology-3d/libs/OrbitControls.js'", "'libs/OrbitControls.js'")

old_drawer = '''  <div class="drawer-group">
    <div class="drawer-group-title">Navigation</div>
    <a href="http://localhost:5051" class="drawer-link">📊 Dashboard</a>
    <a href="http://localhost:9119" class="drawer-link">🤖 Hermes</a>
    <a href="http://localhost:5900" class="drawer-link">⚡ Codex</a>
    <a href="/" class="drawer-link active">🌍 3D Topology</a>
  </div>
  <div class="drawer-group">
    <div class="drawer-group-title">System</div>
    <a href="http://localhost:7173" class="drawer-link">🖥️ Terminal</a>
  </div>'''
new_drawer = '''  <div class="drawer-group">
    <div class="drawer-group-title">Navigation</div>
    <a href="/" class="drawer-link active">🌍 3D Topology</a>
  </div>
  <div class="drawer-group">
    <div class="drawer-group-title">Source</div>
    <a href="https://github.com/ZESCODE/Zes-Dashboard" class="drawer-link">📦 GitHub Repo</a>
  </div>'''
assert old_drawer in src, "drawer block not found"
src = src.replace(old_drawer, new_drawer)

old_health = '''async function fetchServiceData() {
  try {
    const res = await fetch("/api/topology-health");'''
new_health = '''function isLocalHost() {
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '10.0.2.2' || h.endsWith('.local');
}

async function fetchServiceData() {
  if (!isLocalHost()) return;
  try {
    const res = await fetch("/api/topology-health");'''
assert old_health in src, "health block not found"
src = src.replace(old_health, new_health)

old_click = '''function onClick() {
  if (hoveredService) {
    controls.autoRotate = false;
    // Pulse reset after 10s
    setTimeout(() => { controls.autoRotate = true; }, 10000);
    if (hoveredService.port && hoveredNode && !hoveredNode.userData.dead) {
      window.open('http://localhost:' + hoveredService.port + '/', '_blank');
    }
  }
}'''
new_click = '''function onClick() {
  if (hoveredService) {
    controls.autoRotate = false;
    // Pulse reset after 10s
    setTimeout(() => { controls.autoRotate = true; }, 10000);
    if (isLocalHost() && hoveredService.port && hoveredNode && !hoveredNode.userData.dead) {
      window.open('http://localhost:' + hoveredService.port + '/', '_blank');
    }
  }
}'''
assert old_click in src, "click block not found"
src = src.replace(old_click, new_click)

src = src.replace(
  '<div class="info-panel" id="infoBar">Drag to orbit · Scroll to zoom · Click to open service · Hover for details</div>',
  '<div class="info-panel" id="infoBar">Drag to orbit · Scroll to zoom · Hover for details</div>'
)

open('index.html', 'w').write(src)
print("generated index.html")
PY

# 3. Deploy as static (vercel.json disables the Next.js build) and re-alias
DEPLOY_URL=$(vercel deploy --prod --yes 2>&1 | grep -oE 'https://zes-dashboard-frost-[a-z0-9]+-zesxdev\.vercel\.app' | head -1)
if [ -n "$DEPLOY_URL" ]; then
  vercel alias set "$DEPLOY_URL" zes-dash.vercel.app
else
  echo "Warning: could not resolve deployment URL — alias not updated" >&2
fi
echo "Done. See https://zes-dash.vercel.app"
