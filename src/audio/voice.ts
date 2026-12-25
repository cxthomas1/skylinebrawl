/**
 * A sound effect is one Voice: a small cluster of tones, filtered noise and bank samples behind a single fader.
 * The VoicePool caps how many run at once and lets important sounds push out trivial ones.
 */
import type { BankId } from './bank';
import { coarse, type Rig } from './rig';

export interface ToneOpts {
  type?: OscillatorType;
  /** Start pitch, end pitch, and how long the glide takes. */
  f: number; to?: number; glide?: number;
  /** Delay from the start of the voice, attack, hold, decay to silence. */
  at?: number; a?: number; hold?: number; d: number;
  g: number;
  detune?: number;
  /** Low-pass: start, end over the life of the tone. */
  lp?: [number, number];
  vib?: { rate: number; cents: number };
}
export interface AirOpts {
  at?: number; a?: number; hold?: number; d: number;
  g: number;
  type?: BiquadFilterType;
  f: number; to?: number; q?: number;
}
export interface PlayOpts {
  at?: number; g: number; rate?: number;
  /** Fade in, and cut the sample short. */
  a?: number; len?: number;
  hp?: number; lp?: number;
  reverse?: boolean;
  loop?: boolean;
}

export class Voice {
  readonly t: number;
  readonly prio: number;
  end: number;
  private readonly out: GainNode;
  private tail: AudioNode;
  private readonly srcs: AudioScheduledSourceNode[] = [];

  constructor(private readonly rig: Rig, t: number, prio: number, pan: number, gain: number, verb: number) {
    const { ctx } = rig;
    this.t = t;
    this.prio = prio;
    this.end = t;
    this.out = ctx.createGain();
    this.out.gain.value = gain;
    let tail: AudioNode = this.out;
    if (Math.abs(pan) > 0.02) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      this.out.connect(p);
      tail = p;
    }
    tail.connect(rig.sfx);
    if (verb > 0) {
      const s = ctx.createGain();
      s.gain.value = verb;
      tail.connect(s).connect(rig.sfxVerb);
    }
    this.tail = tail;
  }

  private envelope(at: number, a: number, hold: number, d: number, g: number): [GainNode, number, number] {
    const n = this.rig.ctx.createGain();
    const t0 = this.t + at;
    n.gain.setValueAtTime(0, t0);
    n.gain.linearRampToValueAtTime(g, t0 + a);
    if (hold) n.gain.setValueAtTime(g, t0 + a + hold);
    const end = t0 + a + hold + d;
    n.gain.exponentialRampToValueAtTime(Math.max(1e-5, g * 0.001), end);
    n.connect(this.out);
    this.end = Math.max(this.end, end);
    return [n, t0, end + 0.01];
  }

  tone(o: ToneOpts): this {
    const { ctx } = this.rig;
    const [env, t0, end] = this.envelope(o.at ?? 0, o.a ?? 0.002, o.hold ?? 0, o.d, o.g);
    const x = ctx.createOscillator();
    x.type = o.type ?? 'sine';
    coarse(x.frequency, x.detune);
    x.frequency.setValueAtTime(o.f, t0);
    if (o.to) x.frequency.exponentialRampToValueAtTime(o.to, t0 + (o.glide ?? o.d));
    if (o.detune) x.detune.value = o.detune;
    if (o.vib) {
      const l = ctx.createOscillator();
      l.frequency.value = o.vib.rate;
      const d = ctx.createGain();
      d.gain.value = o.vib.cents;
      l.connect(d).connect(x.detune);
      l.start(t0); l.stop(end);
      this.srcs.push(l);
    }
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      coarse(f.frequency);
      f.frequency.setValueAtTime(o.lp[0], t0);
      f.frequency.exponentialRampToValueAtTime(o.lp[1], end);
      x.connect(f).connect(env);
    } else x.connect(env);
    x.start(t0); x.stop(end);
    this.srcs.push(x);
    return this;
  }

  /** Filtered noise: whooshes, dust, spray. */
  air(o: AirOpts): this {
    const { ctx } = this.rig;
    const [env, t0, end] = this.envelope(o.at ?? 0, o.a ?? 0.004, o.hold ?? 0, o.d, o.g);
    const s = ctx.createBufferSource();
    s.buffer = this.rig.noise();
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    coarse(f.frequency);
    f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, end);
    s.connect(f).connect(env);
    s.start(t0, Math.random() * 2.5); s.stop(end);
    this.srcs.push(s);
    return this;
  }

  /** A sound from the bank. */
  play(id: BankId, o: PlayOpts): this {
    const { ctx } = this.rig;
    const s = ctx.createBufferSource();
    s.buffer = o.reverse ? this.rig.reversed(id) : this.rig.buffer(id);
    const rate = o.rate ?? 1;
    s.playbackRate.value = rate;
    s.loop = !!o.loop;
    const t0 = this.t + (o.at ?? 0);
    const len = o.len ?? s.buffer.duration / rate;
    const g = ctx.createGain();
    if (o.a) { g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(o.g, t0 + o.a); } else g.gain.value = o.g;
    if (o.len) { g.gain.setValueAtTime(o.g, t0 + Math.max(o.a ?? 0, len * 0.6)); g.gain.linearRampToValueAtTime(0, t0 + len); }
    let head: AudioNode = s;
    for (const [type, f] of [['highpass', o.hp], ['lowpass', o.lp]] as const) if (f) {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      head.connect(b);
      head = b;
    }
    head.connect(g).connect(this.out);
    s.start(t0); s.stop(t0 + len + 0.01);
    this.srcs.push(s);
    this.end = Math.max(this.end, t0 + len);
    return this;
  }

  /** Unplug a finished voice. */
  dispose(): void { this.out.disconnect(); this.tail.disconnect(); }

  /** Let go early (stolen voice, released charge). */
  release(at: number, sec = 0.012): void {
    const now = Math.max(this.t, at);
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(0, now, sec / 3);
    for (const s of this.srcs) { try { s.stop(now + sec * 2); } catch { /* already over */ } }
    this.end = Math.min(this.end, now + sec * 2);
  }
}

