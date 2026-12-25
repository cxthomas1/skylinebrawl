/**
 * One-shot sounds that are easier to write sample by sample than to build from WebAudio nodes: drums, struck metal,
 * glass, wood, coins, a crowd. They are computed in code the first time they are needed (or during idle time after
 * boot) and then played like any buffer, so a hit costs a handful of nodes instead of fifty oscillators.
 * Deterministic: the same bank every run.
 */

import type { FighterId } from '../sim/types';

export const BANK_RATE = 44100;
const SR = BANK_RATE;
const TAU = Math.PI * 2;

type Buf = Float32Array;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const alloc = (sec: number): Buf => new Float32Array(Math.ceil(sec * SR));

/** RBJ biquad, processed in place over [from, to). */
function filt(b: Buf, type: 'lp' | 'hp' | 'bp', f: number, q = 0.707, from = 0, to = b.length): Buf {
  const w = (TAU * Math.min(f, SR * 0.45)) / SR;
  const cs = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al;
  const a1 = (-2 * cs) / a0;
  const a2 = (1 - al) / a0;
  b0 /= a0; b1 /= a0; b2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = from; i < to; i++) {
    const x = b[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    b[i] = y;
  }
  return b;
}

/** Add an exponentially decaying sine. d = time to fall by 60 dB. */
function mode(b: Buf, f: number, amp: number, d: number, at = 0, phase = 0): void {
  if (f >= SR * 0.46) return;
  const r = Math.exp(-6.9 / (d * SR));
  const w = (TAU * f) / SR;
  const c1 = 2 * r * Math.cos(w);
  const c2 = -r * r;
  const n0 = Math.floor(at * SR);
  const n1 = Math.min(b.length, n0 + Math.ceil(d * 1.25 * SR));
  let y1 = amp * Math.sin(phase);
  let y2 = (amp * Math.sin(phase - w)) / r;
  for (let i = n0; i < n1; i++) {
    b[i] += y1;
    const y = c1 * y1 + c2 * y2;
    y2 = y1; y1 = y;
  }
}

/** Noise with an exponential decay (60 dB in d) and a linear attack. */
function hiss(b: Buf, rnd: () => number, amp: number, d: number, at = 0, attack = 0): void {
  const n0 = Math.floor(at * SR);
  const n1 = Math.min(b.length, n0 + Math.ceil((d * 1.2 + attack) * SR));
  const k = Math.exp(-6.9 / (d * SR));
  const na = Math.max(1, attack * SR);
  let e = 1;
  for (let i = n0; i < n1; i++) {
    const t = i - n0;
    const a = t < na ? t / na : (e *= k);
    b[i] += (rnd() * 2 - 1) * amp * a;
  }
}

/** Sine whose pitch falls (or rises) exponentially from f0 to f1 with time constant tc. */
function drop(b: Buf, f0: number, f1: number, tc: number, amp: number, d: number, at = 0): void {
  const n0 = Math.floor(at * SR);
  const n1 = Math.min(b.length, n0 + Math.ceil(d * 1.2 * SR));
  const k = Math.exp(-1 / (tc * SR));
  const ka = Math.exp(-6.9 / (d * SR));
  let df = f0 - f1;
  let a = amp;
  let ph = 0;
  for (let i = n0; i < n1; i++) {
    ph += (TAU * (f1 + df)) / SR;
    b[i] += Math.sin(ph) * a * Math.min(1, (i - n0) / 30);
    df *= k; a *= ka;
  }
}

function mix(dst: Buf, src: Buf, gain = 1, at = 0): void {
  const n0 = Math.floor(at * SR);
  const n = Math.min(src.length, dst.length - n0);
  for (let i = 0; i < n; i++) dst[n0 + i] += src[i] * gain;
}

const drive = (b: Buf, k: number): Buf => { for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * k); return b; };

/** Remove DC, normalise the peak, fade the tail so nothing clicks. */
function finish(b: Buf, peak = 0.95, fade = 0.012): Buf {
  let max = 0;
  let mean = 0;
  for (let i = 0; i < b.length; i++) mean += b[i];
  mean /= b.length;
  for (let i = 0; i < b.length; i++) { b[i] -= mean; const a = Math.abs(b[i]); if (a > max) max = a; }
  const g = max ? peak / max : 0;
  const n = Math.floor(fade * SR);
  for (let i = 0; i < b.length; i++) {
    const left = b.length - i;
    b[i] *= g * (left < n ? left / n : 1) * (i < 24 ? i / 24 : 1);
  }
  return b;
}

