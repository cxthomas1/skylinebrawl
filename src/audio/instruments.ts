/**
 * Voices for the band. Each takes a start time, notes and a velocity, builds a few nodes and lets them run out.
 * Everything a voice needs is scheduled up front, so it works the same live and offline.
 */
import { hz, type DrumId, type InstId } from './score';
import { coarse, type Rig } from './rig';

export interface NoteOn {
  t: number;
  dur: number;
  midi: number[];
  vel: number;
  accent?: boolean;
  scoop?: boolean;
  /** Pitch to glide from. */
  slide?: number;
  drum?: DrumId;
  /** 0..1 per-note variation. */
  rnd: number;
}
export type Instrument = (rig: Rig, out: AudioNode, n: NoteOn) => void;

// ───────────────────────────── small parts ─────────────────────────────

function osc(rig: Rig, type: OscillatorType | PeriodicWave, f: number, t: number, end: number, detune = 0): OscillatorNode {
  const o = rig.ctx.createOscillator();
  if (type instanceof PeriodicWave) o.setPeriodicWave(type); else o.type = type;
  o.frequency.value = f;
  o.detune.value = detune;
  coarse(o.frequency, o.detune);
  o.start(t);
  o.stop(end);
  return o;
}
function gain(rig: Rig, v = 0): GainNode {
  const g = rig.ctx.createGain();
  g.gain.value = v;
  return g;
}
function filter(rig: Rig, type: BiquadFilterType, f: number, q = 0.7, db = 0): BiquadFilterNode {
  const b = rig.ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  b.gain.value = db;
  coarse(b.frequency);
  return b;
}
/** Take a finished voice off the desk at once instead of leaving it to the garbage collector. */
function until(last: AudioScheduledSourceNode, ...nodes: AudioNode[]): void {
  last.onended = () => { for (const n of nodes) n.disconnect(); };
}
/** Attack, decay to a sustain level, release. Returns when the voice is silent. */
function adsr(p: AudioParam, t: number, dur: number, peak: number, a: number, d: number, s: number, r: number): number {
  const hold = Math.max(dur, a + 0.01);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.setTargetAtTime(peak * s, t + a, d);
  p.setTargetAtTime(0, t + hold, r / 4);
  return t + hold + r * 1.6;
}
function sample(rig: Rig, out: AudioNode, id: Parameters<Rig['buffer']>[0], t: number, g: number, rate = 1): void {
  const s = rig.ctx.createBufferSource();
  s.buffer = rig.buffer(id);
  s.playbackRate.value = rate;
  const v = gain(rig, g);
  s.connect(v).connect(out);
  s.start(t);
  until(s, v);
}
/** Scoops, slides and late vibrato: what makes a synth line sound played. */
function expression(rig: Rig, o: OscillatorNode[], n: NoteOn, f: number, end: number, vib: { rate: number; cents: number; after: number }): void {
  for (const x of o) {
    if (n.slide !== undefined) {
      x.frequency.setValueAtTime(hz(n.slide), n.t);
      x.frequency.exponentialRampToValueAtTime(f, n.t + 0.055);
    } else if (n.scoop) {
      x.frequency.setValueAtTime(f * 2 ** (-1.6 / 12), n.t);
      x.frequency.setTargetAtTime(f, n.t + 0.01, 0.026);
    }
  }
  if (n.dur > vib.after + 0.1) {
    const l = osc(rig, 'sine', vib.rate, n.t, end);
    const d = gain(rig, 0);
    d.gain.setValueAtTime(0, n.t + vib.after);
    d.gain.linearRampToValueAtTime(vib.cents, n.t + vib.after + 0.22);
    l.connect(d);
    for (const x of o) d.connect(x.detune);
  }
}

// ───────────────────────────── the band ─────────────────────────────

/** Slapped synth bass. Accents are popped: brighter, shorter, with more finger. */
const bass: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0]);
  const pop = !!n.accent;
  const g = gain(rig);
  const end = adsr(g.gain, n.t, n.dur, (pop ? 0.62 : 0.55) * (0.5 + n.vel * 0.5), 0.004, pop ? 0.16 : 0.24, 0.52, 0.05);
  const lp = filter(rig, 'lowpass', 300, pop ? 5 : 3.2);
  const top = Math.min(5200, (pop ? 3300 : 1500) * (0.55 + n.vel * 0.55) + f * 3);
  lp.frequency.setValueAtTime(top, n.t);
  lp.frequency.setTargetAtTime(340 + f * 3, n.t + 0.006, pop ? 0.065 : 0.095);
  osc(rig, 'sawtooth', f, n.t, end, 4).connect(lp);
  const sq = gain(rig, 0.55);
  osc(rig, 'square', f, n.t, end, -5).connect(sq).connect(lp);
  const sub = gain(rig, 0.3);
  const low = osc(rig, 'sine', f, n.t, end);
  low.connect(sub).connect(g);
  lp.connect(g).connect(out);
  until(low, g);
  sample(rig, out, 'pick', n.t, (pop ? 0.34 : 0.12) * n.vel, pop ? 1.25 : 0.8);
};

