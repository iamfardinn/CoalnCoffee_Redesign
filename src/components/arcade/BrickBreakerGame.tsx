"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { useEventCallback } from "./useEventCallback";
import { sfx } from "@/lib/sound";

interface BrickBreakerProps {
  paused: boolean;
  soundEnabled: boolean;
  onScoreChange: (score: number) => void;
  onGameOver: (finalScore: number) => void;
}

const W = 324;
const H = 340;
const PADDLE_W = 68;
const PADDLE_H = 11;
const ROWS = 5;
const COLS = 7;

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  alive: boolean;
  color: string;
  pts: number;
}

const ROW_COLORS = ["#ec4899", "#f59e0b", "#10b981", "#22d3ee", "#818cf8"];

function createBricks(): Brick[] {
  const padX = 10;
  const gap = 5;
  const bw = (W - padX * 2 - gap * (COLS - 1)) / COLS;
  const bh = 15;
  const list: Brick[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      list.push({
        x: padX + c * (bw + gap),
        y: 36 + r * (bh + gap),
        w: bw,
        h: bh,
        alive: true,
        color: ROW_COLORS[r % ROW_COLORS.length],
        pts: (ROWS - r) * 15,
      });
    }
  }
  return list;
}

export function BrickBreakerGame({
  paused,
  soundEnabled,
  onScoreChange: onScoreChangeProp,
  onGameOver: onGameOverProp,
}: BrickBreakerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScoreChange = useEventCallback(onScoreChangeProp);
  const onGameOver = useEventCallback(onGameOverProp);
  const [status, setStatus] = useState<"IDLE" | "PLAYING" | "GAMEOVER">("IDLE");
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);

  const stateRef = useRef({
    paddleX: W / 2 - PADDLE_W / 2,
    ballX: W / 2,
    ballY: H - 48,
    vx: 2.8,
    vy: -3.4,
    bricks: createBricks(),
    score: 0,
    lives: 3,
    keys: { left: false, right: false },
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
      paddleX: W / 2 - PADDLE_W / 2,
      ballX: W / 2,
      ballY: H - 48,
      vx: (Math.random() > 0.5 ? 1 : -1) * 2.8,
      vy: -3.5,
      bricks: createBricks(),
      score: 0,
      lives: 3,
      keys: { left: false, right: false },
    };
    setScore(0);
    setLives(3);
    onScoreChange(0);
    statusRef.current = "PLAYING";
    setStatus("PLAYING");
    sfx.coin(soundRef.current);
  }, [onScoreChange]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a") stateRef.current.keys.left = true;
      if (e.key === "ArrowRight" || e.key === "d") stateRef.current.keys.right = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a") stateRef.current.keys.left = false;
      if (e.key === "ArrowRight" || e.key === "d") stateRef.current.keys.right = false;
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

    const tick = () => {
      const s = stateRef.current;

      if (statusRef.current === "PLAYING" && !pausedRef.current) {
        if (s.keys.left) s.paddleX = Math.max(6, s.paddleX - 5.2);
        if (s.keys.right) s.paddleX = Math.min(W - PADDLE_W - 6, s.paddleX + 5.2);

        s.ballX += s.vx;
        s.ballY += s.vy;

        if (s.ballX <= 7 || s.ballX >= W - 7) {
          s.vx *= -1;
          s.ballX = Math.max(7, Math.min(W - 7, s.ballX));
        }
        if (s.ballY <= 7) {
          s.vy = Math.abs(s.vy);
        }

        // Paddle collision
        const paddleY = H - 24;
        if (
          s.vy > 0 &&
          s.ballY + 7 >= paddleY &&
          s.ballY - 7 <= paddleY + PADDLE_H &&
          s.ballX >= s.paddleX - 4 &&
          s.ballX <= s.paddleX + PADDLE_W + 4
        ) {
          const hitNorm = (s.ballX - (s.paddleX + PADDLE_W / 2)) / (PADDLE_W / 2);
          s.vx = hitNorm * 4.4;
          s.vy = -Math.max(3.2, Math.abs(s.vy) * 1.015);
          s.ballY = paddleY - 7;
          sfx.pop(soundRef.current);
        }

        // Brick collisions
        for (const b of s.bricks) {
          if (!b.alive) continue;
          if (
            s.ballX + 6 >= b.x &&
            s.ballX - 6 <= b.x + b.w &&
            s.ballY + 6 >= b.y &&
            s.ballY - 6 <= b.y + b.h
          ) {
            b.alive = false;
            s.vy *= -1;
            s.score += b.pts;
            setScore(s.score);
            onScoreChange(s.score);
            sfx.brick(soundRef.current);
            break;
          }
        }

        // Wave cleared
        if (s.bricks.every((b) => !b.alive)) {
          s.bricks = createBricks();
          s.score += 150;
          setScore(s.score);
          onScoreChange(s.score);
          s.ballX = W / 2;
          s.ballY = H - 48;
          s.vy = -Math.min(5.2, Math.abs(s.vy) + 0.4);
          sfx.coin(soundRef.current);
        }

        // Missed ball
        if (s.ballY > H + 12) {
          s.lives -= 1;
          setLives(s.lives);
          if (s.lives <= 0) {
            statusRef.current = "GAMEOVER";
            setStatus("GAMEOVER");
            sfx.gameOver(soundRef.current);
            onGameOver(s.score);
          } else {
            s.ballX = W / 2;
            s.ballY = H - 48;
            s.vx = (Math.random() > 0.5 ? 1 : -1) * 2.8;
            s.vy = -3.5;
          }
        }
      }

      // Draw
      ctx.fillStyle = "#07090f";
      ctx.fillRect(0, 0, W, H);

      // Bricks
      for (const b of s.bricks) {
        if (!b.alive) continue;
        ctx.save();
        ctx.fillStyle = b.color;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 3);
        ctx.fill();
        ctx.restore();
      }

      // Paddle
      ctx.save();
      ctx.fillStyle = "#22d3ee";
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.roundRect(s.paddleX, H - 24, PADDLE_W, PADDLE_H, 6);
      ctx.fill();
      ctx.restore();

      // Ball
      ctx.save();
      ctx.fillStyle = "#fbbf24";
      ctx.shadowColor = "#fbbf24";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(s.ballX, s.ballY, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Lives HUD inside canvas top
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "bold 11px monospace";
      ctx.fillText(`LIVES: ${"♥".repeat(Math.max(0, s.lives))}`, 12, 20);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onGameOver, onScoreChange]);

  const movePaddleToClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas || statusRef.current !== "PLAYING" || paused) return;
    const rect = canvas.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * W;
    stateRef.current.paddleX = Math.max(
      6,
      Math.min(W - PADDLE_W - 6, relX - PADDLE_W / 2)
    );
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="relative rounded-2xl overflow-hidden border-2 border-pink-500/30 shadow-[0_0_25px_rgba(236,72,153,0.18)] arcade-surface"
        onPointerMove={(e) => movePaddleToClientX(e.clientX)}
        onTouchMove={(e) => {
          if (e.touches[0]) movePaddleToClientX(e.touches[0].clientX);
        }}
      >
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="block w-[296px] h-[310px] sm:w-[324px] sm:h-[340px]"
        />
        <div className="pointer-events-none absolute inset-0 crt-scanlines opacity-35" />

        {status !== "PLAYING" && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center">
            <span className="text-xs font-mono-num uppercase tracking-widest text-pink-400 mb-1">
              {status === "GAMEOVER" ? "GAME OVER" : "CYBER BREAKER"}
            </span>
            {status === "GAMEOVER" && (
              <p className="text-2xl font-display font-bold text-amber-400 mb-2">
                Score: {score}
              </p>
            )}
            <p className="text-xs text-slate-300 mb-4 max-w-[220px]">
              Drag anywhere on screen to slide the paddle and shatter neon bricks! ({lives} lives)
            </p>
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-amber-500 text-slate-950 font-bold text-sm shadow-lg active:scale-95 transition-transform"
            >
              {status === "GAMEOVER" ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              {status === "GAMEOVER" ? "Play Again" : "Launch Ball"}
            </button>
          </div>
        )}
      </div>
      <p className="text-[11px] text-slate-400 font-mono-num">
        Slide finger across screen or use ← / → keys
      </p>
    </div>
  );
}
