"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { sfx } from "@/lib/sound";

interface RickshawRushProps {
  paused: boolean;
  soundEnabled: boolean;
  onScoreChange: (score: number) => void;
  onGameOver: (finalScore: number) => void;
}

/*
 * Rickshaw Rush: an endless top-down traffic dodger set on a busy city road.
 * The player's car is faster than everything else; the traffic is driven by a
 * small AI: vehicles keep their lane, slow down behind slower ones, signal and
 * overtake when the next lane is clear, rickshaws wobble and swerve, buses
 * barge across with a honk, and electric cars weave through the gaps.
 */

const W = 324;
const H = 340;
const SIDEWALK = 14;
const LANES = 4;
const LANE_W = (W - SIDEWALK * 2) / LANES;
const PLAYER_W = 28;
const PLAYER_H = 48;
const PLAYER_Y = H - 64;
const START_LIVES = 3;

type Kind = "rickshaw" | "cng" | "bus" | "ev";

interface KindSpec {
  w: number;
  h: number;
  /** Share of the road's speed the vehicle drives at (the player drives at 1). */
  pace: number;
  /** How quickly it slides across when changing lane. */
  steer: number;
  weight: number;
}

const KINDS: Record<Kind, KindSpec> = {
  rickshaw: { w: 24, h: 40, pace: 0.22, steer: 0.06, weight: 5 },
  cng: { w: 26, h: 40, pace: 0.42, steer: 0.09, weight: 3 },
  bus: { w: 38, h: 92, pace: 0.5, steer: 0.05, weight: 2 },
  ev: { w: 28, h: 50, pace: 0.7, steer: 0.14, weight: 2 },
};

const HOOD_COLORS = ["#ec4899", "#22d3ee", "#a855f7", "#f97316", "#10b981"];
const BUS_COLORS = ["#dc2626", "#2563eb", "#16a34a"];

interface Vehicle {
  id: number;
  kind: Kind;
  lane: number;
  x: number;
  y: number;
  /** Current pace; drops when stuck behind something slower. */
  pace: number;
  basePace: number;
  /** Lane it's moving into, while signalling or changing. */
  targetLane: number;
  /** Frames left of the blinker before it starts moving across. */
  signal: number;
  wobble: number;
  color: string;
  passed: boolean;
  spin: number;
}

interface Coin {
  x: number;
  y: number;
  taken: boolean;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const laneCenter = (lane: number) => SIDEWALK + LANE_W * lane + LANE_W / 2;

function pickKind(distance: number): Kind {
  // Buses and electric cars show up more as the run goes on
  const late = Math.min(1, distance / 6000);
  const weights: Record<Kind, number> = {
    rickshaw: KINDS.rickshaw.weight,
    cng: KINDS.cng.weight,
    bus: KINDS.bus.weight * (0.4 + late),
    ev: KINDS.ev.weight * (0.4 + late),
  };
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const k of Object.keys(weights) as Kind[]) {
    r -= weights[k];
    if (r <= 0) return k;
  }
  return "rickshaw";
}

function overlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
) {
  return Math.abs(ax - bx) * 2 < aw + bw && Math.abs(ay - by) * 2 < ah + bh;
}

function freshState() {
  return {
    x: laneCenter(1),
    targetX: laneCenter(1),
    speed: 3.2,
    distance: 0,
    score: 0,
    lives: START_LIVES,
    invincible: 0,
    shake: 0,
    vehicles: [] as Vehicle[],
    coins: [] as Coin[],
    popups: [] as Popup[],
    spawnIn: 30,
    coinIn: 120,
    dash: 0,
    nextId: 1,
    lastReported: -1,
  };
}

/* ---------- drawing ---------- */

function drawRoad(ctx: CanvasRenderingContext2D, dash: number) {
  ctx.fillStyle = "#1f2430";
  ctx.fillRect(0, 0, W, H);

  // Sidewalks with kerb stripes
  for (const sx of [0, W - SIDEWALK]) {
    ctx.fillStyle = "#3b3f4a";
    ctx.fillRect(sx, 0, SIDEWALK, H);
    for (let y = -20 + (dash % 40); y < H; y += 40) {
      ctx.fillStyle = "#facc15";
      ctx.fillRect(sx === 0 ? SIDEWALK - 4 : sx, y, 4, 20);
      ctx.fillStyle = "#111827";
      ctx.fillRect(sx === 0 ? SIDEWALK - 4 : sx, y + 20, 4, 20);
    }
  }

  // Lane dashes
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  for (let l = 1; l < LANES; l++) {
    const x = SIDEWALK + LANE_W * l - 1.5;
    for (let y = -30 + (dash % 46); y < H; y += 46) {
      ctx.fillRect(x, y, 3, 24);
    }
  }
}

