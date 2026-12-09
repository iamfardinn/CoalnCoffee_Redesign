import { Suspense } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentStaff, setupPolicy } from "@/lib/staffAuth";
import { STAFF_PANELS, panelAllows, roleLabel, type StaffPanelKey } from "@/lib/staffPanels";
import { StaffLoginClient } from "@/components/manage/StaffLoginClient";

async function LoginContent({ panel }: { panel: StaffPanelKey }) {
  const staff = await getCurrentStaff();
  // Already signed in with a role this panel takes: straight in
  if (staff && panelAllows(panel, staff.role)) redirect(STAFF_PANELS[panel].path);

  const [staffCount, restaurant] = await Promise.all([
    prisma.staffUser.count(),
    prisma.restaurant.findFirst({ select: { name: true }, orderBy: { id: "asc" } }),
  ]);

  // First-run setup only happens on the admin panel, and only where the server allows it
  const policy = setupPolicy();
  const mode = staffCount > 0 ? "login" : panel === "admin" && policy !== "disabled" ? "setup" : "closed";

  return (
    <StaffLoginClient
      panel={panel}
      mode={mode}
      setupNeedsToken={policy === "token"}
      restaurantName={restaurant?.name || "Coal & Coffee"}
      signedInAs={staff ? { name: staff.name, roleLabel: roleLabel(staff.role) } : null}
    />
  );
}

/** The sign-in page of one staff panel (/waiter/login, /kitchen/login, /admin/login). */
export function PanelLoginPage({ panel }: { panel: StaffPanelKey }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-400">
          Loading sign-in...
        </div>
      }
    >
      <LoginContent panel={panel} />
    </Suspense>
  );
}
