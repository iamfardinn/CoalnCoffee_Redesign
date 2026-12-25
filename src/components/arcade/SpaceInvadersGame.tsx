"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Crosshair, Play, RotateCcw } from "lucide-react";
import { useEventCallback } from "./useEventCallback";
import { sfx } from "@/lib/sound";

interface SpaceInvadersProps {
  paused: boolean;
  soundEnabled: boolean;
  onScoreChange: (score: number) => void;
  onGameOver: (finalScore: number) => void;
}

const W = 324;
const H = 320;

interface Invader {
  x: number;
  y: number;
  alive: boolean;
  row: number;
}

interface Bullet {
  x: number;
  y: number;
  vy: number;
}

function buildWave(wave: number): Invader[] {
  const list: Invader[] = [];
  const rows = 4;
  const cols = 7;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      list.push({
        x: 34 + c * 38,
        y: 36 + r * 28 + Math.min(24, (wave - 1) * 6),
        alive: true,
        row: r,
      });
    }
  }
  return list;
}

export function SpaceInvadersGame({
  paused,
  soundEnabled,
  onScoreChange: onScoreChangeProp,
  onGameOver: onGameOverProp,
}: SpaceInvadersProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScoreChange = useEventCallback(onScoreChangeProp);
  const onGameOver = useEventCallback(onGameOverProp);
  const [status, setStatus] = useState<"IDLE" | "PLAYING" | "GAMEOVER">("IDLE");
  const [score, setScore] = useState(0);

  const stateRef = useRef({
    shipX: W / 2,
    invaders: buildWave(1),
    invDir: 1,
    bullets: [] as Bullet[],
    enemyBullets: [] as Bullet[],
    score: 0,
    wave: 1,
    lives: 3,
    lastShot: 0,
    lastEnemyShot: 0,
    controls: { left: false, right: false, fire: false },
  });

  const statusRef = useRef(status);
  const pausedRef = useRef(paused);
  const soundRef = useRef(soundEnabled);

  useEffect(() => {
    statusRef.current = status;
    pausedRef.current = paused;
    soundRef.current = soundEnabled;
  }, [status, paused, soundEnabled]);

  const startGame = useCallback(() => {
    stateRef.current = {
      shipX: W / 2,
      invaders: buildWave(1),
      invDir: 1,
      bullets: [],
      enemyBullets: [],
      score: 0,
      wave: 1,
      lives: 3,
      lastShot: 0,
      lastEnemyShot: 0,
      controls: { left: false, right: false, fire: false },
    };
    setScore(0);
    onScoreChange(0);
    statusRef.current = "PLAYING";
    setStatus("PLAYING");
    sfx.coin(soundRef.current);
  }, [onScoreChange]);

  const fireLaser = useCallback(() => {
    const s = stateRef.current;
    const now = performance.now();
    if (statusRef.current !== "PLAYING" || pausedRef.current) return;
    if (now - s.lastShot < 240) return;
    s.lastShot = now;
    s.bullets.push({ x: s.shipX, y: H - 30, vy: -6 });
    sfx.laser(soundRef.current);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a") stateRef.current.controls.left = true;
      if (e.key === "ArrowRight" || e.key === "d") stateRef.current.controls.right = true;
      if (e.key === " " || e.key === "ArrowUp") {
        if (statusRef.current === "PLAYING" && !pausedRef.current) e.preventDefault();
        stateRef.current.controls.fire = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a") stateRef.current.controls.left = false;
      if (e.key === "ArrowRight" || e.key === "d") stateRef.current.controls.right = false;
      if (e.key === " " || e.key === "ArrowUp") stateRef.current.controls.fire = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const tick = (now: number) => {
      const s = stateRef.current;

      if (statusRef.current === "PLAYING" && !pausedRef.current) {
        if (s.controls.left) s.shipX = Math.max(18, s.shipX - 4.2);
        if (s.controls.right) s.shipX = Math.min(W - 18, s.shipX + 4.2);
        if (s.controls.fire) fireLaser();

        // Move player bullets
        s.bullets = s.bullets
          .map((b) => ({ ...b, y: b.y + b.vy }))
          .filter((b) => b.y > -10);

        // Move enemy bullets
        s.enemyBullets = s.enemyBullets
          .map((b) => ({ ...b, y: b.y + b.vy }))
          .filter((b) => b.y < H + 10);

        // Move invaders
        const aliveInvaders = s.invaders.filter((i) => i.alive);
        const speed = (0.55 + s.wave * 0.14) * (1 + (28 - aliveInvaders.length) * 0.03);
        let hitEdge = false;
        for (const inv of aliveInvaders) {
          inv.x += s.invDir * speed;
          if (inv.x >= W - 20 || inv.x <= 20) hitEdge = true;
        }
        if (hitEdge) {
          s.invDir *= -1;
          for (const inv of aliveInvaders) {
            inv.y += 10;
            if (inv.y >= H - 38) {
              statusRef.current = "GAMEOVER";
              setStatus("GAMEOVER");
              sfx.gameOver(soundRef.current);
              onGameOver(s.score);
              break;
            }
          }
        }

        // Enemy fire
        const fireInterval = Math.max(450, 1050 - s.wave * 90);
        if (aliveInvaders.length > 0 && now - s.lastEnemyShot > fireInterval) {
          s.lastEnemyShot = now;
          const shooter = aliveInvaders[Math.floor(Math.random() * aliveInvaders.length)];
          s.enemyBullets.push({ x: shooter.x, y: shooter.y + 10, vy: 3.1 + s.wave * 0.2 });
        }

        // Player bullet hits invader
        for (const b of s.bullets) {
          for (const inv of s.invaders) {
            if (!inv.alive) continue;
            if (Math.abs(b.x - inv.x) < 12 && Math.abs(b.y - inv.y) < 10) {
              inv.alive = false;
              b.y = -999;
              s.score += (4 - inv.row) * 25;
              setScore(s.score);
              onScoreChange(s.score);
              sfx.brick(soundRef.current);
              break;
            }
          }
        }

        // Enemy bullet hits player
        for (const eb of s.enemyBullets) {
          if (Math.abs(eb.x - s.shipX) < 14 && Math.abs(eb.y - (H - 22)) < 11) {
            eb.y = 9999;
            s.lives -= 1;
            if (s.lives <= 0) {
              statusRef.current = "GAMEOVER";
              setStatus("GAMEOVER");
              sfx.gameOver(soundRef.current);
              onGameOver(s.score);
            } else {
              sfx.gameOver(soundRef.current);
            }
          }
        }

        // Next wave
        if (s.invaders.every((i) => !i.alive)) {
          s.wave += 1;
          s.invaders = buildWave(s.wave);
          s.bullets = [];
          s.enemyBullets = [];
          s.score += 200;
          setScore(s.score);
          onScoreChange(s.score);
          sfx.coin(soundRef.current);
        }
      }

      // Render starfield
      ctx.fillStyle = "#060811";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      for (let i = 0; i < 24; i++) {
        const sx = (i * 53) % W;
        const sy = ((i * 89 + Math.floor(now * 0.02)) % H);
        ctx.fillRect(sx, sy, 1.5, 1.5);
      }

      // Invaders
      const colors = ["#ec4899", "#f59e0b", "#22d3ee", "#10b981"];
      for (const inv of s.invaders) {
        if (!inv.alive) continue;
        ctx.fillStyle = colors[inv.row % colors.length];
        ctx.fillRect(inv.x - 9, inv.y - 6, 18, 10);
        ctx.fillRect(inv.x - 11, inv.y - 2, 22, 5);
        ctx.fillStyle = "#060811";
        ctx.fillRect(inv.x - 5, inv.y - 4, 3, 3);
        ctx.fillRect(inv.x + 2, inv.y - 4, 3, 3);
      }

      // Ship
      ctx.save();
      ctx.fillStyle = "#22d3ee";
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(s.shipX, H - 30);
      ctx.lineTo(s.shipX + 13, H - 14);
      ctx.lineTo(s.shipX - 13, H - 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Bullets
      ctx.fillStyle = "#fbbf24";
      for (const b of s.bullets) {
        ctx.fillRect(b.x - 1.5, b.y - 6, 3, 9);
      }
      ctx.fillStyle = "#f43f5e";
      for (const eb of s.enemyBullets) {
        ctx.fillRect(eb.x - 2, eb.y - 4, 4, 8);
      }

      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.font = "bold 11px monospace";
      ctx.fillText(`WAVE ${s.wave}   LIVES ${"♥".repeat(Math.max(0, s.lives))}`, 10, 18);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [fireLaser, onGameOver, onScoreChange]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative rounded-2xl overflow-hidden border-2 border-amber-500/30 shadow-[0_0_25px_rgba(245,158,11,0.16)] arcade-surface">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="block w-[296px] h-[292px] sm:w-[324px] sm:h-[320px]"
        />
        <div className="pointer-events-none absolute inset-0 crt-scanlines opacity-35" />

        {status !== "PLAYING" && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center">
            <span className="text-xs font-mono-num uppercase tracking-widest text-amber-400 mb-1">
              {status === "GAMEOVER" ? "GAME OVER" : "SPACE INVADERS"}
            </span>
            {status === "GAMEOVER" && (
              <p className="text-2xl font-display font-bold text-cyan-300 mb-2">
                Score: {score}
              </p>
            )}
            <p className="text-xs text-slate-300 mb-4 max-w-[220px]">
              Blast incoming alien waves before they reach your table!
            </p>
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold text-sm shadow-lg active:scale-95 transition-transform"
            >
              {status === "GAMEOVER" ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              {status === "GAMEOVER" ? "Play Again" : "Start Wave"}
            </button>
          </div>
        )}
      </div>

      {/* Tactile Arcade Controls */}
      <div className="flex items-center justify-between w-full max-w-[300px] gap-3 select-none">
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Move Left"
            onPointerDown={() => (stateRef.current.controls.left = true)}
            onPointerUp={() => (stateRef.current.controls.left = false)}
            onPointerLeave={() => (stateRef.current.controls.left = false)}
            className="w-14 h-12 rounded-xl bg-slate-800/90 border border-white/10 flex items-center justify-center active:bg-amber-500/30 active:scale-95 transition"
          >
            <ArrowLeft className="w-5 h-5 text-amber-300" />
          </button>
          <button
            type="button"
            aria-label="Move Right"
            onPointerDown={() => (stateRef.current.controls.right = true)}
            onPointerUp={() => (stateRef.current.controls.right = false)}
            onPointerLeave={() => (stateRef.current.controls.right = false)}
            className="w-14 h-12 rounded-xl bg-slate-800/90 border border-white/10 flex items-center justify-center active:bg-amber-500/30 active:scale-95 transition"
          >
            <ArrowRight className="w-5 h-5 text-amber-300" />
          </button>
        </div>
        <button
          type="button"
          onPointerDown={() => {
            stateRef.current.controls.fire = true;
            fireLaser();
          }}
          onPointerUp={() => (stateRef.current.controls.fire = false)}
          onPointerLeave={() => (stateRef.current.controls.fire = false)}
          className="flex-1 h-12 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition"
        >
          <Crosshair className="w-4 h-4" /> FIRE
        </button>
      </div>
    </div>
  );
}
