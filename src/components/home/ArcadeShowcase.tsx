"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BrickWall, Gamepad2, Heart, Rocket, Worm } from "lucide-react";

/**
 * "What makes us different": the table arcade, styled like a retro game-over screen
 * (HUD corner brackets, pixel type, a ▶ menu selector). Every claim matches what the
 * arcade does today: three games on the guest's own phone, scores saved with the
 * table number, and a leaderboard that starts fresh each day.
 */

type GameId = "snake" | "breaker" | "invaders";
type Entry = { alias: string; tableNumber: string; score: number };

const MODES = [
  {
    label: "Play at your table",
    body: "Snake, Brick Breaker and Space Invaders are built into your table's order page. No app, no download: scan, order, press start.",
  },
  {
    label: "Play together",
    body: "Every phone at the table is a controller. Beat your friends' high score before the food lands. Loser pays for dessert.",
  },
  {
    label: "Table vs table",
    body: "Every score counts for your table. Tables battle all day for the top of the leaderboard, and it starts fresh every morning.",
  },
];

const GAMES: { id: GameId; name: string; Icon: typeof Worm; line1: string; line2: string }[] = [
  { id: "snake", name: "Snake", Icon: Worm, line1: "Eat. Grow.", line2: "Don't bite yourself." },
  { id: "breaker", name: "Brick Breaker", Icon: BrickWall, line1: "Bounce. Smash.", line2: "Clear the wall." },
  { id: "invaders", name: "Space Invaders", Icon: Rocket, line1: "Aim. Fire.", line2: "Save the planet." },
];

/** Fixed positions (not random, so server and browser render the same) */
const STARS = [
  { left: "6%", top: "8%", size: 4, color: "bg-cream", time: "2.6s", delay: "0s" },
  { left: "18%", top: "30%", size: 3, color: "bg-mustard-400", time: "3.4s", delay: "1.1s" },
  { left: "92%", top: "12%", size: 4, color: "bg-cream", time: "2.2s", delay: "0.6s" },
  { left: "84%", top: "48%", size: 3, color: "bg-tomato", time: "3s", delay: "1.8s" },
  { left: "4%", top: "52%", size: 3, color: "bg-tomato", time: "2.8s", delay: "0.3s" },
  { left: "95%", top: "66%", size: 4, color: "bg-mustard-400", time: "3.6s", delay: "2.2s" },
  { left: "12%", top: "84%", size: 4, color: "bg-cream", time: "2.4s", delay: "1.4s" },
  { left: "88%", top: "90%", size: 3, color: "bg-cream", time: "3.2s", delay: "0.9s" },
  { left: "30%", top: "4%", size: 3, color: "bg-mustard-400", time: "2.9s", delay: "2.6s" },
  { left: "70%", top: "6%", size: 3, color: "bg-cream", time: "3.8s", delay: "0.2s" },
  { left: "26%", top: "72%", size: 2, color: "bg-cream", time: "2.5s", delay: "1.6s" },
  { left: "74%", top: "80%", size: 2, color: "bg-tomato", time: "3.1s", delay: "2.9s" },
];

/** A little pixel-art blob alien (our own 9×7 sprite) */
function Invader({ className }: { className: string }) {
  const rows = [
    "001111100",
    "011111110",
    "110010011",
    "111111111",
    "111111111",
    "011000110",
    "110000011",
  ];
  return (
    <svg viewBox="0 0 9 7" className={className} shapeRendering="crispEdges" fill="currentColor">
      {rows.flatMap((row, y) =>
        [...row].map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null))
      )}
    </svg>
  );
}

function tableLabel(t: string) {
  return /^\d+$/.test(t) ? `T${t}` : t;
}

/** Dotted rule with a mark in the middle, as on the poster */
function DottedRule({ mark = "×" }: { mark?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-tomato" aria-hidden>
      <span className="flex-1 border-t-2 border-dotted border-cream/30" />
      <span className="font-pixel text-sm leading-none">{mark}</span>
      <span className="flex-1 border-t-2 border-dotted border-cream/30" />
    </div>
  );
}

