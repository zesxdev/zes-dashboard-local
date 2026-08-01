"use client";

import DashboardPageLayout from "@/components/dashboard/layout";
import ServiceCard from "@/components/dashboard/service-card";
import AtomIcon from "@/components/icons/atom";
import { KeyRound } from "lucide-react";

export default function NineRouterPage() {
  return (
    <DashboardPageLayout
      header={{
        title: "9Router",
        description: "Provider & API key management · control plane · :20128",
        icon: AtomIcon,
      }}
    >
      <ServiceCard
        title="9Router — Provider Control Plane"
        description="Provider connections, API keys & proxy pools (usage tracking moved to BitRouter)"
        url="http://localhost:20128/dashboard"
        port={20128}
        icon={KeyRound}
      />
    </DashboardPageLayout>
  );
}