function drawWheel(ctx: CanvasRenderingContext2D, x: number, y: number, w = 5, h = 9) {
  ctx.fillStyle = "#0b0b0f";
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
}

function drawRickshaw(ctx: CanvasRenderingContext2D, v: Vehicle) {
  const { w, h } = KINDS.rickshaw;
  // Front wheel and handlebar, rider
  drawWheel(ctx, 0, -h / 2 + 5, 4, 8);
  ctx.strokeStyle = "#9ca3af";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, -h / 2 + 9);
  ctx.lineTo(6, -h / 2 + 9);
  ctx.stroke();
  ctx.fillStyle = "#7c2d12";
  ctx.beginPath();
  ctx.arc(0, -h / 2 + 15, 5, 0, Math.PI * 2);
  ctx.fill();
  // Frame
  ctx.fillStyle = "#64748b";
  ctx.fillRect(-1.5, -h / 2 + 9, 3, h / 2);
  // Rear wheels
  drawWheel(ctx, -w / 2 + 1, h / 2 - 9);
  drawWheel(ctx, w / 2 - 1, h / 2 - 9);
  // Painted hood
  ctx.fillStyle = v.color;
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 2, 0, w - 4, h / 2, 6);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(-6 + i * 6, h / 4, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-w / 2 + 4, 3, w - 8, h / 2 - 6);
}

function drawCng(ctx: CanvasRenderingContext2D) {
  const { w, h } = KINDS.cng;
  drawWheel(ctx, 0, -h / 2 + 4, 5, 8);
  drawWheel(ctx, -w / 2, h / 2 - 9);
  drawWheel(ctx, w / 2, h / 2 - 9);
  ctx.fillStyle = "#16a34a";
  ctx.beginPath();
  ctx.moveTo(0, -h / 2 + 2);
  ctx.lineTo(w / 2 - 1, -h / 2 + 14);
  ctx.lineTo(w / 2 - 1, h / 2 - 2);
  ctx.lineTo(-w / 2 + 1, h / 2 - 2);
  ctx.lineTo(-w / 2 + 1, -h / 2 + 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#14532d";
  ctx.fillRect(-w / 2 + 4, -h / 2 + 16, w - 8, h - 22);
  ctx.fillStyle = "#bbf7d0";
  ctx.fillRect(-w / 2 + 6, -h / 2 + 12, w - 12, 4);
}

function drawBus(ctx: CanvasRenderingContext2D, v: Vehicle) {
  const { w, h } = KINDS.bus;
  drawWheel(ctx, -w / 2, -h / 2 + 16, 5, 12);
  drawWheel(ctx, w / 2, -h / 2 + 16, 5, 12);
  drawWheel(ctx, -w / 2, h / 2 - 18, 5, 12);
  drawWheel(ctx, w / 2, h / 2 - 18, 5, 12);
  ctx.fillStyle = v.color;
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 1, -h / 2, w - 2, h, 5);
  ctx.fill();
  // Roof panels and windscreen
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  for (let y = -h / 2 + 18; y < h / 2 - 8; y += 14) {
    ctx.fillRect(-w / 2 + 5, y, w - 10, 9);
  }
  ctx.fillStyle = "#93c5fd";
  ctx.fillRect(-w / 2 + 4, -h / 2 + 3, w - 8, 9);
  // Dents and scratches, as every city bus has
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 3, 6);
  ctx.lineTo(w / 2 - 8, 14);
  ctx.moveTo(-w / 2 + 3, -10);
  ctx.lineTo(-w / 2 + 7, -4);
  ctx.stroke();
}

