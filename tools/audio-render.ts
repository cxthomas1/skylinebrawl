/**
 * Renders the game's own audio code through OfflineAudioContext and measures the result.
 * Runs in a browser page; tools/audio-render.mjs drives it and prints the tables.
 */
import { createCpu } from '../src/ai/cpu';
import { createAudio } from '../src/audio/audio';
import type { VoiceId } from '../src/audio/bank';
import { createPlayer } from '../src/audio/player';
import { createRig, MUSIC_TRIM, SFX_TRIM, taper } from '../src/audio/rig';
import { Sfx } from '../src/audio/sfx';
import { SONGS as MAIN, SUDDEN } from '../src/audio/songs';
import type { MenuSound } from '../src/audio/sfx';
import type { FighterId, HitFx, SimEvent, World } from '../src/sim/types';
import { createWorld, step as simStep } from '../src/sim/world';

const SR = 48000;
const SONGS = { ...MAIN, sudden: SUDDEN };
type SongId = keyof typeof SONGS;

// ───────────────────────────── measurement ─────────────────────────────

export interface Stats {
  /** Loudest 100 ms through a phone speaker. */
  phone: number;
  seconds: number; peakDb: number; rmsDb: number;
  /** Gated programme loudness and loudest 100 ms, K-weighted, LUFS-like. */
  lufs: number; maxLufs: number;
  /** Samples at or above 0.97, and share of samples the clip guard bends. */
  clipped: number; bentPct: number;
  /** dB relative to the total: <60, 60-250, 250-500, 500-2k, 2-5k, 5-10k, >10k. */
  bands: number[];
  /** Silent stretches longer than 0.4 s. */
  gaps: string[]; bad: number; width: number;
  /** Time until 20 dB under the peak level. */
  tail: number;
}

function biquad(x: Float32Array, b: number[], a: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** ITU-R BS.1770 K-weighting, 48 kHz coefficients. */
const kWeight = (x: Float32Array): Float32Array => biquad(
  biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]),
  [1, -2, 1], [-1.99004745483398, 0.99007225036621]);

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(ang * k), s = Math.sin(ang * k);
      const a = i + k, b = a + len / 2;
      const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}
const EDGES = [0, 60, 250, 500, 2000, 5000, 10000, SR / 2];

