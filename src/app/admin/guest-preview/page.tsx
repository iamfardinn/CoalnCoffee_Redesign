import type { Metadata } from "next";
import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { requireStaffPage } from "@/lib/staffAuth";
import { CustomerPovStudio } from "@/components/customer/CustomerPovStudio";

async function CustomerPovContent() {
  const staff = await requireStaffPage("admin");
  const tables = await prisma.table.findMany({
    where: { restaurantId: staff.restaurantId, isActive: true },
    orderBy: { tableNumber: "asc" },
  });

  return (
    <CustomerPovStudio
      tables={tables.map((t) => ({
        id: t.id,
        tableNumber: t.tableNumber,
        qrSlug: t.qrSlug,
        zone: t.zone,
      }))}
    />
  );
}

export const metadata: Metadata = { title: "Guest Preview" };

export default function CustomerPovPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-400">
          Loading Customer Panel...
        </div>
      }
    >
      <CustomerPovContent />
    </Suspense>
  );
}
