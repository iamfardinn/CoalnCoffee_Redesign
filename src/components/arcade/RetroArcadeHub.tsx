"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Gamepad2, PauseCircle, Trophy, Volume2, VolumeX, X } from "lucide-react";
import { SnakeGame } from "./SnakeGame";
import { BrickBreakerGame } from "./BrickBreakerGame";
import { SpaceInvadersGame } from "./SpaceInvadersGame";
import { RickshawRushGame } from "./RickshawRushGame";
import { NightGrindGame } from "./NightGrindGame";
import { useCartStore } from "@/store/useCartStore";

type GameId = "grind" | "rickshaw" | "snake" | "breaker" | "invaders";

interface LeaderboardEntry {
  alias: string;
  tableNumber: string;
  score: number;
}

interface RetroArcadeHubProps {
  tableNumber: string;
  defaultAlias?: string;
  pausedByFoodReady: boolean;
  /** Full-screen arcade: bigger Rickshaw Rush canvas */
  big?: boolean;
}

/** The two big games lead; the three classics follow. */
const GAMES: Array<{ id: GameId; label: string; tag: string; emoji: string; featured?: boolean }> = [
  { id: "rickshaw", label: "Rickshaw Rush", tag: "Dhaka traffic · duel game", emoji: "🛺", featured: true },
  { id: "grind", label: "Night Grind", tag: "Survive the waves", emoji: "☕", featured: true },
  { id: "invaders", label: "Invaders", tag: "Classic", emoji: "👾" },
  { id: "snake", label: "Snake", tag: "Classic", emoji: "🐍" },
  { id: "breaker", label: "Breaker", tag: "Classic", emoji: "🧱" },
];