/** Upright-ish: triangle body, a little growl, thumb noise. */
const walkbass: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0]);
  const g = gain(rig);
  const end = adsr(g.gain, n.t, n.dur, 0.95 * (0.5 + n.vel * 0.5), 0.007, 0.34, 0.38, 0.07);
  const lp = filter(rig, 'lowpass', 700, 1.4);
  lp.frequency.setValueAtTime(2100, n.t);
  lp.frequency.setTargetAtTime(520 + f * 2, n.t + 0.01, 0.11);
  const o1 = osc(rig, 'triangle', f, n.t, end);
  const o2 = osc(rig, 'sawtooth', f, n.t, end, 3);
  const mix = gain(rig, 0.42);
  o1.connect(lp); o2.connect(mix).connect(lp);
  for (const o of [o1, o2]) { o.frequency.setValueAtTime(f * 0.985, n.t); o.frequency.setTargetAtTime(f, n.t, 0.018); }
  lp.connect(g).connect(out);
  until(o1, g);
  sample(rig, out, 'pick', n.t, 0.13 * n.vel, 0.62);
};

/** Section stab: detuned saws per note through one shared "bell of the horn" filter. */
const brassSection = (slow: boolean): Instrument => (rig, out, n) => {
  const g = gain(rig);
  const a = slow ? 0.16 : 0.016;
  const lvl = (0.26 + 0.12 * n.vel) * (3.4 / (n.midi.length + 1));
  const end = adsr(g.gain, n.t, n.dur, lvl, a, slow ? 0.5 : 0.11, slow ? 0.85 : 0.6, slow ? 0.24 : 0.09);
  const open = (slow ? 1500 : 2300) + (slow ? 900 : 2700) * n.vel * n.vel;
  const body = filter(rig, 'peaking', 1150, 0.9, 4);
  // One player of each pair sits left, the other right: wide, and it still adds up in mono.
  const sides = [-0.62, 0.62].map((pan) => {
    const lp = filter(rig, 'lowpass', 500, slow ? 0.6 : 1.5);
    lp.frequency.setValueAtTime(slow ? 420 : 700, n.t);
    lp.frequency.linearRampToValueAtTime(open, n.t + a * (slow ? 2.2 : 1.7));
    lp.frequency.setTargetAtTime(open * (slow ? 0.75 : 0.42), n.t + a * 2.2, slow ? 0.6 : 0.13);
    const p = rig.ctx.createStereoPanner();
    p.pan.value = pan;
    lp.connect(p).connect(body);
    return lp;
  });
  let last: OscillatorNode;
  n.midi.forEach((m, i) => {
    const f = hz(m);
    const spread = 6 + i * 1.5;
    for (const [k, s] of [-1, 1].entries()) {
      const o = osc(rig, 'sawtooth', f, n.t, end, s * spread + (n.rnd - 0.5) * 4);
      if (!slow) { o.frequency.setValueAtTime(f * 0.982, n.t); o.frequency.setTargetAtTime(f, n.t, 0.014); }
      o.connect(sides[k]);
      last = o;
    }
  });
  body.connect(g).connect(out);
  until(last!, g);
};

/** The tune: saw and narrow pulse, vocal filter, scoops and vibrato. */
const lead: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0]);
  const g = gain(rig);
  const end = adsr(g.gain, n.t, n.dur, 0.3 + 0.16 * n.vel, 0.011, 0.2, 0.72, 0.07);
  const lp = filter(rig, 'lowpass', 1800, 2.2);
  const open = Math.min(6800, 1500 + f * 1.7 + 2300 * n.vel);
  lp.frequency.setValueAtTime(900 + f, n.t);
  lp.frequency.linearRampToValueAtTime(open, n.t + 0.03);
  lp.frequency.setTargetAtTime(open * 0.62, n.t + 0.035, 0.18);
  const o1 = osc(rig, 'sawtooth', f, n.t, end, -5);
  const o2 = osc(rig, rig.wave('pulse'), f, n.t, end, 6);
  const o3 = osc(rig, 'square', f / 2, n.t, end, 0);
  const lo = gain(rig, 0.16);
  const pg = gain(rig, 0.8);
  o1.connect(lp); o2.connect(pg).connect(lp); o3.connect(lo).connect(lp);
  // Not the sub-octave: a steady floor under a singing top.
  expression(rig, [o1, o2], n, f, end, { rate: 5.6, cents: 17, after: 0.2 });
  lp.connect(g).connect(out);
  until(o1, g);
};