function measure(L: Float32Array, R: Float32Array): Stats {
  const n = L.length;
  let peak = 0, e = 0, clipped = 0, bent = 0, bad = 0, mid = 0, side = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (!Number.isFinite(a)) { bad++; continue; }
    if (a > peak) peak = a;
    if (a >= 0.9699) clipped++;
    if (a > 0.7) bent++;
    e += (L[i] * L[i] + R[i] * R[i]) / 2;
    mid += (L[i] + R[i]) ** 2; side += (L[i] - R[i]) ** 2;
  }
  const kl = kWeight(L), kr = kWeight(R);
  const blocks = (len: number, hop: number): number[] => {
    const out: number[] = [];
    for (let s = 0; s + len <= n; s += hop) {
      let q = 0;
      for (let i = s; i < s + len; i++) q += kl[i] * kl[i] + kr[i] * kr[i];
      out.push(-0.691 + 10 * Math.log10(q / len + 1e-12));
    }
    return out;
  };
  const b400 = blocks(Math.floor(SR * 0.4), Math.floor(SR * 0.1));
  // What a phone speaker keeps: two first-order high-passes at 450 Hz.
  const small = (x: Float32Array): Float64Array => {
    const a = 1 / (1 + (2 * Math.PI * 450) / SR);
    let y: ArrayLike<number> = x;
    for (let k = 0; k < 2; k++) { const o = new Float64Array(n); for (let i = 1; i < n; i++) o[i] = a * (o[i - 1] + y[i] - y[i - 1]); y = o; }
    return y as Float64Array;
  };
  const pl = small(L), pr = small(R);
  let phone = -120;
  for (let s = 0, w = Math.floor(SR * 0.1); s + w <= n; s += SR * 0.02) {
    let q = 0;
    for (let i = s; i < s + w; i++) q += pl[i] * pl[i] + pr[i] * pr[i];
    phone = Math.max(phone, 10 * Math.log10(q / w + 1e-12));
  }
  const mean = (v: number[]): number => 10 * Math.log10(v.reduce((a, x) => a + 10 ** (x / 10), 0) / Math.max(1, v.length) + 1e-12);
  const g1 = b400.filter((x) => x > -70);
  const g2 = g1.filter((x) => x > mean(g1) - 10);
  const b100 = blocks(Math.floor(SR * 0.1), Math.floor(SR * 0.02));
  const maxLufs = Math.max(-120, ...b100);

  const N = 8192;
  const pow = new Array(7).fill(0);
  const hop = Math.max(N / 2, Math.floor(n / 400));
  for (let s = 0; s + N <= n; s += hop) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (L[s + i] + R[s + i]) * 0.5 * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const f = (k * SR) / N;
      let b = 0;
      while (f >= EDGES[b + 1]) b++;
      pow[b] += re[k] * re[k] + im[k] * im[k];
    }
  }
  const tot = pow.reduce((a, b) => a + b, 0) + 1e-20;
  const gaps: string[] = [];
  let run = -1;
  b100.forEach((x, i) => {
    if (x < -60) { if (run < 0) run = i; } else if (run >= 0) { if ((i - run) * 0.02 > 0.4) gaps.push(`${(run * 0.02).toFixed(1)}-${(i * 0.02).toFixed(1)}s`); run = -1; }
  });
  const iMax = b100.indexOf(maxLufs);
  let tail = 0;
  for (let i = b100.length - 1; i > iMax; i--) if (b100[i] > maxLufs - 20) { tail = (i - iMax) * 0.02; break; }
  return {
    seconds: n / SR, peakDb: 20 * Math.log10(peak + 1e-9), rmsDb: 10 * Math.log10(e / n + 1e-12), lufs: mean(g2), maxLufs,
    clipped, bentPct: (100 * bent) / n, bands: pow.map((p) => 10 * Math.log10(p / tot + 1e-9)), gaps, bad, width: Math.sqrt(side / (mid + 1e-12)), tail, phone,
  };
}

