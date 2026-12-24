"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Magnetic } from "@/components/ui/Magnetic";

/**
 * "What makes us different": the table arcade. The left column says what it is in
 * plain words; the right column shows the thing itself, a Rickshaw Rush duel between
 * two tables, with today's real best scores underneath.
 *
 * Every claim matches the arcade as built: it opens on the guest's phone after they
 * order, Rickshaw Rush duels are 90 seconds on the same seeded road, duels show on
 * the café TV, and the leaderboard starts fresh each day.
 *
 * Motion: the two rickshaws drive once when the card scrolls into view. Nothing loops.
 */

type GameId = "rickshaw" | "grind" | "invaders" | "snake" | "breaker";
type Entry = { alias: string; tableNumber: string; score: number };

/** What's in the arcade, as the left column lists it */
const LINEUP: { name: string; line: string; lead?: boolean }[] = [
  { name: "Rickshaw Rush", line: "Race another table down the same Dhaka road", lead: true },
  { name: "Night Grind", line: "Hold out against wave after wave" },
  { name: "Classics", line: "Snake, Brick Breaker and Space Invaders" },
];

/** Every game with a daily leaderboard */
const GAMES: { id: GameId; name: string }[] = [
  { id: "rickshaw", name: "Rickshaw Rush" },
  { id: "grind", name: "Night Grind" },
  { id: "invaders", name: "Space Invaders" },
  { id: "snake", name: "Snake" },
  { id: "breaker", name: "Brick Breaker" },
];

/** Our own 12×8 pixel rickshaw: hood, seat, driver and two wheels. */
function Rickshaw({ className }: { className: string }) {
  const rows = [
    "000011111100",
    "000111111110",
    "000110000110",
    "100110000110",
    "111111111111",
    "111111111111",
    "011100001110",
    "001000000100",
  ];
  return (
    <svg viewBox="0 0 12 8" className={className} shapeRendering="crispEdges" fill="currentColor" aria-hidden>
      {rows.flatMap((row, y) =>
        [...row].map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null))
      )}
    </svg>
  );
}

