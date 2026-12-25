/**
 * Every sound effect in the game. `event()` maps sim events to recipes, `state()` runs the few sounds that last as long
 * as something is true (a held charge, rising water, stopped time). Pitched effects sit in C minor with the music.
 */
import type { UiSound } from '../app-types';
import { ENTER, entering } from '../render/api';
import { goodbye } from '../render/fx';
import type { Entity, EntityKind, Fighter, FighterId, HitFx, SimEvent, World } from '../sim/types';
import { COUNT_AT } from '../sim/world';
import type { BankId, Call, Cry, VoiceId } from './bank';
import type { Rig } from './rig';
import { hz, pitch } from './score';
import { VoicePool, type Voice } from './voice';

const N = (name: string): number => hz(pitch(name));
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Small random detune so repeats do not machine-gun. */
const vary = (amount = 0.04): number => 1 + (Math.random() * 2 - 1) * amount;

/** Launch speed (px/frame) → 0..1. A jab is about 5; with a drag of 0.42 a KO from centre stage needs about 34. */
export const hitPower = (launch: number): number => clamp01((launch - 5) / 30);

/** Body size: how low a fighter's own movement noises sit. */
const HEFT: Record<FighterId, number> = { fresnel: 1, ballast: 0.74, tourbillon: 1.18, gavel: 0.9 };

/** Everything ui() answers to. The last three are newer than the shared UiSound type. */
export type MenuSound = UiSound | 'refuse' | 'slam' | 'sweep';

/** Launch speed from which a hit is worth a yelp, and how long (seconds) before the same fighter yelps or strains again. */
const YELP = 18, YELP_GAP = 40 / 60, STRAIN_GAP = 0.9;
/** Seconds between any two yelps or grunts in the whole match, so four fighters do not turn into a playground. */
const ROOM_GAP = 0.5;
/** Who may talk over whom. */
const RANK = { effort: 1, hurt: 2, taunt: 3, win: 4, cry: 5, bid: 6 };
/** The auctioneer's seat among the mouths, and the fighter-select screen's. Fighters sit at their own ids. */
const AUCTIONEER = -1, PICKED = -2;
interface Say { g: number; rank: number; at?: number; pan?: number; rate?: number; /** Send it into the distance. */ far?: boolean }

export interface HitOpts { launch: number; fx: HitFx; big?: boolean; pan?: number; dmg?: number }

export class Sfx {
  readonly pool: VoicePool;
  private readonly held = new Map<string, Voice>();
  /** Falling giants already announced. */
  private readonly falling = new WeakSet<Entity>();
  /** What Gavel threw last: 0 vase, 1 painting, 2 safe. */
  private lot = 0;
  private lastClock = -1;
  /** Who is talking right now. One mouth each. */
  private readonly mouths = new Map<number, { v: Voice; rank: number }>();
  /** Times each fighter has made a small noise: they alternate between two takes. */
  private readonly takes = new Map<number, number>();
  private cheered = false;

  /** `clock` gives the time new sounds start at: the context's own clock in the game, a cursor in the offline renderer. */
  constructor(private readonly rig: Rig, private readonly clock: () => number = () => rig.ctx.currentTime + 0.002) {
    this.pool = new VoicePool(rig, rig.lite ? 11 : 20);
  }

  // ───────────────────────────── voices ─────────────────────────────

  /**
   * One line from one mouth. A new line replaces that mouth's old one unless the old one matters more. Two fighters may
   * talk at once (one on phones) plus the auctioneer; a third has to be more important than one of them.
   */
  say(mouth: number, line: VoiceId, o: Say): void {
    const t = this.clock();
    for (const [k, m] of this.mouths) if (m.v.end <= t) this.mouths.delete(k);
    const mine = this.mouths.get(mouth);
    if (mine && mine.rank > o.rank) return;
    if (mine) this.hush(mouth);
    const others = [...this.mouths].filter(([k]) => k !== AUCTIONEER);
    if (mouth !== AUCTIONEER && others.length >= (this.rig.lite ? 1 : 2)) {
      const [k, least] = others.reduce((a, b) => (b[1].rank < a[1].rank ? b : a));
      if (least.rank >= o.rank) return;
      this.hush(k);
    }
    const v = this.pool.open(t, 3 + o.rank, o.pan ?? 0, 1, o.far ? 0.7 : 0.1);
    if (!v) return;
    const rate = (o.rate ?? 1) * vary(0.04);
    v.play(line, { at: o.at, g: o.g, rate, ...(o.far ? { lp: 1900, len: 0.8 / rate } : {}) });
    this.mouths.set(mouth, { v, rank: o.rank });
  }
  private hush(mouth: number): void {
    this.mouths.get(mouth)?.v.release(this.clock(), 0.05);
    this.mouths.delete(mouth);
  }
  private bid(line: Call, at: number, g: number): void { this.say(AUCTIONEER, `bid/${line}`, { g, at, rank: RANK.bid }); }
  /** A fighter's line. Two of the same fighter in one match are tuned a little apart. */
  private voice(w: World, f: Fighter, cry: Cry, o: Say): void {
    let twins = 0;
    for (const x of w.fighters) if (x.id < f.id && x.char === f.char) twins++;
    const n = (this.takes.get(f.id) ?? 0) + 1;
    this.takes.set(f.id, n);
    const line: Cry = n % 2 === 0 && (cry === 'hurt' || cry === 'effort') ? `${cry}2` : cry;
    this.say(f.id, `${f.char}/${line}`, { ...o, rate: (o.rate ?? 1) * [1, 0.92, 1.08, 0.86][Math.min(3, twins)] });
  }

  // ───────────────────────────── arrivals and taunts ─────────────────────────────

  /** `a`: ticks since this fighter's cue in the opening count. Kept under the auctioneer. */
  private entrance(char: FighterId, a: number, pan: number): void {
    const o = (gain = 1.35): Voice | null => this.pool.open(this.clock(), 5, pan, gain, 0.2);
    if (char === 'fresnel') { // the lamp catches, then she is there
      if (a === 0) o()?.play('glass', { g: 0.3, rate: N('g5') / N('c6') }).play('glass', { at: 0.09, g: 0.26, rate: N('d6') / N('c6') }).air({ f: 1200, to: 6000, q: 1.4, a: 0.3, d: 0.3, g: 0.12 });
      else if (a === ENTER.land.fresnel) o()?.play('glass', { g: 0.24, rate: N('g6') / N('c6') }).play('scuff', { g: 0.24 });
    } else if (char === 'ballast') { // down the chain and through the paving
      if (a === 0) o()?.play('chain', { g: 0.34, rate: 0.9 }).air({ f: 1500, to: 300, q: 1.2, a: 0.2, d: 0.25, g: 0.3 });
      else if (a === ENTER.land.ballast) o(0.75)?.play('boom', { g: 0.42, rate: 1.3, len: 0.6 }).play('clang', { g: 0.34, rate: 0.8, len: 0.6 }).play('rubble', { g: 0.4, rate: 0.85 }).tone({ f: 130, to: 46, glide: 0.07, d: 0.3, g: 0.6 });
    } else if (char === 'tourbillon') { // wound up, then let go
      if (a === 0) o()?.play('ratchet', { g: 0.5, rate: 0.85 }).play('ratchet', { at: 0.15, g: 0.42, rate: 1.1 });
      else if (a === ENTER.land.tourbillon) o()?.play('spring', { g: 0.24, rate: 1.5, len: 0.3 }).play('tick', { g: 0.5, rate: 0.8 }).play('scuff', { g: 0.3, rate: 1.2 });
    } else if (a === 0) o()?.play('creak', { g: 0.2, rate: 1.3, len: 0.25 }).tone({ type: 'triangle', f: 95, to: 190, a: 0.03, d: 0.22, g: 0.2 }); // the podium comes up
    else if (a === ENTER.rap) o()?.play('knock', { g: 0.6, rate: 1.05 });
  }

  /** On the exact ticks of the pose, so a taunt that is cut short is also cut short by ear. */
  private taunt(w: World, f: Fighter, pan: number): void {
    const t = f.sf, up = (f.v.taunts || 1) % 2 === 0;
    const o = (gain = 1): Voice | null => this.pool.open(this.clock(), 5, pan, gain, 0.22);
    switch (f.char) {
      case 'fresnel': // long-short from the lamp
        if (t === 20) o(1.4)?.play('glass', { g: 0.3, rate: N('g5') / N('c6') });
        else if (t === 32) o(1.4)?.play('glass', { g: 0.28, rate: N(up ? 'c6' : 'd6') / N('c6') });
        break;
      case 'ballast':
        if (t === 18 || t === 30) o()?.play('clang', { g: 0.38, rate: (t === 18 ? 1.7 : 1.55) * vary(0.02), len: 0.4, lp: 3800 }).play('body', { g: 0.24, rate: 1.4 });
        break;
      case 'tourbillon':
        if (t === 6 || t === 18 || t === 30) o(1.8)?.play(t === 18 ? 'tock' : 'tick', { g: 0.6, rate: 0.95 }).play('scuff', { g: 0.12, rate: 1.4 });
        else if (t === 42) o(1.6)?.play('snap', { g: 0.5, rate: 1.25 }).play('steel', { g: 0.14, rate: 1.5, len: 0.16 });
        break;
      case 'gavel':
        if (t === 12) this.say(f.id, 'gavel/call', { g: 0.4, pan, rank: RANK.taunt, rate: up ? 1.06 : 1 });
        else if (t === 34) o()?.play('knock', { g: 0.55, rate: 1.15 });
        break;
    }
  }

