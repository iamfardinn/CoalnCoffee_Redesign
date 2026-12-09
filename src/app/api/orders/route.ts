import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { computeCartOrderEta, getActiveStationLoads } from "@/lib/eta";
import { emitCafeEvent } from "@/lib/events";
import {
  SESSION_COOKIE_NAME,
  getClientIp,
  getSessionFromCookies,
  rateLimit,
  sessionCookieOptions,
  sessionEndedMessage,
  signSessionToken,
  verifySignedSessionToken,
} from "@/lib/security";
import { refreshTable } from "@/lib/tableFlow";
import { store } from "@/lib/redis";
import { cookies } from "next/headers";

const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .min(1)
    .max(30),
  notes: z.string().max(240).optional(),
  /** The table's 4-digit OTP from the waiter; needed until this phone has entered it once. */
  tableOtp: z.string().trim().max(8).optional(),
});

/** Wrong table-OTP guesses allowed per table before ordering there pauses. */
const OTP_ATTEMPTS_PER_TABLE = 8;
const OTP_ATTEMPT_WINDOW_SECONDS = 300;

export async function POST(request: Request) {
  try {
    const { session, reason } = await getSessionFromCookies(undefined, { activityAt: new Date() });
    if (!session) {
      return NextResponse.json(
        { error: sessionEndedMessage(reason), code: reason },
        { status: 401 }
      );
    }

    const parsed = createOrderSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid order items or notes." }, { status: 400 });
    }

    // The table OTP proves the guest is really sitting at this table; entering it books the table
    let otpVerified = session.isPresenceVerified;
    if (otpVerified) {
      // The code may have changed since (a free table that sat idle); re-read the flag
      const state = await refreshTable(session.tableId);
      const fresh = await prisma.tableSession.findUnique({
        where: { id: session.id },
        select: { isPresenceVerified: true },
      });
      otpVerified = Boolean(fresh?.isPresenceVerified && state);
    }
    if (!otpVerified) {
      const entered = parsed.data.tableOtp?.trim();
      if (!entered) {
        return NextResponse.json(
          { error: "Enter the table code from your waiter to place the order.", code: "OTP_REQUIRED" },
          { status: 403 }
        );
      }
      // Only wrong guesses count, so a big group entering the right code is never locked out
      const failKey = `rl:otp-fail:${session.tableId}`;
      const wrongSoFar = Number((await store.get(failKey)) ?? 0);
      if (wrongSoFar >= OTP_ATTEMPTS_PER_TABLE) {
        return NextResponse.json(
          { error: "Too many wrong codes for this table. Please ask your waiter.", code: "OTP_LOCKED" },
          { status: 429 }
        );
      }
      const state = await refreshTable(session.tableId);
      if (!state || entered !== state.otpCode) {
        await store.incrWithExpiry(failKey, OTP_ATTEMPT_WINDOW_SECONDS);
        return NextResponse.json(
          { error: "That table code isn't right. Please check it with your waiter.", code: "OTP_INVALID" },
          { status: 403 }
        );
      }
      await prisma.tableSession.update({
        where: { id: session.id },
        data: { isPresenceVerified: true, verificationMethod: "TABLE_OTP" },
      });
    }

    const ip = getClientIp(request);
    const rlSession = await rateLimit(`order:session:${session.id}`, 5, 600);
    // Guests on the café Wi-Fi share one IP, so this only stops floods; the table code does the real gating
    const rlIp = await rateLimit(`order:ip:${ip}`, 150, 600);
    if (!rlSession.allowed || !rlIp.allowed) {
      return NextResponse.json(
        { error: "Order limit reached for now. Please ask your waiter for help." },
        { status: 429 }
      );
    }

    const activeOrdersForSession = await prisma.order.count({
      where: {
        sessionId: session.id,
        status: { in: ["PENDING", "CONFIRMED", "PREPARING"] },
      },
    });
    if (activeOrdersForSession >= 3) {
      return NextResponse.json(
        { error: "You already have 3 orders on the way. Please wait for one to arrive." },
        { status: 429 }
      );
    }

    // Merge duplicate menuItemId lines if any
    const qtyByItem = new Map<string, number>();
    for (const line of parsed.data.items) {
      qtyByItem.set(line.menuItemId, (qtyByItem.get(line.menuItemId) ?? 0) + line.quantity);
    }

    const restaurantId = session.table.restaurantId;
    const stationLoads = await getActiveStationLoads(restaurantId);

    const createdOrder = await prisma.$transaction(async (tx) => {
      const ids = Array.from(qtyByItem.keys());
      const menuItems = await tx.menuItem.findMany({
        where: { id: { in: ids }, restaurantId },
      });

      if (menuItems.length !== ids.length) {
        throw new Error("INVALID_ITEMS");
      }

      const menuMap = new Map(menuItems.map((m) => [m.id, m]));
      let totalAmount = 0;
      const orderItemsCreate: Array<{
        menuItemId: string;
        itemName: string;
        station: string;
        prepType: string;
        quantity: number;
        unitPrice: number;
      }> = [];
      const etaInputs: Array<{
        basePrepMinutes: number;
        prepType: string;
        station: string;
        quantity: number;
      }> = [];

      for (const [menuItemId, quantity] of qtyByItem.entries()) {
        const item = menuMap.get(menuItemId)!;
        if (!item.isAvailable) {
          throw new Error(`OUT_OF_STOCK:${item.name}`);
        }

        if (item.stockQuantity !== null) {
          const dec = await tx.menuItem.updateMany({
            where: {
              id: item.id,
              isAvailable: true,
              stockQuantity: { gte: quantity },
            },
            data: {
              stockQuantity: { decrement: quantity },
            },
          });

          if (dec.count === 0) {
            throw new Error(`OUT_OF_STOCK:${item.name}`);
          }

          const refreshed = await tx.menuItem.findUnique({
            where: { id: item.id },
            select: { stockQuantity: true },
          });
          if (refreshed && refreshed.stockQuantity !== null && refreshed.stockQuantity <= 0) {
            await tx.menuItem.update({
              where: { id: item.id },
              data: { isAvailable: false, stockQuantity: 0 },
            });
          }
        }

        totalAmount += item.price * quantity;
        orderItemsCreate.push({
          menuItemId: item.id,
          itemName: item.name,
          station: item.station,
          prepType: item.prepType,
          quantity,
          unitPrice: item.price,
        });
        etaInputs.push({
          basePrepMinutes: item.basePrepMinutes,
          prepType: item.prepType,
          station: item.station,
          quantity,
        });
      }

      const eta = computeCartOrderEta({
        items: etaInputs,
        stationLoads,
        rushMode: session.table.restaurant.rushMode,
      });

      const lastOrder = await tx.order.findFirst({
        where: { restaurantId },
        orderBy: { orderNumber: "desc" },
        select: { orderNumber: true },
      });
      const nextOrderNumber = (lastOrder?.orderNumber ?? 100) + 1;

      const order = await tx.order.create({
        data: {
          orderNumber: nextOrderNumber,
          restaurantId,
          tableId: session.tableId,
          sessionId: session.id,
          // Waits for a waiter to confirm the table before the kitchen sees it
          status: "PENDING",
          estimatedMinutes: eta.estimatedMinutes,
          estimatedReadyAt: eta.estimatedReadyAt,
          totalAmount: Math.round(totalAmount * 100) / 100,
          notes: parsed.data.notes?.trim() || null,
          guestAlias: session.guestName || `Table ${session.table.tableNumber}`,
          guestPhone: session.guestPhone || null,
          items: {
            create: orderItemsCreate,
          },
        },
        include: {
          items: true,
          table: true,
        },
      });

      return { order };
    });

    emitCafeEvent({
      type: "order:created",
      orderId: createdOrder.order.id,
      restaurantId,
      status: createdOrder.order.status,
    });
    emitCafeEvent({
      type: "menu:updated",
      restaurantId,
    });
    emitCafeEvent({ type: "table:updated", tableId: session.tableId });

    const response = NextResponse.json(
      {
        order: {
          id: createdOrder.order.id,
          orderNumber: createdOrder.order.orderNumber,
          status: createdOrder.order.status,
          estimatedMinutes: createdOrder.order.estimatedMinutes,
          estimatedReadyAt: createdOrder.order.estimatedReadyAt.toISOString(),
          totalAmount: createdOrder.order.totalAmount,
          notes: createdOrder.order.notes,
          guestAlias: createdOrder.order.guestAlias,
          tableNumber: createdOrder.order.table.tableNumber,
          qrSlug: createdOrder.order.table.qrSlug,
          createdAt: createdOrder.order.createdAt.toISOString(),
          items: createdOrder.order.items,
        },
      },
      { status: 201 }
    );

    const cookieStore = await cookies();
    const currentCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const rawToken = verifySignedSessionToken(currentCookie);
    if (rawToken) {
      response.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionToken(rawToken),
        sessionCookieOptions(request)
      );
    }

    return response;
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "INVALID_ITEMS") {
        return NextResponse.json({ error: "One or more selected menu items were not found." }, { status: 400 });
      }
      if (error.message.startsWith("OUT_OF_STOCK:")) {
        const itemName = error.message.slice("OUT_OF_STOCK:".length);
        return NextResponse.json(
          { error: `Sorry! "${itemName}" just ran out of stock.` },
          { status: 409 }
        );
      }
    }
    console.error("POST /api/orders error:", error);
    return NextResponse.json({ error: "Could not place your order." }, { status: 500 });
  }
}
