import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SSE_MAX_LIFETIME_MS, sseResponse } from "@/lib/sse";

const open = (key: string) =>
  sseResponse({
    request: new Request("http://localhost/api/kitchen/stream", { signal: new AbortController().signal }),
    connectionKey: key,
    forward: () => null,
  });

/** Reads everything the stream sends until it ends. */
async function readAll(res: Response): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value);
  }
}

describe("live streams", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("tell the browser to reconnect quickly, then say connected", async () => {
    const res = open("staff:a");
    const body = readAll(res);
    await vi.advanceTimersByTimeAsync(SSE_MAX_LIFETIME_MS);
    const text = await body;
    expect(text.startsWith("retry: 1000\n\n")).toBe(true);
    expect(text).toContain("event: connected");
  });

  it("end themselves before a host's time limit (Vercel stops them at 300 s)", async () => {
    expect(SSE_MAX_LIFETIME_MS).toBeLessThan(300_000);
    const res = open("staff:b");
    let ended = false;
    const body = readAll(res).then((t) => {
      ended = true;
      return t;
    });
    await vi.advanceTimersByTimeAsync(SSE_MAX_LIFETIME_MS - 1_000);
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    await body;
    expect(ended).toBe(true);
  });

  it("give the viewer's connection back when they end, so reconnecting is never refused", async () => {
    const first = Array.from({ length: 6 }, () => open("guest:c"));
    expect(first.every((r) => r.status === 200)).toBe(true);
    expect(open("guest:c").status).toBe(429);

    const bodies = first.map(readAll);
    await vi.advanceTimersByTimeAsync(SSE_MAX_LIFETIME_MS);
    await Promise.all(bodies);

    const again = open("guest:c");
    expect(again.status).toBe(200);
    const body = readAll(again);
    await vi.advanceTimersByTimeAsync(SSE_MAX_LIFETIME_MS);
    await body;
  });
});