  // ───────────────────────────── the hit ─────────────────────────────

  /**
   * Layers: low thump with a fast pitch drop, padded body, dry crack, a breath of noise, and the colour of the weapon.
   * All of them grow with launch speed: a jab is a tick, a finishing blow is a small building falling over.
   */
  hit(o: HitOpts): void {
    const p = Math.max(hitPower(o.launch), o.big ? 0.62 : 0);
    const q = Math.sqrt(p);
    const v = this.pool.open(this.clock(), 6 + p * 3, o.pan ?? 0, 0.8 + 0.26 * q, 0.05 + 0.3 * p * p);
    if (!v) return;
    const r = vary(0.035);
    // Thump. The octave above is what laptop speakers can actually play.
    v.tone({ f: (215 - 55 * p) * r, to: (74 - 32 * p) * r, glide: 0.045 + 0.085 * p, d: 0.1 + 0.36 * p, g: 0.42 + 0.42 * q });
    v.tone({ type: 'triangle', f: (430 - 90 * p) * r, to: (150 - 48 * p) * r, glide: 0.035 + 0.06 * p, d: 0.06 + 0.17 * p, g: 0.24 + 0.24 * q });
    v.play('body', { g: 0.3 + 0.55 * q, rate: (1.35 - 0.5 * p) * r });
    v.play('crack', { g: 0.55 + 0.55 * q, rate: (1.32 - 0.42 * p) * vary(0.05) });
    v.air({ f: 3200 - 1200 * p, to: 700, q: 0.7, d: 0.035 + 0.15 * p, g: 0.4 + 0.5 * q });
    // The knock. This is the part of a punch a phone speaker can reproduce; without it hits vanish there.
    v.tone({ type: 'triangle', f: (980 - 260 * p) * r, to: 420, glide: 0.03 + 0.03 * p, d: 0.05 + 0.08 * p, g: 0.24 + 0.2 * q });
    if (p > 0.42) {
      const b = (p - 0.42) / 0.58;
      v.play('boom', { at: 0.004, g: 0.16 + 0.54 * b, rate: 1.4 - 0.35 * b, len: 0.35 + 1.1 * b });
      v.play('crack', { at: 0.028, g: 0.42 * b, rate: 0.62 });
      if (p > 0.72) v.play('rubble', { at: 0.05, g: 0.5 * b, rate: 0.9 });
    }
    this.colour(v, o.fx, p, q * (1 + 0.55 * p));
  }

  private colour(v: Voice, fx: HitFx, p: number, q: number): void {
    const r = vary(0.05);
    switch (fx) {
      case 'slash':
        v.play('steel', { g: 0.34 + 0.32 * q, rate: (1.22 - 0.3 * p) * r, len: 0.2 + 0.45 * p });
        v.air({ f: 7200, to: 2600, q: 0.9, d: 0.07 + 0.09 * p, g: 0.3 + 0.12 * q });
        break;
      case 'metal':
        v.play('clang', { g: 0.4 + 0.4 * q, rate: (1.5 - 0.62 * p) * r, len: 0.24 + 1.0 * p });
        break;
      case 'light':
        v.play('glass', { g: 0.4 + 0.24 * q, rate: (p > 0.5 ? 1 : 1.498) * vary(0.008), len: 0.3 + 0.6 * p });
        v.tone({ f: N('g6'), d: 0.14 + 0.3 * p, g: 0.1 + 0.06 * q });
        break;
      case 'gear':
        v.play('ratchet', { g: 0.62 + 0.3 * q, rate: (1.12 - 0.25 * p) * r });
        v.play('steel', { g: 0.14 + 0.18 * q, rate: 0.72 * r, len: 0.16 + 0.3 * p });
        break;
      case 'gavel':
        v.play('knock', { g: 0.6 + 0.36 * q, rate: (1.18 - 0.42 * p) * r });
        if (p > 0.5) v.play('knock', { at: 0.018, g: 0.5 * p, rate: 0.55 });
        break;
      case 'water':
        v.play('splash', { g: 0.48 + 0.42 * q, rate: (1.25 - 0.4 * p) * r, len: 0.35 + 0.6 * p });
        break;
      case 'coin':
        v.play('coins', { g: 0.5 + 0.3 * q, rate: 1.05 * r });
        break;
      default: // blunt: a second, duller knuckle
        v.play('crack', { at: 0.012, g: 0.3 + 0.2 * q, rate: 0.85 * r }).tone({ type: 'triangle', f: 760 * r, to: 300, glide: 0.022, d: 0.05 + 0.05 * p, g: 0.22 + 0.12 * q });
    }
  }

  // ───────────────────────────── movement and defence ─────────────────────────────

  private whoosh(pan: number, f0: number, peak: number, f1: number, len: number, g: number, prio = 2): Voice | null {
    const v = this.pool.open(this.clock(), prio, pan);
    // Up to the peak and away again: two short sweeps read as one arc passing the ear.
    v?.air({ f: f0, to: peak, q: 1.3, a: len * 0.42, d: len * 0.2, g })
      .air({ at: len * 0.34, f: peak, to: f1, q: 1.1, a: len * 0.1, d: len * 0.6, g });
    return v;
  }

  swing(from: FighterId, weight: number, pan: number): void {
    const h = HEFT[from] * vary(0.06);
    const w = weight;
    const v = this.whoosh(pan, 420 * h, (w === 2 ? 1250 : w === 1 ? 1900 : 2700) * h, (w === 2 ? 260 : 520) * h, w === 2 ? 0.27 : w === 1 ? 0.17 : 0.11, [0.68, 0.74, 0.84][w], 2 + w * 0.5);
    if (!v) return;
    if (w === 2) v.tone({ type: 'triangle', f: 150 * h, to: 62 * h, a: 0.05, d: 0.18, g: 0.2 });
    if (from === 'ballast') v.play('chain', { g: 0.1 + 0.09 * w, rate: 1.1 * vary(), len: 0.12 + 0.12 * w });
    else if (from === 'fresnel') v.play('glass', { at: 0.03, g: 0.035 + 0.03 * w, rate: 2 * vary(0.02), len: 0.2 });
    else if (from === 'tourbillon') v.play('tick', { g: 0.16 + 0.1 * w, rate: vary(0.1) }).play('steel', { at: 0.02, g: 0.03 + 0.035 * w, rate: 1.4, len: 0.16 });
    else v.air({ f: 5200, to: 1800, q: 2, a: 0.02, d: 0.07 + 0.04 * w, g: 0.1 + 0.05 * w });
  }

  private shieldUp(pan: number): void {
    this.pool.open(this.clock(), 3, pan, 1.4)?.tone({ f: N('g4'), to: N('c5'), glide: 0.07, a: 0.012, d: 0.16, g: 0.16 })
      .tone({ type: 'triangle', f: N('c4'), a: 0.012, d: 0.13, g: 0.14 }).air({ f: 900, to: 2600, a: 0.02, d: 0.08, g: 0.12 });
  }
  private shieldHit(dmg: number, pan: number): void {
    const p = clamp01(dmg / 20);
    const v = this.pool.open(this.clock(), 5, pan, 0.8 + 0.3 * p, 0.08);
    v?.play('body', { g: 0.42 + 0.3 * p, rate: 1.1 - 0.3 * p }).play('glass', { g: 0.18 + 0.12 * p, rate: 0.5 * vary(0.02), lp: 2600, len: 0.24 })
      .tone({ f: 260, to: 120, glide: 0.06, d: 0.12 + 0.1 * p, g: 0.4 }).air({ f: 1500, to: 600, d: 0.05, g: 0.25 });
  }
  /** Perfect guard. Nothing else in the game is this bright or rings this cleanly. */
  parry(pan: number): void {
    const v = this.pool.open(this.clock(), 9, pan * 0.5, 1, 0.32);
    v?.play('tick', { g: 0.7, rate: 0.8 }).play('steel', { g: 0.24, rate: 1.5, len: 0.25 })
      .tone({ f: N('c6'), d: 0.5, g: 0.3 }).tone({ at: 0.045, f: N('g6'), d: 0.8, g: 0.34 }).tone({ at: 0.045, f: N('g6') * 1.004, d: 0.7, g: 0.2 })
      .tone({ at: 0.045, f: N('d7'), d: 0.45, g: 0.13 }).tone({ type: 'triangle', f: N('c5'), d: 0.12, g: 0.3 })
      .air({ at: 0.03, f: 5000, to: 11000, q: 1.2, a: 0.02, d: 0.24, g: 0.12 });
  }
  private shieldBreak(pan: number): void {
    const v = this.pool.open(this.clock(), 9, pan, 1, 0.3);
    v?.play('shatter', { g: 0.85, rate: 0.82 }).play('boom', { g: 0.5, rate: 1.3, len: 0.7 }).play('crack', { g: 0.6, rate: 0.8 });
    // Dizzy little fall: Eb, C, Ab, F#.
    ['eb6', 'c6', 'ab5', 'gb5'].forEach((k, i) => v?.tone({ type: 'triangle', at: 0.14 + i * 0.1, f: N(k), to: N(k) * 0.94, d: 0.2, g: 0.2, vib: { rate: 11, cents: 40 } }));
  }