function tableLabel(t: string) {
  return /^\d+$/.test(t) ? `T${t}` : t;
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

/** True once the element has been on screen; used to start the race a single time. */
function useSeenOnce<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.45 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

/** One table's lane: label, road with a dashed centre line, and its rickshaw. */
function Lane({
  table,
  reach,
  tone,
  started,
  delayMs,
}: {
  table: string;
  /** How far along the road the rickshaw ends up, 0–100 */
  reach: number;
  tone: "tomato" | "mustard";
  started: boolean;
  delayMs: number;
}) {
  const color = tone === "tomato" ? "text-tomato" : "text-mustard-400";
  return (
    <div className="flex items-center gap-3 sm:gap-4">
      <span className={`w-10 shrink-0 font-pixel text-lg sm:text-xl ${color}`}>{table}</span>
      <div className="relative h-11 flex-1 rounded-xl bg-[#3a2a22] overflow-hidden">
        <span className="absolute inset-x-3 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-cream/15" />
        {/* Finish line */}
        <span className="absolute right-3 inset-y-2 w-1.5 bg-[repeating-linear-gradient(180deg,#f7efe1_0_4px,#1d130f_4px_8px)] opacity-70" />
        {/* As wide as the road, so a translate of `reach`% moves it that far along the road */}
        <div
          className="race-car absolute inset-y-0 left-2 right-14 flex items-center"
          style={{ transitionDelay: `${delayMs}ms`, transform: `translateX(${started ? reach : 0}%)` }}
        >
          <Rickshaw className={`w-10 ${color}`} />
        </div>
      </div>
    </div>
  );
}

export const ArcadeShowcase = memo(function ArcadeShowcase() {
  const board = useLeaderboard();
  const [raceRef, started] = useSeenOnce<HTMLDivElement>();

  return (
    <section id="arcade" className="fit-screen relative overflow-hidden bg-ink text-cream scroll-mt-16">
      {/* One warm glow behind the duel card */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_45%_at_78%_40%,rgba(214,47,36,0.24),transparent_70%)]"
      />

      <div className="section-pull relative w-full max-w-6xl mx-auto px-5 sm:px-8 py-20 md:py-28 lg:py-8 grid grid-cols-1 lg:grid-cols-[0.9fr_1.1fr] gap-14 lg:gap-16 items-center">
        {/* ── What it is ── */}
        <div>
          <h2 className="font-display text-[3.4rem] sm:text-7xl lg:text-[min(5.5rem,10.5vh)] leading-[0.9] text-cream">
            Every table
            <br />
            is a team
          </h2>
          <p className="mt-6 lg:mt-5 max-w-md text-[15px] leading-relaxed text-cream/75">
            Once you&apos;ve ordered, your phone turns into an arcade. Challenge another table to a 90-second
            Rickshaw Rush while the kitchen cooks. Live duels play on the café TV, so the whole room can watch.
          </p>

          <ul className="mt-9 lg:mt-6 max-w-md divide-y divide-cream/10 border-y border-cream/10">
            {LINEUP.map((g) => (
              <li key={g.name} className="grid grid-cols-[8.5rem_1fr] sm:grid-cols-[10rem_1fr] items-baseline gap-4 py-3.5">
                <span className={`font-pixel text-sm sm:text-base ${g.lead ? "text-mustard-400" : "text-cream"}`}>
                  {g.name}
                </span>
                <span className="text-[13px] leading-snug text-cream/60">{g.line}</span>
              </li>
            ))}
          </ul>

          <Magnetic className="mt-9 lg:mt-7">
            <a
              href="#menu"
              className="inline-flex items-center gap-2 rounded-full bg-tomato px-6 py-3 text-sm font-bold text-cream transition-colors hover:bg-tomato-dark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-mustard-400"
            >
              Order, then play <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
          </Magnetic>
        </div>

        {/* ── The duel card ── */}
        <div className="rounded-[28px] bg-ink-soft border border-cream/10 shadow-[0_40px_80px_-40px_rgba(0,0,0,0.9)] p-5 sm:p-7">
          <div className="flex items-baseline justify-between gap-4">
            <p className="font-pixel text-mustard-400 text-sm sm:text-base">Rickshaw Rush duel</p>
            <p className="font-mono-num text-xs text-cream/55">90 sec</p>
          </div>

          <div ref={raceRef} className="mt-6 space-y-3" role="img" aria-label="Two tables racing their rickshaws down the same road">
            <Lane table="T2" reach={72} tone="tomato" started={started} delayMs={150} />
            <Lane table="T4" reach={58} tone="mustard" started={started} delayMs={0} />
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-cream/60">
            Both tables drive the same road with the same traffic. Deliver coffee, dodge buses, honk your way
            through. Highest score at the whistle wins.
          </p>

          <div className="mt-7 rounded-2xl bg-ink/60 p-4 sm:p-5">
            <p className="text-sm font-bold text-cream">Today&apos;s best</p>
            <ol className="mt-3 space-y-2.5">
              {GAMES.map((g) => {
                const top = board?.[g.id]?.[0];
                return (
                  <li key={g.id} className="flex items-baseline gap-3 text-[13px]">
                    <span className="shrink-0 text-cream/75">{g.name}</span>
                    <span aria-hidden className="flex-1 -translate-y-1 border-b border-dotted border-cream/20" />
                    {board === null ? (
                      <span className="text-cream/40">Loading</span>
                    ) : top ? (
                      <span className="shrink-0 text-cream">
                        {tableLabel(top.tableNumber)} {top.alias}{" "}
                        <span className="font-pixel text-mustard-400">{top.score.toLocaleString()}</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-cream/45">No score yet</span>
                    )}
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-[11px] text-cream/45">The board starts fresh every morning.</p>
          </div>
        </div>
      </div>
    </section>
  );
});
