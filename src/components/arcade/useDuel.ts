"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DuelDto } from "@/lib/duelRules";

export interface DuelTable {
  id: string;
  tableNumber: string;
  zone: string;
  playing: boolean;
  busy: boolean;
}

export interface DuelLive {
  tableId: string;
  score: number;
  distance: number;
  laneX: number;
  alias: string;
}

export interface DuelLobby {
  myTableId: string;
  canDuel: boolean;
  prize: { percent: number; maxPoisha: number };
  tables: DuelTable[];
  current: DuelDto | null;
  live: DuelLive[];
  recent: DuelDto[];
}

async function readError(res: Response, fallback: string) {
  const data = await res.json().catch(() => ({}));
  return (data.error as string) || fallback;
}

/**
 * This table's duel state, kept live through the guest event stream.
 * Used once per page, so invites reach the guest even with the arcade closed.
 */
export function useDuel(enabled: boolean) {
  const [lobby, setLobby] = useState<DuelLobby | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Server clock minus this phone's clock, in ms */
  const [clockOffset, setClockOffset] = useState(0);
  const lastStatus = useRef<string | null>(null);
  const lobbyRef = useRef<DuelLobby | null>(null);
  useEffect(() => {
    lobbyRef.current = lobby;
  }, [lobby]);

  const refresh = useCallback(async () => {
    try {
      const sentAt = Date.now();
      const res = await fetch("/api/arcade/duels", { cache: "no-store" });
      if (!res.ok) return;
      const data: DuelLobby & { current: DuelDto | null } = await res.json();
      const receivedAt = Date.now();
      const serverNow = data.current?.serverNow;
      if (serverNow) setClockOffset(new Date(serverNow).getTime() - (sentAt + receivedAt) / 2);
      setLobby(data);
      lastStatus.current = data.current?.status ?? null;
    } catch {
      // try again on the next event
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const t = setTimeout(() => void refresh(), 0);
    const es = new EventSource("/api/sessions/stream");
    // "connected" comes on every (re)connect: after a gap, reload what was missed
    let seenFirst = false;
    es.addEventListener("connected", () => {
      if (seenFirst) void refresh();
      seenFirst = true;
    });
    es.addEventListener("duel:updated", (e) => {
      try {
        const evt = JSON.parse((e as MessageEvent).data) as {
          duelId: string;
          status: string;
          live?: DuelLive[];
        };
        const known = lobbyRef.current?.current;
        if (!known || known.id !== evt.duelId || known.status !== evt.status) {
          // New duel or a new step: load the full state
          void refresh();
          return;
        }
        if (!evt.live) return;
        setLobby((prev) => {
          if (!prev?.current || prev.current.id !== evt.duelId) return prev;
          // Live scores during the round
          const scoreOf = (tableId: string, fallback: number) =>
            evt.live!.find((l) => l.tableId === tableId)?.score ?? fallback;
          return {
            ...prev,
            live: evt.live!,
            current: {
              ...prev.current,
              challenger: { ...prev.current.challenger, score: scoreOf(prev.current.challenger.tableId, prev.current.challenger.score) },
              opponent: { ...prev.current.opponent, score: scoreOf(prev.current.opponent.tableId, prev.current.opponent.score) },
            },
          };
        });
      } catch {
        // ignore malformed events
      }
    });
    // Invites expire and rounds end on the server clock: check now and then
    const poll = setInterval(() => void refresh(), 15_000);
    return () => {
      clearTimeout(t);
      clearInterval(poll);
      es.close();
    };
  }, [enabled, refresh]);

  // A LIVE round past its end: ask the server for the result
  const liveEndsAt = lobby?.current?.status === "LIVE" ? lobby.current.endsAt : null;
  useEffect(() => {
    if (!liveEndsAt) return;
    const wait = new Date(liveEndsAt).getTime() - (Date.now() + clockOffset) + 7_000;
    const t = setTimeout(() => void refresh(), Math.max(1_000, wait));
    return () => clearTimeout(t);
  }, [liveEndsAt, clockOffset, refresh]);

  const act = useCallback(
    async (url: string, body: unknown, fallback: string) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) setError(await readError(res, fallback));
        await refresh();
      } catch {
        setError("Couldn't reach the café server. Check your connection.");
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  const challenge = useCallback(
    (opponentTableId: string) => act("/api/arcade/duels", { opponentTableId }, "Couldn't send the challenge."),
    [act]
  );
  const respond = useCallback(
    (duelId: string, accept: boolean) => act(`/api/arcade/duels/${duelId}/respond`, { accept }, "Couldn't answer."),
    [act]
  );
  const cancel = useCallback(
    (duelId: string) => act(`/api/arcade/duels/${duelId}/cancel`, {}, "Couldn't cancel."),
    [act]
  );

  const reportScore = useCallback(
    (duelId: string, run: { score: number; distance: number; laneX: number; final: boolean; alias: string }) => {
      void fetch(`/api/arcade/duels/${duelId}/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...run, laneX: Math.round(run.laneX * 10) / 10 }),
        keepalive: run.final,
      }).catch(() => {});
    },
    []
  );

  const clearError = useCallback(() => setError(null), []);
  // One stable object per state change, so screens that get it can skip re-renders
  return useMemo(
    () => ({ lobby, error, busy, clockOffset, refresh, challenge, respond, cancel, reportScore, clearError }),
    [lobby, error, busy, clockOffset, refresh, challenge, respond, cancel, reportScore, clearError]
  );
}

export type DuelHandle = ReturnType<typeof useDuel>;