  private jump(kind: 'ground' | 'air' | 'wall', h: number, pan: number): void {
    const v = this.pool.open(this.clock(), 2, pan, kind === 'air' ? 1.5 : 1.1);
    if (!v) return;
    if (kind === 'air') {
      v.air({ f: 700 * h, to: 2500 * h, q: 1.5, a: 0.03, d: 0.1, g: 0.42 }).air({ at: 0.075, f: 1100 * h, to: 3200 * h, q: 1.6, a: 0.02, d: 0.1, g: 0.3 })
        .tone({ f: 330 * h, to: 720 * h, glide: 0.09, a: 0.01, d: 0.11, g: 0.12 });
    } else {
      v.play('scuff', { g: kind === 'wall' ? 0.6 : 0.34, rate: 1.05 * h * vary() }).air({ f: 420 * h, to: 1600 * h, q: 1.2, a: 0.025, d: 0.12, g: 0.34 })
        .tone({ f: 190 * h, to: 360 * h, glide: 0.08, a: 0.008, d: 0.09, g: 0.14 });
      if (kind === 'wall') v.tone({ f: 170, to: 85, glide: 0.03, d: 0.09, g: 0.4 });
    }
  }
  private land(hard: boolean, h: number, pan: number): void {
    const v = this.pool.open(this.clock(), hard ? 3 : 1.5, pan, 1, hard ? 0.08 : 0);
    v?.play('scuff', { g: hard ? 0.55 : 0.3, rate: 0.85 * h * vary() }).tone({ f: (hard ? 135 : 160) * h, to: 58 * h, glide: 0.04, d: hard ? 0.17 : 0.09, g: hard ? 0.62 : 0.32 });
    if (hard) v?.play('rubble', { g: 0.3, rate: 1.15, len: 0.28 });
  }

  // ───────────────────────────── specials ─────────────────────────────

  /** The wind-up of a special, starting on frame 1. The payoff comes from a spawn, cue or hit some frames later. */
  special(from: FighterId, slot: string, pan: number): void {
    const t = this.clock();
    const v = this.pool.open(t, 5, pan, 1.4, 0.16);
    if (!v) return;
    const glass = (at: number, note: string, g: number): void => { v.play('glass', { at, g, rate: N(note) / N('c6'), len: 0.55 }); };
    switch (`${from}/${slot}`) {
      // Fresnel: lens chimes. Every special is an arpeggio of the same open chord.
      case 'fresnel/nspecial':
        glass(0, 'c6', 0.16); glass(0.06, 'd6', 0.2);
        v.air({ f: 2400, to: 7600, q: 2, a: 0.1, d: 0.08, g: 0.12 });
        break;
      case 'fresnel/sspecial':
        v.tone({ type: 'sawtooth', f: N('c4'), to: N('g4'), glide: 0.2, a: 0.12, d: 0.12, g: 0.1, lp: [500, 4200] }).tone({ f: N('c5'), to: N('c6'), glide: 0.2, a: 0.14, d: 0.1, g: 0.16 });
        glass(0.02, 'g6', 0.12);
        break;
      case 'fresnel/uspecial':
        ['c5', 'g5'].forEach((k, i) => glass(i * 0.05, k, 0.26));
        break;
      case 'fresnel/dspecial':
        v.play('glass', { reverse: true, g: 0.3, rate: 3.4, a: 0.02 }).air({ at: 0.02, f: 9000, to: 3000, type: 'highpass', a: 0.05, d: 0.2, g: 0.16 })
          .tone({ f: N('c7'), to: N('g6'), at: 0.06, d: 0.24, g: 0.13 });
        break;
      // Ballast: chain, hull and winch.
      case 'ballast/nspecial':
        v.play('chain', { g: 0.52, rate: 0.86 }).play('creak', { g: 0.3, rate: 1.1 });
        break;
      case 'ballast/sspecial':
        v.play('creak', { g: 0.26, rate: 1.4, len: 0.26 }).play('chain', { g: 0.22, rate: 0.8, len: 0.22 });
        break;
      case 'ballast/uspecial':
        v.play('creak', { g: 0.26, rate: 1.7, len: 0.2 }).tone({ type: 'triangle', f: 110, to: 170, a: 0.04, d: 0.1, g: 0.2 });
        break;
      case 'ballast/dspecial':
        v.play('creak', { g: 0.42, rate: 0.7 }).tone({ type: 'triangle', f: 240, to: 80, a: 0.03, d: 0.34, g: 0.4 }).play('chain', { g: 0.22, rate: 0.7 });
        break;
      // Tourbillon: escapements and mainsprings.
      case 'tourbillon/nspecial':
        v.play('tick', { g: 0.6 }).play('tock', { at: 0.09, g: 0.6 }).play('ratchet', { at: 0.03, g: 0.42, rate: 1.1 });
        break;
      case 'tourbillon/sspecial':
        v.play('tick', { g: 0.5, rate: 1.2 }).play('steel', { at: 0.02, g: 0.26, rate: 1.25, len: 0.3 }).air({ f: 1500, to: 5400, q: 1.6, a: 0.05, d: 0.1, g: 0.36 });
        break;
      case 'tourbillon/uspecial':
        for (let i = 0; i < 5; i++) v.play('tick', { at: i * 0.024, g: 0.36, rate: 0.9 + i * 0.12 });
        break;
      case 'tourbillon/dspecial': // Nine frames of winding backwards; the 'rewind' and 'arrive' cues finish the sentence.
        for (let i = 0; i < 4; i++) v.play(i % 2 ? 'tock' : 'tick', { at: 0.075 * i - 0.009 * i * i, g: 0.5, rate: 0.9 + i * 0.14 });
        v.play('glass', { reverse: true, g: 0.26, rate: 6 }).air({ f: 500, to: 5200, q: 2.2, a: 0.13, d: 0.03, g: 0.4 }).tone({ type: 'triangle', f: N('c4'), to: N('c6'), glide: 0.15, a: 0.12, d: 0.04, g: 0.2 });
        break;
      // Gavel: block, paddle, and a room full of money.
      case 'gavel/nspecial':
        v.air({ f: 700, to: 2300, a: 0.05, d: 0.12, g: 0.42 }).play('murmur', { g: 0.2, len: 0.7, a: 0.05, rate: 1.05 }).play('knock', { g: 0.2, rate: 1.5 });
        break;
      case 'gavel/sspecial':
        v.play('scuff', { g: 0.34, rate: 0.7 }).play('knock', { g: 0.14, rate: 0.7 }).play('murmur', { g: 0.1, len: 0.4, a: 0.05 });
        break;
      case 'gavel/uspecial':
        v.play('knock', { g: 0.4, rate: 1.05 }).air({ at: 0.05, f: 400, to: 1900, a: 0.08, d: 0.24, g: 0.4 });
        break;
      case 'gavel/dspecial':
        v.play('knock', { g: 0.7, rate: 0.66 }).play('murmur', { at: 0.04, g: 0.17, len: 0.6, a: 0.08, rate: 0.88 }).tone({ f: N('g2'), d: 0.35, g: 0.3 });
        break;
    }
  }

