// Sound effects for the post videos (13 Dec 2026), made with code: no
// downloads and no licences, so they are entirely LiftRuna's own. Each is a
// short mono WAV written once per video folder.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const RATE = 44100;

// Small seeded random, so every video sounds the same.
function noise(seed = 7) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 31) - 1;
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-1, Math.min(1, v)) * 32767, i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const make = (seconds, fn) => Array.from({ length: Math.round(seconds * RATE) }, (_, i) => fn(i / RATE, seconds));

// Simple resonant band-pass (state-variable filter) over a sound, with a
// moving centre frequency.
function bandpass(input, freqAt, q = 2.5) {
  let low = 0, band = 0;
  return input.map((x, i) => {
    const f = 2 * Math.sin((Math.PI * Math.min(freqAt(i / RATE), RATE / 6)) / RATE);
    low += f * band;
    const high = x - low - band / q;
    band += f * high;
    return band;
  });
}

const SOUNDS = {
  // Air rushing past: noise swept up then down, for scene changes.
  whoosh() {
    const n = noise(3), d = 0.55;
    const raw = make(d, () => n());
    const swept = bandpass(raw, (t) => 300 + 4200 * Math.sin(Math.PI * Math.min(1, t / d)) ** 2, 1.6);
    return swept.map((v, i) => { const t = i / RATE; return v * 0.9 * Math.sin(Math.PI * Math.min(1, t / d)) ** 1.5; });
  },
  // A soft bubble pop, for labels and options appearing.
  pop() {
    return make(0.14, (t) => {
      const f = 900 * Math.exp(-t * 18) + 380;
      return 0.55 * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 32) * Math.min(1, t * 900);
    });
  },
  // A light tick, for each hook word landing.
  tick() {
    const n = noise(11);
    return make(0.05, (t) => (0.5 * Math.sin(2 * Math.PI * 2400 * t) + 0.25 * n()) * Math.exp(-t * 120) * Math.min(1, t * 3000));
  },
  // A punchy low hit, for the quick-fire words.
  hit() {
    const n = noise(5);
    return make(0.45, (t) => {
      const f = 55 + 110 * Math.exp(-t * 28);
      const body = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 7);
      const snap = n() * Math.exp(-t * 60) * 0.35;
      return 0.85 * (body + snap) * Math.min(1, t * 2000);
    });
  },
  // A bright rising shimmer into the end card.
  shimmer() {
    const d = 1.1;
    return make(d, (t) => {
      const env = Math.sin(Math.PI * (t / d)) ** 2 * (t < d * 0.8 ? 1 : 1 - (t - d * 0.8) / (d * 0.2));
      const f = 520 + 900 * (t / d);
      return 0.18 * env * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.5 * t) + 0.3 * Math.sin(2 * Math.PI * f * 2 * t));
    });
  },
};

// Writes every effect into dir; returns { name: file }.
export function makeSfx(dir) {
  return Object.fromEntries(
    Object.entries(SOUNDS).map(([name, fn]) => {
      const file = join(dir, `sfx-${name}.wav`);
      writeFileSync(file, wav(fn()));
      return [name, file];
    }),
  );
}
