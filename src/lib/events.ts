import { EventEmitter } from "node:events";

export type CafeEvent =
  | { type: "order:created"; orderId: string; restaurantId: string; status: string }
  | { type: "order:updated"; orderId: string; restaurantId: string; status: string; estimatedReadyAt: string; estimatedMinutes: number }
  | { type: "menu:updated"; restaurantId: string; menuItemId?: string }
  | { type: "kitchen:rush"; restaurantId: string; rushMode: boolean }
  | { type: "session:revoked"; sessionId: string; tableId: string }
  | { type: "table:updated"; tableId: string };

const globalForEvents = globalThis as unknown as {
  __cafeEventBus?: EventEmitter;
};

const bus = globalForEvents.__cafeEventBus ?? new EventEmitter();
bus.setMaxListeners(200);
globalForEvents.__cafeEventBus = bus;

export function emitCafeEvent(event: CafeEvent) {
  bus.emit("cafe:event", event);
}

export function subscribeCafeEvents(listener: (event: CafeEvent) => void): () => void {
  bus.on("cafe:event", listener);
  return () => {
    bus.off("cafe:event", listener);
  };
}