  /** One signature per ultimate; each owns the first second and a half. */
  ultimate(from: FighterId): void {
    const t = this.clock();
    const v = this.pool.open(t, 10, 0, 1, 0.4);
    if (!v) return;
    v.play('crack', { g: 0.4, rate: 0.6 });
    switch (from) {
      case 'fresnel': // The fog signal of Skerry Nine, then the lamp catches.
        for (const [at, len] of [[0, 0.42], [0.58, 0.75]] as const) for (const [k, g] of [['c3', 0.22], ['g3', 0.2], ['bb2', 0.12]] as const)
          v.tone({ type: 'sawtooth', at, f: N(k) * 0.985, to: N(k), glide: 0.1, a: 0.06, hold: len - 0.16, d: 0.3, g, lp: [420, 1300] });
        ['c5', 'g5', 'bb5', 'd6', 'g6', 'c7'].forEach((k, i) => v.play('glass', { at: 0.5 + i * 0.075, g: 0.24, rate: N(k) / N('c6') }));
        v.air({ at: 0.4, f: 900, to: 9000, q: 0.8, a: 0.6, d: 0.6, g: 0.22 });
        break;
      case 'ballast': // Pressure drops, hull groans, two strokes of the ship's bell, then the water.
        v.tone({ f: 82, to: 30, a: 0.02, d: 1.5, g: 0.8 }).play('creak', { g: 0.5, rate: 0.55 }).play('creak', { at: 0.5, g: 0.36, rate: 0.42 });
        for (const at of [0.22, 0.44]) v.play('clang', { at, g: 0.42, rate: 1.9, hp: 500, len: 0.9 }).tone({ at, f: N('eb5'), d: 0.9, g: 0.16 });
        v.play('splash', { at: 0.62, g: 0.5, rate: 0.6 }).air({ at: 0.3, type: 'lowpass', f: 260, to: 1300, a: 0.8, d: 0.9, g: 0.5 });
        break;
      case 'tourbillon': { // Thirteen ticks, faster and faster. What they lead to is the 'timestop' cue, one second in.
        let at = 0;
        for (let i = 0; i < 13; i++) { v.play(i % 2 ? 'tock' : 'tick', { at, g: 0.7 + i * 0.05, rate: 1 + i * 0.02 }); at += 0.13 * 0.87 ** i + 0.012; }
        v.play('glass', { at: 0.5, reverse: true, g: 0.3, rate: 2.2 }).tone({ type: 'triangle', f: N('c3'), to: N('gb4'), glide: 0.95, a: 0.6, hold: 0.3, d: 0.08, g: 0.2 });
        break;
      }
      case 'gavel': // The room gasps; three raps climb; the chord says money.
        v.play('gasp', { g: 0.42 });
        [0.3, 0.52, 0.74].forEach((at, i) => v.play('knock', { at, g: 0.7 + i * 0.1, rate: 0.8 + i * 0.12 }));
        for (const k of ['c3', 'g3', 'b3', 'eb4', 'ab4']) v.tone({ type: 'sawtooth', at: 0.74, f: N(k), a: 0.02, hold: 0.25, d: 0.6, g: 0.1, lp: [3200, 700] });
        v.play('coins', { at: 0.8, g: 0.3 });
        break;
    }
  }

  /** One-off moments from sim/scripts. `n` is whatever number the script finds useful (see each case). */
  cue(name: string, pan: number, n = 0): void {
    const t = this.clock();
    const quiet = name === 'tick' || name === 'whirl' || name === 'soldout' || name === 'cooldown';
    if (!this.pool.fresh('cue/' + name, t, name === 'soldout' || name === 'cooldown' ? 0.2 : name === 'tick' ? 0.03 : 0.05)) return;
    if (name === 'gavel' && n >= 2) return this.quake(pan, 'wood', (n - 1) / 3);
    if (name === 'splash') return this.quake(pan, 'sea', 1);
    const v = this.pool.open(t, quiet ? 3 : 7, pan, quiet ? 1.6 : 1.1, quiet ? 0.05 : 0.18);
    if (!v) return;
    switch (name) {
      // ── Fresnel ──
      case 'chime': // n: 0 a pane sets, 1 a stair lights
        if (n) v.play('glass', { g: 0.34, rate: N('d6') / N('c6') }).play('glass', { at: 0.05, g: 0.26, rate: N('g6') / N('c6') }).air({ f: 900, to: 3800, a: 0.04, d: 0.2, g: 0.32 });
        else v.play('glass', { g: 0.3, rate: N('g5') / N('c6') });
        break;
      case 'shatter':
        v.play('shatter', { g: 0.5, rate: vary(0.06) }).play('crack', { g: 0.32, rate: 1.3 });
        break;
      case 'beam':
        v.tone({ type: 'sawtooth', f: N('c5'), to: N('c4'), glide: 0.3, d: 0.36, g: 0.16, lp: [7000, 900] }).tone({ type: 'sawtooth', f: N('g5'), to: N('g4'), glide: 0.3, d: 0.32, g: 0.12, lp: [7000, 900] })
          .tone({ f: N('c7'), to: N('c5'), glide: 0.14, d: 0.24, g: 0.18 }).air({ f: 6000, to: 1500, q: 0.8, d: 0.26, g: 0.24 }).tone({ f: 130, to: 60, d: 0.16, g: 0.35 });
        break;
      case 'focus': // The beam finds its pane: the same shot, an octave wider and twice as sure of itself.
        for (const [k, to, g] of [['c4', 'g3', 0.2], ['g5', 'c5', 0.17], ['c6', 'g5', 0.1]] as const) v.tone({ type: 'sawtooth', f: N(k), to: N(to), glide: 0.4, hold: 0.06, d: 0.42, g, lp: [9000, 1200] });
        v.tone({ f: N('c5'), to: N('c7'), glide: 0.09, a: 0.006, d: 0.34, g: 0.26 }).tone({ f: 150, to: 48, d: 0.32, g: 0.7 }).play('crack', { g: 0.45, rate: 0.9 }).air({ f: 8000, to: 1200, q: 0.7, d: 0.4, g: 0.4 });
        ['c6', 'g6'].forEach((k, i) => v.play('glass', { at: i * 0.05, g: 0.4, rate: N(k) / N('c6') }));
        break;
      case 'reflect':
        v.play('glass', { g: 0.5, rate: N('d6') / N('c6') }).play('steel', { g: 0.25, rate: 1.3, len: 0.3 }).tone({ f: N('d5'), to: N('d6'), glide: 0.07, d: 0.2, g: 0.25 }).air({ f: 2000, to: 8000, a: 0.03, d: 0.14, g: 0.2 });
        break;
      // ── Ballast ──
      case 'whirl': // once per half turn of the anchor
        v.air({ f: 240, to: 950, q: 1.2, a: 0.07, d: 0.06, g: 0.5 }).air({ at: 0.08, f: 900, to: 210, q: 1.1, a: 0.01, d: 0.11, g: 0.46 }).play('chain', { g: 0.17, rate: 1.2 * vary(), len: 0.17 });
        break;
      case 'throwchain':
        v.play('chain', { g: 0.56, rate: 1.3 * vary() }).air({ f: 320, to: 1500, a: 0.04, d: 0.26, g: 0.52 }).tone({ type: 'triangle', f: 210, to: 95, d: 0.2, g: 0.22 });
        break;
      case 'climb':
        for (let i = 0; i < 5; i++) v.play('ratchet', { at: i * 0.045, g: 0.26, rate: 0.75 + i * 0.09, len: 0.05 });
        v.air({ f: 420, to: 2100, a: 0.06, d: 0.24, g: 0.5 }).tone({ type: 'triangle', f: 120, to: 290, a: 0.02, d: 0.22, g: 0.22 });
        break;
      case 'hook':
        v.play('clang', { g: 0.5, rate: 1.35, len: 0.35 }).play('chain', { at: 0.03, g: 0.44, rate: 1.6, len: 0.25 }).tone({ f: 210, to: 90, glide: 0.05, d: 0.14, g: 0.5 });
        break;
      case 'slam':
        v.play('boom', { g: 0.6, rate: 1.25, len: 0.6 }).play('clang', { g: 0.44, rate: 0.85, len: 0.6 }).play('rubble', { g: 0.5, rate: 0.85 }).tone({ f: 135, to: 44, glide: 0.08, d: 0.36, g: 0.8 });
        break;
      // ── Tourbillon ──
      case 'tick': // n: which tick of the gear. 9 = an echo is about to strike
        if (n === 9) v.play('tick', { g: 0.5, rate: 1.35 }).play('tick', { at: 0.075, g: 0.6, rate: 1.5 }).tone({ at: 0.075, f: N('g6'), d: 0.08, g: 0.08 });
        else v.play(n % 2 ? 'tick' : 'tock', { g: 0.55, rate: 0.95 + 0.04 * Math.min(8, n) }).play('ratchet', { g: 0.16, rate: 1.2, len: 0.05 });
        break;
      case 'echo':
        v.play('steel', { g: 0.24, rate: 1.05, len: 0.4 }).play('glass', { g: 0.13, rate: 1.7 }).air({ f: 1300, to: 4800, q: 1.6, a: 0.04, d: 0.12, g: 0.34 });
        break;
      case 'spring':
        v.play('spring', { g: 0.56, rate: 1.22 }).air({ f: 700, to: 3400, a: 0.03, d: 0.22, g: 0.4 });
        break;
      case 'rewind': // Her old place empties: everything runs backwards into a point.
        v.play('glass', { reverse: true, g: 0.3, rate: 5 }).air({ f: 6500, to: 420, q: 2, a: 0.02, d: 0.2, g: 0.5 }).tone({ type: 'triangle', f: N('c6'), to: N('c4'), glide: 0.14, d: 0.16, g: 0.24 });
        break;
      case 'arrive': // ...and she was here all along.
        v.play('tick', { g: 0.75, rate: 0.7 }).play('ratchet', { g: 0.4, rate: 0.9 }).tone({ f: N('g5'), d: 0.34, g: 0.22 }).tone({ f: N('d6'), at: 0.02, d: 0.26, g: 0.13 }).air({ f: 500, to: 4200, a: 0.02, d: 0.12, g: 0.4 });
        break;
      case 'timestop': // The clock strikes thirteen and the city holds its breath.
        for (const [k, g] of [['c4', 0.24], ['gb4', 0.16], ['c5', 0.2], ['eb5', 0.12]] as const) v.tone({ f: N(k), d: 1.9, g });
        v.play('clang', { g: 0.55, rate: 0.72 }).tone({ f: 64, d: 1.0, g: 0.6 }).play('crack', { g: 0.5, rate: 0.7 }).air({ f: 7000, to: 160, q: 0.8, d: 0.8, g: 0.4 });
        break;
      case 'timestart':
        v.play('glass', { reverse: true, g: 0.2, rate: 6 }).play('clang', { g: 0.4, rate: 1.05 }).air({ f: 300, to: 7500, a: 0.05, d: 0.3, g: 0.46 }).tone({ f: N('c5'), d: 0.7, g: 0.2 }).tone({ f: N('g5'), d: 0.6, g: 0.14 });
        [0, 0.03, 0.055].forEach((at) => v.play('tick', { at, g: 0.5, rate: 1.3 }));
        break;
      // ── Gavel ──
      case 'toss': // n: 0 vase, 1 painting, 2 safe
        this.lot = n;
        v.air({ f: n === 2 ? 260 : 520, to: n === 2 ? 900 : 1900, a: 0.03, d: n === 2 ? 0.26 : 0.16, g: 0.5 });
        if (n === 2) v.play('clang', { g: 0.22, rate: 0.62, len: 0.3 }).play('creak', { g: 0.25, rate: 0.8, len: 0.3 }).tone({ type: 'triangle', f: 130, to: 70, d: 0.22, g: 0.4 });
        else if (n === 1) v.air({ at: 0.02, f: 3200, to: 1400, q: 1.8, a: 0.02, d: 0.14, g: 0.3 }).play('scuff', { g: 0.3, rate: 1.5 });
        else v.play('glass', { g: 0.13, rate: 0.62 }).play('scuff', { g: 0.24, rate: 1.1 });
        break;
      case 'gavel':
        v.play('knock', { g: 0.8, rate: 0.85 * vary(0.03) }).tone({ f: 150, to: 70, glide: 0.04, d: 0.16, g: 0.45 });
        break;
      case 'refuse': // "The reserve has not been met."
        v.play('knock', { g: 0.75, rate: 0.8 }).play('knock', { at: 0.07, g: 0.8, rate: 0.62 }).tone({ type: 'square', at: 0.05, f: N('eb3'), to: N('d3'), hold: 0.06, d: 0.16, g: 0.14, lp: [1800, 500] })
          .play('crack', { g: 0.3 });
        break;
      // ── anyone ──
      case 'wallhit': { // n: speed
        const p = hitPower(n + 5);
        v.play('body', { g: 0.5 + 0.4 * p, rate: 0.95 - 0.2 * p }).play('rubble', { g: 0.4 + 0.4 * p, rate: 0.9 }).play('crack', { g: 0.3 + 0.3 * p, rate: 0.75 }).tone({ f: 140, to: 50, glide: 0.06, d: 0.18 + 0.2 * p, g: 0.6 + 0.3 * p });
        break;
      }
      case 'clash':
        v.play('steel', { g: 0.45, rate: 0.95 }).play('clang', { g: 0.36, rate: 1.7 * vary(), len: 0.3 }).play('crack', { g: 0.45, rate: 1.2 });
        break;
      case 'soldout': // Two flat raps: that one is not yours any more.
        for (const at of [0, 0.085]) v.play('rim', { at, g: 0.42, rate: 0.62 }).tone({ type: 'square', at, f: N('eb3'), d: 0.06, g: 0.12, lp: [1300, 500] });
        break;
      case 'cooldown':
        v.play('rim', { g: 0.3, rate: 0.55 }).tone({ type: 'triangle', f: N('g3'), to: N('eb3'), d: 0.08, g: 0.16 });
        break;
      default:
        v.play('tick', { g: 0.25 });
    }
  }

