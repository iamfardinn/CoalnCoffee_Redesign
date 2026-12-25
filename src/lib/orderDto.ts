import type { Order, OrderItem, Table } from "@prisma/client";

/**
 * The one shape every API uses to send an order to a browser.
 * Money is in poisha; the browser formats it with formatTaka().
 */
export interface OrderItemDto {
  id: string;
  itemName: string;
  quantity: number;
  unitPricePoisha: number;
  station: string;
  prepType: string;
}

export interface OrderDto {
  id: string;
  orderNumber: number;
  status: string;
  estimatedMinutes: number;
  estimatedReadyAt: string;
  totalPoisha: number;
  notes: string | null;
  guestAlias: string | null;
  tableNumber: string;
  zone: string;
  qrSlug: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  /** When the waiter closed the bill this order was on; null while it's open */
  paidAt: string | null;
  itemCount: number;
  items: OrderItemDto[];
}

export function toOrderItemDto(item: OrderItem): OrderItemDto {
  return {
    id: item.id,
    itemName: item.itemName,
    quantity: item.quantity,
    unitPricePoisha: item.unitPricePoisha,
    station: item.station,
    prepType: item.prepType,
  };
}

export function toOrderDto(order: Order & { items: OrderItem[]; table: Pick<Table, "tableNumber" | "zone" | "qrSlug"> }): OrderDto {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    estimatedMinutes: order.estimatedMinutes,
    estimatedReadyAt: order.estimatedReadyAt.toISOString(),
    totalPoisha: order.totalPoisha,
    notes: order.notes,
    guestAlias: order.guestAlias,
    tableNumber: order.table.tableNumber,
    zone: order.table.zone,
    qrSlug: order.table.qrSlug,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    confirmedAt: order.confirmedAt?.toISOString() ?? null,
    paidAt: order.paidAt?.toISOString() ?? null,
    itemCount: order.items.reduce((s, i) => s + i.quantity, 0),
    items: order.items.map(toOrderItemDto),
  };
}

/** Prisma include for everything toOrderDto needs. */
export const ORDER_DTO_INCLUDE = {
  items: true,
  table: { select: { tableNumber: true, zone: true, qrSlug: true } },
} as const;
