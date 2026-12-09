import type { Metadata } from "next";
import { Suspense } from "react";
import { requireStaffPage } from "@/lib/staffAuth";
import { FloorBoard } from "@/components/manage/FloorBoard";
import { PanelLoading, StaffShell } from "@/components/manage/StaffUI";

export const metadata: Metadata = { title: "Floor" };

async function WaiterGate() {
  const staff = await requireStaffPage("waiter");
  return (
    <StaffShell staff={staff} panel="waiter">
      <FloorBoard />
    </StaffShell>
  );
}

export default function WaiterPage() {
  return (
    <Suspense fallback={<PanelLoading label="Loading the floor" />}>
      <WaiterGate />
    </Suspense>
  );
}