/** Struck object: partials as [ratio, amp, decay]. */
function struck(sec: number, f: number, parts: [number, number, number][], seed = 1): Buf {
  const b = alloc(sec);
  const r = rng(seed);
  for (const [ratio, amp, d] of parts) mode(b, f * ratio, amp, d, 0, r() * TAU);
  return b;
}

/** Many tiny struck pieces scattered in time. */
function scatter(b: Buf, seed: number, count: number, from: number, to: number, make: (r: () => number, at: number, k: number) => void, bias = 1): void {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const k = r() ** bias;
    make(r, from + (to - from) * k, k);
  }
}

// ───────────────────────────── recipes ─────────────────────────────

const RECIPES = {
  // ── kit ──
  kick(): Buf {
    const b = alloc(0.32);
    drop(b, 175, 49, 0.022, 1, 0.3);
    const c = alloc(0.02);
    hiss(c, rng(3), 0.5, 0.009);
    mix(b, filt(c, 'bp', 3200, 0.8), 1.1);
    return finish(drive(b, 1.7));
  },
  snare(): Buf {
    const b = alloc(0.3);
    drop(b, 265, 188, 0.012, 0.75, 0.13);
    mode(b, 338, 0.35, 0.08);
    const n = alloc(0.3);
    hiss(n, rng(4), 1, 0.2);
    filt(n, 'hp', 1500, 0.7);
    const n2 = n.slice();
    filt(n2, 'bp', 5200, 0.7);
    mix(b, n, 0.42); mix(b, n2, 0.5);
    const c = alloc(0.012);
    hiss(c, rng(5), 1, 0.006);
    mix(b, c, 0.5);
    return finish(drive(b, 1.5));
  },
  brush(): Buf {
    const b = alloc(0.22);
    hiss(b, rng(6), 1, 0.17, 0, 0.012);
    filt(b, 'bp', 4200, 0.6);
    mode(b, 210, 0.1, 0.06);
    return finish(b);
  },
  hat(): Buf {
    const b = alloc(0.09);
    hiss(b, rng(7), 0.7, 0.055);
    const r = rng(8);
    for (const f of [5340, 7210, 8130, 9470, 10900, 12600]) mode(b, f, 0.16, 0.05, 0, r() * TAU);
    return finish(filt(b, 'hp', 6800, 0.8), 0.9, 0.004);
  },
  open(): Buf {
    const b = alloc(0.42);
    hiss(b, rng(9), 0.7, 0.36);
    const r = rng(10);
    for (const f of [5340, 6120, 7210, 8130, 9470, 10900, 12600]) mode(b, f, 0.15, 0.34, 0, r() * TAU);
    return finish(filt(b, 'hp', 6000, 0.8), 0.9);
  },
  pedal(): Buf {
    const b = alloc(0.08);
    hiss(b, rng(11), 0.8, 0.05, 0, 0.004);
    mode(b, 5100, 0.2, 0.03);
    return finish(filt(b, 'bp', 5600, 0.8), 0.9, 0.004);
  },
  ride(): Buf {
    const b = alloc(0.9);
    const r = rng(12);
    for (let i = 0; i < 26; i++) mode(b, 2600 + r() * 9000, 0.05 + r() * 0.07, 0.35 + r() * 0.6, 0, r() * TAU);
    mode(b, 3270, 0.34, 0.22); mode(b, 4710, 0.24, 0.16);
    hiss(b, r, 0.22, 0.03);
    return finish(filt(b, 'hp', 2400, 0.7), 0.9, 0.1);
  },
  crash(): Buf {
    const b = alloc(1.7);
    const r = rng(13);
    hiss(b, r, 0.55, 1.35, 0, 0.003);
    for (let i = 0; i < 30; i++) mode(b, 1900 + r() * 10500, 0.05 + r() * 0.05, 0.6 + r() * 1.1, 0, r() * TAU);
    filt(b, 'hp', 2600, 0.7);
    return finish(b, 0.9, 0.3);
  },
  rim(): Buf {
    const b = struck(0.07, 1, [[520, 0.5, 0.035], [1710, 1, 0.03], [2630, 0.5, 0.018]], 14);
    hiss(b, rng(15), 0.3, 0.004);
    return finish(b, 0.9, 0.004);
  },
  snap(): Buf {
    const b = alloc(0.16);
    const r = rng(16);
    hiss(b, r, 0.35, 0.012); hiss(b, r, 1, 0.055, 0.011);
    filt(b, 'bp', 2050, 1.7);
    mode(b, 1580, 0.12, 0.05, 0.011);
    return finish(b);
  },
  shaker(): Buf {
    const b = alloc(0.09);
    hiss(b, rng(17), 1, 0.05, 0, 0.018);
    return finish(filt(b, 'bp', 7400, 0.9), 0.9, 0.004);
  },
  tamb(): Buf {
    const b = alloc(0.2);
    scatter(b, 18, 26, 0, 0.05, (r, at) => mode(b, 5200 + r() * 7200, 0.12 + r() * 0.2, 0.05 + r() * 0.12, at));
    hiss(b, rng(19), 0.12, 0.05);
    return finish(filt(b, 'hp', 4600, 0.7));
  },
  clap(): Buf {
    const b = alloc(0.24);
    const r = rng(20);
    for (const at of [0, 0.011, 0.023]) hiss(b, r, 0.8, 0.018, at);
    hiss(b, r, 0.9, 0.15, 0.03);
    return finish(filt(b, 'bp', 1500, 0.9));
  },
  tomH(): Buf { return tom(205, 21); },
  tomM(): Buf { return tom(150, 22); },
  tomL(): Buf { return tom(104, 23); },
  congaH(): Buf { return conga(345, 24); },
  congaL(): Buf { return conga(228, 25); },
  /** Finger noise for basses. */
  pick(): Buf {
    const b = alloc(0.03);
    hiss(b, rng(26), 1, 0.014);
    return finish(filt(b, 'bp', 2400, 0.9), 0.9, 0.004);
  },

  // ── impacts ──
  /** Dry snap that says "contact". */
  crack(): Buf {
    const b = alloc(0.14);
    const r = rng(30);
    hiss(b, r, 1, 0.012); hiss(b, r, 0.5, 0.07, 0.003);
    mode(b, 890, 0.5, 0.05); mode(b, 1420, 0.6, 0.035); mode(b, 2310, 0.4, 0.022);
    filt(b, 'hp', 380, 0.7);
    return finish(drive(b, 2.6));
  },
  /** Padded body noise under a hit. */
  body(): Buf {
    const b = alloc(0.26);
    hiss(b, rng(31), 1, 0.2);
    filt(b, 'lp', 620, 0.8);
    drop(b, 210, 90, 0.02, 0.5, 0.14);
    return finish(drive(b, 2.2));
  },
  /** Distant explosion rolling between buildings. */
  boom(): Buf {
    const b = alloc(1.9);
    const r = rng(32);
    hiss(b, r, 1, 1.5, 0, 0.004);
    filt(b, 'lp', 300, 0.6);
    const top = alloc(0.7);
    hiss(top, r, 0.5, 0.45);
    filt(top, 'lp', 1700, 0.6);
    mix(b, top, 0.55);
    for (let i = 0; i < b.length; i++) b[i] *= 2.4;
    drop(b, 128, 34, 0.07, 1.15, 1.25);
    for (const [at, g] of [[0.19, 0.3], [0.37, 0.19], [0.61, 0.11]] as const) {
      const e = alloc(0.5); hiss(e, r, g, 0.4); mix(b, filt(e, 'lp', 520, 0.7), 2, at);
    }
    return finish(drive(b, 1.5), 0.95, 0.4);
  },
  /** Struck anchor: long, low, inharmonic. */
  clang(): Buf {
    const b = struck(1.5, 262, [
      [1, 0.6, 1.3], [1.47, 0.7, 1.2], [2.09, 0.55, 1.0], [2.56, 0.6, 0.9], [3.39, 0.5, 0.75], [4.08, 0.42, 0.6],
      [5.23, 0.4, 0.5], [6.77, 0.34, 0.4], [8.21, 0.28, 0.3], [10.4, 0.24, 0.22], [13.1, 0.2, 0.16], [16.7, 0.16, 0.1],
      [1.012, 0.4, 1.3], [2.58, 0.4, 0.9],
    ], 33);
    hiss(b, rng(34), 0.7, 0.012);
    return finish(drive(b, 0.8), 0.95, 0.2);
  },
  /** Blade on blade. */
  steel(): Buf {
    const b = struck(0.7, 1, [
      [2130, 0.4, 0.5], [2870, 0.55, 0.6], [4310, 0.6, 0.5], [5480, 0.5, 0.4], [6950, 0.4, 0.3], [8420, 0.35, 0.22], [10150, 0.25, 0.16], [2905, 0.4, 0.55],
    ], 35);
    const s = alloc(0.16);
    hiss(s, rng(36), 1, 0.1, 0, 0.006);
    mix(b, filt(s, 'bp', 6200, 1.2), 1.3);
    return finish(b, 0.95, 0.15);
  },
  /** Struck lens: glassy, tuned to C. */
  glass(): Buf {
    const b = struck(1.1, 1046.5, [
      [1, 0.8, 0.9], [1.003, 0.4, 0.85], [2.32, 0.45, 0.6], [2.76, 0.3, 0.5], [4.25, 0.35, 0.34], [5.4, 0.22, 0.24], [6.63, 0.2, 0.16], [8.93, 0.12, 0.1],
    ], 37);
    hiss(b, rng(38), 0.18, 0.006);
    return finish(b, 0.95, 0.2);
  },
  /** A pane coming apart. */
  shatter(): Buf {
    const b = alloc(1.0);
    const r = rng(39);
    hiss(b, r, 0.9, 0.05); hiss(b, r, 0.35, 0.3, 0.005);
    filt(b, 'hp', 2300, 0.7);
    scatter(b, 40, 64, 0, 0.62, (q, at, k) => mode(b, 1900 + q() * 7800, (0.1 + q() * 0.42) * (1 - k * 0.75), 0.05 + q() * 0.22, at, q() * TAU), 1.9);
    return finish(drive(b, 1.2), 0.95, 0.15);
  },
  /** Gear teeth. */
  ratchet(): Buf {
    const b = alloc(0.22);
    const r = rng(41);
    let at = 0;
    for (let i = 0; i < 7; i++) {
      const g = 1 - i * 0.1;
      mode(b, 1750 + r() * 160, 0.6 * g, 0.022, at); mode(b, 3120 + r() * 300, 0.55 * g, 0.016, at); mode(b, 5200, 0.35 * g, 0.01, at);
      hiss(b, r, 0.4 * g, 0.004, at);
      at += 0.0165 + i * 0.0022;
    }
    mode(b, 640, 0.3, 0.06);
    return finish(b, 0.95, 0.01);
  },
  /** Gavel on its block: hard wood, short room. */
  knock(): Buf {
    const b = struck(0.3, 1, [[214, 0.7, 0.1], [392, 1, 0.09], [655, 0.8, 0.065], [1110, 0.7, 0.045], [1840, 0.5, 0.028], [2890, 0.3, 0.016]], 42);
    const r = rng(43);
    hiss(b, r, 0.7, 0.005);
    for (const [at, g] of [[0.021, 0.16], [0.037, 0.12], [0.058, 0.08]] as const) { mode(b, 392, g, 0.07, at); mode(b, 655, g, 0.05, at); }
    return finish(drive(b, 1.5), 0.95, 0.03);
  },
  splash(): Buf {
    const b = alloc(0.95);
    const r = rng(44);
    hiss(b, r, 1, 0.5, 0, 0.012);
    filt(b, 'bp', 1500, 0.45);
    const hi = alloc(0.6);
    hiss(hi, r, 0.5, 0.42, 0.03, 0.04);
    mix(b, filt(hi, 'hp', 3800, 0.7), 0.6);
    scatter(b, 45, 26, 0.03, 0.7, (q, at, k) => {
      const f = 380 + q() * 900;
      drop(b, f, f * (1.5 + q()), 0.03, (0.1 + q() * 0.2) * (1 - k * 0.6), 0.05 + q() * 0.06, at);
    }, 1.3);
    return finish(drive(b, 1.3), 0.95, 0.15);
  },
  coins(): Buf {
    const b = alloc(0.75);
    scatter(b, 46, 9, 0, 0.36, (q, at, k) => {
      const f = 3150 * (0.9 + q() * 0.35);
      const g = (0.5 + q() * 0.5) * (1 - k * 0.5);
      mode(b, f, 0.6 * g, 0.2, at); mode(b, f * 1.59, 0.5 * g, 0.16, at); mode(b, f * 2.31, 0.35 * g, 0.1, at);
    }, 1.2);
    return finish(b, 0.95, 0.1);
  },
  /** A length of anchor chain running out. */
  chain(): Buf {
    const b = alloc(0.7);
    const r = rng(47);
    let at = 0;
    while (at < 0.52) {
      const g = 0.45 + r() * 0.55;
      const f = 1150 + r() * 900;
      mode(b, f, 0.5 * g, 0.045, at); mode(b, f * 1.71, 0.45 * g, 0.035, at); mode(b, f * 2.83, 0.35 * g, 0.022, at); mode(b, 470 + r() * 90, 0.4 * g, 0.04, at);
      hiss(b, r, 0.25 * g, 0.006, at);
      at += 0.026 + r() * 0.03;
    }
    return finish(drive(b, 1.2), 0.95, 0.05);
  },
  tick(): Buf {
    const b = struck(0.06, 1, [[2350, 0.6, 0.02], [3940, 0.8, 0.014], [6100, 0.4, 0.008], [980, 0.3, 0.02]], 48);
    hiss(b, rng(49), 0.3, 0.002);
    return finish(b, 0.95, 0.004);
  },
  tock(): Buf {
    const b = struck(0.08, 1, [[1480, 0.8, 0.026], [2610, 0.6, 0.018], [4200, 0.3, 0.01], [610, 0.4, 0.03]], 50);
    hiss(b, rng(51), 0.3, 0.002);
    return finish(b, 0.95, 0.004);
  },
  /** Coil let go: a dispersive twang, high modes first. */
  spring(): Buf {
    const b = alloc(0.6);
    for (let k = 1; k <= 14; k++) mode(b, 118 * k * Math.sqrt(1 + 0.02 * k * k), 0.7 / Math.sqrt(k), 0.5 / (1 + k * 0.12), k * 0.0035, k);
    for (let i = 0; i < b.length; i++) b[i] *= 0.7 + 0.3 * Math.sin((TAU * 23 * i) / SR);
    return finish(drive(b, 1.2), 0.95, 0.08);
  },
  /** Shop till: lever, drawer, bell. */
  till(): Buf {
    const b = alloc(0.95);
    const r = rng(52);
    hiss(b, r, 0.5, 0.008); mode(b, 760, 0.4, 0.03);
    hiss(b, r, 0.4, 0.012, 0.055); mode(b, 520, 0.4, 0.04, 0.055);
    for (const [f, a, d] of [[2093, 0.7, 0.8], [2100, 0.4, 0.75], [4186, 0.35, 0.45], [5630, 0.3, 0.3], [8400, 0.15, 0.15]] as const) mode(b, f, a, d, 0.085);
    return finish(b, 0.95, 0.15);
  },
  /** Rubber stamp on a contract. */
  stamp(): Buf {
    const b = alloc(0.22);
    const r = rng(53);
    hiss(b, r, 1, 0.05);
    filt(b, 'lp', 1500, 0.8);
    drop(b, 170, 74, 0.02, 0.9, 0.17);
    const p = alloc(0.1);
    hiss(p, r, 0.4, 0.05, 0.02, 0.006);
    mix(b, filt(p, 'bp', 3300, 0.8), 0.7);
    return finish(drive(b, 1.8), 0.95, 0.03);
  },
  /** Stone, dust and small rubble. */
  rubble(): Buf {
    const b = alloc(0.6);
    const r = rng(54);
    hiss(b, r, 0.7, 0.18); filt(b, 'lp', 900, 0.7);
    scatter(b, 55, 34, 0.01, 0.42, (q, at, k) => { const n = 380 + q() * 1500; mode(b, n, (0.08 + q() * 0.22) * (1 - k * 0.7), 0.02 + q() * 0.03, at); }, 1.4);
    return finish(b, 0.95, 0.08);
  },
  /** Shoe or glove on stone. */
  scuff(): Buf {
    const b = alloc(0.13);
    hiss(b, rng(56), 1, 0.085, 0, 0.006);
    filt(b, 'bp', 1250, 0.7);
    drop(b, 150, 80, 0.015, 0.3, 0.06);
    return finish(b, 0.95, 0.01);
  },
  /** Rope, hull and wet timber. */
  creak(): Buf {
    const b = alloc(0.55);
    const r = rng(57);
    let ph = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      const f = 62 + 58 * Math.sin(Math.PI * Math.min(1, t / 0.5)) + 9 * Math.sin(t * 41);
      ph += f / SR;
      if (ph >= 1) { ph -= 1; b[i] = 0.6 + r() * 0.4; }
    }
    const a = b.slice(), c = b.slice();
    filt(a, 'bp', 640, 7); filt(c, 'bp', 1180, 8); filt(b, 'bp', 2100, 6);
    for (let i = 0; i < b.length; i++) b[i] = (a[i] + c[i] * 0.8 + b[i] * 0.5) * Math.sin(Math.PI * Math.min(1, i / b.length));
    return finish(drive(b, 6), 0.95, 0.05);
  },
  /** A saleroom muttering. Voices are pulse trains through vowel formants, each with its own rhythm of syllables. */
  murmur(): Buf { return crowd(2.0, 13, 58, 0); },
  /** The same room reacting: a rising "ohh" that breaks into a cheer. */
  cheer(): Buf { return crowd(2.2, 16, 59, 1); },
  /** Short intake: "ooh!" */
  gasp(): Buf { return crowd(0.85, 11, 60, 2); },
  ...voices(),
} satisfies Record<string, () => Buf>;

