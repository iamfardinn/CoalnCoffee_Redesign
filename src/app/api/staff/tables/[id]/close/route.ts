import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/staffAuth";
import { closeTableBill } from "@/lib/tableFlow";

/** Waiter or manager closes the bill once it's paid: the table is free again with a new OTP. */
export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffApi(["WAITER", "MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const table = await prisma.table.findUnique({ where: { id }, select: { restaurantId: true } });
    if (!table || table.restaurantId !== auth.staff.restaurantId) {
      return NextResponse.json({ error: "Table not found." }, { status: 404 });
    }

    const result = await closeTableBill(id);
    if (!result.ok) {
      return NextResponse.json(
        {
          error: `This table still has ${result.openOrders} order(s) that aren't served yet. Serve or cancel them first.`,
          code: "OPEN_ORDERS",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ closed: true, paidOrders: result.paidOrders });
  } catch (error) {
    console.error("POST /api/staff/tables/[id]/close error:", error);
    return NextResponse.json({ error: "Couldn't close the bill." }, { status: 500 });
  }
}
