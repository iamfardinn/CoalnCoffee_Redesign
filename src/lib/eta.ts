import { prisma } from "./prisma";

export type Station = "MAIN_KITCHEN" | "GRILL" | "FRYER" | "BEVERAGE";
export type PrepType = "PRE_COOKED" | "COOK_ON_DEMAND";

export interface StationLoadMap {
  MAIN_KITCHEN: number;
  GRILL: number;
  FRYER: number;
  BEVERAGE: number;
}

export async function getActiveStationLoads(restaurantId: string): Promise<StationLoadMap> {
  const activeOrders = await prisma.order.findMany({
    where: {
      restaurantId,
      status: { in: ["CONFIRMED", "PREPARING"] },
    },
    include: {
      items: true,
    },
  });

  const loads: StationLoadMap = {
    MAIN_KITCHEN: 0,
    GRILL: 0,
    FRYER: 0,
    BEVERAGE: 0,
  };

  for (const order of activeOrders) {
    const weight = order.status === "CONFIRMED" ? 1 : 0.65;
    for (const item of order.items) {
      const st = (item.station as Station) || "MAIN_KITCHEN";
      if (st in loads) {
        loads[st] += item.quantity * weight;
      } else {
        loads.MAIN_KITCHEN += item.quantity * weight;
      }
    }
  }

  return {
    MAIN_KITCHEN: Math.round(loads.MAIN_KITCHEN * 10) / 10,
    GRILL: Math.round(loads.GRILL * 10) / 10,
    FRYER: Math.round(loads.FRYER * 10) / 10,
    BEVERAGE: Math.round(loads.BEVERAGE * 10) / 10,
  };
}

export function computeItemEtaRange(params: {
  basePrepMinutes: number;
  prepType: string;
  station: string;
  stationLoads: StationLoadMap;
  rushMode: boolean;
}) {
  const { basePrepMinutes, prepType, station, stationLoads, rushMode } = params;
  const load = stationLoads[(station as Station) || "MAIN_KITCHEN"] ?? 0;

  // PRE_COOKED items scale gently with queue; COOK_ON_DEMAND items queue more noticeably per station
  const queueDelay =
    prepType === "PRE_COOKED"
      ? Math.min(6, Math.floor(load * 0.45))
      : Math.min(18, Math.round(load * 1.45));

  const rushMultiplier = rushMode ? 1.35 : 1.0;
  const rawMin = Math.max(1, Math.round((basePrepMinutes + queueDelay) * rushMultiplier));
  const spread = prepType === "PRE_COOKED" ? 2 : 4;

  return {
    minMinutes: rawMin,
    maxMinutes: rawMin + spread,
    queueLoad: load,
  };
}

export function computeCartOrderEta(params: {
  items: Array<{
    basePrepMinutes: number;
    prepType: string;
    station: string;
    quantity: number;
  }>;
  stationLoads: StationLoadMap;
  rushMode: boolean;
}) {
  const { items, stationLoads, rushMode } = params;

  if (items.length === 0) {
    return {
      minMinutes: 0,
      maxMinutes: 0,
      estimatedMinutes: 0,
      estimatedReadyAt: new Date(),
      bottleneckStation: "MAIN_KITCHEN",
    };
  }

  let maxMin = 0;
  let maxSpread = 2;
  let bottleneckStation = "MAIN_KITCHEN";
  let totalQty = 0;

  for (const item of items) {
    totalQty += item.quantity;
    const itemEta = computeItemEtaRange({
      basePrepMinutes: item.basePrepMinutes,
      prepType: item.prepType,
      station: item.station,
      stationLoads,
      rushMode,
    });
    // Ordering multiple of the same COOK_ON_DEMAND item adds modest batching overhead
    const batchAdd =
      item.prepType === "COOK_ON_DEMAND" && item.quantity > 1
        ? Math.min(6, Math.floor((item.quantity - 1) * 1.5))
        : 0;
    const effectiveMin = itemEta.minMinutes + batchAdd;
    if (effectiveMin > maxMin) {
      maxMin = effectiveMin;
      maxSpread = item.prepType === "PRE_COOKED" ? 2 : 4;
      bottleneckStation = item.station;
    }
  }

  const platingBuffer = 2;
  const largeOrderBuffer = totalQty >= 6 ? 2 : 0;
  const minMinutes = maxMin + platingBuffer + largeOrderBuffer;
  const maxMinutes = minMinutes + maxSpread;
  const estimatedMinutes = Math.round((minMinutes + maxMinutes) / 2);
  const estimatedReadyAt = new Date(Date.now() + estimatedMinutes * 60 * 1000);

  return {
    minMinutes,
    maxMinutes,
    estimatedMinutes,
    estimatedReadyAt,
    bottleneckStation,
  };
}
