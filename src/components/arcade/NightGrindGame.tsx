"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { sfx } from "@/lib/sound";

/*
 * NIGHT GRIND: an original arena-survival game. It's after closing, and the last
 * barista holds the café against waves of burnt beans, sugar cubes and stale
 * croissants. Shots fire on their own at the nearest enemy; the player only moves.
 * Fallen enemies drop beans of experience; every level-up pauses the game for a
 * choice of 1 of 3 upgrades. Every two minutes The Burnt Roast (a boss) arrives.
 */

interface NightGrindProps {
  paused: boolean;
  soundEnabled: boolean;
  onScoreChange: (score: number) => void;
  onGameOver: (finalScore: number) => void;
}

const W = 340;
const H = 440;
const WORLD = 1500;
const PLAYER_R = 11;
const MAX_ENEMIES = 150;
const BOSS_EVERY = 120; // seconds

type EnemyKind = "bean" | "cube" | "croissant" | "boss";

interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  r: number;
  dmg: number;
  flash: number;
  spoonCd: number;
  spawnCd: number;
}

interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  pierce: number;
  life: number;
  hit: number[];
}

interface Gem {
  x: number;
  y: number;
  v: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
}

interface Stats {
  shotCount: number;
  shotDmg: number;
  shotCd: number;
  pierce: number;
  ringLevel: number;
  spoons: number;
  speed: number;
  maxHp: number;
  magnet: number;
}

const ENEMY_SPEC: Record<EnemyKind, { hp: number; speed: number; r: number; dmg: number; xp: number }> = {
  bean: { hp: 14, speed: 1.15, r: 8, dmg: 7, xp: 1 },
  cube: { hp: 34, speed: 0.85, r: 10, dmg: 11, xp: 3 },
  croissant: { hp: 80, speed: 0.62, r: 13, dmg: 15, xp: 8 },
  boss: { hp: 1100, speed: 0.7, r: 30, dmg: 25, xp: 60 },
};

interface Upgrade {
  id: string;
  name: string;
  desc: (s: Stats) => string;
  emoji: string;
  available: (s: Stats) => boolean;
  apply: (s: Stats, heal: (n: number) => void) => void;
}

const UPGRADES: Upgrade[] = [
  {
    id: "double",
    name: "Double shot",
    emoji: "☕",
    desc: (s) => `Fire ${s.shotCount + 1} shots at once`,
    available: (s) => s.shotCount < 6,
    apply: (s) => (s.shotCount += 1),
  },
  {
    id: "roast",
    name: "Dark roast",
    emoji: "🔥",
    desc: () => "Shots hit 30% harder",
    available: () => true,
    apply: (s) => (s.shotDmg = Math.round(s.shotDmg * 1.3)),
  },
  {
    id: "pull",
    name: "Quick pull",
    emoji: "⚡",
    desc: () => "Fire 15% faster",
    available: (s) => s.shotCd > 9,
    apply: (s) => (s.shotCd = Math.max(8, s.shotCd * 0.85)),
  },
  {
    id: "pour",
    name: "Long pour",
    emoji: "🎯",
    desc: (s) => `Shots pierce ${s.pierce + 1} more enem${s.pierce + 1 === 1 ? "y" : "ies"}`,
    available: (s) => s.pierce < 5,
    apply: (s) => (s.pierce += 1),
  },
  {
    id: "steam",
    name: "Steam ring",
    emoji: "💨",
    desc: (s) => (s.ringLevel === 0 ? "A blast of steam hits everything around you" : "Bigger, harder steam blasts"),
    available: (s) => s.ringLevel < 5,
    apply: (s) => (s.ringLevel += 1),
  },
  {
    id: "spoon",
    name: "Spoon orbit",
    emoji: "🥄",
    desc: (s) => `${s.spoons + 1} spoon${s.spoons + 1 === 1 ? "" : "s"} circle you, striking what they touch`,
    available: (s) => s.spoons < 6,
    apply: (s) => (s.spoons += 1),
  },
  {
    id: "shoes",
    name: "Comfy shoes",
    emoji: "👟",
    desc: () => "Move 12% faster",
    available: (s) => s.speed < 3.6,
    apply: (s) => (s.speed *= 1.12),
  },
  {
    id: "mug",
    name: "Bigger mug",
    emoji: "🫖",
    desc: () => "+25 max health, and heal 25",
    available: () => true,
    apply: (s, heal) => {
      s.maxHp += 25;
      heal(25);
    },
  },
  {
    id: "magnet",
    name: "Bean magnet",
    emoji: "🧲",
    desc: () => "Pull in beans from 40% further away",
    available: (s) => s.magnet < 220,
    apply: (s) => (s.magnet *= 1.4),
  },
];

