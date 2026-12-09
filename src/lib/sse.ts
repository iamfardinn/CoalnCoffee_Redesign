import { NextResponse } from "next/server";
import { subscribeCafeEvents, type CafeEvent } from "./events";

/**
 * One Server-Sent Events response, shared by every live stream.
 *
 * `forward` decides, per event, what (if anything) this viewer receives.
 * `connectionKey` caps how many streams one viewer (a staff account or a guest
 * session) may hold open at once, so nobody can tie up the server's memory by
 * opening hundreds of them.
 */

const MAX_STREAMS_PER_VIEWER = 6;
const HEARTBEAT_MS = 15_000;

const globalForSse = globalThis as unknown as { __cafeSseCounts?: Map<string, number> };
const openCounts = globalForSse.__cafeSseCounts ?? new Map<string, number>();
globalForSse.__cafeSseCounts = openCounts;

export type SseForward = (event: CafeEvent) => { event: string; data: unknown } | null;

export function sseResponse({
  request,
  connectionKey,
  initial,
  forward,
}: {
  request: Request;
  connectionKey: string;
  /** Events sent once, as soon as the stream opens. */
  initial?: Array<{ event: string; data: unknown }>;
  forward: SseForward;
}): Response {
  const open = openCounts.get(connectionKey) ?? 0;
  if (open >= MAX_STREAMS_PER_VIEWER) {
    return NextResponse.json(
      { error: "Too many live connections from this device. Close some tabs and try again." },
      { status: 429 }
    );
  }
  openCounts.set(connectionKey, open + 1);

  const encoder = new TextEncoder();
  let release: () => void = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };

      send("connected", { ts: Date.now() });
      for (const msg of initial ?? []) send(msg.event, msg.data);

      const unsubscribe = subscribeCafeEvents((evt) => {
        const out = forward(evt);
        if (out) send(out.event, out.data);
      });
      const heartbeat = setInterval(() => send("ping", { ts: Date.now() }), HEARTBEAT_MS);

      function cleanup() {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        const n = (openCounts.get(connectionKey) ?? 1) - 1;
        if (n <= 0) openCounts.delete(connectionKey);
        else openCounts.set(connectionKey, n);
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
      release = cleanup;
      request.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      release();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