  private spawn(kind: EntityKind, pan: number): void {
    const t = this.clock();
    if (!this.pool.fresh('spawn/' + kind, t, kind === 'shard' ? 0.12 : 0.05)) return;
    const o = (prio = 5, verb = 0.12): Voice | null => this.pool.open(t, prio, pan, 1, verb);
    switch (kind) {
      case 'pane': o()?.play('glass', { g: 0.42, rate: 0.749 }).play('glass', { at: 0.03, g: 0.26, rate: 1.498 }).tone({ f: 190, to: 110, d: 0.13, g: 0.34 }).play('stamp', { g: 0.2, rate: 1.4 }); break;
      case 'shard': o(3)?.air({ f: 5200, to: 2600, q: 1.4, d: 0.12, g: 0.22 }); break;
      case 'step': o(4)?.play('glass', { g: 0.2, rate: 1.122 }).tone({ f: N('c5'), d: 0.12, g: 0.12 }); break;
      case 'landfall': o(8, 0.3)?.air({ type: 'lowpass', f: 300, to: 4000, a: 0.5, hold: 0.4, d: 1.2, g: 0.4 }).tone({ f: N('c2'), a: 0.2, hold: 0.6, d: 1.2, g: 0.26 }).tone({ type: 'triangle', f: N('g3'), a: 0.4, hold: 0.4, d: 1.2, g: 0.08 }); break;
      case 'gear': o()?.play('ratchet', { g: 0.6, rate: 0.95 }).play('steel', { g: 0.12, rate: 0.8, len: 0.25 }); break;
      case 'echo': o(4)?.play('glass', { reverse: true, g: 0.16, rate: 4 }).play('tock', { g: 0.36 }); break;
      case 'podium': o(4)?.play('rubble', { g: 0.3, rate: 1.2, len: 0.3 }).tone({ type: 'triangle', f: 95, to: 240, a: 0.02, d: 0.22, g: 0.26 }); break;
      case 'shock': o(4)?.play('rubble', { g: 0.4, rate: 0.8 }).air({ type: 'lowpass', f: 900, to: 200, d: 0.4, g: 0.5 }); break;
      // Announced by a cue on the same tick (beam, throwchain, toss), held in state() (flood, falling giants), or silent on purpose (ghost).
      default: break;
    }
  }

  private expire(kind: EntityKind, broken: boolean, pan: number): void {
    const t = this.clock();
    if (!this.pool.fresh('expire/' + kind, t, 0.05)) return;
    if (kind === 'pane' || kind === 'step') {
      if (broken) this.cue('shatter', pan); // the script's own 'shatter' cue on the same tick folds into this one
      else this.pool.open(t, 3, pan, 1, 0.1)?.play('glass', { reverse: true, g: 0.13, rate: 2.4 });
    } else if (kind === 'lot' && broken) {
      const v = this.pool.open(t, 5, pan, 1, 0.12);
      if (this.lot === 2) v?.play('clang', { g: 0.5, rate: 0.66, len: 0.6 }).play('boom', { g: 0.4, rate: 1.4, len: 0.4 }).play('coins', { at: 0.05, g: 0.24 });
      else if (this.lot === 1) v?.play('knock', { g: 0.4, rate: 1.3 }).play('crack', { g: 0.4, rate: 1.1 }).air({ f: 2600, to: 900, q: 1.2, d: 0.16, g: 0.34 });
      else v?.play('shatter', { g: 0.5, rate: 0.66 }).play('stamp', { g: 0.3, rate: 1.2 });
    } else if (kind === 'gear' && broken) this.pool.open(t, 4, pan)?.play('ratchet', { g: 0.4, rate: 1.3 });
  }

  /** Something enormous lands: a giant gavel (size 1/3, 2/3, 1 for once, twice, gone) or the great anchor. */
  private quake(pan: number, what: 'wood' | 'sea', size: number): void {
    const v = this.pool.open(this.clock(), 9, pan * 0.4, 0.8 + 0.25 * size, 0.3);
    v?.play('boom', { g: 0.55 + 0.35 * size, rate: 1.2 - 0.3 * size }).play('rubble', { g: 0.5, rate: 0.75 }).play('crack', { g: 0.6, rate: 0.6 }).tone({ f: 140, to: 38, glide: 0.12, d: 0.4 + 0.4 * size, g: 0.8 });
    if (what === 'wood') v?.play('knock', { g: 0.95, rate: 0.62 - 0.2 * size }).play('knock', { at: 0.012, g: 0.5, rate: 1 });
    else v?.play('clang', { g: 0.7, rate: 0.6 }).play('splash', { at: 0.03, g: 0.75, rate: 0.75 });
  }

