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
        description: "Provider & API key management · :20128",
        icon: AtomIcon,
      }}
    >
      <ServiceCard
        title="9Router — AI Infrastructure Management"
        description="Provider connections, API keys, proxy pools & usage tracking"
        url="http://localhost:20128/dashboard"
        port={20128}
        icon={KeyRound}
      />
    </DashboardPageLayout>
  );
}