/** Log-frequency spectrogram, 40 Hz .. 18 kHz. */
function spectrogram(L: Float32Array, R: Float32Array, w = 1500, h = 420): string {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(w, h);
  const N = 4096;
  for (let x = 0; x < w; x++) {
    const s = Math.floor((x / w) * (L.length - N));
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (L[Math.max(0, s) + i] + R[Math.max(0, s) + i]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let y = 0; y < h; y++) {
      const f = 40 * (450 ** (1 - y / h));
      const k = (f * N) / SR, k0 = Math.floor(k);
      const m = Math.hypot(re[k0], im[k0]) * (1 - (k - k0)) + Math.hypot(re[k0 + 1], im[k0 + 1]) * (k - k0);
      const v = Math.min(1, Math.max(0, (20 * Math.log10(m / N + 1e-9) + 92) / 72));
      const p = (y * w + x) * 4;
      img.data[p] = 255 * Math.min(1, v * 1.7); img.data[p + 1] = 255 * Math.max(0, v * 1.6 - 0.45); img.data[p + 2] = 255 * (v < 0.5 ? v * 1.2 : 1.2 - v); img.data[p + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = '#9ff'; g.font = '11px monospace';
  for (const f of [60, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]) { const y = h * (1 - Math.log(f / 40) / Math.log(450)); g.fillText(String(f), 2, y); g.fillRect(34, y, w, 0.4); }
  return cv.toDataURL('image/png').split(',')[1];
}

function wav(L: Float32Array, R: Float32Array): string {
  const n = L.length;
  const b = new DataView(new ArrayBuffer(44 + n * 4));
  const str = (o: number, s: string): void => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true);
  b.setUint32(24, SR, true); b.setUint32(28, SR * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { b.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); b.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
  const u = new Uint8Array(b.buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}

// ───────────────────────────── rendering ─────────────────────────────

export interface Job {
  seconds: number;
  music?: SongId; intensity?: number; solo?: string[];
  /** Timeline of sound effects. */
  fx?: [number, string][];
  vol?: { master: number; music: number; sfx: number };
  wav?: boolean; image?: boolean; lite?: boolean;
  /** A real CPU match, from the first count, through the real sim. `voices` false = the same match with everybody mute. */
  fight?: { chars: FighterId[]; level: number; seed: number; stocks: number; time: number; voices?: boolean };
}
/** Every line spoken in the last fight: second, who, what. And how many mouths were open at once at most. */
let spoken: { at: number; mouth: number; line: string }[] = [];
let crowd = 0, desk = 0;

/** Same loop as the live game: stop the clock every 50 ms, schedule what is next, go on. */
async function render(job: Job): Promise<[Float32Array, Float32Array]> {
  const ctx = new OfflineAudioContext(2, Math.ceil(job.seconds * SR), SR);
  const rig = createRig(ctx, job.lite);
  const vol = job.vol ?? { master: 1, music: 0.8, sfx: 0.8 };
  rig.master.gain.value = taper(vol.master);
  rig.musicVol.gain.value = taper(vol.music) * MUSIC_TRIM;
  rig.sfxVol.gain.value = taper(vol.sfx) * SFX_TRIM;
  const player = job.music ? createPlayer(rig, SONGS[job.music], 0.05) : null;
  player?.intensity(job.intensity ?? 0.5, true);
  if (job.solo) player?.solo(job.solo);
  const hop = job.fx?.length || job.fight ? 0.05 : 0.25;
  let cursor = 0.02;
  const sfx = new Sfx(rig, () => cursor);
  spoken = []; crowd = 0; desk = 0;
  const talk = sfx.say.bind(sfx), mouths = (sfx as unknown as { mouths: Map<number, { v: { end: number } }> }).mouths;
  sfx.say = (mouth, line, o) => {
    if (job.fight?.voices === false) return;
    const was = mouths.get(mouth);
    talk(mouth, line, o);
    if (mouths.get(mouth) !== was && mouths.has(mouth)) spoken.push({ at: cursor, mouth, line });
    crowd = Math.max(crowd, [...mouths.values()].filter((m) => m.v.end > cursor).length);
  };
  const g = job.fight;
  const w = g ? createWorld(g.chars.map((char, i) => ({ char, palette: i })), { stocks: g.stocks, time: g.time, training: false, timed: false }, g.seed) : null;
  const cpus = g?.chars.map((c, i) => createCpu(g.level, g.seed + i * 7919, c)) ?? [];
  let ticks = 0;
  const fight = (until: number): void => {
    while (w && ticks / 60 + 0.1 < until) {
      cursor = Math.max(ticks / 60 + 0.1, until - hop + 0.001);
      simStep(w, cpus.map((c, i) => c.think(w, i)));
      for (const e of w.events) sfx.event(e, w);
      sfx.state(w);
      desk = Math.max(desk, sfx.pool.count);
      ticks++;
    }
  };
  const todo = (job.fx ?? []).flatMap(spread).sort((a, b) => a[0] - b[0]);
  const step = (now: number): void => {
    player?.pump(now + 0.3);
    fight(now + hop);
    while (todo.length && todo[0][0] < now + hop) { const [t, name] = todo.shift()!; cursor = Math.max(t, now + 0.001); fire(sfx, name); }
  };
  step(0);
  for (let t = hop; t < job.seconds - 0.01; t += hop) void ctx.suspend(t).then(() => { step(ctx.currentTime); void ctx.resume(); });
  const buf = await ctx.startRendering();
  return [buf.getChannelData(0), buf.getChannelData(1)];
}

async function run(job: Job): Promise<{ stats: Stats; spoken: typeof spoken; crowd: number; desk: number; wav?: string; image?: string }> {
  const [L, R] = await render(job);
  return { stats: measure(L, R), spoken, crowd, desk, wav: job.wav ? wav(L, R) : undefined, image: job.image ? spectrogram(L, R) : undefined };
}

// ───────────────────────────── a cast of thousands ─────────────────────────────

const fakeFighter = (id: number, char: FighterId, x: number): unknown => ({ id, char, x, y: 0, move: null, damage: 0, stocks: 3, state: 'idle', sf: 0, v: {} });
const world = {
  frame: 0, phase: 'fight', phaseFrame: 0, clock: -1, rules: { stocks: 3, time: 0, training: false }, sudden: false, stage: { respawn: { x: 0, y: 0 } }, entities: [], events: [], timestop: null, cinematic: null,
  fighters: [fakeFighter(0, 'fresnel', -200), fakeFighter(1, 'ballast', 200), fakeFighter(2, 'tourbillon', -100), fakeFighter(3, 'gavel', 100)],
} as unknown as World;
const CHARS: FighterId[] = ['fresnel', 'ballast', 'tourbillon', 'gavel'];

/** 'taunt:gavel' and 'enter:gavel' last a while and are heard tick by tick. */
function spread([t, name]: [number, string]): [number, string][] {
  const [kind, a] = name.split(':');
  return kind === 'taunt' || kind === 'enter' ? Array.from({ length: 60 }, (_, i) => [t + i / 60, `${kind}:${a}:${i}`]) : [[t, name]];
}
/** 'hit:blunt:12', 'special:gavel/nspecial', 'cue:rewind', 'ui:confirm', 'jump:air', ... */
function fire(sfx: Sfx, name: string): void {
  const [kind, a = '', b = ''] = name.split(':');
  const f = 0, x = 0, y = 0;
  const ev = (e: unknown): void => sfx.event(e as SimEvent, world);
  switch (kind) {
    case 'hit': return ev({ t: 'hit', x, y, by: 0, to: 1, dmg: Number(b) * 0.5, launch: Number(b), angle: 45, fx: a as HitFx, stop: 6, big: Number(b) > 30, slot: 'jab', projectile: false });
    case 'swing': return ev({ t: 'swing', f: CHARS.indexOf(a as FighterId), slot: 'jab', from: a, weight: Number(b) });
    case 'special': { const [c, slot] = a.split('/'); return ev({ t: 'special', f: CHARS.indexOf(c as FighterId), slot, from: c, x, y }); }
    case 'ult': return ev({ t: 'ult', f, from: a });
    case 'cue': return ev({ t: 'cue', name: a, f, x, y, n: Number(b || 0) });
    case 'spawn': return ev({ t: 'spawn', kind: a, id: 1, owner: 0, x, y });
    case 'expire': return ev({ t: 'expire', kind: a, id: 1, owner: 0, x, y, broken: true });
    case 'jump': return ev({ t: 'jump', f, kind: a, x, y });
    case 'land': return ev({ t: 'land', f, hard: a === 'hard', x, y });
    case 'shieldhit': return ev({ t: 'shieldhit', x, y, by: 0, to: 1, dmg: Number(a || 8) });
    case 'launch': return ev({ t: 'launch', f, launch: Number(a), angle: 45 });
    case 'ko': return ev({ t: 'ko', f: Math.max(0, CHARS.indexOf(b as FighterId)), by: 1, x: 900, y, side: 'right', last: a === 'last' });
    case 'heavy': return ev({ t: 'swing', f: CHARS.indexOf(a as FighterId), slot: 'fheavy', from: a, weight: 2 });
    case 'say': return sfx.say(9, a as VoiceId, { g: Number(b), rank: 1 });
    case 'win': return sfx.state({ ...world, phase: 'end', winner: CHARS.indexOf(a as FighterId), fighters: world.fighters.map((o) => ({ ...o, state: o.char === a ? 'win' : 'lose' })) } as World);
    case 'taunt': return sfx.state({ ...world, fighters: world.fighters.map((o) => ({ ...o, state: o.char === a ? 'taunt' : 'idle', sf: Number(b) })) } as World);
    case 'enter': return sfx.state({ ...world, phase: 'intro', phaseFrame: 6 + Number(b), fighters: [{ ...world.fighters[CHARS.indexOf(a as FighterId)], id: 0 }] } as World);
    case 'timeup': return ev({ t: 'timeup' });
    case 'sudden': return sfx.event({ t: 'sudden', ids: [0, 1] }, { ...world, sudden: true, phase: 'intro', phaseFrame: 30 } as World);
    case 'count': return ev({ t: 'count', n: Number(a) });
    case 'last': return ev({ t: 'last', n: Number(a) });
    case 'end': return ev({ t: 'end', winner: 0, reason: a });
    case 'buy': return ev({ t: 'buy', by: 3, from: 0, slot: 'nspecial', price: 20, x, y });
    case 'returned': return ev({ t: 'returned', f, slot: 'nspecial' });
    case 'ui': return sfx.ui(a as MenuSound, (b || undefined) as FighterId | undefined);
    case 'charge': {
      const w = { ...world, fighters: [{ ...world.fighters[0], move: { slot: 'fheavy', from: 'fresnel', charging: a !== 'off' } }] } as unknown as World;
      return sfx.state(w);
    }
    case 'falling': return sfx.state({ ...world, entities: [{ id: 9, kind: a, x: 0, y: -900, data: { show: 1 }, dead: false }] } as unknown as World);
    case 'clock': return sfx.state({ ...world, clock: Number(a) } as World);
    default: return ev({ t: kind, f, to: 1, by: 0, x, y });
  }
}

export const EFFECTS: string[] = [
  ...(['blunt', 'slash', 'light', 'metal', 'gear', 'gavel', 'water', 'coin'] as HitFx[]).flatMap((fx) => [6, 14, 24, 38].map((l) => `hit:${fx}:${l}`)),
  ...CHARS.flatMap((c) => [0, 1, 2].map((w) => `swing:${c}:${w}`)),
  'jump:ground', 'jump:air', 'jump:wall', 'land:soft', 'land:hard', 'dash', 'fastfall', 'dodge', 'shieldup', 'shieldhit:4', 'shieldhit:18', 'shieldbreak', 'parry', 'armor', 'clank',
  'grab', 'throw', 'ledge', 'tech', 'knockdown', 'launch:14', 'launch:36', 'returned', 'respawn', 'buy',
  ...CHARS.flatMap((c) => ['nspecial', 'sspecial', 'uspecial', 'dspecial'].map((s) => `special:${c}/${s}`)),
  ...CHARS.map((c) => `ult:${c}`),
  ...['chime:0', 'chime:1', 'shatter', 'beam', 'focus', 'reflect', 'whirl', 'throwchain', 'climb', 'hook', 'slam', 'splash', 'tick:1', 'tick:4', 'tick:9', 'echo', 'spring', 'rewind', 'arrive', 'timestop', 'timestart',
    'toss:0', 'toss:1', 'toss:2', 'gavel:1', 'gavel:2', 'gavel:3', 'gavel:4', 'refuse', 'wallhit:8', 'wallhit:25', 'clash', 'soldout', 'cooldown'].map((c) => `cue:${c}`),
  ...['pane', 'shard', 'step', 'landfall', 'gear', 'echo', 'podium', 'shock'].map((c) => `spawn:${c}`),
  'expire:pane', 'expire:lot', 'falling:greatgavel', 'falling:greatanchor',
  'ko:', 'ko:last', 'count:1', 'count:2', 'count:3', 'end:stocks', 'end:time', 'clock:420', 'timeup', 'sudden', 'last:5', 'last:3', 'last:1',
  ...['move', 'confirm', 'back', 'start', 'ready', 'error', 'refuse', 'slam', 'sweep', 'pause'].map((u) => `ui:${u}`),
  ...CHARS.flatMap((c) => [`say:${c}/hurt:0.35`, `say:${c}/hurt2:0.35`, `say:${c}/effort:0.28`, `say:${c}/effort2:0.28`, `say:${c}/cry:0.5`, `say:${c}/win:0.46`]),
  'say:bid/once:0.5', 'say:bid/twice:0.5', 'say:bid/fight:0.62', 'say:bid/sold:0.55', 'say:bid/final:0.58', 'say:gavel/call:0.4',
  ...CHARS.flatMap((c) => [`ui:slam:${c}`, `heavy:${c}`, `ko::${c}`, `win:${c}`, `enter:${c}`, `taunt:${c}`]),
];

/** The real thing on a real AudioContext, with a stream of made-up events. Returns errors it ran into. */
const live = {
  audio: null as ReturnType<typeof createAudio> | null,
  errors: [] as string[],
  contexts: [] as AudioContext[],
  taps: [] as AnalyserNode[],
  /** Level at the speakers in dBFS over the last 40 ms. */
  level(): number {
    const a = live.taps[live.taps.length - 1];
    if (!a) return -120;
    const b = new Float32Array(2048);
    a.getFloatTimeDomainData(b);
    return 10 * Math.log10(b.reduce((q, x) => q + x * x, 0) / b.length + 1e-12);
  },
  /** Average level over a stretch of real time. */
  async listen(ms: number): Promise<number> {
    let e = 0, n = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) { e += 10 ** (live.level() / 10); n++; await new Promise((ok) => setTimeout(ok, 40)); }
    return Math.round(100 * Math.log10(e / n + 1e-12)) / 10;
  },
  send(e: unknown, more: Partial<World> = {}): void {
    live.audio!.tick({ ...world, rules: { stocks: 3, time: 0, training: false }, sudden: false, ...more, events: e ? [e] : [] } as unknown as World);
  },
  make(): void {
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      if (a[0] instanceof AudioDestinationNode) { const t = this.context.createAnalyser(); connect.call(this, t); live.taps.push(t); }
      return connect.apply(this, a);
    } as typeof AudioNode.prototype.connect;
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor(o?: AudioContextOptions) { super(o); live.contexts.push(this); } };
    window.addEventListener('error', (e) => live.errors.push(e.message));
    window.addEventListener('unhandledrejection', (e) => live.errors.push(String(e.reason)));
    live.audio = createAudio();
  },
  /** Everything a match can throw, one event every `every` ms. */
  storm(ms: number, every: number): Promise<void> {
    const kinds: unknown[] = [
      { t: 'hit', x: 100, y: 0, by: 0, to: 1, dmg: 4, launch: 7, angle: 40, fx: 'blunt', stop: 4, big: false, slot: 'jab', projectile: false },
      { t: 'swing', f: 0, slot: 'jab', from: 'gavel', weight: 1 }, { t: 'jump', f: 0, kind: 'air', x: 0, y: 0 }, { t: 'land', f: 1, hard: false, x: 0, y: 0 },
      { t: 'cue', name: 'throwchain', f: 1, x: 0, y: 0 }, { t: 'hit', x: -300, y: 0, by: 1, to: 0, dmg: 16, launch: 28, angle: 40, fx: 'metal', stop: 12, big: true, slot: 'fheavy', projectile: false },
      { t: 'special', f: 2, slot: 'nspecial', from: 'tourbillon', x: 0, y: 0 }, { t: 'dash', f: 0, x: 0, y: 0 },
    ];
    let i = 0;
    return new Promise((ok) => {
      const tick = setInterval(() => live.send(null), 16);
      const id = setInterval(() => live.send(kinds[i++ % kinds.length]), every);
      setTimeout(() => { clearInterval(id); clearInterval(tick); ok(); }, ms);
    });
  },
};
const lab = { live, run, EFFECTS, songs: Object.keys(SONGS), tracks: (id: SongId) => Object.keys(SONGS[id].tracks) };
declare global { interface Window { lab: typeof lab } }
window.lab = lab;
