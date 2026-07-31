"use client";

import DashboardPageLayout from "@/components/dashboard/layout";
import DashboardCard from "@/components/dashboard/card";
import AtomIcon from "@/components/icons/atom";
import { Router } from "lucide-react";

export default function NineRouterPage() {
  return (
    <DashboardPageLayout
      header={{
        title: "BitRouter",
        description: "AI Gateway & LLM Router · :4356",
        icon: AtomIcon,
      }}
    >
      <DashboardCard
        title="BitRouter Gateway"
        description="LLM request routing & provider management (9Router retired)"
        url="http://localhost:4356"
        port={4356}
        icon={Router}
        external
      />
    </DashboardPageLayout>
  );
}
