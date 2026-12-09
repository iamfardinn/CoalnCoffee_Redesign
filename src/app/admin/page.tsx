import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import { requireStaffPage } from "@/lib/staffAuth";
import { PanelLoading, StaffShell } from "@/components/manage/StaffUI";

export const metadata: Metadata = { title: "Admin" };

async function AdminGate() {
  const staff = await requireStaffPage("admin");
  return (
    <StaffShell staff={staff} panel="admin">
      <AdminDashboardClient />
    </StaffShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PanelLoading label="Loading the admin panel" />}>
      <AdminGate />
    </Suspense>
  );
}