export type BankId = keyof typeof RECIPES;
export const BANK_IDS = Object.keys(RECIPES) as BankId[];

function tom(f: number, seed: number): Buf {
  const b = alloc(0.45);
  drop(b, f * 1.55, f, 0.03, 1, 0.4);
  mode(b, f * 1.59, 0.22, 0.16);
  const n = alloc(0.05);
  hiss(n, rng(seed), 0.6, 0.03);
  mix(b, filt(n, 'bp', 2600, 0.7), 0.8);
  return finish(drive(b, 1.5), 0.95, 0.05);
}
function conga(f: number, seed: number): Buf {
  const b = alloc(0.26);
  drop(b, f * 1.12, f, 0.012, 1, 0.2);
  mode(b, f * 2.31, 0.3, 0.07); mode(b, f * 3.6, 0.18, 0.04);
  const n = alloc(0.02);
  hiss(n, rng(seed), 0.8, 0.01);
  mix(b, filt(n, 'bp', 1900, 0.9), 0.9);
  return finish(b, 0.95, 0.03);
}

const VOWELS: [number, number, number][] = [[730, 1090, 2440], [570, 840, 2410], [440, 1020, 2240], [530, 1840, 2480], [300, 870, 2240]];
function crowd(sec: number, voices: number, seed: number, mood: 0 | 1 | 2): Buf {
  // Voices hold nothing above 5 kHz, so work at half rate (every filter frequency doubles) and stretch at the end.
  const HR = SR / 2;
  const n = Math.ceil(sec * HR);
  const out = new Float32Array(n);
  const r = rng(seed);
  for (let v = 0; v < voices; v++) {
    const b = new Float32Array(n);
    const base = (r() < 0.55 ? 92 + r() * 50 : 170 + r() * 90) * (mood ? 1.35 : 1);
    const rate = 3.2 + r() * 2.6;
    const off = r() * 10;
    const wob = r() * TAU;
    let ph = r();
    let f = base, a = 0;
    for (let i = 0; i < n; i++) {
      if (i % 32) { ph += f / HR; if (ph >= 1) { ph -= 1; b[i] = a; } continue; } // envelopes at control rate
      const t = i / HR;
      const u = t / sec;
      const syl = Math.floor(t * rate + off);
      const inSyl = (t * rate + off) % 1;
      if (mood === 0) {
        f = base * (1 + 0.09 * Math.sin(syl * 2.4 + v)) * (1 - 0.1 * inSyl);
        a = Math.sin(Math.PI * inSyl) ** 0.7 * (Math.sin(syl * 7.7 + v * 3.1) > -0.45 ? 1 : 0.05);
      } else if (mood === 1) {
        f = base * (1 + 0.5 * Math.min(1, u * 3.2) - 0.22 * u) * (1 + 0.02 * Math.sin(t * 31 + wob));
        a = Math.min(1, u * 9) * (1 - u) ** 1.3;
      } else {
        f = base * (1 + 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.25)));
        a = Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 1.4;
      }
      ph += f / HR;
      if (ph >= 1) { ph -= 1; b[i] = a; }
    }
    const vow = VOWELS[mood === 0 ? Math.floor(r() * 5) : mood === 1 ? Math.floor(r() * 2) : 1 + Math.floor(r() * 2)];
    const g = 0.6 + r() * 0.5;
    const a1 = b.slice();
    filt(a1, 'bp', 2 * vow[0] * (0.92 + r() * 0.2), 6);
    filt(b, 'bp', 2 * vow[1] * (0.92 + r() * 0.2), 8);
    for (let i = 0; i < n; i++) out[i] += (a1[i] + b[i] * 0.75) * g;
  }
  if (mood === 1) {
    const air = new Float32Array(n);
    hiss(air, r, 1, sec * 0.8, 0, 0.12);
    filt(air, 'bp', 4600, 0.6);
    let max = 0;
    for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(out[i]));
    mix(out, air, max * 0.5);
  }
  const full = alloc(sec);
  for (let i = 0; i < full.length; i++) { const k = i >> 1; full[i] = i & 1 ? (out[Math.min(k, n - 1)] + out[Math.min(k + 1, n - 1)]) / 2 : out[Math.min(k, n - 1)]; }
  filt(full, 'lp', 4200, 0.7);
  return finish(full, 0.95, 0.12);
}

