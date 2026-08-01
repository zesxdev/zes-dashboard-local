import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "3D Topology — ZES",
};

export default function Topology3DPage() {
  return (
    <div className="fixed inset-0 z-40 bg-[#020617]" style={{ top: "var(--header-mobile, 0px)", height: "calc(100vh - var(--header-mobile, 0px) - var(--bottom-nav-h, 0px))" }}>
      <iframe
        src="/topology-3d/index.html"
        title="ZES 3D Topology"
        className="w-full h-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        sandbox="allow-scripts allow-same-origin"
      />
    </div>
  );
}
