import { NextResponse } from "next/server";

// Ports probed for liveness — keep in sync with SERVICES in public/topology-3d/index.html
const PROBE_PORTS = [
  20128, // 9Router (control plane)
  4356,  // BitRouter (data plane)
  5051,  // ZES Dashboard
  5900,  // Codex UI
  5905,  // Claude Proxy
  9119,  // Hermes Dashboard
  8000,  // VS Code Server
  8001,  // VS Code Mobile
  7173,  // Web Terminal (ttyd)
  9222,  // Chrome CDP
  9050,  // Tor
  8822,  // Amux
  5002,  // ZES API
  8299,  // ZES Widget
];

async function probe(port: number): Promise<boolean> {
  if (!port || port <= 0) return true;
  try {
    const { connect } = await import("net");
    return await new Promise((resolve) => {
      const sock = connect(port, "127.0.0.1");
      let done = false;
      const finish = (ok: boolean) => {
        if (!done) { done = true; sock.destroy(); resolve(ok); }
      };
      sock.setTimeout(400);
      sock.once("connect", () => finish(true));
      sock.once("error", () => finish(false));
      sock.once("timeout", () => finish(false));
    });
  } catch {
    return false;
  }
}

export async function GET() {
  const results = await Promise.all(PROBE_PORTS.map(probe));
  const alive: Record<number, boolean> = {};
  PROBE_PORTS.forEach((p, i) => { alive[p] = results[i]; });
  return NextResponse.json({
    alive,
    checkedAt: new Date().toISOString(),
  }, {
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
