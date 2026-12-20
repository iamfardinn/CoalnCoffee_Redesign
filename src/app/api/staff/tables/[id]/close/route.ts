import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { PAYMENT_METHODS } from "@/lib/orderStatus";
import { closeTableBill } from "@/lib/tableFlow";

const closeSchema = z.object({ method: z.enum(PAYMENT_METHODS).default("CASH") });

/**
 * Waiter or manager closes the bill once it's paid: the served orders are
 * marked paid with one Payment record, and the table is free again with a new code.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffApi(["WAITER", "MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const parsed = closeSchema.safeParse((await request.json().catch(() => null)) ?? {});
    if (!parsed.success) {
      return NextResponse.json({ error: "Pick how the bill was paid: cash, card or bKash." }, { status: 400 });
    }

    const result = await closeTableBill(id, {
      staffId: auth.staff.id,
      restaurantId: auth.staff.restaurantId,
      method: parsed.data.method,
    });
    if (!result.ok) {
      if (result.reason === "NOT_FOUND") {
        return NextResponse.json({ error: "Table not found." }, { status: 404 });
      }
      return NextResponse.json(
        {
          error: `This table still has ${result.openOrders} order(s) that aren't served yet. Serve or cancel them first.`,
          code: "OPEN_ORDERS",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({
      closed: true,
      paidOrders: result.paidOrders,
      amountPoisha: result.amountPoisha,
      discountPoisha: result.discountPoisha,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "BILL_CHANGED") {
      return NextResponse.json(
        { error: "The bill changed while closing it. Please check the table and try again.", code: "STALE" },
        { status: 409 }
      );
    }
    console.error("POST /api/staff/tables/[id]/close error:", error);
    return NextResponse.json({ error: "Couldn't close the bill." }, { status: 500 });
  }
}
