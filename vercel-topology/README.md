# ZES 3D Topology — Vercel static deploy

This folder is the deploy source for **https://zes-dash.vercel.app** — it serves **only** the 3D topology (no dashboard app).

## What's inside
- `index.html` — generated copy of `../public/topology-3d/index.html`, adapted for public hosting:
  - libs loaded from `libs/` (relative), not `/topology-3d/libs/`
  - localhost-only drawer links removed (GitHub source link added)
  - live health polling and click-to-open-service only active on localhost
- `libs/` — vendored `three.min.js` + `OrbitControls.js` (copied at deploy time)
- `vercel.json` — disables the project's Next.js build so this deploys as pure static
- `deploy.sh` — one-shot: copies libs, regenerates `index.html`, deploys, re-aliases `zes-dash.vercel.app`

## Deploy
```bash
bash vercel-topology/deploy.sh
```

Requires an authenticated `vercel` CLI and a project link (`.vercel/project.json` → `zes-dashboard-frost`). If missing, run `vercel link` once in this folder.

## Note
Deployment URLs are SSO-protected until aliased; the production alias `zes-dash.vercel.app` is public.