// ───────────────────────────── voices ─────────────────────────────

/** What a fighter can say. Nobody has words: these are grunts, yelps and calls. */
export type Cry = 'effort' | 'effort2' | 'hurt' | 'hurt2' | 'cry' | 'win';
/** The auctioneer: "going once", "going twice", "fight", "sold", "final bid", as rhythm and tune only. */
export type Call = 'once' | 'twice' | 'fight' | 'sold' | 'final';
export type VoiceId = `${FighterId}/${Cry}` | `bid/${Call}` | 'gavel/call';

/** One syllable: when, how long, pitch from → to (bend < 1 moves early), vowel from → to (index into VOWELS). */
interface Syl { at: number; len: number; f0: number; f1: number; bend?: number; v0: number; v1: number; g?: number; /** Runs into its neighbours instead of dying away. */ legato?: boolean; /** Seconds of breath before the voice starts, like an F or an H. */ puff?: number }
/** size: length of the throat, < 1 = longer and darker. rough: how uneven the cords are. */
interface Throat { size: number; rough: number; breath: number }

/** One throat: a train of pulses and some breath through three moving formants, plus a little of the plain note for body. */
function vox(sec: number, who: Throat, seed: number, syls: Syl[]): Buf {
  const src = alloc(sec), out = alloc(sec);
  const r = rng(seed);
  const pitchAt = new Float32Array(Math.ceil(src.length / 32) + 1).fill(syls[0].f0);
  const vowelAt = pitchAt.map(() => syls[0].v0), mixAt = pitchAt.map(() => 0), toAt = pitchAt.map(() => syls[0].v1);
  let ph = 0.9, wob = 1, amp = 1;
  for (const s of syls) {
    const n0 = Math.floor(s.at * SR), n = Math.floor(s.len * SR), puff = Math.floor((s.puff ?? 0) * SR);
    for (let i = 0; i < n && n0 + i < src.length; i++) {
      const u = i / n, v = u ** (s.bend ?? 1);
      const f = s.f0 * (s.f1 / s.f0) ** v * (1 + 0.012 * Math.sin((TAU * 5.7 * i) / SR));
      const env = (s.g ?? 1) * (s.legato ? Math.min(1, 9 * u + 0.12, 4 * (1 - u) + 0.12) : Math.min(1, 14 * u) * (1 - u) ** 0.8);
      if (i % 32 === 0 || i === n - 1) for (let k = (n0 + i) >> 5; k < pitchAt.length && (i === n - 1 || k === (n0 + i) >> 5); k++) { pitchAt[k] = f; vowelAt[k] = s.v0; toAt[k] = s.v1; mixAt[k] = u; }
      const inc = (f * wob) / SR;
      if (i >= puff) ph += inc;
      if (ph >= 1) {
        ph -= 1;
        // Between two samples, or high voices would only hit whole-sample pitches and rasp.
        const late = Math.min(1, ph / inc), a = env * amp * Math.sqrt(150 / f);
        src[n0 + i] += a * (1 - late);
        if (n0 + i > 0) src[n0 + i - 1] += a * late;
        wob = 1 + (r() * 2 - 1) * who.rough * 0.45; amp = 1 - r() * who.rough * 5;
      }
      src[n0 + i] += (r() * 2 - 1) * env * (i < puff ? 0.1 : 0.06 * who.breath);
    }
  }
  const LEVEL = [1, 0.75, 0.35, 0.55], Q = [6, 7, 8, 1];
  for (let k = 0; k < 4; k++) {
    let b0 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < src.length; i++) {
      if (i % 32 === 0) {
        const j = i >> 5;
        const f = k === 3 ? pitchAt[j] : who.size * (VOWELS[vowelAt[j]][k] + (VOWELS[toAt[j]][k] - VOWELS[vowelAt[j]][k]) * mixAt[j]);
        const w = (TAU * f) / SR, al = Math.sin(w) / (2 * Q[k]);
        b0 = al / (1 + al); a1 = (-2 * Math.cos(w)) / (1 + al); a2 = (1 - al) / (1 + al);
      }
      const y = b0 * (src[i] - x2) - a1 * y1 - a2 * y2;
      x2 = x1; x1 = src[i]; y2 = y1; y1 = y;
      // The fundamental fades out for high voices, whose first formant already carries it.
      out[i] += y * LEVEL[k] * (k === 3 ? Math.min(1, 150 / pitchAt[i >> 5]) : 1);
    }
  }
  let max = 1e-9;
  for (const x of out) max = Math.max(max, Math.abs(x));
  for (let i = 0; i < out.length; i++) out[i] /= max;
  return finish(filt(drive(out, 2), 'lp', 6500, 0.7), 0.95, 0.04);
}

