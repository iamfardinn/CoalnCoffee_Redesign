import { EventEmitter } from "node:events";
import Redis from "ioredis";

/**
 * Live events for the SSE streams.
 *
 * Every event carries its restaurantId, and order events carry the guest
 * session that placed the order, so each stream can forward only what its
 * viewer may see (see /api/kitchen/stream and /api/sessions/stream).
 *
 * With REDIS_URL set, events go through Redis pub/sub, so every app process
 * (several Node instances, PM2 cluster, containers) hears every event. Without
 * Redis they stay inside this one process: run a single instance then.
 */
export type CafeEvent =
  | { type: "order:created"; orderId: string; restaurantId: string; sessionId: string; status: string }
  | {
      type: "order:updated";
      orderId: string;
      restaurantId: string;
      sessionId: string;
      status: string;
      estimatedReadyAt: string;
      estimatedMinutes: number;
    }
  | { type: "menu:updated"; restaurantId: string; menuItemId?: string }
  | { type: "kitchen:rush"; restaurantId: string; rushMode: boolean }
  | { type: "session:revoked"; restaurantId: string; sessionId: string; tableId: string }
  | { type: "table:updated"; restaurantId: string; tableId: string }
  | {
      /** A duel changed: invite, start, live scores or the result. Sent to both tables. */
      type: "duel:updated";
      restaurantId: string;
      duelId: string;
      status: string;
      tableIds: string[];
      /** Live state per table, for the scoreboard and the rival's ghost rickshaw */
      live?: Array<{ tableId: string; score: number; distance: number; laneX: number; alias: string }>;
    };

const CHANNEL = "cafe:events";

const globalForEvents = globalThis as unknown as {
  __cafeEventBus?: EventEmitter;
  __cafeEventPub?: Redis | null;
  __cafeEventSubStarted?: boolean;
};

const bus = globalForEvents.__cafeEventBus ?? new EventEmitter();
bus.setMaxListeners(500);
globalForEvents.__cafeEventBus = bus;

function deliverLocally(event: CafeEvent) {
  bus.emit("cafe:event", event);
}

function redisUrl(): string | null {
  return process.env.REDIS_URL?.trim() || null;
}

/** Publisher connection (lazy). null when Redis is not configured. */
function getPublisher(): Redis | null {
  const url = redisUrl();
  if (!url) return null;
  if (globalForEvents.__cafeEventPub !== undefined) return globalForEvents.__cafeEventPub;
  const pub = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
  pub.on("error", () => {
    // reported once by the store; emit() falls back to local delivery
  });
  globalForEvents.__cafeEventPub = pub;
  return pub;
}

/** One subscriber per process forwards Redis messages to local listeners. */
function ensureSubscriber() {
  const url = redisUrl();
  if (!url || globalForEvents.__cafeEventSubStarted) return;
  globalForEvents.__cafeEventSubStarted = true;
  const sub = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: false });
  sub.on("error", () => {
    // ioredis reconnects by itself
  });
  sub.on("message", (_channel, raw) => {
    try {
      deliverLocally(JSON.parse(raw) as CafeEvent);
    } catch {
      // ignore malformed messages
    }
  });
  void sub.subscribe(CHANNEL).catch(() => {});
}

export function emitCafeEvent(event: CafeEvent) {
  const pub = getPublisher();
  if (pub && pub.status === "ready") {
    ensureSubscriber();
    pub.publish(CHANNEL, JSON.stringify(event)).catch(() => deliverLocally(event));
    return;
  }
  // No Redis (or it is down): this process's listeners still hear it
  deliverLocally(event);
}

export function subscribeCafeEvents(listener: (event: CafeEvent) => void): () => void {
  ensureSubscriber();
  bus.on("cafe:event", listener);
  return () => {
    bus.off("cafe:event", listener);
  };
}
