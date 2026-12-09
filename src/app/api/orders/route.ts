import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { computeCartOrderEta, getActiveStationLoads } from "@/lib/eta";
import { emitCafeEvent } from "@/lib/events";
import { ORDER_DTO_INCLUDE, toOrderDto } from "@/lib/orderDto";
import {
  SESSION_COOKIE_NAME,
  getClientIp,
  getSessionFromCookies,
  rateLimit,
  sessionCookieOptions,
  sessionEndedMessage,
  signSessionToken,
  touchSessionActivity,
  verifySignedSessionToken,
} from "@/lib/security";
import { checkTableOtp, refreshTable } from "@/lib/tableFlow";

const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1).max(64),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .min(1)
    .max(30),
  notes: z.string().max(240).optional(),
  /** The table's 4-digit code from the waiter; needed until this phone has entered it once. */
  tableOtp: z.string().trim().max(8).optional(),
  /** One id per checkout tap. A retry with the same id returns the first order instead of making a second. */
  clientRequestId: z.string().trim().min(8).max(64).optional(),
});

const MAX_ACTIVE_ORDERS_PER_PHONE = 3;

class OrderError extends Error {
  constructor(
    public code: "INVALID_ITEMS" | "OUT_OF_STOCK",
    public itemName?: string
  ) {
    super(code);
  }
}

async function findRetriedOrder(clientRequestId: string, sessionId: string) {
  const existing = await prisma.order.findUnique({ where: { clientRequestId }, include: ORDER_DTO_INCLUDE });
  if (!existing) return null;
  if (existing.sessionId !== sessionId) return "CONFLICT" as const;
  return existing;
}

