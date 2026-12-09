import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/staffAuth";
import { billOrdersWhere, refreshTable } from "@/lib/tableFlow";

/**
 * The floor: every table with its OTP, whether it's booked, and the orders on
 * its current bill. For waiters and managers only (the kitchen never sees OTPs).
 */
export async function GET() {
  const auth = await requireStaffApi(["WAITER", "MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const restaurantId = auth.staff.restaurantId;
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { idleUnlockMinutes: true },
    });

    const tables = await prisma.table.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { tableNumber: "asc" },
      select: { id: true, tableNumber: true, zone: true, seats: true },
    });

    const floor = await Promise.all(
      tables.map(async (t) => {
        const state = await refreshTable(t.id);
        const [orders, browsing] = await Promise.all([
          prisma.order.findMany({
            where: billOrdersWhere(t.id),
            orderBy: { createdAt: "asc" },
            include: { items: { select: { id: true, itemName: true, quantity: true } } },
          }),
          prisma.tableSession.count({ where: { tableId: t.id, status: "ACTIVE" } }),
        ]);
        return {
          ...t,
          otp: state?.otpCode ?? null,
          booked: state?.booked ?? false,
          otpRotatesAt: state?.otpRotatesAt?.toISOString() ?? null,
          phonesSignedIn: browsing,
          total: Math.round(orders.reduce((s, o) => s + o.totalAmount, 0) * 100) / 100,
          orders: orders.map((o) => ({
            id: o.id,
            orderNumber: o.orderNumber,
            status: o.status,
            guestName: o.guestAlias,
            guestPhone: o.guestPhone,
            totalAmount: o.totalAmount,
            notes: o.notes,
            createdAt: o.createdAt.toISOString(),
            items: o.items,
          })),
        };
      })
    );

    return NextResponse.json({
      idleUnlockMinutes: restaurant?.idleUnlockMinutes ?? 10,
      tables: floor,
    });
  } catch (error) {
    console.error("GET /api/staff/floor error:", error);
    return NextResponse.json({ error: "Failed to load the floor." }, { status: 500 });
  }
}