  buy(price: number, pan: number): void {
    const v = this.pool.open(this.clock(), 8, pan * 0.6, 1, 0.14);
    v?.play('stamp', { g: 0.85, rate: 0.95 }).play('till', { at: 0.07, g: 0.7 }).play('coins', { at: 0.22, g: 0.3 + 0.2 * clamp01(price / 40) }).play('gasp', { at: 0.05, g: 0.17, rate: 1.1 });
  }

  // ───────────────────────────── match ─────────────────────────────

  /** Ring-out: the biggest sound in the game, bigger still when it ends the match. */
  ko(last: boolean, pan: number, top = false): void {
    const v = this.pool.open(this.clock(), 11, pan * 0.45, 2.2, last ? 0.4 : 0.28);
    if (!v) return;
    v.play('boom', { g: 0.9, rate: last ? 0.8 : 1 }).play('body', { g: 0.9, rate: 0.62 }).air({ type: 'lowpass', f: 3400, to: 240, q: 0.7, d: last ? 0.9 : 0.55, g: 0.8 }).play('crack', { g: 0.8, rate: 0.55 }).play('rubble', { at: 0.06, g: 0.5, rate: 0.7 })
      .tone({ f: 170, to: 33, glide: 0.35, d: last ? 1.6 : 0.95, g: 0.7 }).air({ f: 5200, to: 260, q: 0.6, d: last ? 1.2 : 0.7, g: 0.95 });
    // Splintering on top of the boom, so a KO also lands on a phone.
    v.play('crack', { at: 0.015, g: 0.9, rate: 0.9 }).play('crash', { at: 0.01, g: 0.55, rate: 0.8, len: last ? 1.4 : 0.9 }).air({ f: 1500, to: 500, q: 0.5, d: 0.3, g: 0.7 });
    if (top) v.tone({ f: N('c7'), to: N('g7'), at: 0.35, d: 0.5, g: 0.1 });
    v.play('cheer', { at: 0.16, g: last ? 0.42 : 0.24, rate: last ? 0.94 : 1.05, a: 0.1, ...(last ? {} : { len: 1.3 }) });
    if (last) {
      // Hammer price: one gavel stroke and a bell that owns the silence.
      v.play('knock', { g: 0.9, rate: 0.5 }).play('clang', { at: 0.02, g: 0.55, rate: 0.5 });
      for (const [k, g] of [['c3', 0.3], ['g3', 0.16], ['c4', 0.12]] as const) v.tone({ at: 0.03, f: N(k), d: 2.4, g });
    }
  }

  /** `quiet`: the raps alone, when the auctioneer is still busy announcing something bigger. */
  count(n: 1 | 2 | 3, quiet = false): void {
    const v = this.pool.open(this.clock(), 10, 0, 1, n === 3 ? 0.35 : 0.24);
    if (!v) return;
    const rap = (at: number, g: number, rate: number): void => { v.play('knock', { at, g, rate }).tone({ at, f: 160 * rate, to: 74 * rate, glide: 0.04, d: 0.17, g: g * 0.6 }); };
    if (n === 1) rap(0, 0.85, 0.82);
    else if (n === 2) { rap(0, 0.85, 0.82); rap(0.17, 0.95, 0.92); }
    if (n < 3) { if (!quiet) this.bid(n === 1 ? 'once' : 'twice', n === 1 ? 0.07 : 0.22, 0.5); }
    else {
      rap(0, 1, 0.62);
      v.play('boom', { g: 0.7, rate: 1.1, len: 1.1 }).play('crash', { g: 0.4 }).play('crack', { g: 0.6, rate: 0.7 }).play('cheer', { at: 0.05, g: 0.3, len: 1.4 });
      this.bid('fight', 0.03, 0.62);
      for (const k of ['c3', 'g3', 'c4', 'g4', 'c5']) for (const s of [-7, 7]) v.tone({ type: 'sawtooth', f: N(k), detune: s, a: 0.012, hold: 0.16, d: 0.45, g: 0.085, lp: [4800, 600] });
    }
  }

  /** The clock ran out level. A hand bell nobody can mistake for a hit, one stroke of the gavel, and then nothing at all. */
  timeUp(): void {
    this.silence();
    const v = this.pool.open(this.clock(), 11, 0, 1.25, 0.35);
    if (!v) return;
    v.play('knock', { g: 0.95, rate: 0.55 }).play('crack', { g: 0.4, rate: 0.6 }).tone({ f: 130, to: 48, glide: 0.06, d: 0.35, g: 0.7 });
    // A bell is the note, its octave, a minor third above that and a bright clatter of upper partials.
    [0, 0.15, 0.3].forEach((at, i) => {
      for (const [k, g, d] of [[1, 0.2, 0.75], [2, 0.26, 0.5], [2.4, 0.13, 0.4], [3, 0.12, 0.3], [4.2, 0.1, 0.2], [5.4, 0.07, 0.12]] as const) v.tone({ at, f: N('c5') * k, d: i === 2 ? d * 1.1 : d * 0.5, g: g * 1.5 });
      v.play('tick', { at, g: 0.35, rate: 0.9 });
    });
  }

  /** FINAL BID. A dissonant swell over a pulse, cut off just before "FIGHT!". The gavel raps of the count fall on top. `sec`: from here to the call. */
  sudden(sec = 1.5): void {
    const v = this.pool.open(this.clock(), 10, 0, 1.1, 0.4);
    if (!v) return;
    v.play('boom', { g: 0.6, rate: 0.9, len: 1 }).play('gasp', { g: 0.4, rate: 0.94 }).play('clang', { g: 0.3, rate: 0.55, len: 1 });
    this.bid('final', 0.12, 0.58);
    // G, B, F, Ab, Db: the dominant that wants C minor back, with everything sharp left in.
    for (const [k, g] of [['g2', 0.16], ['f3', 0.12], ['b3', 0.12], ['ab4', 0.09], ['db5', 0.08]] as const)
      v.tone({ type: 'sawtooth', f: N(k), a: 0.02, hold: sec - 0.3, d: 0.22, g, lp: [700, 4200], vib: { rate: 9, cents: 22 } });
    const beats = Math.max(2, Math.round((sec - 0.1) / 0.23));
    for (let i = 0; i < beats; i++) v.tone({ at: 0.1 + i * 0.23, f: 78, to: 46, glide: 0.06, d: 0.16, g: 0.45 + (0.35 * i) / beats }).play('tick', { at: 0.1 + i * 0.23, g: 0.5, rate: 0.8 + (0.4 * i) / beats });
    v.play('crash', { at: Math.max(0, sec - 0.78), reverse: true, g: 0.4, rate: 2.2 });
  }

  /** Five, four, three, two, one. Higher, harder and busier each second. */
  lastCall(n: number): void {
    const k = clamp01((5 - n) / 4);
    const v = this.pool.open(this.clock(), 9, 0, 1.6 + 0.25 * k, 0.2);
    if (!v) return;
    const f = N(['c6', 'bb5', 'g5', 'eb5', 'c5'][Math.max(0, Math.min(4, Math.round(n) - 1))]);
    v.play('tick', { g: 0.8 + 0.2 * k, rate: 0.75 }).play('knock', { g: 0.34 + 0.4 * k, rate: 0.8 + 0.12 * k }).tone({ type: 'triangle', f, d: 0.2 + 0.1 * k, g: 0.2 + 0.14 * k }).tone({ f: 120, to: 60, glide: 0.04, d: 0.14, g: 0.3 + 0.35 * k });
    // From three on the half seconds tick too, from two the quarters.
    if (n <= 3) v.play('tock', { at: 0.5, g: 0.5 + 0.2 * k, rate: 0.85 });
    if (n <= 2) for (const at of [0.25, 0.75]) v.play('tick', { at, g: 0.5, rate: 1.05 });
    if (n <= 1) v.tone({ type: 'sawtooth', f: N('g3'), to: N('g5'), glide: 0.95, a: 0.7, hold: 0.2, d: 0.08, g: 0.12, lp: [600, 5200] }).tone({ at: 0.004, f: f * 1.005, d: 0.3, g: 0.12 });
  }

  /** `sold`: somebody won. A draw gets the raps but no buyer. */
  end(reason: 'stocks' | 'time', sold = true): void {
    const v = this.pool.open(this.clock(), 10, 0, 1, 0.4);
    if (!v) return;
    // After a deciding KO (sudden death ends on 'time' too) the explosion gets the first half second.
    const boom = reason === 'stocks' || this.pool.recent('ko', this.clock(), 0.1);
    const s = boom ? 0.55 : 0;
    if (!boom) [0, 0.2, 0.4].forEach((at) => v.play('till', { at, g: 0.5, rate: 0.75, hp: 700 }));
    [0, 0.2, 0.46].forEach((d, i) => v.play('knock', { at: s + 0.35 + d, g: 0.65 + i * 0.12, rate: i === 2 ? 0.56 : 0.86 }));
    v.play('cheer', { at: s + 0.7, g: 0.42 });
    if (sold) this.bid('sold', s + 0.86, 0.55);
  }