/** Octave-up shine for the last stocks. */
const hilead: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0] + 12);
  const g = gain(rig);
  const end = adsr(g.gain, n.t, n.dur, 0.3 + 0.14 * n.vel, 0.012, 0.16, 0.55, 0.1);
  const o1 = osc(rig, 'triangle', f, n.t, end, 5);
  const o2 = osc(rig, rig.wave('pulse'), f, n.t, end, -6);
  const lp = filter(rig, 'lowpass', 5600, 0.7);
  const pg = gain(rig, 0.4);
  o1.connect(lp); o2.connect(pg).connect(lp);
  expression(rig, [o1, o2], n, f, end, { rate: 6, cents: 14, after: 0.18 });
  lp.connect(g).connect(out);
  until(o1, g);
};

/** Mellow second line. */
const horn: Instrument = (rig, out, n) => {
  const g = gain(rig);
  const lvl = (0.4 + 0.2 * n.vel) / Math.sqrt(n.midi.length);
  const end = adsr(g.gain, n.t, n.dur, lvl, 0.04, 0.3, 0.8, 0.13);
  const lp = filter(rig, 'lowpass', 900, 0.9);
  lp.frequency.setValueAtTime(600, n.t);
  lp.frequency.linearRampToValueAtTime(1500 + 1300 * n.vel, n.t + 0.07);
  lp.frequency.setTargetAtTime(1500, n.t + 0.08, 0.25);
  for (const m of n.midi) {
    const f = hz(m);
    const o = osc(rig, 'sawtooth', f, n.t, end, (n.rnd - 0.5) * 8);
    const p = osc(rig, 'sawtooth', f, n.t, end, 7);
    o.connect(lp); p.connect(lp);
    expression(rig, [o, p], n, f, end, { rate: 5.1, cents: 10, after: 0.3 });
    until(o, g);
  }
  lp.connect(g).connect(out);
};

/** Horn with a stem mute held close to the microphone. */
const mute: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0]);
  const g = gain(rig);
  const end = adsr(g.gain, n.t, n.dur, 0.42 + 0.2 * n.vel, 0.028, 0.3, 0.78, 0.12);
  const o = osc(rig, rig.wave('reed'), f, n.t, end);
  const o2 = osc(rig, 'sawtooth', f, n.t, end, 3);
  const sg = gain(rig, 0.35);
  const nose = filter(rig, 'peaking', 1650, 1.5, 9);
  const hp = filter(rig, 'highpass', 420, 0.7);
  const lp = filter(rig, 'lowpass', 3200, 0.7);
  lp.frequency.setValueAtTime(1500, n.t);
  lp.frequency.linearRampToValueAtTime(2600 + 1900 * n.vel, n.t + 0.06);
  lp.frequency.setTargetAtTime(2600, n.t + 0.07, 0.3);
  o.connect(hp); o2.connect(sg).connect(hp);
  hp.connect(nose).connect(lp).connect(g).connect(out);
  until(o, g);
  expression(rig, [o, o2], n, f, end, { rate: 5.2, cents: 15, after: 0.34 });
};

const organ: Instrument = (rig, out, n) => {
  const g = gain(rig);
  const end = adsr(g.gain, n.t, n.dur, 0.5 / Math.sqrt(n.midi.length), 0.02, 0.4, 0.86, 0.12);
  n.midi.forEach((m, i) => osc(rig, rig.wave('organ'), hz(m), n.t, end, i % 2 ? 3 : -3).connect(g));
  // Rotating speaker, slow side.
  const l = osc(rig, 'sine', 0.9 + n.rnd * 0.3, n.t, end);
  const d = gain(rig, 0.05);
  l.connect(d).connect(g.gain);
  g.connect(out);
  until(l, g);
};

/** Tine piano: FM pair for the body, a second for the "tink". */
const ep: Instrument = (rig, out, n) => {
  const lvl = (0.3 + 0.25 * n.vel) / Math.sqrt(n.midi.length);
  for (const m of n.midi) {
    const f = hz(m);
    const g = gain(rig);
    const end = adsr(g.gain, n.t, n.dur, lvl, 0.003, 0.75, 0.22, 0.16);
    const c = osc(rig, 'sine', f, n.t, end);
    const mod = osc(rig, 'sine', f, n.t, end, 2);
    const mi = gain(rig, 0);
    mi.gain.setValueAtTime(f * (0.7 + 1.3 * n.vel), n.t);
    mi.gain.setTargetAtTime(f * 0.35, n.t, 0.22);
    c.frequency.automationRate = 'a-rate';
    mod.connect(mi).connect(c.frequency);
    const t2 = osc(rig, 'sine', f * 7.02, n.t, n.t + 0.35);
    const tg = gain(rig, 0);
    tg.gain.setValueAtTime(lvl * 0.16 * n.vel, n.t);
    tg.gain.setTargetAtTime(0, n.t, 0.05);
    t2.connect(tg).connect(out);
    c.connect(g).connect(out);
    until(c, g, tg);
  }
};