function drawEv(ctx: CanvasRenderingContext2D) {
  const { w, h } = KINDS.ev;
  drawWheel(ctx, -w / 2, -h / 2 + 12);
  drawWheel(ctx, w / 2, -h / 2 + 12);
  drawWheel(ctx, -w / 2, h / 2 - 12);
  drawWheel(ctx, w / 2, h / 2 - 12);
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 1, -h / 2, w - 2, h, 11);
  ctx.fill();
  // One-piece glass roof
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 4, -h / 2 + 13, w - 8, h - 24, 7);
  ctx.fill();
  // Light bars front and back
  ctx.fillStyle = "#e0f2fe";
  ctx.fillRect(-w / 2 + 5, -h / 2 + 2, w - 10, 2);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(-w / 2 + 4, h / 2 - 3, w - 8, 2);
}

function drawPlayer(ctx: CanvasRenderingContext2D) {
  const w = PLAYER_W;
  const h = PLAYER_H;
  drawWheel(ctx, -w / 2, -h / 2 + 11);
  drawWheel(ctx, w / 2, -h / 2 + 11);
  drawWheel(ctx, -w / 2, h / 2 - 11);
  drawWheel(ctx, w / 2, h / 2 - 11);
  ctx.save();
  ctx.shadowColor = "#f97316";
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#f97316";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 1, -h / 2, w - 2, h, 8);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#1e293b";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 4, -h / 2 + 10, w - 8, 10, 3);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 4, h / 2 - 16, w - 8, 8, 3);
  ctx.fill();
  // Racing stripe and headlights
  ctx.fillStyle = "#fde68a";
  ctx.fillRect(-2, -h / 2 + 1, 4, h - 2);
  ctx.fillRect(-w / 2 + 3, -h / 2 + 1, 5, 3);
  ctx.fillRect(w / 2 - 8, -h / 2 + 1, 5, 3);
}

function drawBlinker(ctx: CanvasRenderingContext2D, v: Vehicle, frame: number) {
  if (v.targetLane === v.lane && v.signal <= 0) return;
  if (Math.floor(frame / 6) % 2 === 0) return;
  const spec = KINDS[v.kind];
  const side = v.targetLane > v.lane ? 1 : -1;
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath();
  ctx.arc((side * spec.w) / 2, -spec.h / 2 + 4, 3, 0, Math.PI * 2);
  ctx.arc((side * spec.w) / 2, spec.h / 2 - 4, 3, 0, Math.PI * 2);
  ctx.fill();
}