/** Memoised: the order page ticks every second, and the games don't need to hear about it. */
export const RetroArcadeHub = memo(function RetroArcadeHub({
  tableNumber,
  defaultAlias,
  pausedByFoodReady,
  big,
}: RetroArcadeHubProps) {
  const [activeGame, setActiveGame] = useState<GameId>("rickshaw");
  const [liveScore, setLiveScore] = useState(0);
  const [best, setBest] = useState<Partial<Record<GameId, number>>>({});
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [leaderboard, setLeaderboard] = useState<Record<string, LeaderboardEntry[]>>({});
  const { soundEnabled, toggleSound, guestAlias, setGuestAlias } = useCartStore();

  const playerAlias = (guestAlias || defaultAlias || `T${tableNumber}`).slice(0, 12);
  const game = GAMES.find((g) => g.id === activeGame)!;

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await fetch("/api/arcade/score?game=all");
      if (res.ok) {
        const data = await res.json();
        setLeaderboard(data.leaderboard || {});
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void fetchLeaderboard(), 0);
    return () => clearTimeout(t);
  }, [fetchLeaderboard]);

  const handleGameOver = useCallback(
    async (id: GameId, finalScore: number) => {
      setBest((prev) => ({ ...prev, [id]: Math.max(prev[id] ?? 0, finalScore) }));
      if (finalScore <= 0) return;
      try {
        await fetch("/api/arcade/score", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // The table number comes from the guest's session on the server
          body: JSON.stringify({ game: id, score: finalScore, guestAlias: playerAlias }),
        });
        fetchLeaderboard();
      } catch {
        // non-blocking
      }
    },
    [fetchLeaderboard, playerAlias]
  );

  const board = leaderboard[activeGame] || [];
  const gameProps = { paused: pausedByFoodReady, soundEnabled, onScoreChange: setLiveScore };

  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="relative rounded-[28px] bg-ink text-cream overflow-hidden shadow-[0_30px_60px_-30px_rgba(29,19,15,0.9)]"
    >
      {/* Cabinet header */}
      <div className="px-5 pt-5 pb-4 flex flex-wrap items-end justify-between gap-3 border-b border-cream/10">
        <div>
          <div className="flex items-center gap-2 font-mono-num text-[10px] uppercase tracking-[0.22em] text-mustard-400">
            <Gamepad2 className="w-3.5 h-3.5" /> Play while it cooks
          </div>
          <h2 className="font-display text-4xl leading-none mt-1">The arcade</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={guestAlias}
            onChange={(e) => setGuestAlias(e.target.value.toUpperCase().slice(0, 10))}
            placeholder={playerAlias}
            aria-label="Your arcade name"
            className="w-24 px-2.5 py-1.5 rounded-full bg-cream/10 border border-cream/15 text-[11px] font-mono-num text-mustard-400 placeholder:text-cream/35 focus:outline-none focus:border-mustard-400"
          />
          <button
            type="button"
            onClick={() => setShowLeaderboard((v) => !v)}
            aria-pressed={showLeaderboard}
            title="Today's leaderboard"
            className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
              showLeaderboard ? "bg-mustard-400 text-ink" : "bg-cream/10 text-cream/70 hover:text-cream"
            }`}
          >
            <Trophy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? "Mute" : "Sound on"}
            className="w-8 h-8 rounded-full bg-cream/10 text-cream/70 hover:text-cream flex items-center justify-center"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Game picker: the two big games as cards, then the classics */}
      <div className="px-4 pt-4 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          {GAMES.filter((g) => g.featured).map((g) => {
            const active = g.id === activeGame;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setActiveGame(g.id);
                  setLiveScore(0);
                  setShowLeaderboard(false);
                }}
                aria-pressed={active}
                className={`relative text-left rounded-2xl px-3 py-2.5 border-2 transition-colors ${
                  active ? "bg-mustard-400 border-mustard-400 text-ink" : "border-cream/15 hover:border-cream/40"
                }`}
              >
                <span className="absolute top-2 right-2 font-mono-num text-[8px] uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-tomato text-cream">
                  New
                </span>
                <span className="text-xl" aria-hidden>
                  {g.emoji}
                </span>
                <span className="block font-display text-xl leading-none mt-1">{g.label}</span>
                <span className={`block text-[10px] mt-0.5 ${active ? "text-ink/70" : "text-cream/50"}`}>{g.tag}</span>
              </button>
            );
          })}
        </div>
        <div className="flex gap-2">
          {GAMES.filter((g) => !g.featured).map((g) => {
            const active = g.id === activeGame;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setActiveGame(g.id);
                  setLiveScore(0);
                  setShowLeaderboard(false);
                }}
                aria-pressed={active}
                className={`flex-1 px-2 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                  active ? "bg-cream text-ink" : "bg-cream/[0.06] text-cream/60 hover:text-cream"
                }`}
              >
                <span aria-hidden>{g.emoji}</span> {g.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Score strip */}
      <div className="mx-4 mt-3 flex items-center justify-between rounded-xl bg-cream/[0.06] px-3 py-2">
        <span className="font-display text-lg leading-none">{game.label}</span>
        <span className="flex items-center gap-4 font-mono-num text-[11px]">
          <span className="text-cream/50">
            Best <span className="text-cream font-bold">{best[activeGame] ?? 0}</span>
          </span>
          <span className="text-cream/50">
            Score <span className="text-mustard-400 font-bold text-sm">{liveScore}</span>
          </span>
        </span>
      </div>

      {/* Cabinet */}
      <div className="relative p-4 flex flex-col items-center">
        <AnimatePresence mode="wait">
          {showLeaderboard ? (
            <motion.div
              key="leaderboard"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="w-full max-w-[360px] rounded-2xl bg-cream text-ink p-4"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-2xl leading-none flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-tomato" /> Today · {game.label}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLeaderboard(false)}
                  aria-label="Back to the game"
                  className="w-8 h-8 rounded-full bg-ink/10 flex items-center justify-center hover:bg-ink/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {board.length === 0 ? (
                <p className="text-sm text-ink/55 py-8 text-center">No scores yet today. Be the first on the board!</p>
              ) : (
                <ol className="space-y-1.5">
                  {board.map((row, idx) => (
                    <li
                      key={`${row.alias}-${row.tableNumber}-${idx}`}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#fffaf1] text-sm"
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`w-6 h-6 rounded-full font-mono-num text-[11px] font-bold flex items-center justify-center ${
                            idx === 0 ? "bg-mustard-400 text-ink" : idx === 1 ? "bg-ink/20" : idx === 2 ? "bg-tomato/30" : "bg-ink/10 text-ink/60"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-mono-num font-bold">{row.alias}</span>
                        <span className="font-mono-num text-[10px] text-ink/50">{row.tableNumber}</span>
                      </span>
                      <span className="font-display text-xl text-tomato">{row.score}</span>
                    </li>
                  ))}
                </ol>
              )}
            </motion.div>
          ) : (
            <motion.div
              key={activeGame}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="w-full flex justify-center"
            >
              {activeGame === "grind" && <NightGrindGame {...gameProps} onGameOver={(s) => handleGameOver("grind", s)} />}
              {activeGame === "rickshaw" && (
                <RickshawRushGame {...gameProps} big={big} onGameOver={(s) => handleGameOver("rickshaw", s)} />
              )}
              {activeGame === "snake" && <SnakeGame {...gameProps} onGameOver={(s) => handleGameOver("snake", s)} />}
              {activeGame === "breaker" && <BrickBreakerGame {...gameProps} onGameOver={(s) => handleGameOver("breaker", s)} />}
              {activeGame === "invaders" && <SpaceInvadersGame {...gameProps} onGameOver={(s) => handleGameOver("invaders", s)} />}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {pausedByFoodReady && !showLeaderboard && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mt-3 w-full max-w-[340px] rounded-full bg-emerald-400 text-cream px-4 py-2 flex items-center justify-center gap-2 text-xs font-bold"
            >
              <PauseCircle className="w-4 h-4 shrink-0" />
              Paused: your food is ready!
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
});