function baseStats(): Stats {
  return { shotCount: 1, shotDmg: 11, shotCd: 30, pierce: 0, ringLevel: 0, spoons: 0, speed: 2.1, maxHp: 100, magnet: 70 };
}

function freshState() {
  return {
    px: WORLD / 2,
    py: WORLD / 2,
    hp: 100,
    inv: 0,
    stats: baseStats(),
    level: 1,
    xp: 0,
    xpNeed: 6,
    kills: 0,
    time: 0,
    nextBoss: BOSS_EVERY,
    enemies: [] as Enemy[],
    shots: [] as Shot[],
    gems: [] as Gem[],
    particles: [] as Particle[],
    floats: [] as FloatText[],
    spawnIn: 40,
    shotIn: 20,
    ringIn: 60,
    ringFx: 0,
    ringFxR: 0,
    spoonAngle: 0,
    shake: 0,
    nextId: 1,
    lastScoreReport: -1,
    hitSoundIn: 0,
    bossAlert: 0,
  };
}

type GameState = ReturnType<typeof freshState>;

function score(s: GameState) {
  return s.kills * 10 + Math.floor(s.time) * 2 + (s.level - 1) * 50;
}

function pickUpgrades(stats: Stats): Upgrade[] {
  const pool = UPGRADES.filter((u) => u.available(stats));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}