export async function POST(request: Request) {
  let retry: { clientRequestId: string; sessionId: string } | null = null;
  try {
    // Reading the session doesn't count as activity: a wrong code must not keep a free table's code alive
    const { session, reason } = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: sessionEndedMessage(reason), code: reason }, { status: 401 });
    }

    const parsed = createOrderSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid order items or notes." }, { status: 400 });
    }
    const { clientRequestId } = parsed.data;

    // A retried checkout (slow network, double tap) gets the order it already made
    if (clientRequestId) {
      retry = { clientRequestId, sessionId: session.id };
      const retried = await findRetriedOrder(clientRequestId, session.id);
      if (retried === "CONFLICT") {
        return NextResponse.json({ error: "Please try placing the order again." }, { status: 409 });
      }
      if (retried) return NextResponse.json({ order: toOrderDto(retried), repeated: true }, { status: 200 });
    }

    // Flood limits first, before any table-code work
    const ip = getClientIp(request);
    const rlSession = await rateLimit(`order:session:${session.id}`, 8, 600);
    // Guests on the café Wi-Fi share one IP, so this only stops floods; the table code does the real gating
    const rlIp = await rateLimit(`order:ip:${ip}`, 150, 600);
    if (!rlSession.allowed || !rlIp.allowed) {
      return NextResponse.json(
        { error: "Order limit reached for now. Please ask your waiter for help." },
        { status: 429 }
      );
    }

    const restaurantId = session.table.restaurantId;

    // The table code proves the guest is really sitting at this table; entering it books the table
    let otpVerified = session.isPresenceVerified;
    if (otpVerified) {
      // The code may have changed since (a free table that sat idle); re-read the flag
      await refreshTable(session.tableId);
      const fresh = await prisma.tableSession.findUnique({
        where: { id: session.id },
        select: { isPresenceVerified: true },
      });
      otpVerified = Boolean(fresh?.isPresenceVerified);
    }
    if (!otpVerified) {
      const entered = parsed.data.tableOtp?.trim();
      if (!entered) {
        return NextResponse.json(
          { error: "Enter the table code from your waiter to place the order.", code: "OTP_REQUIRED" },
          { status: 403 }
        );
      }
      const check = await checkTableOtp({ id: session.id, tableId: session.tableId, restaurantId }, entered, ip);
      if (check.result === "LOCKED") {
        return NextResponse.json({ error: sessionEndedMessage("OTP_LOCKED"), code: "OTP_LOCKED" }, { status: 401 });
      }
      if (check.result === "NETWORK_LIMIT") {
        return NextResponse.json(
          { error: "Too many table codes tried on this network. Please ask your waiter.", code: "OTP_NETWORK_LIMIT" },
          { status: 429 }
        );
      }
      if (check.result === "WRONG") {
        return NextResponse.json(
          {
            error:
              check.triesLeft === 1
                ? "That table code isn't right. One try left, then please ask your waiter."
                : "That table code isn't right. Please check it with your waiter.",
            code: "OTP_INVALID",
            triesLeft: check.triesLeft,
          },
          { status: 403 }
        );
      }
    }

    const activeOrdersForSession = await prisma.order.count({
      where: { sessionId: session.id, status: { in: ["PENDING", "CONFIRMED", "PREPARING"] } },
    });
    if (activeOrdersForSession >= MAX_ACTIVE_ORDERS_PER_PHONE) {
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

    const stationLoads = await getActiveStationLoads(restaurantId);

    const { order, stockChanged } = await prisma.$transaction(async (tx) => {
      const ids = Array.from(qtyByItem.keys());
      const menuItems = await tx.menuItem.findMany({ where: { id: { in: ids }, restaurantId } });
      if (menuItems.length !== ids.length) throw new OrderError("INVALID_ITEMS");

      const menuMap = new Map(menuItems.map((m) => [m.id, m]));
      let totalPoisha = 0;
      let stockChanged = false;
      const orderItemsCreate: Prisma.OrderItemCreateWithoutOrderInput[] = [];
      const etaInputs: Array<{ basePrepMinutes: number; prepType: string; station: string; quantity: number }> = [];

      for (const [menuItemId, quantity] of qtyByItem.entries()) {
        const item = menuMap.get(menuItemId)!;
        if (!item.isAvailable || item.soldOut) throw new OrderError("OUT_OF_STOCK", item.name);

        if (item.stockQuantity !== null) {
          // Guarded decrement: two guests can never both take the last one
          const dec = await tx.menuItem.updateMany({
            where: { id: item.id, isAvailable: true, soldOut: false, stockQuantity: { gte: quantity } },
            data: { stockQuantity: { decrement: quantity } },
          });
          if (dec.count === 0) throw new OrderError("OUT_OF_STOCK", item.name);
          stockChanged = true;
          // Sold out is its own flag, so a cancel can bring the dish back without undoing a manual "off"
          await tx.menuItem.updateMany({
            where: { id: item.id, stockQuantity: { lte: 0 } },
            data: { soldOut: true, stockQuantity: 0 },
          });
        }

        // Prices always come from the database, never from the phone
        totalPoisha += item.pricePoisha * quantity;
        orderItemsCreate.push({
          menuItem: { connect: { id: item.id } },
          itemName: item.name,
          station: item.station,
          prepType: item.prepType,
          quantity,
          unitPricePoisha: item.pricePoisha,
        });
        etaInputs.push({ basePrepMinutes: item.basePrepMinutes, prepType: item.prepType, station: item.station, quantity });
      }

      const eta = computeCartOrderEta({
        items: etaInputs,
        stationLoads,
        rushMode: session.table.restaurant.rushMode,
      });

      // Atomic counter: parallel orders always get different ticket numbers
      const counter = await tx.restaurant.update({
        where: { id: restaurantId },
        data: { nextOrderNumber: { increment: 1 } },
        select: { nextOrderNumber: true },
      });

      const order = await tx.order.create({
        data: {
          orderNumber: counter.nextOrderNumber - 1,
          restaurantId,
          tableId: session.tableId,
          sessionId: session.id,
          clientRequestId: clientRequestId ?? null,
          // Waits for a waiter to confirm the table before the kitchen sees it
          status: "PENDING",
          estimatedMinutes: eta.estimatedMinutes,
          estimatedReadyAt: eta.estimatedReadyAt,
          totalPoisha,
          notes: parsed.data.notes?.trim() || null,
          guestAlias: session.guestName || `Table ${session.table.tableNumber}`,
          guestPhone: session.guestPhone || null,
          items: { create: orderItemsCreate },
        },
        include: ORDER_DTO_INCLUDE,
      });

      return { order, stockChanged };
    });

    // A real order is guest activity (keeps the table's code alive)
    await touchSessionActivity(session.id, new Date());

    emitCafeEvent({
      type: "order:created",
      orderId: order.id,
      restaurantId,
      sessionId: session.id,
      status: order.status,
    });
    if (stockChanged) emitCafeEvent({ type: "menu:updated", restaurantId });
    emitCafeEvent({ type: "table:updated", restaurantId, tableId: session.tableId });

    const response = NextResponse.json({ order: toOrderDto(order) }, { status: 201 });

    const cookieStore = await cookies();
    const rawToken = verifySignedSessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
    if (rawToken) {
      response.cookies.set(SESSION_COOKIE_NAME, signSessionToken(rawToken), sessionCookieOptions(request));
    }
    return response;
  } catch (error) {
    if (error instanceof OrderError) {
      if (error.code === "INVALID_ITEMS") {
        return NextResponse.json({ error: "One or more selected menu items were not found." }, { status: 400 });
      }
      return NextResponse.json({ error: `Sorry! "${error.itemName}" just ran out of stock.` }, { status: 409 });
    }
    // Two taps with the same checkout id raced each other: return the one that won
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && retry) {
      {
        const retried = await findRetriedOrder(retry.clientRequestId, retry.sessionId);
        if (retried && retried !== "CONFLICT") {
          return NextResponse.json({ order: toOrderDto(retried), repeated: true }, { status: 200 });
        }
      }
    }
    console.error("POST /api/orders error:", error);
    return NextResponse.json({ error: "Could not place your order." }, { status: 500 });
  }
}
