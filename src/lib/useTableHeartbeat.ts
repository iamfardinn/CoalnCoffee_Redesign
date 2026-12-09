"use client";

import { useEffect, useRef } from "react";

const HEARTBEAT_INTERVAL_MS = 30_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"] as const;

export interface HeartbeatResult {
  otpVerified: boolean;
  tableBooked: boolean;
}

/**
 * Keeps a guest's table visit in touch with the server while the page is open.
 * Every 30s (and when the tab comes back into view) it reports how long ago the
 * guest last tapped, scrolled or typed, so a free table's OTP doesn't change
 * while they're still choosing. It also notices when staff close the bill.
 */
export function useTableHeartbeat({
  enabled,
  onUpdate,
  onEnded,
}: {
  enabled: boolean;
  onUpdate?: (data: HeartbeatResult) => void;
  onEnded: (message: string) => void;
}) {
  const lastActiveRef = useRef<number | null>(null);
  const onUpdateRef = useRef(onUpdate);
  const onEndedRef = useRef(onEnded);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
    onEndedRef.current = onEnded;
  });

  useEffect(() => {
    if (!enabled) return;

    const markActive = () => {
      lastActiveRef.current = Date.now();
    };
    markActive();
    for (const evt of ACTIVITY_EVENTS) {
      window.addEventListener(evt, markActive, { passive: true, capture: true });
    }

    const beat = async () => {
      const last = lastActiveRef.current;
      lastActiveRef.current = null; // only report activity once per beat
      try {
        const res = await fetch("/api/sessions/presence-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lastActiveAgoMs: last === null ? null : Math.max(0, Date.now() - last),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            onEndedRef.current(data.error || "Your table visit has ended. Scan the table QR again.");
          }
          return;
        }
        onUpdateRef.current?.(data as HeartbeatResult);
      } catch {
        // offline for a moment: the next beat will retry
      }
    };

    const timer = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        markActive();
        void beat();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const evt of ACTIVITY_EVENTS) {
        window.removeEventListener(evt, markActive, { capture: true });
      }
    };
  }, [enabled]);
}