  // ───────────────────────────── routing ─────────────────────────────

  event(e: SimEvent, w: World): void {
    const t = this.clock();
    const at = (x: number): number => Math.max(-0.65, Math.min(0.65, (x - w.stage.respawn.x) / 1250));
    const who = (id: number): Fighter | undefined => w.fighters.find((f) => f.id === id) ?? w.fighters[id];
    const panOf = (id: number): number => at(who(id)?.x ?? 0);
    const heft = (id: number): number => HEFT[who(id)?.char ?? 'fresnel'];
    const once = (key: string, win?: number): boolean => this.pool.fresh(key, t, win);
    const o = (prio: number, pan: number, verb = 0): Voice | null => this.pool.open(t, prio, pan, 1, verb);

    switch (e.t) {
      case 'hit':
        // Two victims on one tick: one sound, not two copies in phase.
        if (once('hit/' + e.by, 0.02)) this.hit({ launch: e.launch, fx: e.fx, big: e.big, pan: at(e.x), dmg: e.dmg });
        // A real launch gets a yelp just behind the impact, unless this is the tick the fighter leaves for good.
        if (e.launch >= YELP && !w.events.some((k) => k.t === 'ko' && k.f === e.to) && !this.pool.recent('small', t, ROOM_GAP) && once('yelp/' + e.to, YELP_GAP)) { const f = who(e.to); this.pool.fresh('small', t, 0); if (f) this.voice(w, f, 'hurt', { g: 0.35, at: 0.035, pan: panOf(e.to), rank: RANK.hurt, rate: 1 + 0.06 * hitPower(e.launch) }); }
        break;
      case 'shieldhit': if (once('shieldhit')) this.shieldHit(e.dmg, at(e.x)); break;
      case 'parry': if (once('parry')) this.parry(at(e.x)); break;
      case 'shieldbreak': this.shieldBreak(at(e.x)); break;
      case 'armor': if (once('armor')) o(5, at(e.x), 0.1)?.play('clang', { g: 0.36, rate: 0.8, lp: 1800, len: 0.35 }).play('body', { g: 0.5, rate: 0.8 }).tone({ f: 140, to: 70, d: 0.14, g: 0.5 }); break;
      case 'clank': if (once('clank')) o(6, at(e.x), 0.15)?.play('clang', { g: 0.4, rate: 1.7 * vary(), len: 0.3 }).play('steel', { g: 0.45, rate: 0.95 }).play('crack', { g: 0.45, rate: 1.2 }); break;
      case 'launch': {
        const p = hitPower(e.launch);
        if (p > 0.22 && once('launch/' + e.f)) o(4, panOf(e.f), 0.1)?.air({ f: 2600, to: 320, q: 0.9, a: 0.03, d: 0.22 + 0.5 * p, g: 0.3 + 0.55 * p }).tone({ type: 'triangle', f: 520 * vary(), to: 120, a: 0.02, d: 0.2 + 0.35 * p, g: 0.05 + 0.1 * p });
        break;
      }
      case 'jump': if (once('jump/' + e.f)) this.jump(e.kind, heft(e.f) * vary(), at(e.x)); break;
      case 'land': if (once('land/' + e.f)) this.land(e.hard, heft(e.f), at(e.x)); break;
      case 'dash': if (once('dash/' + e.f, 0.05)) o(1.5, at(e.x))?.play('scuff', { g: 0.4, rate: 1.2 * heft(e.f) * vary() }).air({ f: 800, to: 2100, a: 0.02, d: 0.09, g: 0.24 }); break;
      case 'fastfall': if (once('fastfall/' + e.f)) o(2, at(e.x))?.air({ f: 3600, to: 900, q: 2.2, a: 0.008, d: 0.11, g: 0.62 }).tone({ f: 980, to: 380, glide: 0.08, d: 0.09, g: 0.15 }); break;
      case 'swing': if (once(`swing/${e.f}`, 0.05)) this.swing(e.from, e.weight, panOf(e.f));
        if (e.slot.endsWith('heavy') && !this.pool.recent('small', t, ROOM_GAP) && once('strain/' + e.f, STRAIN_GAP)) { const f = who(e.f); this.pool.fresh('small', t, 0); if (f) this.voice(w, f, 'effort', { g: 0.28, pan: panOf(e.f), rank: RANK.effort }); }
        break;
      case 'charge': break; // held sound, see state()
      case 'dodge': if (once('dodge/' + e.f)) o(3, at(e.x))?.air({ f: 1300, to: 4300, q: 1.8, a: 0.035, d: 0.08, g: 0.6 }).air({ at: 0.07, f: 3600, to: 900, q: 1.6, a: 0.02, d: 0.12, g: 0.36 }); break;
      case 'shieldup': if (once('shieldup/' + e.f, 0.08)) this.shieldUp(panOf(e.f)); break;
      case 'grab': if (once('grab')) o(5, at(e.x))?.play('scuff', { g: 0.7, rate: 0.8 }).play('body', { g: 0.5, rate: 1.5 }).play('snap', { at: 0.012, g: 0.3, rate: 0.75 }).tone({ f: 260, to: 130, d: 0.09, g: 0.32 }); break;
      case 'throw': if (once('throw')) { o(5, at(e.x), 0.06)?.air({ f: 420, to: 1500, a: 0.05, d: 0.16, g: 0.6 }).play('body', { at: 0.03, g: 0.5, rate: 0.95 }).tone({ type: 'triangle', f: 300, to: 110, d: 0.16, g: 0.24 }); } break;
      case 'ledge': if (once('ledge/' + e.f)) o(4, at(e.x), 0.05)?.play('rim', { g: 0.34, rate: 0.8 }).play('scuff', { g: 0.5, rate: 1.1 }).tone({ f: N('g5'), d: 0.07, g: 0.09 }); break;
      case 'knockdown': if (once('knockdown/' + e.f)) o(5, at(e.x), 0.1)?.play('body', { g: 0.75, rate: 0.75 }).tone({ f: 125, to: 48, glide: 0.06, d: 0.24, g: 0.75 }).play('rubble', { g: 0.32, len: 0.35 }).play('scuff', { at: 0.11, g: 0.32, rate: 0.7 }); break;
      case 'tech': if (once('tech/' + e.f)) o(6, at(e.x), 0.1)?.play('snap', { g: 0.5, rate: 1.2 }).play('scuff', { g: 0.5, rate: 1.3 }).tone({ type: 'triangle', f: N('c5'), to: N('g5'), glide: 0.05, d: 0.12, g: 0.3 }).tone({ at: 0.05, f: N('c6'), d: 0.16, g: 0.16 }); break;
      case 'special': if (e.slot !== 'ultimate' && once(`special/${e.f}`, 0.05)) this.special(e.from, e.slot, at(e.x)); break;
      case 'ult': if (once('ult', 0.2)) this.ultimate(e.from); break;
      case 'spawn': this.spawn(e.kind, at(e.x)); break;
      case 'expire': this.expire(e.kind, e.broken, at(e.x)); break;
      case 'cue': this.cue(e.name, at(e.x), e.n); break;
      case 'buy': if (once('buy')) this.buy(e.price, at(e.x)); break;
      case 'returned': if (once('returned/' + e.f)) o(4, panOf(e.f), 0.1)?.tone({ f: N('eb5'), d: 0.12, g: 0.14 }).tone({ at: 0.07, f: N('bb5'), d: 0.22, g: 0.17 }).play('stamp', { g: 0.18, rate: 1.7 }); break;
      case 'ko': if (once('ko', 0.03)) this.ko(e.last, at(e.x), e.side === 'top');
        if (once('cry/' + e.f, 0.5)) { const f = who(e.f), far = goodbye(w, e) === 'far'; if (f) this.voice(w, f, 'cry', { g: 0.5, at: 0.05, pan: at(e.x), rank: RANK.cry, rate: far ? 0.9 : 1, far }); }
        this.pool.fresh('cried', t, 0);
        break;
      case 'respawn': if (once('respawn/' + e.f)) { const v = o(5, at(e.x), 0.3); ['c5', 'eb5', 'g5', 'c6'].forEach((k, i) => v?.tone({ type: 'triangle', at: i * 0.07, f: N(k), a: 0.02, d: 0.34, g: 0.13 })); v?.air({ f: 700, to: 4200, a: 0.2, d: 0.3, g: 0.12 }); } break;
      case 'count': if (once('count')) this.count(e.n, w.sudden && e.n < 3); break;
      case 'end': if (once('end')) this.end(e.reason, e.winner >= 0); break;
      case 'timeup': if (once('timeup')) this.timeUp(); break;
      case 'sudden': if (once('sudden', 0.5)) this.sudden((COUNT_AT[2] - w.phaseFrame) / 60); break;
      case 'last': if (once('last/' + e.n, 0.3)) this.lastCall(e.n); break;
    }
  }