function voices(): Record<VoiceId, () => Buf> {
  const CAST: Record<FighterId, Throat & { f: number }> = {
    ballast: { f: 95, size: 0.88, rough: 0.05, breath: 1.2 }, gavel: { f: 130, size: 0.97, rough: 0.02, breath: 0.7 },
    fresnel: { f: 190, size: 1.12, rough: 0.02, breath: 1.1 }, tourbillon: { f: 255, size: 1.18, rough: 0.015, breath: 0.6 },
  };
  const all = {} as Record<VoiceId, () => Buf>;
  (Object.keys(CAST) as FighterId[]).forEach((id, i) => {
    const c = CAST[id], seed = 200 + i * 10;
    const one = (cry: Cry, k: number, len: number, a: number, b: number, bend: number, v0: number, v1: number, puff = 0): void => {
      all[`${id}/${cry}`] = () => vox(len, c, seed + k, [{ at: 0, len, f0: c.f * a, f1: c.f * b, bend, v0, v1, puff }]);
    };
    one('effort', 0, 0.16, 1.15, 0.9, 1, 0, 1); one('effort2', 1, 0.19, 1.05, 0.86, 1, 1, 2, 0.02);
    one('hurt', 2, 0.24, 1.5, 0.95, 0.6, 3, 0); one('hurt2', 3, 0.21, 1.38, 1.02, 0.7, 0, 1, 0.015);
    one('cry', 4, 0.95, 2.1, 0.7, 1.3, 0, 4); one('win', 5, 0.5, 1, 1.35, 0.7, 1, 0, 0.02);
  });
  const BID: Throat = { size: 1.02, rough: 0.012, breath: 0.5 };
  /** Evenly spaced syllables: [pitch from, to, vowel from, to]. The last one is held. */
  const patter = (seed: number, gap: number, hold: number, list: [number, number, number, number][]): Buf =>
    vox(gap * (list.length - 1) + hold, BID, seed, list.map(([f0, f1, v0, v1], i) => ({ at: i * gap, len: i === list.length - 1 ? hold : gap, f0, f1, v0, v1, legato: i < list.length - 1, g: i === list.length - 1 ? 1 : 0.85 })));
  all['bid/once'] = () => patter(250, 0.09, 0.2, [[158, 165, 1, 2], [165, 168, 3, 3], [160, 122, 0, 1]]);
  all['bid/twice'] = () => patter(251, 0.09, 0.22, [[158, 168, 1, 2], [168, 176, 3, 3], [182, 228, 0, 3]]);
  all['bid/final'] = () => patter(252, 0.21, 0.36, [[178, 170, 0, 3], [160, 152, 2, 1], [146, 108, 3, 3]]);
  all['bid/fight'] = () => vox(0.4, BID, 253, [{ at: 0, len: 0.4, f0: 220, f1: 150, bend: 1.4, v0: 0, v1: 3, puff: 0.045 }]);
  all['bid/sold'] = () => vox(0.4, BID, 254, [{ at: 0, len: 0.4, f0: 196, f1: 112, bend: 0.8, v0: 1, v1: 4, puff: 0.03 }]);
  // Gavel raising his own bid: two quick notes, the second one pleased with itself.
  all['gavel/call'] = () => vox(0.38, CAST.gavel, 255, [{ at: 0, len: 0.12, f0: 138, f1: 150, v0: 1, v1: 3, legato: true, g: 0.8 }, { at: 0.13, len: 0.25, f0: 172, f1: 196, bend: 0.6, v0: 3, v1: 0 }]);
  return all;
}

