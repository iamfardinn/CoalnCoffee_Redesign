"use client";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = "square",
  gainVal = 0.05,
  delay = 0
) {
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(gainVal, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration);
}

export const sfx = {
  pop(enabled = true) {
    if (!enabled) return;
    playTone(540, 0.06, "sine", 0.06);
    playTone(760, 0.07, "sine", 0.05, 0.04);
  },
  coin(enabled = true) {
    if (!enabled) return;
    playTone(987.77, 0.08, "square", 0.04);
    playTone(1318.51, 0.18, "square", 0.04, 0.07);
  },
  laser(enabled = true) {
    if (!enabled) return;
    playTone(880, 0.05, "sawtooth", 0.03);
    playTone(320, 0.08, "sawtooth", 0.02, 0.03);
  },
  brick(enabled = true) {
    if (!enabled) return;
    playTone(660, 0.05, "triangle", 0.05);
  },
  gameOver(enabled = true) {
    if (!enabled) return;
    playTone(330, 0.12, "sawtooth", 0.04, 0);
    playTone(262, 0.14, "sawtooth", 0.04, 0.12);
    playTone(196, 0.24, "sawtooth", 0.04, 0.26);
  },
  foodReady(enabled = true) {
    if (!enabled) return;
    playTone(523.25, 0.12, "triangle", 0.07, 0);
    playTone(659.25, 0.12, "triangle", 0.07, 0.12);
    playTone(783.99, 0.14, "triangle", 0.07, 0.24);
    playTone(1046.5, 0.3, "triangle", 0.08, 0.38);
  },
  horn(enabled = true) {
    if (!enabled) return;
    playTone(415, 0.1, "square", 0.025, 0);
    playTone(415, 0.14, "square", 0.025, 0.14);
  },
  crash(enabled = true) {
    if (!enabled) return;
    playTone(150, 0.18, "sawtooth", 0.05, 0);
    playTone(85, 0.3, "square", 0.04, 0.05);
  },
  hit(enabled = true) {
    if (!enabled) return;
    playTone(220, 0.05, "square", 0.02, 0);
  },
  levelUp(enabled = true) {
    if (!enabled) return;
    playTone(523.25, 0.08, "square", 0.035, 0);
    playTone(783.99, 0.08, "square", 0.035, 0.08);
    playTone(1046.5, 0.16, "square", 0.035, 0.16);
  },
};