/* ---------- drawing ---------- */

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, t: number) {
  const white = e.flash > 0;
  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.kind === "bean" || e.kind === "boss") {
    const wob = Math.sin(t * 0.2 + e.id) * 0.15;
    ctx.rotate(wob);
    ctx.fillStyle = white ? "#ffffff" : e.kind === "boss" ? "#2b140b" : "#5a2c14";
    ctx.beginPath();
    ctx.ellipse(0, 0, e.r * 0.8, e.r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = white ? "#ffd27a" : "#1b0c06";
    ctx.lineWidth = e.kind === "boss" ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(0, -e.r * 0.8);
    ctx.bezierCurveTo(-e.r * 0.35, -e.r * 0.2, e.r * 0.35, e.r * 0.2, 0, e.r * 0.8);
    ctx.stroke();
    // Angry eyes
    ctx.fillStyle = e.kind === "boss" ? "#ff4a2e" : "#f4b223";
    const ey = -e.r * 0.25;
    const es = e.kind === "boss" ? 4 : 1.6;
    ctx.beginPath();
    ctx.arc(-e.r * 0.32, ey, es, 0, Math.PI * 2);
    ctx.arc(e.r * 0.32, ey, es, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === "cube") {
    ctx.rotate(t * 0.02 + e.id);
    ctx.fillStyle = white ? "#ffffff" : "#efe7da";
    ctx.beginPath();
    ctx.roundRect(-e.r, -e.r, e.r * 2, e.r * 2, 3);
    ctx.fill();
    ctx.fillStyle = "rgba(29,19,15,0.15)";
    for (let i = 0; i < 4; i++) ctx.fillRect(-e.r + 3 + i * 4, -e.r + 3 + ((i * 7) % 12), 2, 2);
  } else {
    // croissant: a crescent of three lobes
    ctx.rotate(Math.sin(t * 0.05 + e.id) * 0.2);
    ctx.fillStyle = white ? "#ffffff" : "#c97a2a";
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.ellipse(i * e.r * 0.6, Math.abs(i) * e.r * 0.35, e.r * 0.55, e.r * 0.7, i * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(90,40,10,0.6)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, e.r * 0.9, e.r * 0.9, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  }
  ctx.restore();

  if (e.kind === "boss" || e.hp < e.maxHp) {
    const w = e.kind === "boss" ? 70 : e.r * 2;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 4);
    ctx.fillStyle = e.kind === "boss" ? "#ff4a2e" : "#f4b223";
    ctx.fillRect(e.x - w / 2, e.y - e.r - 9, (w * Math.max(0, e.hp)) / e.maxHp, 4);
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number, inv: number, frame: number) {
  if (inv > 0 && Math.floor(frame / 4) % 2 === 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, PLAYER_R * 0.9, PLAYER_R, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f7efe1";
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
  ctx.fill();
  // apron and cap
  ctx.fillStyle = "#d62f24";
  ctx.beginPath();
  ctx.roundRect(-PLAYER_R * 0.6, 0, PLAYER_R * 1.2, PLAYER_R * 0.85, 3);
  ctx.fill();
  ctx.fillStyle = "#1d130f";
  ctx.beginPath();
  ctx.arc(0, -PLAYER_R * 0.35, PLAYER_R * 0.75, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#f4b223";
  ctx.fillRect(-PLAYER_R * 0.75, -PLAYER_R * 0.4, PLAYER_R * 1.5, 2.5);
  ctx.restore();
}

export function NightGrindGame({ paused, soundEnabled, onScoreChange, onGameOver }: NightGrindProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<"IDLE" | "PLAYING" | "LEVELUP" | "GAMEOVER">("IDLE");
  const [choices, setChoices] = useState<Upgrade[]>([]);
  /** Snapshot for the level-up screen (level reached and each choice's description) */
  const [levelInfo, setLevelInfo] = useState<{ level: number; descs: string[] }>({ level: 1, descs: [] });
  const [summary, setSummary] = useState({ score: 0, time: 0, kills: 0, level: 1 });

  const stateRef = useRef<GameState>(freshState());
  const statusRef = useRef(status);
  const pausedRef = useRef(paused);
  const soundRef = useRef(soundEnabled);
  const keys = useRef({ up: false, down: false, left: false, right: false });
  const joy = useRef<{ active: boolean; ox: number; oy: number; x: number; y: number }>({
    active: false,
    ox: 0,
    oy: 0,
    x: 0,
    y: 0,
  });

  // The parent passes new callback functions on every render; keep the latest in refs so the
  // game loop below starts once and never restarts mid-game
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
    sfx.coin(soundRef.current);
  }, [onScoreChange]);

  const choose = useCallback((u: Upgrade) => {
    const s = stateRef.current;
    u.apply(s.stats, (n) => (s.hp = Math.min(s.stats.maxHp, s.hp + n)));
    statusRef.current = "PLAYING";
    setStatus("PLAYING");
    sfx.pop(soundRef.current);
  }, []);

  // Keyboard: WASD / arrows to move, 1-3 to pick an upgrade
  useEffect(() => {
    const set = (e: KeyboardEvent, v: boolean) => {
      const k = e.key.toLowerCase();
      const map: Record<string, keyof typeof keys.current> = {
        arrowup: "up",
        w: "up",
        arrowdown: "down",
        s: "down",
        arrowleft: "left",
        a: "left",
        arrowright: "right",
        d: "right",
      };
      const dir = map[k];
      if (dir && statusRef.current === "PLAYING") {
        keys.current[dir] = v;
        if (k.startsWith("arrow")) e.preventDefault();
      }
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    if (status !== "LEVELUP") return;
    const onKey = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1;
      if (i >= 0 && i < choices.length) choose(choices[i]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, choices, choose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let raf = 0;
    let last = performance.now();
    let frame = 0;

    const addFloat = (x: number, y: number, text: string, color: string) => {
      const s = stateRef.current;
      if (s.floats.length < 40) s.floats.push({ x, y, text, life: 36, color });
    };
    const burst = (x: number, y: number, color: string, n: number) => {
      const s = stateRef.current;
      for (let i = 0; i < n && s.particles.length < 160; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.8 + Math.random() * 2.4;
        s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 18 + Math.random() * 14, color, size: 1.5 + Math.random() * 2 });
      }
    };

    const spawn = (kind: EnemyKind, near?: { x: number; y: number }) => {
      const s = stateRef.current;
      if (s.enemies.length >= MAX_ENEMIES && kind !== "boss") return;
      const spec = ENEMY_SPEC[kind];
      let x: number;
      let y: number;
      if (near) {
        const a = Math.random() * Math.PI * 2;
        x = near.x + Math.cos(a) * 40;
        y = near.y + Math.sin(a) * 40;
      } else {
        const a = Math.random() * Math.PI * 2;
        const d = Math.hypot(W, H) / 2 + 30;
        x = s.px + Math.cos(a) * d;
        y = s.py + Math.sin(a) * d;
      }
      // Later waves are tougher
      const grow = 1 + s.time / 150;
      s.enemies.push({
        id: s.nextId++,
        kind,
        x: Math.max(10, Math.min(WORLD - 10, x)),
        y: Math.max(10, Math.min(WORLD - 10, y)),
        hp: spec.hp * (kind === "boss" ? 1 + s.time / 240 : grow),
        maxHp: spec.hp * (kind === "boss" ? 1 + s.time / 240 : grow),
        speed: spec.speed * (0.9 + Math.random() * 0.25) * (kind === "boss" ? 1 : Math.min(1.35, 1 + s.time / 600)),
        r: spec.r,
        dmg: spec.dmg,
        flash: 0,
        spoonCd: 0,
        spawnCd: 120,
      });
    };

    const hitEnemy = (e: Enemy, dmg: number, showNumber: boolean) => {
      const s = stateRef.current;
      e.hp -= dmg;
      e.flash = 5;
      if (showNumber) addFloat(e.x, e.y - e.r, String(Math.round(dmg)), "#f7efe1");
      if (s.hitSoundIn <= 0) {
        sfx.hit(soundRef.current);
        s.hitSoundIn = 5;
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(3, (now - last) / (1000 / 60));
      last = now;
      frame++;
      const s = stateRef.current;
      const running = statusRef.current === "PLAYING" && !pausedRef.current && !document.hidden;

      if (running) {
        s.time += dt / 60;
        if (s.inv > 0) s.inv -= dt;
        if (s.shake > 0) s.shake -= dt;
        if (s.hitSoundIn > 0) s.hitSoundIn -= dt;
        if (s.bossAlert > 0) s.bossAlert -= dt;

        // Move
        let mx = (keys.current.right ? 1 : 0) - (keys.current.left ? 1 : 0);
        let my = (keys.current.down ? 1 : 0) - (keys.current.up ? 1 : 0);
        if (joy.current.active) {
          const jx = joy.current.x - joy.current.ox;
          const jy = joy.current.y - joy.current.oy;
          const len = Math.hypot(jx, jy);
          if (len > 4) {
            const k = Math.min(1, len / 40);
            mx = (jx / len) * k;
            my = (jy / len) * k;
          }
        }
        const ml = Math.hypot(mx, my);
        if (ml > 1) {
          mx /= ml;
          my /= ml;
        }
        s.px = Math.max(PLAYER_R, Math.min(WORLD - PLAYER_R, s.px + mx * s.stats.speed * dt));
        s.py = Math.max(PLAYER_R, Math.min(WORLD - PLAYER_R, s.py + my * s.stats.speed * dt));

        // Spawning: waves grow over time; sugar cubes after 30s, croissants after 75s
        s.spawnIn -= dt;
        if (s.spawnIn <= 0) {
          const batch = 1 + Math.floor(s.time / 35);
          for (let i = 0; i < batch; i++) {
            const r = Math.random();
            const kind: EnemyKind =
              s.time > 75 && r < 0.18 ? "croissant" : s.time > 30 && r < 0.45 ? "cube" : "bean";
            spawn(kind);
          }
          s.spawnIn = Math.max(16, 62 - s.time * 0.3);
        }
        if (s.time >= s.nextBoss) {
          spawn("boss");
          s.nextBoss += BOSS_EVERY;
          s.bossAlert = 150;
          sfx.gameOver(soundRef.current);
        }

        // Enemies chase the barista
        for (const e of s.enemies) {
          const dx = s.px - e.x;
          const dy = s.py - e.y;
          const d = Math.hypot(dx, dy) || 1;
          e.x += (dx / d) * e.speed * dt;
          e.y += (dy / d) * e.speed * dt;
          if (e.flash > 0) e.flash -= dt;
          if (e.spoonCd > 0) e.spoonCd -= dt;
          if (e.kind === "boss") {
            e.spawnCd -= dt;
            if (e.spawnCd <= 0) {
              for (let i = 0; i < 4; i++) spawn("bean", e);
              e.spawnCd = 150;
            }
          }
          if (d < e.r + PLAYER_R && s.inv <= 0) {
            s.hp -= e.dmg;
            s.inv = 32;
            s.shake = 10;
            burst(s.px, s.py, "#d62f24", 10);
            sfx.crash(soundRef.current);
          }
        }

        // Espresso shots at the nearest enemy
        s.shotIn -= dt;
        if (s.shotIn <= 0 && s.enemies.length > 0) {
          let best: Enemy | null = null;
          let bd = 300 * 300;
          for (const e of s.enemies) {
            const d = (e.x - s.px) ** 2 + (e.y - s.py) ** 2;
            if (d < bd) {
              bd = d;
              best = e;
            }
          }
          if (best) {
            const base = Math.atan2(best.y - s.py, best.x - s.px);
            const n = s.stats.shotCount;
            for (let i = 0; i < n; i++) {
              const a = base + (i - (n - 1) / 2) * 0.16;
              s.shots.push({ x: s.px, y: s.py, vx: Math.cos(a) * 6.2, vy: Math.sin(a) * 6.2, dmg: s.stats.shotDmg, pierce: s.stats.pierce, life: 60, hit: [] });
            }
            s.shotIn = s.stats.shotCd;
          }
        }
        for (const sh of s.shots) {
          sh.x += sh.vx * dt;
          sh.y += sh.vy * dt;
          sh.life -= dt;
          for (const e of s.enemies) {
            if (sh.life <= 0) break;
            if (sh.hit.includes(e.id)) continue;
            if ((e.x - sh.x) ** 2 + (e.y - sh.y) ** 2 < (e.r + 3) ** 2) {
              hitEnemy(e, sh.dmg, true);
              sh.hit.push(e.id);
              burst(sh.x, sh.y, "#f4b223", 3);
              if (sh.pierce-- <= 0) sh.life = 0;
            }
          }
        }
        s.shots = s.shots.filter((sh) => sh.life > 0);

        // Steam ring
        if (s.stats.ringLevel > 0) {
          s.ringIn -= dt;
          if (s.ringIn <= 0) {
            const radius = 50 + s.stats.ringLevel * 14;
            const dmg = 7 + s.stats.ringLevel * 5;
            for (const e of s.enemies) {
              const dx = e.x - s.px;
              const dy = e.y - s.py;
              const d = Math.hypot(dx, dy) || 1;
              if (d < radius + e.r) {
                hitEnemy(e, dmg, false);
                if (e.kind !== "boss") {
                  e.x += (dx / d) * 14;
                  e.y += (dy / d) * 14;
                }
              }
            }
            s.ringFx = 22;
            s.ringFxR = radius;
            s.ringIn = Math.max(60, 120 - s.stats.ringLevel * 10);
          }
        }
        if (s.ringFx > 0) s.ringFx -= dt;

        // Spoons
        if (s.stats.spoons > 0) {
          s.spoonAngle += 0.07 * dt;
          for (let i = 0; i < s.stats.spoons; i++) {
            const a = s.spoonAngle + (i * Math.PI * 2) / s.stats.spoons;
            const sx = s.px + Math.cos(a) * 46;
            const sy = s.py + Math.sin(a) * 46;
            for (const e of s.enemies) {
              if (e.spoonCd > 0) continue;
              if ((e.x - sx) ** 2 + (e.y - sy) ** 2 < (e.r + 7) ** 2) {
                hitEnemy(e, 8 + s.level, false);
                e.spoonCd = 22;
              }
            }
          }
        }

        // Deaths drop beans of experience
        const alive: Enemy[] = [];
        for (const e of s.enemies) {
          if (e.hp > 0) {
            alive.push(e);
            continue;
          }
          s.kills++;
          s.gems.push({ x: e.x, y: e.y, v: ENEMY_SPEC[e.kind].xp });
          burst(e.x, e.y, e.kind === "cube" ? "#efe7da" : e.kind === "croissant" ? "#c97a2a" : "#7a3d17", e.kind === "boss" ? 40 : 8);
          if (e.kind === "boss") {
            addFloat(e.x, e.y - 30, "ROAST DEFEATED", "#f4b223");
            s.shake = 18;
            for (let i = 0; i < 12; i++) s.gems.push({ x: e.x + (Math.random() - 0.5) * 60, y: e.y + (Math.random() - 0.5) * 60, v: 5 });
          }
        }
        s.enemies = alive;

        // Collect beans
        for (const g of s.gems) {
          const dx = s.px - g.x;
          const dy = s.py - g.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < s.stats.magnet) {
            const pull = 4 + (s.stats.magnet - d) * 0.05;
            g.x += (dx / d) * pull * dt;
            g.y += (dy / d) * pull * dt;
          }
          if (d < PLAYER_R + 6) {
            s.xp += g.v;
            g.v = 0;
          }
        }
        s.gems = s.gems.filter((g) => g.v > 0);

        if (s.xp >= s.xpNeed) {
          s.xp -= s.xpNeed;
          s.level++;
          s.xpNeed = Math.round(6 + s.level * 5 + s.level * s.level * 0.6);
          sfx.levelUp(soundRef.current);
          const picks = pickUpgrades(s.stats);
          if (picks.length > 0) {
            setChoices(picks);
            setLevelInfo({ level: s.level, descs: picks.map((u) => u.desc(s.stats)) });
            statusRef.current = "LEVELUP";
            setStatus("LEVELUP");
          }
        }

        const sc = score(s);
        if (sc !== s.lastScoreReport && frame % 15 === 0) {
          s.lastScoreReport = sc;
          onScoreRef.current(sc);
        }

        if (s.hp <= 0) {
          const final = score(s);
          statusRef.current = "GAMEOVER";
          setStatus("GAMEOVER");
          setSummary({ score: final, time: Math.floor(s.time), kills: s.kills, level: s.level });
          onScoreRef.current(final);
          sfx.gameOver(soundRef.current);
          onOverRef.current(final);
        }
      }

      // Particles and floating numbers keep moving only while playing
      if (running) {
        for (const p of s.particles) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.92;
          p.vy *= 0.92;
          p.life -= dt;
        }
        s.particles = s.particles.filter((p) => p.life > 0);
        for (const f of s.floats) {
          f.y -= 0.6 * dt;
          f.life -= dt;
        }
        s.floats = s.floats.filter((f) => f.life > 0);
      }

      /* ---------- draw ---------- */
      ctx.save();
      ctx.fillStyle = "#120b08";
      ctx.fillRect(0, 0, W, H);
      const camX = s.px - W / 2 + (s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0);
      const camY = s.py - H / 2 + (s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0);
      ctx.translate(-camX, -camY);

      // Café floor: checkered tiles inside the walls
      const tile = 44;
      const x0 = Math.max(0, Math.floor(camX / tile) * tile);
      const y0 = Math.max(0, Math.floor(camY / tile) * tile);
      for (let x = x0; x < Math.min(WORLD, camX + W + tile); x += tile) {
        for (let y = y0; y < Math.min(WORLD, camY + H + tile); y += tile) {
          ctx.fillStyle = ((x + y) / tile) % 2 === 0 ? "#2b1d17" : "#251812";
          ctx.fillRect(x, y, tile, tile);
        }
      }
      ctx.strokeStyle = "#f4b223";
      ctx.lineWidth = 4;
      ctx.strokeRect(0, 0, WORLD, WORLD);

      // Beans of experience
      for (const g of s.gems) {
        ctx.fillStyle = g.v >= 5 ? "#ff9b3d" : "#f4b223";
        ctx.beginPath();
        ctx.ellipse(g.x, g.y, g.v >= 5 ? 4.5 : 3, g.v >= 5 ? 5.5 : 4, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Steam ring
      if (s.ringFx > 0) {
        const k = 1 - s.ringFx / 22;
        ctx.strokeStyle = `rgba(247,239,225,${0.55 * (1 - k)})`;
        ctx.lineWidth = 6 * (1 - k) + 1;
        ctx.beginPath();
        ctx.arc(s.px, s.py, s.ringFxR * (0.4 + 0.6 * k), 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const e of s.enemies) drawEnemy(ctx, e, frame);

      // Shots: espresso drops with a crema rim
      for (const sh of s.shots) {
        ctx.fillStyle = "#3a1a0a";
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f4b223";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Spoons
      for (let i = 0; i < s.stats.spoons; i++) {
        const a = s.spoonAngle + (i * Math.PI * 2) / s.stats.spoons;
        ctx.save();
        ctx.translate(s.px + Math.cos(a) * 46, s.py + Math.sin(a) * 46);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = "#d9d4cc";
        ctx.beginPath();
        ctx.ellipse(0, -5, 3.5, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(-1, -1, 2, 10);
        ctx.restore();
      }

      if (statusRef.current !== "IDLE") drawPlayer(ctx, s.px, s.py, s.inv, frame);

      for (const p of s.particles) {
        ctx.globalAlpha = Math.min(1, p.life / 12);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      ctx.font = "bold 11px monospace";
      ctx.textAlign = "center";
      for (const f of s.floats) {
        ctx.globalAlpha = Math.min(1, f.life / 14);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // HUD
      if (statusRef.current !== "IDLE") {
        ctx.fillStyle = "rgba(18,11,8,0.75)";
        ctx.fillRect(0, 0, W, 30);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(8, 9, 110, 10);
        ctx.fillStyle = s.hp / s.stats.maxHp < 0.3 ? "#ff4a2e" : "#d62f24";
        ctx.fillRect(8, 9, (110 * Math.max(0, s.hp)) / s.stats.maxHp, 10);
        ctx.fillStyle = "#f7efe1";
        ctx.font = "bold 9px monospace";
        ctx.textAlign = "left";
        ctx.fillText(`${Math.max(0, Math.ceil(s.hp))}/${s.stats.maxHp}`, 12, 17);
        const mm = Math.floor(s.time / 60);
        const ss = Math.floor(s.time % 60);
        ctx.font = "bold 13px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${mm}:${String(ss).padStart(2, "0")}`, W / 2 + 10, 19);
        ctx.textAlign = "right";
        ctx.font = "bold 10px monospace";
        ctx.fillStyle = "#f4b223";
        ctx.fillText(`☠ ${s.kills}`, W - 8, 19);

        // XP bar
        ctx.fillStyle = "rgba(18,11,8,0.75)";
        ctx.fillRect(0, H - 14, W, 14);
        ctx.fillStyle = "#f4b223";
        ctx.fillRect(0, H - 14, (W * s.xp) / s.xpNeed, 14);
        ctx.fillStyle = "#1d130f";
        ctx.font = "bold 9px monospace";
        ctx.textAlign = "left";
        ctx.fillText(`LV ${s.level}`, 6, H - 4);

        if (s.bossAlert > 0 && Math.floor(frame / 8) % 2 === 0) {
          ctx.fillStyle = "#ff4a2e";
          ctx.font = "bold 16px monospace";
          ctx.textAlign = "center";
          ctx.fillText("THE BURNT ROAST IS HERE", W / 2, 56);
        }

        // Virtual stick
        if (joy.current.active) {
          ctx.strokeStyle = "rgba(247,239,225,0.35)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(joy.current.ox, joy.current.oy, 40, 0, Math.PI * 2);
          ctx.stroke();
          const jx = joy.current.x - joy.current.ox;
          const jy = joy.current.y - joy.current.oy;
          const len = Math.hypot(jx, jy) || 1;
          const k = Math.min(40, len) / len;
          ctx.fillStyle = "rgba(244,178,35,0.6)";
          ctx.beginPath();
          ctx.arc(joy.current.ox + jx * k, joy.current.oy + jy * k, 14, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const toCanvas = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="relative rounded-2xl overflow-hidden border-2 border-mustard-400/40 shadow-[0_0_30px_rgba(244,178,35,0.15)] touch-none select-none"
        onPointerDown={(e) => {
          if (statusRef.current !== "PLAYING") return;
          const p = toCanvas(e);
          joy.current = { active: true, ox: p.x, oy: p.y, x: p.x, y: p.y };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!joy.current.active) return;
          const p = toCanvas(e);
          joy.current.x = p.x;
          joy.current.y = p.y;
        }}
        onPointerUp={() => (joy.current.active = false)}
        onPointerCancel={() => (joy.current.active = false)}
      >
        <canvas ref={canvasRef} width={W} height={H} className="block w-[300px] h-[388px] sm:w-[340px] sm:h-[440px]" />

        {status === "IDLE" && (
          <div className="absolute inset-0 bg-ink/85 flex flex-col items-center justify-center p-6 text-center">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.25em] text-mustard-400">After closing</span>
            <p className="font-display text-5xl leading-none text-cream mt-1">Night Grind</p>
            <p className="text-xs text-cream/70 mt-3 max-w-[250px] leading-relaxed">
              Hold the café against waves of burnt beans, sugar cubes and stale croissants. Your shots fire on their own:
              keep moving, collect beans, pick upgrades and survive The Burnt Roast.
            </p>
            <ul className="mt-3 text-[11px] text-cream/55 space-y-0.5">
              <li>Drag anywhere to move · WASD / arrows on a keyboard</li>
              <li>Level up → choose 1 of 3 upgrades (keys 1–3)</li>
            </ul>
            <button
              type="button"
              onClick={startGame}
              className="mt-5 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-mustard-400 text-ink font-bold text-sm uppercase tracking-wider active:scale-95 transition"
            >
              <Play className="w-4 h-4 fill-current" /> Open the doors
            </button>
          </div>
        )}

        {status === "LEVELUP" && (
          <div className="absolute inset-0 bg-ink/80 flex flex-col items-center justify-center p-4">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.25em] text-mustard-400">
              Level {levelInfo.level}
            </span>
            <p className="font-display text-4xl text-cream leading-none mt-1 mb-4">Pick an upgrade</p>
            <div className="w-full space-y-2">
              {choices.map((u, i) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => choose(u)}
                  className="w-full flex items-center gap-3 rounded-2xl bg-cream text-ink px-3 py-2.5 text-left hover:bg-mustard-400 active:scale-[0.98] transition"
                >
                  <span className="w-10 h-10 shrink-0 rounded-xl bg-ink flex items-center justify-center text-xl">{u.emoji}</span>
                  <span className="min-w-0">
                    <span className="block font-display text-xl leading-none">{u.name}</span>
                    <span className="block text-[11px] text-ink/65 mt-0.5">{levelInfo.descs[i]}</span>
                  </span>
                  <span className="ml-auto font-mono-num text-[10px] text-ink/40">{i + 1}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {status === "GAMEOVER" && (
          <div className="absolute inset-0 bg-ink/85 flex flex-col items-center justify-center p-6 text-center">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.25em] text-tomato">The café fell</span>
            <p className="font-display text-6xl text-mustard-400 leading-none mt-1">{summary.score}</p>
            <div className="mt-3 grid grid-cols-3 gap-4 text-cream">
              {[
                ["Survived", `${Math.floor(summary.time / 60)}:${String(summary.time % 60).padStart(2, "0")}`],
                ["Defeated", summary.kills],
                ["Level", summary.level],
              ].map(([k, v]) => (
                <div key={k as string}>
                  <div className="font-display text-2xl leading-none">{v}</div>
                  <div className="font-mono-num text-[9px] uppercase tracking-wider text-cream/50 mt-1">{k}</div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={startGame}
              className="mt-5 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-mustard-400 text-ink font-bold text-sm uppercase tracking-wider active:scale-95 transition"
            >
              <RotateCcw className="w-4 h-4" /> Another night
            </button>
          </div>
        )}
      </div>
      <p className="text-[11px] text-ink/50 font-mono-num text-center">
        Drag to move · shots fire automatically · survive as long as you can
      </p>
    </div>
  );
}