const vibes: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0]);
  const g = gain(rig);
  const ring = Math.max(n.dur, 0.5);
  const end = adsr(g.gain, n.t, ring, 0.5 + 0.25 * n.vel, 0.003, 0.7, 0.12, 0.4);
  osc(rig, rig.wave('vibes'), f, n.t, end).connect(g);
  const hit = osc(rig, 'sine', f * 9.8, n.t, n.t + 0.1);
  const hg = gain(rig, 0);
  hg.gain.setValueAtTime(0.07, n.t);
  hg.gain.setTargetAtTime(0, n.t, 0.014);
  hit.connect(hg).connect(g);
  const trem = osc(rig, 'sine', 5.4, n.t, end);
  const td = gain(rig, 0.11);
  trem.connect(td).connect(g.gain);
  g.connect(out);
  until(trem, g);
};

/** Harbour bell: inharmonic FM with a long tail. */
const bell: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0]);
  const ring = Math.max(n.dur, 1.1);
  const g = gain(rig);
  const end = adsr(g.gain, n.t, ring, 0.42 + 0.2 * n.vel, 0.002, 0.75, 0.06, 0.6);
  const c = osc(rig, 'sine', f, n.t, end);
  const m = osc(rig, 'sine', f * 3.51, n.t, end);
  const mi = gain(rig, 0);
  mi.gain.setValueAtTime(f * 2.6 * (0.5 + n.vel * 0.5), n.t);
  mi.gain.setTargetAtTime(f * 0.18, n.t, 0.28);
  c.frequency.automationRate = 'a-rate';
  m.connect(mi).connect(c.frequency);
  const hum = osc(rig, 'sine', f / 2, n.t, end, 4);
  const hg = gain(rig, 0.22);
  hum.connect(hg).connect(g);
  c.connect(g).connect(out);
  until(c, g);
};

const clav: Instrument = (rig, out, n) => {
  const f = hz(n.midi[0]);
  const g = gain(rig);
  const end = adsr(g.gain, n.t, n.dur * 0.8, 0.5 + 0.2 * n.vel, 0.002, 0.09, 0.35, 0.025);
  const bp = filter(rig, 'bandpass', 1500, 1.1);
  bp.frequency.setValueAtTime(2700, n.t);
  bp.frequency.setTargetAtTime(1150, n.t, 0.045);
  const o = osc(rig, rig.wave('pulse'), f, n.t, end);
  o.connect(bp);
  const dry = gain(rig, 0.22);
  osc(rig, 'square', f, n.t, end, 5).connect(dry).connect(bp);
  bp.connect(g).connect(out);
  until(o, g);
};

/** Level and position of each drum, seen from the audience. */
const KIT: Record<DrumId, [number, number]> = {
  kick: [0.66, 0], snare: [0.86, 0], hat: [0.32, 0.35], open: [0.3, 0.35], pedal: [0.3, 0.35], ride: [0.36, -0.42], crash: [0.42, -0.5], rim: [0.42, 0.1],
  snap: [0.6, -0.25], shaker: [0.26, 0.55], tamb: [0.24, -0.5], tomH: [0.62, 0.3], tomM: [0.66, -0.1], tomL: [0.72, -0.4],
  congaH: [0.5, 0.25], congaL: [0.55, -0.05], clap: [0.42, 0.15], brush: [0.4, 0], knock: [0.6, 0],
};
/** One panner per place on the riser, shared by every hit there. */
const seats = new WeakMap<AudioNode, Map<number, AudioNode>>();
function seat(rig: Rig, out: AudioNode, pan: number): AudioNode {
  let m = seats.get(out);
  if (!m) { m = new Map(); seats.set(out, m); }
  let p = m.get(pan);
  if (!p) { const s = rig.ctx.createStereoPanner(); s.pan.value = pan; s.connect(out); p = s; m.set(pan, p); }
  return p;
}
const drums: Instrument = (rig, out, n) => {
  const [lvl, pan] = KIT[n.drum!];
  sample(rig, pan && !rig.lite ? seat(rig, out, pan) : out, n.drum!, n.t, lvl * n.vel ** 1.25, 0.985 + n.rnd * 0.03);
};

export const INSTRUMENTS: Record<InstId, Instrument> = {
  bass, walkbass, brass: brassSection(false), swell: brassSection(true), lead, hilead, horn, mute, organ, ep, vibes, bell, clav, drums,
};
