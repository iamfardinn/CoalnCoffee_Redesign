import { describe, expect, it } from "vitest";
import { computeCartOrderEta, computeItemEtaRange, type StationLoadMap } from "@/lib/eta";
import { canTransition, ORDER_STATUSES, STAFF_ROLES } from "@/lib/orderStatus";
import { displayBdPhone, isValidBdPhone, normalizeBdPhone } from "@/lib/phone";
import { formatTaka, takaToPoisha } from "@/lib/money";
import { dhakaDayKey, startOfDhakaDay } from "@/lib/time";

const idle: StationLoadMap = { MAIN_KITCHEN: 0, GRILL: 0, FRYER: 0, BEVERAGE: 0 };

describe("ETA", () => {
  it("a ready-made dish on an idle kitchen is quick", () => {
    const r = computeItemEtaRange({ basePrepMinutes: 2, prepType: "PRE_COOKED", station: "BEVERAGE", stationLoads: idle, rushMode: false });
    expect(r).toEqual({ minMinutes: 2, maxMinutes: 4, queueLoad: 0 });
  });

  it("a busy station adds queue time, more for cooked-to-order", () => {
    const busy = { ...idle, GRILL: 6 };
    const cooked = computeItemEtaRange({ basePrepMinutes: 10, prepType: "COOK_ON_DEMAND", station: "GRILL", stationLoads: busy, rushMode: false });
    const ready = computeItemEtaRange({ basePrepMinutes: 10, prepType: "PRE_COOKED", station: "GRILL", stationLoads: busy, rushMode: false });
    expect(cooked.minMinutes).toBe(10 + Math.round(6 * 1.45));
    expect(ready.minMinutes).toBe(10 + Math.floor(6 * 0.45));
  });

  it("queue delay is capped", () => {
    const r = computeItemEtaRange({ basePrepMinutes: 5, prepType: "COOK_ON_DEMAND", station: "GRILL", stationLoads: { ...idle, GRILL: 100 }, rushMode: false });
    expect(r.minMinutes).toBe(5 + 18);
  });

  it("rush mode adds 35%", () => {
    const r = computeItemEtaRange({ basePrepMinutes: 20, prepType: "COOK_ON_DEMAND", station: "MAIN_KITCHEN", stationLoads: idle, rushMode: true });
    expect(r.minMinutes).toBe(27);
  });

  it("the slowest dish sets the order's ETA, plus plating and big-order buffers", () => {
    const eta = computeCartOrderEta({
      items: [
        { basePrepMinutes: 2, prepType: "PRE_COOKED", station: "BEVERAGE", quantity: 3 },
        { basePrepMinutes: 12, prepType: "COOK_ON_DEMAND", station: "GRILL", quantity: 3 },
      ],
      stationLoads: idle,
      rushMode: false,
    });
    // 12 + batching (2 extra → 3) = 15, + plating 2, + 6 items 2 = 19; spread 4
    expect(eta.minMinutes).toBe(19);
    expect(eta.maxMinutes).toBe(23);
    expect(eta.estimatedMinutes).toBe(21);
    expect(eta.bottleneckStation).toBe("GRILL");
  });

  it("an empty basket has no ETA", () => {
    expect(computeCartOrderEta({ items: [], stationLoads: idle, rushMode: false }).estimatedMinutes).toBe(0);
  });
});

describe("who may move an order", () => {
  const allowed: Record<string, string[]> = {
    "PENDING>CONFIRMED": ["WAITER", "MANAGER"],
    "PENDING>CANCELLED": ["WAITER", "MANAGER"],
    "CONFIRMED>PREPARING": ["KITCHEN", "MANAGER"],
    "CONFIRMED>CANCELLED": ["KITCHEN", "MANAGER"],
    "PREPARING>READY": ["KITCHEN", "MANAGER"],
    "PREPARING>CANCELLED": ["KITCHEN", "MANAGER"],
    "READY>SERVED": ["WAITER", "MANAGER"],
  };

  for (const from of ORDER_STATUSES) {
    for (const to of ORDER_STATUSES) {
      for (const role of STAFF_ROLES) {
        const expected = (allowed[`${from}>${to}`] ?? []).includes(role);
        it(`${role}: ${from} → ${to} is ${expected ? "allowed" : "refused"}`, () => {
          expect(canTransition(from, to, role)).toBe(expected);
        });
      }
    }
  }
});

describe("Bangladeshi phone numbers", () => {
  it.each([
    ["01712345678", "+8801712345678"],
    ["01712-345678", "+8801712345678"],
    ["017 1234 5678", "+8801712345678"],
    ["+8801912345678", "+8801912345678"],
    ["8801312345678", "+8801312345678"],
    ["+880 1512 345678", "+8801512345678"],
  ])("%s is accepted", (raw, stored) => {
    expect(normalizeBdPhone(raw)).toBe(stored);
  });

  it.each(["01212345678", "0171234567", "017123456789", "+447700900123", "abc", "", "02-9876543"])(
    "%s is refused",
    (raw) => {
      expect(isValidBdPhone(raw)).toBe(false);
    }
  );

  it("is shown in the local style to staff", () => {
    expect(displayBdPhone("+8801712345678")).toBe("01712-345678");
  });
});

describe("money", () => {
  it("formats poisha as taka with Bangladeshi grouping", () => {
    expect(formatTaka(65000)).toBe("৳650");
    expect(formatTaka(125000)).toBe("৳1,250");
    expect(formatTaka(12345600)).toBe("৳1,23,456");
    expect(formatTaka(0)).toBe("৳0");
  });

  it("never picks up floating-point errors", () => {
    expect(takaToPoisha(0.1) + takaToPoisha(0.2)).toBe(takaToPoisha(0.3));
  });
});

describe("Dhaka time", () => {
  it("a late evening in UTC is already the next day in Dhaka", () => {
    expect(dhakaDayKey(new Date("2026-12-09T19:30:00Z"))).toBe("2026-12-10");
    expect(dhakaDayKey(new Date("2026-12-09T17:59:00Z"))).toBe("2026-12-09");
  });

  it("the Dhaka day starts at 18:00 UTC the day before", () => {
    expect(startOfDhakaDay(new Date("2026-12-09T10:00:00Z")).toISOString()).toBe("2026-12-08T18:00:00.000Z");
  });
});