/** One corner of the HUD frame */
function Corner({ className }: { className: string }) {
  return <span aria-hidden className={`absolute w-6 h-6 sm:w-8 sm:h-8 border-cream/80 ${className}`} />;
}

function useLeaderboard() {
  const [board, setBoard] = useState<Record<string, Entry[]> | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/arcade/score?game=all")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (alive && d) setBoard(d.leaderboard ?? {});
        })
        .catch(() => {});
    void load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);
  return board;
}

export function ArcadeShowcase() {
  const [selected, setSelected] = useState(0);
  const board = useLeaderboard();

  const onMenuKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => (s + 1) % MODES.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => (s + MODES.length - 1) % MODES.length);
    }
  };

  return (
    <section
      id="arcade"
      className="relative overflow-hidden text-cream scroll-mt-16 bg-[linear-gradient(180deg,#43241a_0%,#2b1d17_45%,#1d130f_100%)]"
    >
      {/* Warm "screen glow": red behind the headline, gold rising from the bottom */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_50%_22%,rgba(214,47,36,0.38),transparent_70%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_35%_at_50%_100%,rgba(244,178,35,0.2),transparent_70%)]" />
      {/* Faint pixel grid */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(247,239,225,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(247,239,225,0.045)_1px,transparent_1px)] bg-[size:28px_28px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)]" />
      {/* Light CRT scanlines */}
      <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(0,0,0,0.1)_0px,rgba(0,0,0,0.1)_1px,transparent_1px,transparent_3px)]" />
      {/* Twinkling pixel stars */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {STARS.map((s, i) => (
          <span
            key={i}
            className={`pixel-star ${s.color}`}
            style={
              {
                left: s.left,
                top: s.top,
                width: s.size,
                height: s.size,
                "--twinkle-time": s.time,
                "--twinkle-delay": s.delay,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      {/* Retro sprites floating at the sides (bigger screens) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden md:block">
        <Invader className="sprite-bob absolute left-[7%] top-[18%] w-16 text-tomato/70" />
        <Invader className="sprite-bob absolute right-[8%] top-[34%] w-12 text-mustard-400/60 [animation-delay:0.8s]" />
        <Invader className="sprite-bob absolute left-[10%] top-[62%] w-10 text-cream/30 [animation-delay:1.4s]" />
        <Invader className="sprite-bob absolute right-[11%] top-[74%] w-14 text-tomato/50 [animation-delay:0.4s]" />
      </div>

      <div className="relative max-w-3xl mx-auto px-5 sm:px-8 py-16 md:py-24">
        {/* ── The "screen": HUD frame with pixel headline and the menu ── */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          className="relative px-4 sm:px-10 pt-10 pb-8"
        >
          <Corner className="top-0 left-0 border-t-2 border-l-2" />
          <Corner className="top-0 right-0 border-t-2 border-r-2" />
          <Corner className="bottom-0 left-0 border-b-2 border-l-2" />
          <Corner className="bottom-0 right-0 border-b-2 border-r-2" />

          {/* HUD */}
          <div className="absolute top-3 left-5 sm:left-12 right-5 sm:right-12 flex items-center justify-between font-pixel text-[10px] sm:text-xs text-tomato">
            <span className="flex items-center gap-1.5">
              1UP
              <Heart className="w-3 h-3 fill-tomato" />
              <Heart className="w-3 h-3 fill-tomato" />
              <Heart className="w-3 h-3" />
              <span className="text-cream/40 tracking-[0.3em]">····</span>
            </span>
            <span className="animate-pulse">Press start</span>
          </div>

          <p className="mt-6 text-center text-[11px] sm:text-xs font-bold uppercase tracking-[0.4em] text-cream/60">
            Every table is a
          </p>
          <h2 className="mt-3 font-pixel font-bold uppercase text-center text-cream leading-[0.9] text-[17vw] sm:text-[6.5rem] md:text-[7.5rem] drop-shadow-[4px_4px_0_rgba(214,47,36,0.55)]">
            Game
            <br />
            Night
          </h2>

          {/* Game-menu selector */}
          <div className="mt-8 flex flex-col items-center">
            <ul
              role="listbox"
              aria-label="What you can do"
              tabIndex={0}
              onKeyDown={onMenuKey}
              aria-activedescendant={`arcade-mode-${selected}`}
              className="space-y-2 outline-none focus-visible:ring-2 focus-visible:ring-mustard-400 rounded-md p-1"
            >
              {MODES.map((m, i) => {
                const active = i === selected;
                return (
                  <li
                    key={m.label}
                    id={`arcade-mode-${i}`}
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setSelected(i)}
                    onClick={() => setSelected(i)}
                    className={`flex items-center gap-3 cursor-pointer font-pixel uppercase text-lg sm:text-2xl transition-colors ${
                      active ? "text-tomato" : "text-cream hover:text-cream/80"
                    }`}
                  >
                    <span className={`w-5 text-cream ${active ? "animate-pulse" : "opacity-0"}`} aria-hidden>
                      ▶
                    </span>
                    {m.label}
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 min-h-[4.5rem] max-w-md text-center">
              <AnimatePresence mode="wait">
                <motion.p
                  key={selected}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="text-sm text-cream/75 leading-relaxed"
                >
                  {MODES[selected].body}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>

          <span aria-hidden className="absolute bottom-3 right-6 sm:right-12 flex gap-1">
            <span className="w-1.5 h-1.5 bg-tomato" />
            <span className="w-1.5 h-1.5 bg-tomato" />
            <span className="w-1.5 h-1.5 bg-tomato/40" />
          </span>
        </motion.div>

        {/* ── Taglines ── */}
        <div className="mt-10 space-y-4">
          <DottedRule />
          <p className="text-center text-xs sm:text-sm font-bold uppercase tracking-[0.35em] text-cream">
            Order the food, not the wait.
          </p>
          <p className="text-center text-xs sm:text-sm font-bold uppercase tracking-[0.35em] text-tomato">
            Scan. Play. Eat.
          </p>
          <DottedRule mark={<Gamepad2 className="w-6 h-6 text-cream" />} />
        </div>

        {/* ── The three games ── */}
        <ul className="mt-8 grid grid-cols-3 divide-x-2 divide-dotted divide-cream/25">
          {GAMES.map(({ id, name, Icon, line1, line2 }) => (
            <li key={id} className="px-2 sm:px-5 flex flex-col sm:flex-row items-center sm:items-start gap-2 sm:gap-3 text-center sm:text-left">
              <Icon className="w-7 h-7 shrink-0 text-tomato" strokeWidth={1.75} />
              <div>
                <p className="font-pixel uppercase text-tomato text-[11px] sm:text-sm leading-tight">{name}</p>
                <p className="mt-1 text-[11px] sm:text-xs text-cream/70 leading-snug">
                  {line1}
                  <br />
                  {line2}
                </p>
              </div>
            </li>
          ))}
        </ul>

        {/* ── High scores (live) ── */}
        <div className="mt-12">
          <p className="text-center font-pixel uppercase text-mustard-400 text-sm sm:text-base">
            Today&apos;s high scores
          </p>
          <ol className="mt-4 mx-auto max-w-md font-pixel uppercase text-xs sm:text-sm space-y-2">
            {GAMES.map((g) => {
              const top = board?.[g.id]?.[0];
              return (
                <li key={g.id} className="flex items-baseline gap-2">
                  <span className="text-tomato shrink-0">{g.name}</span>
                  <span className="flex-1 border-b-2 border-dotted border-cream/20 translate-y-[-3px]" aria-hidden />
                  {board === null ? (
                    <span className="text-cream/40">Loading</span>
                  ) : top ? (
                    <span className="text-cream shrink-0">
                      {tableLabel(top.tableNumber)} {top.alias}{" "}
                      <span className="text-mustard-300">{top.score.toLocaleString()}</span>
                    </span>
                  ) : (
                    <span className="text-cream/50 shrink-0">Up for grabs</span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* ── Bordered "button", as on the poster ── */}
        <div className="mt-12 flex justify-center">
          <a
            href="#menu"
            className="font-pixel uppercase text-xs sm:text-sm tracking-[0.2em] text-cream border-2 border-cream/80 px-6 py-3 hover:bg-cream hover:text-ink transition-colors"
          >
            Game on. Order now
          </a>
        </div>
      </div>
    </section>
  );
}
