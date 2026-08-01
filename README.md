# ZES Dashboard — Frost Edition

**URL:** https://zes-dashboard.vercel.app (Production)  
**Local:** http://127.0.0.1:5051 (runsv: `zes-dashboard`)  
**Stack:** Next.js 15.5.18 · three 0.185.1 · Tailwind CSS  

ZES Dashboard is a glassmorphic monitoring dashboard for the ZES Orchestration System. Uses the **Frost Edition** 4-color design system (blue=default, green=running, orange=warning, red=error).

---

## Quick Start

### Option 1: Vercel (Production)
```bash
# Already deployed at:
open https://zes-dashboard.vercel.app
```

### Option 2: Local (Termux)
```bash
# One-command install:
curl -fsSL https://raw.githubusercontent.com/ZESCODE/Zes-Orchestration-System/main/scripts/setup-dashboard.sh | bash

# Or manual:
git clone https://github.com/ZESCODE/Zes-Dashboard.git ~/Zes-Dashboard
cd ~/Zes-Dashboard
npm install -g pnpm
pnpm install
pnpm build
sv start zes-dashboard
# → http://127.0.0.1:5051 (current frost build lives at ~/Documents/Codex/2026-07-27/zes-dashboard-frost)
```

### Option 3: Via ZES System Installer
```bash
curl -fsSL https://raw.githubusercontent.com/ZESCODE/Zes-Orchestration-System/main/install.sh | bash
# Then: bash ~/Zes-System/scripts/setup-dashboard.sh
```

---

## Features

- **Frost Edition** — 4-color glassmorphic cards (blue/green/orange/red)
- **49 pages** — System, Laboratory, Design Hub, Network, Memory Graph, etc.
- **Mindwalk** — 3D city replay of Codex + Claude session traces (`/mindwalk`, APIs under `/api/mindwalk/*`)
- **OpenHuman-style Memory Graph** — d3-force visualization of the shared memory hub (root/entity/fact nodes, frost palette, pan/zoom, search)
- **Org Chart** — Company hierarchy visualization
- **Infrastructure** — Wiring diagrams and topology maps
- **CDP Diagnostics** — Browser debugging via Chrome DevTools Protocol
- **Accessibility** — ARIA labels, landmarks, alt text, color contrast

## Architecture

```
┌─────────────────────────────┐
│   Vercel (production)       │
│   zes-dashboard.vercel.app  │
│         ↕ git push           │
│   ZESCODE/Zes-Dashboard     │
│         ↕ git pull           │
│   Local Termux :5051         │
│   (sv: zes-dashboard)        │
└─────────────────────────────┘
```

## Related

- **ZES Orchestration System:** https://github.com/ZESCODE/Zes-Orchestration-System
- **Frost Design System:** `docs/agents/codex-soul.md` in system repo
- **Power Agent MCP:** 38 tools across 6 skills in `~/Zes-System/power-agent/`