const cache = new Map<BankId, Buf>();
/** Raw samples at BANK_RATE, computed on first use. */
export function bankSamples(id: BankId): Buf {
  let b = cache.get(id);
  if (!b) { b = RECIPES[id](); cache.set(id, b); }
  return b;
}
export const bankReady = (id: BankId): boolean => cache.has(id);

/** Three seconds of white noise for filtered sweeps. */
let white: Buf | null = null;
export function whiteNoise(): Buf {
  if (!white) { white = alloc(3); const r = rng(99); for (let i = 0; i < white.length; i++) white[i] = r() * 2 - 1; }
  return white;
}

/** Stereo impulse response: a few brick-wall slaps, then a soft tail. */
export function roomImpulse(sec: number, bright: number, seed: number): [Buf, Buf] {
  const make = (s: number): Buf => {
    const b = alloc(sec);
    const r = rng(s);
    hiss(b, r, 0.5, sec * 0.92, 0.012, 0.01);
    filt(b, 'lp', bright, 0.6);
    filt(b, 'hp', 220, 0.7);
    for (let i = 0; i < 9; i++) { const at = Math.floor((0.008 + r() * 0.07) * SR); b[at] += (r() < 0.5 ? -1 : 1) * (0.55 - i * 0.04); }
    let e = 0;
    for (let i = 0; i < b.length; i++) e += b[i] * b[i];
    const g = 1 / Math.sqrt(e);
    for (let i = 0; i < b.length; i++) b[i] *= g;
    return b;
  };
  return [make(seed), make(seed + 1)];
}
