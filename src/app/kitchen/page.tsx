import type { Metadata } from "next";
import { Suspense } from "react";
import { KitchenDisplayClient } from "@/components/kitchen/KitchenDisplayClient";
import { requireStaffPage } from "@/lib/staffAuth";
import { PanelLoading, StaffShell } from "@/components/manage/StaffUI";

export const metadata: Metadata = { title: "Kitchen Display" };

async function KitchenGate() {
  const staff = await requireStaffPage("kitchen");
  return (
    <StaffShell staff={staff} panel="kitchen">
      <KitchenDisplayClient />
    </StaffShell>
  );
}

export default function KitchenPage() {
  return (
    <Suspense fallback={<PanelLoading label="Loading the kitchen display" />}>
      <KitchenGate />
    </Suspense>
  );
}
