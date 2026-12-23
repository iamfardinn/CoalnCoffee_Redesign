"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Play, RotateCcw } from "lucide-react";
import { useEventCallback } from "./useEventCallback";
import { sfx } from "@/lib/sound";

interface SnakeGameProps {
  paused: boolean;
  soundEnabled: boolean;
  onScoreChange: (score: number) => void;
  onGameOver: (finalScore: number) => void;
}

type Point = { x: number; y: number };

const GRID = 18;
const CANVAS_SIZE = 324;
const CELL = CANVAS_SIZE / GRID;

export function SnakeGame({
  paused,
  soundEnabled,
  onScoreChange: onScoreChangeProp,
  onGameOver: onGameOverProp,
}: SnakeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScoreChange = useEventCallback(onScoreChangeProp);
  const onGameOver = useEventCallback(onGameOverProp);
  const [status, setStatus] = useState<"IDLE" | "PLAYING" | "GAMEOVER">("IDLE");
  const [score, setScore] = useState(0);

  const snakeRef = useRef<Point[]>([
    { x: 8, y: 9 },
    { x: 7, y: 9 },
    { x: 6, y: 9 },
  ]);
  const dirRef = useRef<Point>({ x: 1, y: 0 });
  const nextDirRef = useRef<Point>({ x: 1, y: 0 });
  const foodRef = useRef<Point>({ x: 13, y: 9 });
  const scoreRef = useRef(0);
  const statusRef = useRef<"IDLE" | "PLAYING" | "GAMEOVER">("IDLE");
  const pausedRef = useRef(paused);
  const soundRef = useRef(soundEnabled);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const particlesRef = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }>>([]);

  useEffect(() => {
    pausedRef.current = paused;
    soundRef.current = soundEnabled;
  }, [paused, soundEnabled]);

  const spawnFood = useCallback((snake: Point[]): Point => {
    const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
    const free: Point[] = [];
    for (let x = 0; x < GRID; x++) {
      for (let y = 0; y < GRID; y++) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    return free.length > 0
      ? free[Math.floor(Math.random() * free.length)]
      : { x: 0, y: 0 };
  }, []);

  const startGame = useCallback(() => {
    const initial = [
      { x: 8, y: 9 },
      { x: 7, y: 9 },
      { x: 6, y: 9 },
    ];
    snakeRef.current = initial;
    dirRef.current = { x: 1, y: 0 };
    nextDirRef.current = { x: 1, y: 0 };
    foodRef.current = spawnFood(initial);
    particlesRef.current = [];
    scoreRef.current = 0;
    statusRef.current = "PLAYING";
    setScore(0);
    onScoreChange(0);
    setStatus("PLAYING");
    sfx.coin(soundRef.current);
  }, [onScoreChange, spawnFood]);

  const setDirection = useCallback((nx: number, ny: number) => {
    const cur = dirRef.current;
    if (cur.x + nx === 0 && cur.y + ny === 0) return;
    nextDirRef.current = { x: nx, y: ny };
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (statusRef.current !== "PLAYING" || pausedRef.current) return;
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        setDirection(0, -1);
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        setDirection(0, 1);
      } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        setDirection(-1, 0);
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        setDirection(1, 0);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [setDirection]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastStep = performance.now();

    const draw = (now: number) => {
      const speedMs = Math.max(72, 145 - Math.floor(scoreRef.current / 30) * 6);

      if (statusRef.current === "PLAYING" && !pausedRef.current && now - lastStep >= speedMs) {
        lastStep = now;
        dirRef.current = nextDirRef.current;
        const head = snakeRef.current[0];
        const nextHead = {
          x: (head.x + dirRef.current.x + GRID) % GRID,
          y: (head.y + dirRef.current.y + GRID) % GRID,
        };

        const hitSelf = snakeRef.current.some(
          (seg, idx) => idx < snakeRef.current.length - 1 && seg.x === nextHead.x && seg.y === nextHead.y
        );

        if (hitSelf) {
          statusRef.current = "GAMEOVER";
          setStatus("GAMEOVER");
          sfx.gameOver(soundRef.current);
          onGameOver(scoreRef.current);
        } else {
          const ate = nextHead.x === foodRef.current.x && nextHead.y === foodRef.current.y;
          const nextSnake = [nextHead, ...snakeRef.current];
          if (!ate) {
            nextSnake.pop();
          } else {
            scoreRef.current += 10;
            setScore(scoreRef.current);
            onScoreChange(scoreRef.current);
            sfx.pop(soundRef.current);
            const fx = foodRef.current.x * CELL + CELL / 2;
            const fy = foodRef.current.y * CELL + CELL / 2;
            for (let i = 0; i < 10; i++) {
              const angle = (Math.PI * 2 * i) / 10;
              particlesRef.current.push({
                x: fx,
                y: fy,
                vx: Math.cos(angle) * (1.2 + Math.random() * 1.5),
                vy: Math.sin(angle) * (1.2 + Math.random() * 1.5),
                life: 1,
                color: i % 2 === 0 ? "#f59e0b" : "#ec4899",
              });
            }
            foodRef.current = spawnFood(nextSnake);
          }
          snakeRef.current = nextSnake;
        }
      }

      // Render background
      ctx.fillStyle = "#07090f";
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // Subtle grid
      ctx.strokeStyle = "rgba(34, 211, 238, 0.06)";
      ctx.lineWidth = 1;
      for (let i = 1; i < GRID; i++) {
        ctx.beginPath();
        ctx.moveTo(i * CELL, 0);
        ctx.lineTo(i * CELL, CANVAS_SIZE);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * CELL);
        ctx.lineTo(CANVAS_SIZE, i * CELL);
        ctx.stroke();
      }

      // Food pulse
      const pulse = 0.78 + Math.sin(now * 0.008) * 0.16;
      const fx = foodRef.current.x * CELL + CELL / 2;
      const fy = foodRef.current.y * CELL + CELL / 2;
      ctx.save();
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.arc(fx, fy, (CELL * 0.36) * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Snake segments
      snakeRef.current.forEach((seg, idx) => {
        const isHead = idx === 0;
        const pad = isHead ? 1.5 : 2.5;
        ctx.save();
        ctx.fillStyle = isHead ? "#22d3ee" : idx % 2 === 0 ? "#10b981" : "#059669";
        if (isHead) {
          ctx.shadowColor = "#22d3ee";
          ctx.shadowBlur = 10;
        }
        ctx.beginPath();
        ctx.roundRect(
          seg.x * CELL + pad,
          seg.y * CELL + pad,
          CELL - pad * 2,
          CELL - pad * 2,
          isHead ? 5 : 4
        );
        ctx.fill();
        ctx.restore();
      });

      // Particles
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0.05);
      for (const p of particlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.life *= 0.88;
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [onGameOver, onScoreChange, spawnFood]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="relative rounded-2xl overflow-hidden border-2 border-cyan-500/30 shadow-[0_0_25px_rgba(34,211,238,0.16)] arcade-surface"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current || statusRef.current !== "PLAYING" || paused) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - touchStartRef.current.x;
          const dy = t.clientY - touchStartRef.current.y;
          if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            setDirection(dx > 0 ? 1 : -1, 0);
          } else {
            setDirection(0, dy > 0 ? 1 : -1);
          }
        }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          className="block w-[296px] h-[296px] sm:w-[324px] sm:h-[324px]"
        />
        <div className="pointer-events-none absolute inset-0 crt-scanlines opacity-35" />

        {status !== "PLAYING" && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center">
            <span className="text-xs font-mono-num uppercase tracking-widest text-cyan-400 mb-1">
              {status === "GAMEOVER" ? "GAME OVER" : "NEON SNAKE"}
            </span>
            {status === "GAMEOVER" && (
              <p className="text-2xl font-display font-bold text-amber-400 mb-3">
                Score: {score}
              </p>
            )}
            <p className="text-xs text-slate-300 mb-4 max-w-[220px]">
              Swipe on screen or use the D-pad below. Walls wrap around!
            </p>
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold text-sm shadow-lg active:scale-95 transition-transform"
            >
              {status === "GAMEOVER" ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              {status === "GAMEOVER" ? "Play Again" : "Start Game"}
            </button>
          </div>
        )}
      </div>

      {/* Tactile D-Pad */}
      <div className="grid grid-cols-3 gap-1.5 w-40 select-none">
        <div />
        <button
          type="button"
          aria-label="Up"
          onPointerDown={() => setDirection(0, -1)}
          className="h-11 rounded-xl bg-slate-800/90 border border-white/10 flex items-center justify-center active:bg-cyan-500/30 active:scale-95 transition"
        >
          <ArrowUp className="w-5 h-5 text-cyan-300" />
        </button>
        <div />
        <button
          type="button"
          aria-label="Left"
          onPointerDown={() => setDirection(-1, 0)}
          className="h-11 rounded-xl bg-slate-800/90 border border-white/10 flex items-center justify-center active:bg-cyan-500/30 active:scale-95 transition"
        >
          <ArrowLeft className="w-5 h-5 text-cyan-300" />
        </button>
        <button
          type="button"
          aria-label="Down"
          onPointerDown={() => setDirection(0, 1)}
          className="h-11 rounded-xl bg-slate-800/90 border border-white/10 flex items-center justify-center active:bg-cyan-500/30 active:scale-95 transition"
        >
          <ArrowDown className="w-5 h-5 text-cyan-300" />
        </button>
        <button
          type="button"
          aria-label="Right"
          onPointerDown={() => setDirection(1, 0)}
          className="h-11 rounded-xl bg-slate-800/90 border border-white/10 flex items-center justify-center active:bg-cyan-500/30 active:scale-95 transition"
        >
          <ArrowRight className="w-5 h-5 text-cyan-300" />
        </button>
      </div>
    </div>
  );
}
