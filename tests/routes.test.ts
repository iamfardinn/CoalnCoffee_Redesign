import { beforeEach, describe, expect, it } from "vitest";
import {
  asGuest,
  asStaff,
  idParams,
  jsonRequest,
  newGuest,
  newStaff,
  prisma,
  resetDb,
  seedCafe,
} from "./helpers";
import { POST as placeOrder } from "@/app/api/orders/route";
import { PATCH as setStatus } from "@/app/api/staff/orders/[id]/status/route";
import { POST as closeBill } from "@/app/api/staff/tables/[id]/close/route";
import { GET as getOrder } from "@/app/api/orders/[id]/route";
import { OTP_TRIES_PER_PHONE } from "@/lib/tableFlow";

let cafe: Awaited<ReturnType<typeof seedCafe>>;

beforeEach(async () => {
  await resetDb();
  cafe = await seedCafe();
});

async function order(guest: { cookie: string }, body: Record<string, unknown>, ip?: string) {
  asGuest(guest);
  const res = await placeOrder(jsonRequest("/api/orders", body, "POST", ip));
  return { status: res.status, body: await res.json() };
}

describe("placing an order", () => {
  it("uses the menu price from the database, never one sent by the phone", async () => {
    const guest = await newGuest(cafe.table.id);
    const res = await order(guest, {
      tableOtp: "1234",
      items: [{ menuItemId: cafe.burger.id, quantity: 2, pricePoisha: 1, unitPricePoisha: 1 }],
      totalPoisha: 1,
    });
    expect(res.status).toBe(201);
    expect(res.body.order.totalPoisha).toBe(2 * 69000);
    const saved = await prisma.order.findFirstOrThrow({ include: { items: true } });
    expect(saved.totalPoisha).toBe(138000);
    expect(saved.items[0].unitPricePoisha).toBe(69000);
  });

  it("takes the stock down and refuses more than is left", async () => {
    const guest = await newGuest(cafe.table.id, { verified: true });
    expect((await order(guest, { items: [{ menuItemId: cafe.burger.id, quantity: 4 }] })).status).toBe(201);
    const second = await order(guest, { items: [{ menuItemId: cafe.burger.id, quantity: 2 }] });
    expect(second.status).toBe(409);
    const burger = await prisma.menuItem.findUniqueOrThrow({ where: { id: cafe.burger.id } });
    expect(burger.stockQuantity).toBe(1);
  });

  it("a retried checkout with the same id makes one order, not two", async () => {
    const guest = await newGuest(cafe.table.id, { verified: true });
    const body = { items: [{ menuItemId: cafe.tea.id, quantity: 1 }], clientRequestId: "checkout-abc-123" };
    const a = await order(guest, body);
    const b = await order(guest, body);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.body.order.id).toBe(a.body.order.id);
    expect(await prisma.order.count()).toBe(1);
  });

  it("orders placed at the same time get different order numbers", async () => {
    const guests = await Promise.all([1, 2, 3, 4, 5].map(() => newGuest(cafe.table.id, { verified: true })));
    // Run the route calls truly in parallel; each sets its own cookie just before the call
    const results = await Promise.all(
      guests.map(async (g) => {
        asGuest(g);
        const res = await placeOrder(jsonRequest("/api/orders", { items: [{ menuItemId: cafe.tea.id, quantity: 1 }] }));
        return res.status;
      })
    );
    expect(results.every((s) => s === 201)).toBe(true);
    const numbers = (await prisma.order.findMany()).map((o) => o.orderNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});

describe("table code", () => {
  it("an order without the code is held back", async () => {
    const guest = await newGuest(cafe.table.id);
    const res = await order(guest, { items: [{ menuItemId: cafe.tea.id, quantity: 1 }] });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("OTP_REQUIRED");
  });

  it(`${OTP_TRIES_PER_PHONE} wrong codes lock out only that phone`, async () => {
    const guessing = await newGuest(cafe.table.id);
    const other = await newGuest(cafe.table.id);
    const items = [{ menuItemId: cafe.tea.id, quantity: 1 }];

    const first = await order(guessing, { items, tableOtp: "0000" });
    expect(first.body.code).toBe("OTP_INVALID");
    expect(first.body.triesLeft).toBe(OTP_TRIES_PER_PHONE - 1);
    for (let i = 1; i < OTP_TRIES_PER_PHONE; i++) await order(guessing, { items, tableOtp: "0000" });

    // Even the right code is refused now for that phone
    const after = await order(guessing, { items, tableOtp: "1234" });
    expect(after.status).toBe(401);
    const session = await prisma.tableSession.findUniqueOrThrow({ where: { id: guessing.id } });
    expect(session.status).toBe("REVOKED");
    expect(session.verificationMethod).toBe("OTP_LOCKOUT");

    // Another phone at the same table can still order with the right code
    const ok = await order(other, { items, tableOtp: "1234" });
    expect(ok.status).toBe(201);
  });

  it("wrong codes sent at the same time can't get past the limit", async () => {
    const guest = await newGuest(cafe.table.id);
    const items = [{ menuItemId: cafe.tea.id, quantity: 1 }];
    // 10 guesses fired together (including the right one): at most 3 are checked
    asGuest(guest);
    const guesses = ["1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888", "9999", "1234"];
    const statuses = await Promise.all(
      guesses.map((code) => placeOrder(jsonRequest("/api/orders", { items, tableOtp: code })).then((r) => r.status))
    );
    const checked = statuses.filter((s) => s === 403).length;
    expect(checked).toBeLessThanOrEqual(OTP_TRIES_PER_PHONE);
    expect(await prisma.order.count()).toBe(0);
  });
});

describe("staff", () => {
  async function placedOrder() {
    const guest = await newGuest(cafe.table.id, { verified: true });
    const res = await order(guest, { items: [{ menuItemId: cafe.burger.id, quantity: 2 }] });
    return res.body.order.id as string;
  }

  async function move(staff: { cookie: string }, orderId: string, status: string) {
    asStaff(staff);
    const res = await setStatus(jsonRequest(`/api/staff/orders/${orderId}/status`, { status }, "PATCH") as never, idParams(orderId));
    return res.status;
  }

  it("the kitchen can't confirm an order; a waiter can", async () => {
    const id = await placedOrder();
    const kitchen = await newStaff(cafe.restaurant.id, "KITCHEN");
    const waiter = await newStaff(cafe.restaurant.id, "WAITER");
    expect(await move(kitchen, id, "CONFIRMED")).toBe(409); // STEP_NOT_ALLOWED
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
    expect(await move(waiter, id, "CONFIRMED")).toBe(200);
    const o = await prisma.order.findUniqueOrThrow({ where: { id } });
    expect(o.confirmedById).toBe(waiter.id);
  });

  it("staff of another café can't see or move the order", async () => {
    const id = await placedOrder();
    const otherCafe = await prisma.restaurant.create({ data: { name: "Other" } });
    const stranger = await newStaff(otherCafe.id, "MANAGER");
    expect(await move(stranger, id, "CONFIRMED")).toBe(404);
  });

  it("cancelling puts the portions back in stock", async () => {
    const id = await placedOrder();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cafe.burger.id } })).stockQuantity).toBe(3);
    const waiter = await newStaff(cafe.restaurant.id, "WAITER");
    expect(await move(waiter, id, "CANCELLED")).toBe(200);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cafe.burger.id } })).stockQuantity).toBe(5);
  });

  it("closing the bill never pays an order that wasn't served", async () => {
    const id = await placedOrder();
    const waiter = await newStaff(cafe.restaurant.id, "WAITER");
    asStaff(waiter);
    const refused = await closeBill(jsonRequest("", { method: "CASH" }) as never, idParams(cafe.table.id));
    expect(refused.status).toBe(409);
    expect(await prisma.payment.count()).toBe(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).paidAt).toBeNull();
  });

  it("closing a served bill records one payment and gives the table a new code", async () => {
    const id = await placedOrder();
    const waiter = await newStaff(cafe.restaurant.id, "WAITER");
    const kitchen = await newStaff(cafe.restaurant.id, "KITCHEN");
    expect(await move(waiter, id, "CONFIRMED")).toBe(200);
    expect(await move(kitchen, id, "PREPARING")).toBe(200);
    expect(await move(kitchen, id, "READY")).toBe(200);
    expect(await move(waiter, id, "SERVED")).toBe(200);

    asStaff(waiter);
    const res = await closeBill(jsonRequest("", { method: "BKASH" }) as never, idParams(cafe.table.id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.amountPoisha).toBe(138000);

    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment).toMatchObject({ amountPoisha: 138000, method: "BKASH", staffId: waiter.id });
    const table = await prisma.table.findUniqueOrThrow({ where: { id: cafe.table.id } });
    expect(table.otpCode).not.toBe("1234");
    expect(await prisma.tableSession.count({ where: { status: "ACTIVE" } })).toBe(0);
  });

  it("after the bill closes, the guest's order page can still load the order and sees it paid", async () => {
    const guest = await newGuest(cafe.table.id, { verified: true });
    const id = (await order(guest, { items: [{ menuItemId: cafe.tea.id, quantity: 1 }] })).body.order.id as string;
    const waiter = await newStaff(cafe.restaurant.id, "WAITER");
    const kitchen = await newStaff(cafe.restaurant.id, "KITCHEN");
    for (const [who, step] of [[waiter, "CONFIRMED"], [kitchen, "PREPARING"], [kitchen, "READY"], [waiter, "SERVED"]] as const) {
      expect(await move(who, id, step)).toBe(200);
    }

    asGuest(guest);
    const before = await (await getOrder(new Request("http://localhost/") as never, idParams(id))).json();
    expect(before.order.paidAt).toBeNull();

    asStaff(waiter);
    expect((await closeBill(jsonRequest("", { method: "CASH" }) as never, idParams(cafe.table.id))).status).toBe(200);

    asGuest(guest);
    const res = await getOrder(new Request("http://localhost/") as never, idParams(id));
    expect(res.status).toBe(200);
    expect((await res.json()).order.paidAt).toEqual(expect.any(String));
  });
});
