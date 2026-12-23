"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, Loader2, Swords, Timer, Trophy, Users, X } from "lucide-react";
import { RickshawRushGame, type RivalGhost } from "./RickshawRushGame";
import type { DuelHandle } from "./useDuel";
import { formatTaka } from "@/lib/money";
import type { DuelDto } from "@/lib/duelRules";

function prizeLine(percent: number, maxPoisha: number) {
  if (percent <= 0) return null;
  return maxPoisha > 0 ? `${percent}% off your bill (up to ${formatTaka(maxPoisha)})` : `${percent}% off your bill`;
}

function useNow(offsetMs: number, everyMs = 250) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offsetMs);
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [offsetMs, everyMs]);
  return now;
}

function Scoreboard({ duel, myTableId }: { duel: DuelDto; myTableId: string }) {
  const me = duel.challenger.tableId === myTableId ? duel.challenger : duel.opponent;
  const them = me === duel.challenger ? duel.opponent : duel.challenger;
  const leading = me.score === them.score ? null : me.score > them.score ? "me" : "them";
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl bg-cream/[0.06] px-3 py-2">
      <div className={`text-left ${leading === "me" ? "text-mustard-400" : "text-cream"}`}>
        <div className="font-mono-num text-[10px] uppercase tracking-wider text-cream/55">Your table · {me.tableNumber}</div>
        <div className="font-display text-3xl leading-none">{me.score}</div>
      </div>
      <Swords className="w-5 h-5 text-tomato" />
      <div className={`text-right ${leading === "them" ? "text-cyan-300" : "text-cream"}`}>
        <div className="font-mono-num text-[10px] uppercase tracking-wider text-cream/55">Rival · {them.tableNumber}</div>
        <div className="font-display text-3xl leading-none">{them.score}</div>
      </div>
    </div>
  );
}