export function RickshawRushGame({
  paused,
  soundEnabled,
  onScoreChange,
  onGameOver,
}: RickshawRushProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<"IDLE" | "PLAYING" | "GAMEOVER">("IDLE");
  const [finalScore, setFinalScore] = useState(0);

  const stateRef = useRef(freshState());
  const statusRef = useRef(status);
  const pausedRef = useRef(paused);
  const soundRef = useRef(soundEnabled);
  // The parent passes new callbacks on every render; keep the latest in refs so the
  // game loop starts once and never restarts mid-game
  const onScoreRef = useRef(onScoreChange);
  const onOverRef = useRef(onGameOver);

  useEffect(() => {
    statusRef.current = status;
    pausedRef.current = paused;
    soundRef.current = soundEnabled;
    onScoreRef.current = onScoreChange;
    onOverRef.current = onGameOver;
  }, [status, paused, soundEnabled, onScoreChange, onGameOver]);

  const startGame = useCallback(() => {
    stateRef.current = freshState();
    onScoreChange(0);
    statusRef.current = "PLAYING";
    setStatus("PLAYING");
    sfx.horn(soundRef.current);
  }, [onScoreChange]);

  const steerLane = useCallback((dir: -1 | 1) => {
    const s = stateRef.current;
    const current = Math.round((s.targetX - SIDEWALK - LANE_W / 2) / LANE_W);
    const next = Math.max(0, Math.min(LANES - 1, current + dir));
    s.targetX = laneCenter(next);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (statusRef.current !== "PLAYING") return;
      if (e.key === "ArrowLeft" || e.key === "a") {
        e.preventDefault();
        steerLane(-1);
      }
      if (e.key === "ArrowRight" || e.key === "d") {
        e.preventDefault();
        steerLane(1);
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [steerLane]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let last = performance.now();
    let frame = 0;

    const addPopup = (x: number, y: number, text: string, color: string) => {
      stateRef.current.popups.push({ x, y, text, color, life: 45 });
    };

    const spawnVehicle = () => {
      const s = stateRef.current;
      const kind = pickKind(s.distance);
      const spec = KINDS[kind];
      // Never fill every lane near the top: always leave the player a way through
      const blocked = new Set(
        s.vehicles.filter((v) => v.y < 120).flatMap((v) => [v.lane, v.targetLane])
      );
      const free = [...Array(LANES).keys()].filter((l) => !blocked.has(l));
      if (free.length <= 1) return;
      const lane = free[Math.floor(Math.random() * free.length)];
      const basePace = spec.pace * (0.9 + Math.random() * 0.2);
      s.vehicles.push({
        id: s.nextId++,
        kind,
        lane,
        targetLane: lane,
        x: laneCenter(lane),
        y: -spec.h,
        pace: basePace,
        basePace,
        signal: 0,
        wobble: Math.random() * Math.PI * 2,
        color:
          kind === "bus"
            ? BUS_COLORS[Math.floor(Math.random() * BUS_COLORS.length)]
            : HOOD_COLORS[Math.floor(Math.random() * HOOD_COLORS.length)],
        passed: false,
        spin: 0,
      });
    };

    /** Is there room for vehicle v in lane `lane` right now? */
    const laneClear = (v: Vehicle, lane: number) => {
      if (lane < 0 || lane >= LANES) return false;
      const s = stateRef.current;
      const spec = KINDS[v.kind];
      const playerLane = Math.round((s.x - SIDEWALK - LANE_W / 2) / LANE_W);
      // Buses barge in; everyone else wants proper room
      const margin = v.kind === "bus" ? 10 : 36;
      if (
        playerLane === lane &&
        Math.abs(PLAYER_Y - v.y) < (PLAYER_H + spec.h) / 2 + margin
      ) {
        return false;
      }
      return !s.vehicles.some((o) => {
        if (o === v) return false;
        if (o.lane !== lane && o.targetLane !== lane) return false;
        return Math.abs(o.y - v.y) < (KINDS[o.kind].h + spec.h) / 2 + margin;
      });
    };

    const driveTraffic = (dt: number) => {
      const s = stateRef.current;
      for (const v of s.vehicles) {
        const spec = KINDS[v.kind];
        if (v.spin > 0) {
          v.spin += 0.25 * dt;
          v.y += s.speed * 0.6 * dt;
          continue;
        }

        // Look ahead (up the screen) in the lane we're in
        const ahead = s.vehicles
          .filter(
            (o) =>
              o !== v &&
              o.spin === 0 &&
              (o.lane === v.lane || o.targetLane === v.lane) &&
              o.y < v.y
          )
          .sort((a, b) => b.y - a.y)[0];
        const gap = ahead ? v.y - ahead.y - (KINDS[ahead.kind].h + spec.h) / 2 : Infinity;
        const blocked = ahead && gap < 46 && ahead.pace < v.pace;

        if (v.signal > 0) {
          v.signal -= dt;
          if (v.signal <= 0) {
            if (laneClear(v, v.targetLane)) v.lane = v.targetLane;
            else v.targetLane = v.lane;
          }
        } else if (v.targetLane === v.lane) {
          if (blocked) {
            // Try to overtake: left first, then right
            const options = [v.lane - 1, v.lane + 1].sort(() => Math.random() - 0.5);
            const choice = options.find((l) => laneClear(v, l));
            if (choice !== undefined && v.y > 0) {
              v.targetLane = choice;
              v.signal = v.kind === "ev" ? 14 : 34;
              if (v.kind === "bus") {
                sfx.horn(soundRef.current);
                addPopup(v.x, Math.max(20, v.y - 50), "PEEP!", "#fbbf24");
              }
            } else {
              v.pace = Math.min(v.pace, ahead!.pace);
            }
          } else {
            v.pace += (v.basePace - v.pace) * 0.02 * dt;
            // Rickshaws sometimes swerve on their own
            if (
              v.kind === "rickshaw" &&
              v.y > 30 &&
              v.y < H - 140 &&
              Math.random() < 0.004 * dt
            ) {
              const l = v.lane + (Math.random() < 0.5 ? -1 : 1);
              if (laneClear(v, l)) {
                v.targetLane = l;
                v.signal = 10;
              }
            }
          }
        }

        // Slide toward the lane centre
        const goal = laneCenter(v.lane);
        v.x += (goal - v.x) * spec.steer * dt;
        if (Math.abs(goal - v.x) < 0.5 && v.signal <= 0) v.targetLane = v.lane;

        v.wobble += 0.12 * dt;
        v.y += s.speed * (1 - v.pace) * dt;
      }
      s.vehicles = s.vehicles.filter((v) => v.y < H + 120);
    };

    const tick = (now: number) => {
      const dt = Math.min(3, (now - last) / (1000 / 60));
      last = now;
      frame++;
      const s = stateRef.current;
      const running = statusRef.current === "PLAYING" && !pausedRef.current;

      if (running) {
        s.speed = Math.min(8, 3.2 + s.distance / 1400);
        s.distance += s.speed * dt;
        s.dash += s.speed * dt;
        s.x += (s.targetX - s.x) * 0.22 * dt;
        if (s.invincible > 0) s.invincible -= dt;
        if (s.shake > 0) s.shake -= dt;

        s.spawnIn -= dt;
        if (s.spawnIn <= 0) {
          spawnVehicle();
          s.spawnIn = Math.max(18, 58 - s.distance / 160) * (0.7 + Math.random() * 0.6);
        }
        s.coinIn -= dt;
        if (s.coinIn <= 0) {
          const lane = Math.floor(Math.random() * LANES);
          s.coins.push({ x: laneCenter(lane), y: -20, taken: false });
          s.coinIn = 90 + Math.random() * 120;
        }

        driveTraffic(dt);

        for (const c of s.coins) c.y += s.speed * dt;
        s.coins = s.coins.filter((c) => !c.taken && c.y < H + 20);

        // Coins
        for (const c of s.coins) {
          if (overlaps(s.x, PLAYER_Y, PLAYER_W, PLAYER_H, c.x, c.y, 16, 16)) {
            c.taken = true;
            s.score += 50;
            addPopup(c.x, c.y, "+৳50", "#facc15");
            sfx.coin(soundRef.current);
          }
        }

        // Crashes and close calls
        for (const v of s.vehicles) {
          if (v.spin > 0) continue;
          const spec = KINDS[v.kind];
          const pad = 4;
          if (
            s.invincible <= 0 &&
            overlaps(s.x, PLAYER_Y, PLAYER_W - pad, PLAYER_H - pad, v.x, v.y, spec.w - pad, spec.h - pad)
          ) {
            v.spin = 0.01;
            s.lives -= 1;
            s.invincible = 90;
            s.shake = 14;
            sfx.crash(soundRef.current);
            addPopup(s.x, PLAYER_Y - 30, "DHAKKA!", "#f87171");
            if (s.lives <= 0) {
              const total = s.score + Math.floor(s.distance / 40);
              statusRef.current = "GAMEOVER";
              setStatus("GAMEOVER");
              setFinalScore(total);
              sfx.gameOver(soundRef.current);
              onScoreRef.current(total);
              onOverRef.current(total);
              break;
            }
            continue;
          }
          if (!v.passed && v.y - spec.h / 2 > PLAYER_Y + PLAYER_H / 2) {
            v.passed = true;
            s.score += 10;
            const sideGap = Math.abs(v.x - s.x) - (spec.w + PLAYER_W) / 2;
            if (sideGap < 10 && s.invincible <= 0) {
              s.score += 25;
              addPopup(s.x, PLAYER_Y - 34, "CLOSE CALL +25", "#22d3ee");
            }
          }
        }

        // Score = distance driven + coins + vehicles passed + close calls
        const shown = s.score + Math.floor(s.distance / 40);
        if (statusRef.current === "PLAYING" && shown !== s.lastReported && frame % 6 === 0) {
          s.lastReported = shown;
          onScoreRef.current(shown);
        }
      }

      for (const p of s.popups) {
        p.life -= running ? dt : 0;
        p.y -= running ? 0.6 * dt : 0;
      }
      s.popups = s.popups.filter((p) => p.life > 0);

      // ---------- draw ----------
      ctx.save();
      if (s.shake > 0) {
        ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
      }
      drawRoad(ctx, s.dash);

      for (const c of s.coins) {
        ctx.save();
        ctx.fillStyle = "#facc15";
        ctx.shadowColor = "#facc15";
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = "#713f12";
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("৳", c.x, c.y + 1);
      }

      for (const v of s.vehicles) {
        ctx.save();
        const sway = v.kind === "rickshaw" ? Math.sin(v.wobble) * 1.6 : 0;
        ctx.translate(v.x + sway, v.y);
        // Tilt slightly into a lane change
        const tilt = (laneCenter(v.lane) - v.x) * 0.012;
        ctx.rotate(v.spin > 0 ? v.spin : tilt);
        if (v.kind === "rickshaw") drawRickshaw(ctx, v);
        else if (v.kind === "cng") drawCng(ctx);
        else if (v.kind === "bus") drawBus(ctx, v);
        else drawEv(ctx);
        drawBlinker(ctx, v, frame);
        ctx.restore();
      }

      if (statusRef.current !== "IDLE") {
        const blink = s.invincible > 0 && Math.floor(frame / 5) % 2 === 0;
        if (!blink) {
          ctx.save();
          ctx.translate(s.x, PLAYER_Y);
          ctx.rotate((s.targetX - s.x) * 0.006);
          drawPlayer(ctx);
          ctx.restore();
        }
      }

      for (const p of s.popups) {
        ctx.globalAlpha = Math.min(1, p.life / 20);
        ctx.fillStyle = p.color;
        ctx.font = "bold 12px monospace";
        ctx.textAlign = "center";
        ctx.fillText(p.text, p.x, p.y);
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      // HUD
      ctx.fillStyle = "rgba(7,9,15,0.65)";
      ctx.fillRect(0, 0, W, 22);
      ctx.font = "bold 11px monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f87171";
      ctx.fillText("♥".repeat(Math.max(0, s.lives)), 8, 11);
      ctx.textAlign = "right";
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(`${Math.round(s.speed * 14)} km/h`, W - 8, 11);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Touch: drag to steer, or tap the left/right half to hop a lane
  const dragRef = useRef<{ startX: number; moved: boolean } | null>(null);
  const toCanvasX = (clientX: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return ((clientX - rect.left) / rect.width) * W;
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="relative rounded-2xl overflow-hidden border-2 border-orange-500/30 shadow-[0_0_25px_rgba(249,115,22,0.18)] arcade-surface touch-none select-none"
        onPointerDown={(e) => {
          dragRef.current = { startX: e.clientX, moved: false };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d || statusRef.current !== "PLAYING" || paused) return;
          if (Math.abs(e.clientX - d.startX) > 8) d.moved = true;
          if (!d.moved) return;
          const x = toCanvasX(e.clientX);
          if (x === null) return;
          stateRef.current.targetX = Math.max(
            SIDEWALK + PLAYER_W / 2,
            Math.min(W - SIDEWALK - PLAYER_W / 2, x)
          );
        }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          dragRef.current = null;
          if (!d || d.moved || statusRef.current !== "PLAYING" || paused) return;
          const x = toCanvasX(e.clientX);
          if (x === null) return;
          steerLane(x < stateRef.current.x ? -1 : 1);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="block w-[296px] h-[310px] sm:w-[324px] sm:h-[340px]"
        />

        {status !== "PLAYING" && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center">
            <span className="text-xs font-mono-num uppercase tracking-widest text-orange-400 mb-1">
              {status === "GAMEOVER" ? "GAME OVER" : "RICKSHAW RUSH"}
            </span>
            {status === "GAMEOVER" && (
              <p className="text-2xl font-display font-bold text-amber-400 mb-2">
                Score: {finalScore}
              </p>
            )}
            <p className="text-xs text-slate-300 mb-4 max-w-[230px]">
              Weave through rush-hour traffic! Rickshaws wobble, CNGs cut in, buses barge across
              with a honk and electric cars zip past. Grab ৳ coins and shave close calls. (
              {START_LIVES} lives)
            </p>
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950 font-bold text-sm shadow-lg active:scale-95 transition-transform"
            >
              {status === "GAMEOVER" ? (
                <RotateCcw className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              {status === "GAMEOVER" ? "Drive Again" : "Start Driving"}
            </button>
          </div>
        )}
      </div>
      <p className="text-[11px] text-slate-400 font-mono-num">
        Tap left/right to change lane, drag to steer, or use ← / →
      </p>
    </div>
  );
}
