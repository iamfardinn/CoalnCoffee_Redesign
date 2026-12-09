"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, Swords, Trophy } from "lucide-react";
import type { DuelDto } from "@/lib/duelRules";
import { formatTaka } from "@/lib/money";

interface TvData {
  restaurant: { name: string };
  prize: { percent: number; maxPoisha: number };
  serverNow: string;
  live: Array<{ duel: DuelDto; live: Array<{ tableId: string; score: number; alias: string }> }>;
  invites: DuelDto[];
  recent: DuelDto[];
  standings: Array<{ tableNumber: string; wins: number; played: number; points: number }>;
  topRuns: Array<{ guestAlias: string; tableNumber: string; score: number }>;
}

const POLL_MS = 2_000;

/**
 * The café wall screen. It polls every 2 seconds (no sign-in, read-only), so a
 * TV browser that sleeps or loses Wi-Fi recovers by itself.
 */
export function CafeTvClient() {
  const [data, setData] = useState<TvData | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  /** Server clock minus the TV's clock */
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const res = await fetch("/api/arcade/tv", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const json: TvData = await res.json();
        if (!stop) {
          setOffset(new Date(json.serverNow).getTime() - Date.now());
          setData(json);
          setOffline(false);
        }
      } catch {
        if (!stop) setOffline(true);
      }
    };
    const first = setTimeout(() => void load(), 0);
    const id = setInterval(() => void load(), POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), 500);
    return () => {
      stop = true;
      clearTimeout(first);
      clearInterval(id);
      clearInterval(clock);
    };
  }, []);

  const secondsTo = (iso: string | null) =>
    iso && now !== null ? Math.max(0, Math.ceil((new Date(iso).getTime() - (now + offset)) / 1000)) : 0;

  const prize =
    data && data.prize.percent > 0
      ? `Win a duel: ${data.prize.percent}% off your bill${data.prize.maxPoisha > 0 ? ` (up to ${formatTaka(data.prize.maxPoisha)})` : ""}`
      : "Challenge another table from your phone";

  return (
    <div className="min-h-screen w-full bg-ink text-cream overflow-hidden flex flex-col">
      <header className="flex items-center justify-between px-10 py-6 border-b-4 border-mustard-400">
        <div>
          <div className="font-mono-num text-sm uppercase tracking-[0.3em] text-mustard-400">Arcade · Table vs table</div>
          <h1 className="font-display text-6xl leading-none mt-1">
            Coal <span className="text-mustard-400">&amp;</span> Coffee Rickshaw Duel
          </h1>
        </div>
        <div className="text-right">
          <div className="font-display text-3xl text-mustard-400 leading-none">{prize}</div>
          <div className="text-cream/60 mt-2">Order, then open the arcade on your phone</div>
          {offline && <div className="text-tomato text-sm mt-1">Reconnecting…</div>}
        </div>
      </header>

      <main className="flex-1 grid grid-cols-[1.6fr_1fr] gap-8 p-10">
        {/* Live duels */}
        <section className="space-y-5">
          <h2 className="font-display text-4xl flex items-center gap-3">
            <Swords className="w-9 h-9 text-tomato" /> Live now
          </h2>
          <AnimatePresence>
            {data && data.live.length === 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="rounded-3xl border-2 border-dashed border-cream/20 p-12 text-center"
              >
                <p className="font-display text-5xl text-cream/80">No duel running</p>
                <p className="text-xl text-cream/55 mt-3">Open the arcade on your phone and challenge a table.</p>
                {data.invites.length > 0 && (
                  <p className="text-2xl text-mustard-400 mt-6">
                    {data.invites.map((d) => `${d.challenger.tableNumber} challenged ${d.opponent.tableNumber}`).join(" · ")}
                  </p>
                )}
              </motion.div>
            )}
            {data?.live.map(({ duel, live }) => {
              const toStart = secondsTo(duel.startsAt);
              const left = secondsTo(duel.endsAt);
              const best = (tableId: string) => live.find((l) => l.tableId === tableId);
              const sides = [duel.challenger, duel.opponent];
              const lead = duel.challenger.score === duel.opponent.score ? null : duel.challenger.score > duel.opponent.score ? 0 : 1;
              return (
                <motion.div
                  key={duel.id}
                  layout
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-3xl bg-cream/[0.06] border border-cream/10 p-8"
                >
                  <div className="flex items-center justify-between mb-4 font-mono-num text-lg uppercase tracking-[0.2em] text-cream/60">
                    <span>Rickshaw Rush · 90 s</span>
                    <span className={left <= 10 && toStart === 0 ? "text-tomato" : "text-mustard-400"}>
                      {toStart > 0 ? `Starts in ${toStart}` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`}
                    </span>
                  </div>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-6">
                    {sides.map((side, i) => (
                      <div key={side.tableId} className={i === 0 ? "text-left" : "text-right order-3"}>
                        <div className="font-display text-7xl leading-none flex items-center gap-3 justify-start">
                          {i === 1 && <span className="flex-1" />}
                          {lead === i && <Crown className="w-10 h-10 text-mustard-400" />}
                          Table {side.tableNumber}
                        </div>
                        <motion.div
                          key={side.score}
                          initial={{ scale: 1.08 }}
                          animate={{ scale: 1 }}
                          className={`font-display text-[110px] leading-none mt-2 tabular-nums ${lead === i ? "text-mustard-400" : "text-cream"}`}
                        >
                          {side.score}
                        </motion.div>
                        <div className="text-xl text-cream/55 mt-1">{best(side.tableId)?.alias ?? "Waiting for drivers"}</div>
                      </div>
                    ))}
                    <div className="order-2 font-display text-6xl text-tomato">VS</div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {data && data.recent.length > 0 && (
            <div>
              <h3 className="font-mono-num text-sm uppercase tracking-[0.25em] text-cream/50 mb-3">Latest results</h3>
              <ul className="grid grid-cols-2 gap-3">
                {data.recent.map((d) => {
                  const winner = d.winnerTableId === d.challenger.tableId ? d.challenger : d.winnerTableId === d.opponent.tableId ? d.opponent : null;
                  return (
                    <li key={d.id} className="rounded-2xl bg-cream/[0.05] px-5 py-3 flex items-center justify-between text-xl">
                      <span className="font-mono-num">
                        {d.challenger.tableNumber} {d.challenger.score} – {d.opponent.score} {d.opponent.tableNumber}
                      </span>
                      <span className="text-mustard-400 font-bold">{winner ? `${winner.tableNumber} wins` : "Draw"}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {/* Rankings */}
        <aside className="space-y-8">
          <section className="rounded-3xl bg-mustard-400 text-ink p-7">
            <h2 className="font-display text-4xl flex items-center gap-3">
              <Trophy className="w-9 h-9" /> Tables tonight
            </h2>
            {!data || data.standings.length === 0 ? (
              <p className="text-xl mt-4 opacity-70">No duels yet tonight. Be the first table on the board!</p>
            ) : (
              <ol className="mt-4 space-y-2">
                {data.standings.map((s, i) => (
                  <li key={s.tableNumber} className="flex items-center justify-between rounded-2xl bg-ink/10 px-4 py-2.5 text-2xl">
                    <span className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-full bg-ink text-mustard-400 font-display flex items-center justify-center">
                        {i + 1}
                      </span>
                      <span className="font-display text-3xl">Table {s.tableNumber}</span>
                    </span>
                    <span className="font-mono-num">
                      {s.wins}W · {s.played}P
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="rounded-3xl bg-cream/[0.06] p-7">
            <h2 className="font-display text-3xl">Best runs today</h2>
            {!data || data.topRuns.length === 0 ? (
              <p className="text-lg mt-3 text-cream/55">No solo runs yet.</p>
            ) : (
              <ol className="mt-3 space-y-1.5">
                {data.topRuns.map((r, i) => (
                  <li key={`${r.guestAlias}-${i}`} className="flex items-center justify-between text-xl">
                    <span className="font-mono-num">
                      {i + 1}. {r.guestAlias} <span className="text-cream/45">· {r.tableNumber}</span>
                    </span>
                    <span className="font-display text-2xl text-mustard-400">{r.score}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}
