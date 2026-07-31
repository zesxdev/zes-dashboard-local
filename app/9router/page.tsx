"use client";

import DashboardPageLayout from "@/components/dashboard/layout";
import DashboardCard from "@/components/dashboard/card";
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
      <DashboardCard
        title="9Router — AI Infrastructure Management"
        description="Provider connections, API keys, proxy pools & usage tracking"
        url="http://localhost:20128/dashboard"
        port={20128}
        icon={KeyRound}
        external
      />
    </DashboardPageLayout>
  );
}