  private hold(key: string, on: boolean, make: () => Voice | null, fade = 0.05): void {
    const cur = this.held.get(key);
    if (on && !cur) { const v = make(); if (v) this.held.set(key, v); }
    else if (!on && cur) { cur.release(this.clock(), fade); this.held.delete(key); }
  }

  /** Sounds that last as long as something is true. Called once per sim tick. */
  state(w: World): void {
    const t = this.clock();
    const at = (x: number): number => Math.max(-0.65, Math.min(0.65, x / 1250));
    if (w.phase === 'time') return this.silence(); // frozen on TIME!: a held charge must not drone through it
    if (w.phase !== 'end') this.cheered = false;
    for (const f of w.fighters) {
      const m = f.move;
      const cue = entering(w, f.id);
      if (cue !== null) this.entrance(f.char, cue, at(f.x) * 0.8);
      if (f.state === 'taunt') this.taunt(w, f, at(f.x));
      else if (f.state === 'win' && w.phase === 'end' && f.id === w.winner && !this.cheered) {
        this.cheered = true;
        // Whoever just fell gets to finish first.
        this.voice(w, f, 'win', { g: 0.6, at: this.pool.recent('cried', t, 0.8) ? 0.35 : 0.05, pan: at(f.x) * 0.5, rank: RANK.win });
      }
      // Heavy charge: a rising strain that wobbles faster as it fills.
      this.hold(`charge/${f.id}`, !!m?.charging && m.slot.endsWith('heavy'), () => this.pool.open(t, 4, at(f.x))
        ?.tone({ type: 'sawtooth', f: 88 * HEFT[f.char], to: 215 * HEFT[f.char], glide: 1.1, a: 0.12, hold: 1.4, d: 0.3, g: 0.13, lp: [260, 1900], vib: { rate: 13, cents: 26 } })
        .tone({ f: N('c4'), to: N('c5'), glide: 1.1, a: 0.2, hold: 1.3, d: 0.3, g: 0.09 }).air({ f: 700, to: 3200, q: 3, a: 0.4, hold: 1, d: 0.3, g: 0.1 }) ?? null);
    }
    // The giants of the ultimates whistle on the way down, long enough before landing to dodge by ear.
    for (const e of w.entities) {
      if ((e.kind !== 'greatgavel' && e.kind !== 'greatanchor') || e.dead || this.falling.has(e)) continue;
      if (e.kind === 'greatgavel' && !e.data.show) continue;
      this.falling.add(e);
      const v = this.pool.open(t, 8, at(e.x) * 0.5, 1, 0.3);
      v?.tone({ type: 'triangle', f: 520, to: 88, glide: 0.62, a: 0.2, hold: 0.24, d: 0.14, g: 0.24 }).air({ f: 2200, to: 260, q: 1.4, a: 0.35, hold: 0.06, d: 0.16, g: 0.5 });
      if (e.kind === 'greatanchor') v?.play('chain', { g: 0.5, rate: 0.75 }); else v?.play('creak', { g: 0.44, rate: 0.85 });
    }
    const has = (k: EntityKind): boolean => w.entities.some((e) => e.kind === k && !e.dead);
    this.hold('flood', has('flood'), () => this.pool.open(t, 7, 0, 1, 0.2)?.air({ type: 'lowpass', f: 320, to: 620, a: 0.7, hold: 9, d: 1, g: 0.5 }).air({ f: 1500, to: 1100, q: 0.6, a: 1, hold: 9, d: 1, g: 0.12 }) ?? null, 0.6);
    // Stopped time: a clock nobody can hear but her.
    const ts = w.timestop;
    if (ts && ts.ticks > 0 && ts.ticks % 24 === 0 && this.pool.fresh('stopped', t, 0.1)) this.pool.open(t, 6, 0, 1, 0.5)?.play(ts.ticks % 48 ? 'tock' : 'tick', { g: 0.55, rate: 0.62 });
    // Ten to six: a quiet warning. Five to one come as 'last' events.
    if (w.phase === 'fight' && w.clock > 300 && w.clock <= 600 && w.clock % 60 === 0 && w.clock !== this.lastClock) {
      this.pool.open(t, 6, 0, 1, 0.15)?.play('tick', { g: 0.7, rate: 0.75 }).tone({ f: N('c5'), d: 0.12, g: 0.1 });
    }
    this.lastClock = w.clock;
  }

  /** Drop every held sound (match over, menu opened). */
  silence(): void {
    for (const v of this.held.values()) v.release(this.clock(), 0.08);
    this.held.clear();
    for (const k of [...this.mouths.keys()]) this.hush(k);
  }

  ui(s: MenuSound, char?: FighterId): void {
    const t = this.clock();
    if (!this.pool.fresh('ui/' + s, t, 0.03)) return;
    const v = this.pool.open(t, 7, 0, s === 'move' ? 1.8 : 1.25, s === 'move' ? 0 : 0.12);
    if (!v) return;
    const note = (k: string, at: number, d: number, g: number): void => { v.tone({ type: 'triangle', at, f: N(k), d, g }); };
    switch (s) {
      case 'move': v.play('rim', { g: 0.34, rate: 1.15 }); note('g5', 0, 0.06, 0.2); break; // one dry click
      case 'confirm': v.play('knock', { g: 0.4, rate: 1.35 }); note('g5', 0, 0.09, 0.22); note('c6', 0.055, 0.22, 0.26); break; // up a fourth
      case 'back': v.play('rim', { g: 0.3, rate: 0.7 }); note('eb5', 0, 0.09, 0.28); note('c5', 0.055, 0.18, 0.3); break; // down a third
      case 'error': case 'refuse': // two flat raps and a buzz: the saleroom's "no"
        for (const at of [0, 0.1]) v.play('rim', { at, g: 0.34, rate: 0.55 }).tone({ type: 'square', at, f: N('eb4'), to: N('d4'), hold: 0.03, d: 0.07, g: 0.26, lp: [3200, 1200] }).tone({ type: 'square', at, f: N('eb3'), hold: 0.03, d: 0.07, g: 0.16, lp: [1500, 500] });
        break;
      case 'slam': // a bidder's paddle hitting the table: this fighter is mine
        v.play('knock', { g: 0.95, rate: 0.6 }).play('stamp', { g: 0.8, rate: 0.85 }).play('crack', { g: 0.5, rate: 0.85 }).play('boom', { g: 0.3, rate: 1.4, len: 0.45 })
          .tone({ f: 165, to: 52, glide: 0.06, d: 0.26, g: 0.8 }).play('coins', { at: 0.05, g: 0.1 });
        note('c4', 0.012, 0.3, 0.16); note('g4', 0.012, 0.3, 0.14);
        if (char) this.say(PICKED, `${char}/effort`, { g: 0.42, at: 0.06, rank: RANK.effort });
        break;
      case 'sweep': // the READY ribbon crossing the screen, left to right, landing on the motif's top note
        v.air({ f: 420, to: 5200, q: 1.3, a: 0.24, d: 0.12, g: 0.7 }).air({ at: 0.05, f: 2400, to: 9500, q: 2, a: 0.24, d: 0.1, g: 0.22 });
        ['c5', 'g5', 'f5', 'bb5'].forEach((k, i) => note(k, 0.05 + i * 0.055, 0.12, 0.16));
        v.play('knock', { at: 0.3, g: 0.6, rate: 0.9 }).play('crash', { at: 0.3, g: 0.14, len: 0.7 }); note('c6', 0.3, 0.4, 0.26); note('g5', 0.3, 0.4, 0.18);
        break;
      case 'ready': v.play('knock', { g: 0.75, rate: 0.95 }); note('c5', 0, 0.3, 0.2); note('g5', 0.02, 0.3, 0.2); note('c6', 0.04, 0.36, 0.2); break;
      case 'start':
        v.play('knock', { g: 0.8, rate: 0.7 }).play('crash', { g: 0.2, len: 0.9 });
        // The skyline motif, all at once: C G F Bb.
        ['c4', 'g4', 'f5', 'bb5', 'c6'].forEach((k, i) => v.tone({ type: 'sawtooth', at: i * 0.045, f: N(k), a: 0.008, hold: 0.12, d: 0.5, g: 0.12, lp: [4200, 700] }));
        break;
      case 'pause': v.play('knock', { g: 0.4, rate: 0.75 }); note('c6', 0, 0.12, 0.18); note('g5', 0.07, 0.12, 0.18); note('c5', 0.14, 0.26, 0.2); break;
    }
  }
}

/** Bank sounds a match needs, most urgent first, so the first hit never waits for its samples. */
export const WARM: BankId[] = ['rim', 'knock', 'crack', 'body', 'scuff', 'boom', 'steel', 'clang', 'glass', 'ratchet', 'rubble', 'tick', 'tock', 'chain', 'shatter'];