export class VoicePool {
  private live: Voice[] = [];
  private dying: Voice[] = [];
  private readonly last = new Map<string, number>();
  constructor(private readonly rig: Rig, private readonly max = 22) {}

  /** Returns null when the desk is full of more important sounds. */
  open(t: number, prio: number, pan = 0, gain = 1, verb = 0): Voice | null {
    this.sweep(t);
    if (this.live.length >= this.max) {
      let weakest = this.live[0];
      for (const v of this.live) if (v.prio < weakest.prio || (v.prio === weakest.prio && v.t < weakest.t)) weakest = v;
      if (weakest.prio > prio) return null;
      weakest.release(t);
      this.live.splice(this.live.indexOf(weakest), 1);
      this.dying.push(weakest);
    }
    const v = new Voice(this.rig, t, prio, pan, gain, verb);
    this.live.push(v);
    return v;
  }

  private sweep(t: number): void {
    const over = (v: Voice): boolean => { if (v.end + 0.05 > t) return false; v.dispose(); return true; };
    this.live = this.live.filter((v) => !over(v));
    this.dying = this.dying.filter((v) => !over(v));
  }

  /** Whether a key sounded within `window` seconds, without claiming it. */
  recent(key: string, t: number, window: number): boolean {
    const p = this.last.get(key);
    return p !== undefined && t >= p && t - p < window;
  }

  /** True the first time a key is seen within `window` seconds: folds same-tick duplicates into one sound. */
  fresh(key: string, t: number, window = 0.028): boolean {
    const p = this.last.get(key);
    if (p !== undefined && t - p < window && t >= p) return false;
    this.last.set(key, t);
    return true;
  }

  get count(): number { return this.live.length; }
}