/** Memoised: the order page ticks every second, and the duel doesn't need to hear about it. */
export const DuelPanel = memo(function DuelPanel({
  duel: handle,
  alias,
  soundEnabled,
  paused,
}: {
  duel: DuelHandle;
  alias: string;
  soundEnabled: boolean;
  paused: boolean;
}) {
  const { lobby, error, busy, clockOffset, challenge, respond, cancel, reportScore, refresh, clearError } = handle;
  const now = useNow(clockOffset);
  const [myRun, setMyRun] = useState<{ duelId: string; score: number; done: boolean } | null>(null);

  const current = lobby?.current ?? null;
  const myTableId = lobby?.myTableId ?? "";
  const iAmChallenger = current?.challenger.tableId === myTableId;
  const rivalSide = current ? (iAmChallenger ? current.opponent : current.challenger) : null;

  const rival: RivalGhost | null = useMemo(() => {
    if (!current || current.status !== "LIVE" || !rivalSide || !lobby) return null;
    const r = lobby.live.find((l) => l.tableId === rivalSide.tableId);
    if (!r) return null;
    return { distance: r.distance, laneX: r.laneX, score: r.score, label: `${rivalSide.tableNumber} ${r.alias}`.slice(0, 16) };
  }, [current, rivalSide, lobby]);

  // Server times turned into this phone's clock
  const startsAt = current?.startsAt ?? null;
  const endsAt = current?.endsAt ?? null;
  const duelClock = useMemo(() => {
    if (!startsAt || !endsAt) return undefined;
    return {
      startsAtMs: new Date(startsAt).getTime() - clockOffset,
      endsAtMs: new Date(endsAt).getTime() - clockOffset,
    };
  }, [startsAt, endsAt, clockOffset]);

  const onTick = useCallback(
    (run: { score: number; distance: number; laneX: number }) => {
      if (!current) return;
      reportScore(current.id, { ...run, final: false, alias });
    },
    [current, reportScore, alias]
  );

  const onGameOver = useCallback(
    (finalScore: number) => {
      if (!current) return;
      setMyRun({ duelId: current.id, score: finalScore, done: true });
    },
    [current]
  );

  // The final report goes once, after the run ends
  useEffect(() => {
    if (!myRun?.done || !current || myRun.duelId !== current.id) return;
    reportScore(current.id, { score: myRun.score, distance: 0, laneX: 0, final: true, alias });
  }, [myRun, current, reportScore, alias]);

  if (!lobby) {
    return (
      <div className="py-16 flex flex-col items-center gap-3 text-cream/60">
        <Loader2 className="w-6 h-6 animate-spin" />
        <span className="font-mono-num text-[11px] uppercase tracking-[0.2em]">Finding tables</span>
      </div>
    );
  }

  const prize = prizeLine(lobby.prize.percent, lobby.prize.maxPoisha);
  const secondsTo = (iso: string | null) => (iso && now ? Math.ceil((new Date(iso).getTime() - now) / 1000) : null);

  const errorBox = error && (
    <div role="alert" className="rounded-xl bg-tomato/20 border border-tomato/50 px-3 py-2 text-sm flex items-start justify-between gap-2">
      <span>{error}</span>
      <button type="button" onClick={clearError} aria-label="Hide message" className="shrink-0 opacity-70 hover:opacity-100">
        <X className="w-4 h-4" />
      </button>
    </div>
  );

  // ---------- A duel in progress ----------
  if (current?.status === "LIVE") {
    const toStart = secondsTo(current.startsAt);
    const mineIsOver = myRun?.duelId === current.id && myRun.done;
    return (
      <div className="space-y-3">
        <Scoreboard duel={current} myTableId={myTableId} />
        {errorBox}
        <div className="relative flex justify-center">
          <RickshawRushGame
            key={current.id}
            big
            seed={current.seed}
            duel={duelClock}
            rival={rival}
            paused={paused}
            soundEnabled={soundEnabled}
            onScoreChange={() => {}}
            onTick={onTick}
            onGameOver={onGameOver}
          />
          <AnimatePresence>
            {toStart !== null && toStart > 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, scale: 1.4 }}
                className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
              >
                <span className="font-mono-num text-xs uppercase tracking-[0.3em] text-cream/80 bg-ink/70 px-3 py-1 rounded-full">
                  {current.challenger.tableNumber} vs {current.opponent.tableNumber}
                </span>
                <motion.span
                  key={toStart}
                  initial={{ scale: 1.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="font-display text-[120px] leading-none text-mustard-400 drop-shadow-[0_6px_0_rgba(0,0,0,0.6)]"
                >
                  {toStart}
                </motion.span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <p className="text-center text-xs text-cream/60">
          {mineIsOver
            ? "Your run is in. The result comes when the round ends."
            : "Same road for both tables. Your table's best driver counts. The blue ghost is the rival."}
        </p>
      </div>
    );
  }

  // ---------- Challenge sent / received ----------
  if (current?.status === "INVITED") {
    const left = secondsTo(current.inviteExpiresAt) ?? 0;
    if (!iAmChallenger) {
      return (
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="rounded-3xl bg-tomato text-cream p-6 text-center space-y-4"
        >
          <Swords className="w-12 h-12 mx-auto" />
          <div>
            <p className="font-mono-num text-[11px] uppercase tracking-[0.25em] text-cream/80">Challenge</p>
            <h3 className="font-display text-5xl leading-none mt-1">Table {current.challenger.tableNumber} wants a duel!</h3>
          </div>
          <p className="text-sm text-cream/85">
            90 seconds of Rickshaw Rush on the same road. Your table&apos;s best driver counts.
            {prize ? ` Winner gets ${prize}.` : ""}
          </p>
          {errorBox}
          <div className="flex gap-2 justify-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => void respond(current.id, true)}
              className="px-6 py-3 rounded-full bg-mustard-400 text-ink font-bold uppercase tracking-wider text-sm disabled:opacity-50"
            >
              Accept
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void respond(current.id, false)}
              className="px-6 py-3 rounded-full bg-ink/40 text-cream font-bold uppercase tracking-wider text-sm disabled:opacity-50"
            >
              Not now
            </button>
          </div>
          <p className="font-mono-num text-[11px] text-cream/70">Expires in {Math.max(0, left)}s</p>
        </motion.div>
      );
    }
    return (
      <div className="rounded-3xl bg-cream/[0.06] border border-cream/10 p-6 text-center space-y-3">
        <Loader2 className="w-8 h-8 mx-auto animate-spin text-mustard-400" />
        <h3 className="font-display text-3xl leading-none">Waiting for Table {current.opponent.tableNumber}</h3>
        <p className="text-sm text-cream/65">They see your challenge on their phones now.</p>
        {errorBox}
        <div className="flex items-center justify-center gap-3">
          <span className="font-mono-num text-[11px] text-cream/55">Expires in {Math.max(0, left)}s</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void cancel(current.id)}
            className="px-4 py-2 rounded-full bg-cream/10 text-cream text-[11px] font-bold uppercase tracking-wider hover:bg-cream/20"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  // ---------- Result of the last duel ----------
  const result =
    current && ["FINISHED", "DECLINED", "EXPIRED", "CANCELLED"].includes(current.status) ? current : null;

  return (
    <div className="space-y-4">
      {result && (
        <ResultCard duel={result} myTableId={myTableId} onClose={() => void refresh()} />
      )}

      <div className="rounded-2xl bg-mustard-400 text-ink px-4 py-3 flex items-center gap-3">
        <Trophy className="w-6 h-6 shrink-0" />
        <div className="text-sm leading-snug">
          <strong className="font-display text-xl leading-none block">Table vs table</strong>
          Challenge another table to 90 seconds of Rickshaw Rush.
          {prize ? <> Winner gets <strong>{prize}</strong>.</> : null}
        </div>
      </div>

      {errorBox}

      {!lobby.canDuel ? (
        <p className="rounded-2xl bg-cream/[0.06] px-4 py-6 text-center text-sm text-cream/70">
          Place your order with the table code first. Then you can challenge other tables.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {lobby.tables.map((t) => {
            const open = t.playing && !t.busy;
            return (
              <button
                key={t.id}
                type="button"
                disabled={!open || busy}
                onClick={() => void challenge(t.id)}
                className={`rounded-2xl px-3 py-3 text-left border-2 transition ${
                  open ? "border-mustard-400/60 hover:bg-mustard-400 hover:text-ink" : "border-cream/10 opacity-45"
                }`}
              >
                <span className="flex items-center justify-between">
                  <span className="font-display text-3xl leading-none">{t.tableNumber}</span>
                  {open ? <Swords className="w-4 h-4" /> : t.busy ? <Timer className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                </span>
                <span className="block font-mono-num text-[10px] uppercase tracking-wider mt-1 opacity-70">
                  {open ? "Challenge" : t.busy ? "In a duel" : "Nobody here"}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {lobby.recent.length > 0 && (
        <div>
          <h4 className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/50 mb-2">Your table&apos;s duels</h4>
          <ul className="space-y-1.5">
            {lobby.recent.map((d) => {
              const won = d.winnerTableId === myTableId;
              const draw = !d.winnerTableId;
              return (
                <li key={d.id} className="flex items-center justify-between rounded-xl bg-cream/[0.06] px-3 py-2 text-sm">
                  <span className="font-mono-num">
                    {d.challenger.tableNumber} {d.challenger.score} – {d.opponent.score} {d.opponent.tableNumber}
                  </span>
                  <span className={`font-bold text-[11px] uppercase tracking-wider ${won ? "text-mustard-400" : draw ? "text-cream/60" : "text-cream/45"}`}>
                    {won ? "Won" : draw ? "Draw" : "Lost"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
});

function ResultCard({ duel, myTableId, onClose }: { duel: DuelDto; myTableId: string; onClose: () => void }) {
  const mine = duel.challenger.tableId === myTableId ? duel.challenger : duel.opponent;
  const theirs = mine === duel.challenger ? duel.opponent : duel.challenger;
  const prize = prizeLine(duel.prizePercent, duel.prizeMaxPoisha);

  if (duel.status !== "FINISHED") {
    const text =
      duel.status === "DECLINED"
        ? `Table ${theirs.tableNumber} said not now.`
        : duel.status === "EXPIRED"
          ? "Nobody answered the challenge in time."
          : "The challenge was cancelled.";
    return (
      <div className="rounded-2xl bg-cream/[0.06] px-4 py-3 text-sm text-cream/75 flex items-center justify-between gap-2">
        {text}
        <button type="button" onClick={onClose} aria-label="Hide" className="opacity-60 hover:opacity-100">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const won = duel.winnerTableId === myTableId;
  const draw = !duel.winnerTableId;
  return (
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className={`rounded-3xl p-6 text-center space-y-2 ${won ? "bg-mustard-400 text-ink" : "bg-cream/[0.08] text-cream"}`}
    >
      {won ? <Crown className="w-12 h-12 mx-auto" /> : <Swords className="w-10 h-10 mx-auto opacity-70" />}
      <h3 className="font-display text-5xl leading-none">{won ? "You won!" : draw ? "A draw!" : `Table ${theirs.tableNumber} won`}</h3>
      <p className="font-mono-num text-lg">
        {mine.tableNumber} {mine.score} – {theirs.score} {theirs.tableNumber}
      </p>
      {won && prize && (
        <p className="text-sm font-bold">Your prize: {prize}. The waiter takes it off when you pay.</p>
      )}
      {!won && !draw && <p className="text-sm opacity-75">Challenge them again for a rematch.</p>}
    </motion.div>
  );
}
