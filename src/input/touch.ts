/**
 * On-screen controls for phones and tablets.
 *
 * TouchCore turns pointers into an InputFrame and knows nothing about the DOM (see tests/touch.test.ts).
 * createTouch() draws it: one full-screen layer catches every finger, so sliding between buttons and sloppy taps work.
 *
 * Rules:
 *  - No press is ever lost: a tap shorter than one tick still shows up for exactly one read().
 *  - Only ATTACK and SPECIAL ever wait (up to 70 ms), because a tap and a swipe mean different things there.
 *  - A press resolves once: tap or swipe, never both.
 *  - Off the roof, any special swipe with a little lift in it toward home is the climb: a flat one there is a lost life.
 */
import './touch.css';
import type { TouchControls } from '../app-types';
import { FIGHTERS } from '../data';
import { INK } from '../render/cel';
import { OWNER_FX } from '../render/palette';
import { Btn, type FighterId, type InputFrame, type SpecialSlot, type World } from '../sim/types';

export type TouchBtn = 'ATTACK' | 'SPECIAL' | 'JUMP' | 'SHIELD' | 'GRAB' | 'ULT';
export interface Spot { id: TouchBtn; x: number; y: number; r: number; on: boolean }
interface Vec { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }

/** Movement (px) that turns a press into a swipe, and the wait before a still finger counts as a tap. */
const SWIPE = 18;
const TAP_MS = 70;
/** A finger that has started to move gets a little longer to finish its swipe. */
const DRIFT = 6;
const DRIFT_MS = 140;
/** Stick, px at scale 1. Full tilt is reached a little before the rim. */
export const DEAD = 24;
export const FULL = 46;
export const RIM = 50;
/** Taps this far outside a button still count. */
const FORGIVE = 16;
/** A press nobody read for this long (paused, frozen tab) is dropped. */
const LATCH_MS = 160;
/** A quick flick is held for at least this many reads. Down needs more: the sim drops through a platform on tick 4. */
const FLICK_MS = 170;
const FLICK_READS = 3;
const FLICK_DOWN_READS = 7;
/** Longest press on your own damage card that is a taunt, and how far it may wander before it is an ordinary touch. */
const CARD_MS = 400;
const CARD_SLIP = 12;
/** After a sideways special, reads during which an opposing stick may not turn it around. */
const NO_TURN = 5;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** One output with press latching. `aim` travels with the press. */
class Signal<T> {
  down = false;
  out = false;
  rose = false;
  aim: T | null = null;
  private latch = -1;
  press(now: number, held: boolean, aim: T | null = null): void { this.latch = now; this.down = held; this.aim = aim; }
  sample(now: number): boolean {
    this.rose = false;
    if (this.latch >= 0 && now - this.latch < LATCH_MS) {
      // Let go and pressed again since the last read: show the gap first.
      if (this.out) return (this.out = false);
      this.latch = -1; this.rose = true;
      return (this.out = true);
    }
    this.latch = -1;
    return (this.out = this.down);
  }
  clear(): void { this.down = this.out = this.rose = false; this.latch = -1; this.aim = null; }
}

/** Angle warp inside one quadrant, 0 = horizontal, 90 = vertical. Wide flat spots on the axes, a small one on the diagonal. */
const WARP: [number, number][] = [[0, 0], [14, 0], [30, 15], [40, 45], [50, 45], [62, 77], [76, 90], [90, 90]];
export function snapStick(dx: number, dy: number, dead = DEAD, full = FULL): Vec {
  const d = Math.hypot(dx, dy);
  if (d <= dead) return { x: 0, y: 0 };
  const mag = clamp((d - dead) / (full - dead), 0, 1);
  const deg = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  let i = 1;
  while (i < WARP.length - 1 && deg > WARP[i][0]) i++;
  const [a0, b0] = WARP[i - 1], [a1, b1] = WARP[i];
  const a = ((b0 + ((deg - a0) / (a1 - a0)) * (b1 - b0)) * Math.PI) / 180;
  // Diagonals bulge a little past the circle so a full diagonal tilt still counts as full on both axes.
  const k = mag * (1 + 0.12 * Math.sin(2 * a) ** 2);
  const x = Math.min(1, Math.cos(a) * k), y = Math.min(1, Math.sin(a) * k);
  return { x: x < 0.001 ? 0 : dx < 0 ? -x : x, y: y < 0.001 ? 0 : dy < 0 ? -y : y };
}
/**
 * Swipe → one of four directions. Vertical special swipes keep their lean, so an up special goes the way you swiped.
 * `rescue` is the way home (1 right, -1 left) while off the roof: from 12 degrees up toward it, the swipe means up.
 */
export function swipeDir(dx: number, dy: number, lean: boolean, rescue = 0): Vec {
  const ax = Math.abs(dx), ay = Math.abs(dy), flat = dy < 0 && dx * rescue > 0 ? 0.21 : 0.7;
  if (lean ? ay < ax * flat : ay <= ax) return { x: dx < 0 ? -1 : 1, y: 0 };
  const y = dy < 0 ? -1 : 1;
  return { x: lean && ax > ay * 0.4 ? (dx < 0 ? -0.6 : 0.6) : 0, y };
}

interface Finger {
  btn: TouchBtn | null;
  /** Where this press began. */
  x0: number; y0: number; t0: number;
  /** 'wait' = tap or swipe not known yet, 'held' = pressed, 'aimed' = resolved as a swipe, 'rest' = laid on a button before play went on. */
  mode: 'free' | 'wait' | 'held' | 'aimed' | 'rest';
  far: number;
  /** Last stick direction seen while waiting, for a stick flick that ends before the tap resolves. */
  stick: Vec;
}

export class TouchCore {
  spots: Spot[] = [];
  scale = 1;
  /** Touches left of this start the stick. */
  split = 400;
  /** Way home while off the roof, else 0. See swipeDir(). */
  rescue: -1 | 0 | 1 = 0;
  /** This player's damage card. A tap on it is a taunt; anything longer or wider is an ordinary touch. */
  card: Box | null = null;
  stick: { id: number; bx: number; by: number; x: number; y: number; t0: number; reads: number; peak: Vec; peakSeen: boolean } | null = null;
  /** Current stick output, for drawing. */
  tilt: Vec = { x: 0, y: 0 };
  /** Direction each aimable button is being swiped in, for drawing. */
  aimed: Partial<Record<TouchBtn, Vec>> = {};
  onPress: ((id: TouchBtn, swipe: boolean) => void) | null = null;

  /** The waiting special resolved as a swipe: its direction replaces the stick on the press tick. */
  private specialSwipe = false;
  private onCard: { id: number; x: number; y: number; t0: number } | null = null;
  private taunt = new Signal<Vec>();
  private resting = false;
  private fingers = new Map<number, Finger>();
  private sig: Record<TouchBtn, Signal<Vec>> = { ATTACK: new Signal(), SPECIAL: new Signal(), JUMP: new Signal(), SHIELD: new Signal(), GRAB: new Signal(), ULT: new Signal() };
  private heavy = new Signal<Vec>();
  private flick: { v: Vec; reads: number } | null = null;
  private noTurn = { dir: 0, reads: 0 };

  constructor(private now: () => number = () => performance.now()) {}

  isDown(id: TouchBtn): boolean { for (const f of this.fingers.values()) if (f.btn === id && f.mode !== 'free' && f.mode !== 'rest') return true; return false; }
  /** A thumb on the stick and a finger on the right: nothing left to wait for. */
  get ready(): boolean { return !!this.stick && this.fingers.size > 0; }
  /** While play is about to go on, a finger finding its button does not press it. Shield does count: holding it is a way to be ready. */
  rest(on: boolean): void { if (this.resting && !on) this.flick = null; this.resting = on; }

  private hit(x: number, y: number, slack: number): TouchBtn | null {
    let best: TouchBtn | null = null, bd = Infinity;
    for (const s of this.spots) {
      const d = Math.hypot(x - s.x, y - s.y) - s.r;
      if (s.on && d <= slack && d < bd) { bd = d; best = s.id; }
    }
    return best;
  }

  down(id: number, x: number, y: number): void {
    if (this.fingers.has(id)) this.up(id);
    const c = this.card;
    if (c && !this.onCard && !this.resting && x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) { this.onCard = { id, x, y, t0: this.now() }; return; }
    this.touch(id, x, y);
  }

  private touch(id: number, x: number, y: number): void {
    if (x < this.split) {
      // A second finger on the left takes the stick over.
      this.stick = { id, bx: x, by: y, x, y, t0: this.now(), reads: 0, peak: { x: 0, y: 0 }, peakSeen: true };
      this.flick = null; this.tilt = { x: 0, y: 0 };
      return;
    }
    const f: Finger = { btn: null, x0: x, y0: y, t0: this.now(), mode: 'free', far: 0, stick: { x: 0, y: 0 } };
    this.fingers.set(id, f);
    const b = this.hit(x, y, FORGIVE * this.scale);
    if (b) this.begin(f, b, true);
  }

  private begin(f: Finger, btn: TouchBtn, fresh: boolean): void {
    // Any other press settles an undecided one first, so the order of presses is kept.
    for (const o of this.fingers.values()) if (o !== f && o.mode === 'wait') this.tap(o, true);
    f.btn = btn;
    if (fresh && this.resting && btn !== 'SHIELD') { f.mode = 'rest'; return; }
    if (fresh && (btn === 'ATTACK' || btn === 'SPECIAL')) { f.mode = 'wait'; f.stick = { ...this.tilt }; this.onPress?.(btn, false); return; }
    f.mode = 'held';
    this.sig[btn].press(this.now(), true, null);
    this.onPress?.(btn, false);
  }

  private tap(f: Finger, held: boolean): void {
    if (f.btn === 'SPECIAL') this.specialSwipe = false;
    this.sig[f.btn!].press(this.now(), held, { ...f.stick });
    f.mode = 'held';
  }

  private swipe(f: Finger, dx: number, dy: number): void {
    const attack = f.btn === 'ATTACK', dir = swipeDir(dx, dy, !attack, this.rescue);
    f.mode = 'aimed';
    (attack ? this.heavy : this.sig.SPECIAL).press(this.now(), true, dir);
    if (!attack) this.specialSwipe = true;
    this.aimed[f.btn!] = dir;
    this.onPress?.(f.btn!, true);
  }

  private letGo(f: Finger): void {
    if (f.mode === 'wait') this.tap(f, false);
    const b = f.btn, aimed = f.mode === 'aimed';
    f.btn = null; f.mode = 'free';
    if (!b) return;
    if (aimed) delete this.aimed[b];
    if (aimed && b === 'ATTACK') this.heavy.down = false;
    else if (!this.isDown(b)) this.sig[b].down = false;
  }

  move(id: number, x: number, y: number): void {
    const s = this.stick, c = this.onCard;
    if (c && c.id === id) {
      if (Math.hypot(x - c.x, y - c.y) < CARD_SLIP) return;
      this.onCard = null;
      if (s && c.x < this.split) return; // the stick already has a thumb
      this.touch(id, c.x, c.y);
      this.move(id, x, y);
      return;
    }
    if (s && s.id === id) { this.moveStick(x, y); return; }
    const f = this.fingers.get(id);
    if (!f) { if (!s && x < this.split) this.down(id, x, y); return; } // still touching after everything was cleared: the stick comes back
    if (f.mode === 'wait') {
      const dx = x - f.x0, dy = y - f.y0;
      f.far = Math.hypot(dx, dy);
      if (f.far >= SWIPE) this.swipe(f, dx, dy);
      return;
    }
    if (f.mode === 'aimed') return;
    if (f.mode === 'rest') {
      if (this.resting) { f.x0 = x; f.y0 = y; return; }
      const dx = x - f.x0, dy = y - f.y0;
      if (f.btn === 'ATTACK' || f.btn === 'SPECIAL') { if (Math.hypot(dx, dy) >= SWIPE) this.swipe(f, dx, dy); return; }
    }
    // Slide from one button onto another.
    const b = this.hit(x, y, 0);
    if (b && b !== f.btn) {
      const old = f.btn;
      this.begin(f, b, false);
      if (old && !this.isDown(old)) this.sig[old].down = false;
    }
  }

  private moveStick(x: number, y: number): void {
    const s = this.stick!, rim = RIM * this.scale;
    s.x = x; s.y = y;
    const dx = x - s.bx, dy = y - s.by, d = Math.hypot(dx, dy);
    if (d > rim) { s.bx += dx * (1 - rim / d); s.by += dy * (1 - rim / d); }
    const v = snapStick(x - s.bx, y - s.by, DEAD * this.scale, FULL * this.scale);
    this.tilt = v;
    if (Math.hypot(v.x, v.y) >= Math.hypot(s.peak.x, s.peak.y)) { s.peak = v; s.peakSeen = false; }
    for (const f of this.fingers.values()) if (f.mode === 'wait' && (v.x || v.y)) f.stick = { ...v };
  }

  up(id: number): void {
    const c = this.onCard;
    if (c && c.id === id) { this.onCard = null; if (this.now() - c.t0 < CARD_MS) { this.taunt.press(this.now(), false); this.onPress?.('GRAB', false); } return; }
    const s = this.stick;
    if (s && s.id === id) {
      const strong = Math.hypot(s.peak.x, s.peak.y);
      if (this.now() - s.t0 < FLICK_MS && strong > 0.55) {
        // Too quick to read as a hold: play it out as a clean flick at full strength.
        const v = { x: clamp(s.peak.x / strong, -1, 1), y: clamp(s.peak.y / strong, -1, 1) };
        const n = (v.y > 0.7 ? FLICK_DOWN_READS : FLICK_READS) - s.reads;
        if (n > 0 || !s.peakSeen) this.flick = { v, reads: Math.max(1, n) };
      }
      this.stick = null; this.tilt = { x: 0, y: 0 };
      return;
    }
    const f = this.fingers.get(id);
    if (f) { this.letGo(f); this.fingers.delete(id); }
  }

  clear(): void {
    this.fingers.clear(); this.stick = null; this.flick = null; this.tilt = { x: 0, y: 0 }; this.aimed = {}; this.noTurn.reads = 0; this.specialSwipe = false; this.onCard = null; this.taunt.clear();
    for (const k in this.sig) this.sig[k as TouchBtn].clear();
    this.heavy.clear();
  }

  /** One sim tick of input. */
  read(): InputFrame {
    const t = this.now(), out: InputFrame = { x: this.tilt.x, y: this.tilt.y, cx: 0, cy: 0, buttons: 0 };
    for (const f of this.fingers.values()) if (f.mode === 'wait' && t - f.t0 >= (f.far > DRIFT ? DRIFT_MS : TAP_MS)) this.tap(f, true);
    const s = this.stick;
    if (s) { if (Math.hypot(s.peak.x, s.peak.y) > 0.55) s.reads++; s.peakSeen = true; }
    if (this.flick) { out.x = this.flick.v.x; out.y = this.flick.v.y; if (--this.flick.reads <= 0) this.flick = null; }

    for (const k in this.sig) if (this.sig[k as TouchBtn].sample(t)) out.buttons |= Btn[k as TouchBtn];
    if (this.taunt.sample(t)) out.buttons |= Btn.TAUNT;
    const { ATTACK: at, SPECIAL: sp } = this.sig;
    if (this.noTurn.reads > 0) { this.noTurn.reads--; if (out.x * this.noTurn.dir < 0) out.x = 0; }
    if (sp.rose && sp.aim && this.specialSwipe) {
      out.x = sp.aim.x; out.y = sp.aim.y; this.specialSwipe = false;
      if (!sp.aim.y) this.noTurn = { dir: sp.aim.x, reads: NO_TURN };
    } else for (const b of [at, sp]) if (b.rose && b.aim && !out.x && !out.y) { out.x = b.aim.x; out.y = b.aim.y; }
    if (this.heavy.sample(t) && this.heavy.aim) { out.cx = this.heavy.aim.x; out.cy = this.heavy.aim.y; }
    return out;
  }
}

// ───────────────────────────── layout ─────────────────────────────

/** Button centres measured from the bottom right corner of the safe area, for a 390 px tall phone. */
const LAYOUT: Record<TouchBtn, { right: number; bottom: number; d: number }> = {
  ATTACK: { right: 100, bottom: 78, d: 84 },
  SPECIAL: { right: 188, bottom: 54, d: 76 },
  JUMP: { right: 54, bottom: 160, d: 76 },
  SHIELD: { right: 138, bottom: 160, d: 62 },
  GRAB: { right: 250, bottom: 101, d: 60 },
  ULT: { right: 118, bottom: 242, d: 80 },
};
export const ORDER = Object.keys(LAYOUT) as TouchBtn[];
export const scaleFor = (h: number) => (h < 500 ? clamp(h / 390, 0.95, 1) : 1.16);
/** `right`/`bottom` are the safe-area corner in px. */
export function layoutSpots(right: number, bottom: number, s: number): Spot[] {
  return ORDER.map((id) => { const l = LAYOUT[id]; return { id, x: right - l.right * s, y: bottom - l.bottom * s, r: (l.d * s) / 2, on: id !== 'ULT' }; });
}

/**
 * Where render/hud.ts draws a player's damage card, in page px. The HUD is canvas, so this repeats its layout: change them together.
 * `compact` is the layout for touch, with the cards along the top.
 */
export function hudCard(i: number, n: number, w: number, h: number, compact: boolean, insetL = 0, insetR = 0): Box {
  const s = compact ? clamp(Math.min(w, h) / 390, 0.9, 1.35) : Math.max(0.72, Math.min(w / 1280, h / 720));
  const cw = compact ? 162 : 262, ch = compact ? 66 : 112, free = (w - insetL - insetR) / s, row = compact && n > 2, room = free - (row ? 70 : 16);
  const gap = compact && n <= 2 ? clamp(free * 0.5, cw + 104, 400) : Math.min(room / n, cw + (n <= 2 ? 200 : 46)), fit = Math.min(1, (gap - 4) / cw);
  const mid = insetL / s + (row ? 6 + room / 2 : free / 2);
  return { x: (mid + (i - (n - 1) / 2) * gap - (cw * fit) / 2) * s, y: (compact ? 9 : h / s - ch * fit - 9) * s, w: cw * fit * s, h: ch * fit * s };
}

// ───────────────────────────── icons ─────────────────────────────
// 40x40, drawn with currentColor (c-fill) and an ink or cream line.

const L = 'fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';
const ICON: Record<Exclude<TouchBtn, 'SPECIAL'> | 'PAUSE', string> = {
  ATTACK: `<path ${F} d="M20 2 L24 12 L34 6 L29 16 L39 20 L29 24 L34 34 L24 28 L20 38 L16 28 L6 34 L11 24 L1 20 L11 16 L6 6 L16 12 Z"/>`,
  JUMP: `<path ${F} d="M20 4 L35 20 H26 V27 H14 V20 H5 Z"/><path ${L} d="M10 34 H30"/>`,
  SHIELD: `<path ${F} d="M20 3 L35 8 V19 C35 28 28 34 20 38 C12 34 5 28 5 19 V8 Z"/>`,
  GRAB: `<path ${F} d="M9 21 V11 a3 3 0 0 1 6 0 V6 a3 3 0 0 1 6 0 V5 a3 3 0 0 1 6 0 V8 a3 3 0 0 1 6 0 V25 C33 33 28 38 21 38 C14 38 10 34 7 28 L3 21 C2 17 6 16 9 21 Z"/><path fill="none" stroke="var(--cut)" stroke-width="2.4" stroke-linecap="round" d="M15 12 V19 M21 10 V19 M27 11 V19"/>`,
  ULT: `<path ${F} d="M20 1 L25 14 L39 15 L28 24 L32 38 L20 30 L8 38 L12 24 L1 15 L15 14 Z"/>`,
  PAUSE: `<path ${F} d="M10 7 H17 V33 H10 Z M23 7 H30 V33 H23 Z"/>`,
};
const SPECIALS: Record<FighterId, Record<SpecialSlot, string>> = {
  fresnel: {
    nspecial: `<path ${L} d="M11 5 L29 9 V36 L11 32 Z"/><path ${L} stroke-width="3" d="M16 21 L24 13 M16 28 L24 20"/>`,
    sspecial: `<path ${F} d="M4 16 L36 7 V33 L4 24 Z"/>`,
    uspecial: `<path ${L} d="M5 34 H14 V25 H23 V16 H32 M32 16 V5 M26 10 L32 4 L38 10"/>`,
    dspecial: `<circle ${F} cx="20" cy="20" r="8"/><path ${L} d="M20 3 V7 M20 33 V37 M3 20 H7 M33 20 H37 M8 8 L11 11 M29 29 L32 32 M32 8 L29 11 M11 29 L8 32"/>`,
  },
  ballast: {
    nspecial: `<path ${L} d="M20 11 V35 M6 24 C7 32 13 35 20 35 C27 35 33 32 34 24 M12 17 H28"/><circle ${L} cx="20" cy="7" r="3.5"/>`,
    sspecial: `<path ${L} d="M3 20 H28 M22 8 C32 9 36 14 36 20 C36 26 32 31 22 32"/>`,
    uspecial: `<path ${L} d="M20 37 V14 M7 17 C8 8 14 5 20 5 C26 5 32 8 33 17"/>`,
    dspecial: `<path ${F} d="M13 4 H27 V18 H36 L20 36 L4 18 H13 Z"/>`,
  },
  tourbillon: {
    nspecial: `<path ${F} fill-rule="evenodd" d="M17 2 H23 L24 7 L29 9 L33 6 L37 11 L33 15 L34 19 L38 21 L37 27 L32 27 L29 31 L30 36 L24 38 L21 34 L17 34 L14 38 L8 35 L10 30 L7 27 L2 26 L2 20 L7 18 L8 14 L5 10 L10 5 L14 8 Z M20 14 A7 7 0 1 0 20.1 14 Z"/>`,
    sspecial: `<path ${L} d="M3 13 H12 M3 27 H12"/><path ${F} d="M12 15 H26 V8 L38 20 L26 32 V25 H12 Z"/>`,
    uspecial: `<path ${L} d="M9 36 L31 31 L9 25 L31 20 L9 14 L31 9 L20 4"/>`,
    dspecial: `<path ${L} d="M8 13 A15 15 0 1 1 5 24 M7 4 V14 H17 M20 12 V21 L26 25"/>`,
  },
  gavel: {
    nspecial: `<circle ${F} cx="20" cy="14" r="12"/><path ${L} stroke-width="6" d="M20 26 V37"/>`,
    sspecial: `<path ${F} d="M14 3 H26 V8 L23 11 C31 15 33 20 32 26 C31 32 27 37 26 37 H14 C13 37 9 32 8 26 C7 20 9 15 17 11 L14 8 Z"/>`,
    uspecial: `<path ${F} d="M8 22 H32 L29 37 H11 Z"/><path ${L} d="M20 17 V4 M13 10 L20 4 L27 10"/>`,
    dspecial: `<path ${L} d="M13 5 V35 M27 5 V35 M5 14 H35 M5 26 H35"/>`,
  },
};
const svg = (inner: string) => `<svg viewBox="0 0 40 40" aria-hidden="true">${inner}</svg>`;

// ───────────────────────────── DOM ─────────────────────────────

const SEEN = 'skyline-brawl.touch.seen';
const HINT_MS = 8000;
const LABEL: Record<TouchBtn, string> = { ATTACK: 'Attack', SPECIAL: 'Special', JUMP: 'Jump', SHIELD: 'Shield', GRAB: 'Grab', ULT: 'Ultimate' };

function buzz(ms: number): void {
  try { if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(ms); } catch { /* not allowed here */ }
}
const seen = (): boolean => { try { return localStorage.getItem(SEEN) === '1'; } catch { return false; } };
const markSeen = (): void => { try { localStorage.setItem(SEEN, '1'); } catch { /* private mode */ } };

function make(cls: string, html = '', tag = 'div'): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls; e.innerHTML = html;
  return e;
}

/** What createTouch() really returns. */
export interface TouchPlus extends TouchControls {
  /** Both thumbs are on the glass. */
  readonly ready: boolean;
  /** Play is held for a moment so thumbs can find the buttons. */
  hold(on: boolean): void;
}

export function createTouch(): TouchPlus {
  const core = new TouchCore();
  const layer = make('tc'), safe = make('tc-safe'), base = make('tc-base'), knob = make('tc-knob', `<i></i>`);
  const pause = make('tc-pause', svg(ICON.PAUSE), 'button') as HTMLButtonElement;
  pause.type = 'button'; pause.setAttribute('aria-label', 'Pause'); pause.tabIndex = -1;
  const moveLabel = make('tc-move', 'Move');
  const el = {} as Record<TouchBtn, HTMLElement>;
  for (const id of ORDER) {
    const swipes = id === 'ATTACK' || id === 'SPECIAL';
    el[id] = make(`tc-btn tc-${id.toLowerCase()}`, `<span class="aim"></span><span class="face"><span class="icon">${id === 'SPECIAL' ? '' : svg(ICON[id])}</span>${id === 'SPECIAL' ? '<span class="wipe"></span><b class="uses"></b><i class="pip u"></i><i class="pip s"></i><i class="pip r"></i><i class="pip d"></i><b class="stamp">Sold</b>' : ''}</span><em>${LABEL[id]}${swipes ? '<small>swipe to aim</small>' : ''}</em>${swipes ? '<span class="hint"><i></i></span>' : ''}`);
    safe.append(el[id]);
  }
  safe.append(pause);
  layer.append(safe, base, knob, moveLabel);
  layer.hidden = true;

  const q = (s: string) => el.SPECIAL.querySelector(s) as HTMLElement;
  const icon = q('.icon'), wipe = q('.wipe'), uses = q('.uses');
  const pips: [SpecialSlot, HTMLElement[]][] = [['uspecial', [q('.pip.u')]], ['sspecial', [q('.pip.s'), q('.pip.r')]], ['dspecial', [q('.pip.d')]]];
  /** Stick position at rest, in px. */
  let rest = { x: 110, y: 290 };
  let hintFrom = -1, hints = !seen();

  const api: TouchPlus = { mount, setVisible, read: () => { const f = core.read(); paint(); return f; }, sync, highlight, onPause: null, get ready() { return core.ready; }, hold: (on) => { core.rest(on); if (on) paint(); } };
  core.onPress = (_id, swipe) => buzz(swipe ? 14 : 7);

  // Nothing is written to the page unless it changed.
  const cache = new Map<string, string | boolean>();
  function put(key: string, v: string | boolean, apply: () => void): void { if (cache.get(key) !== v) { cache.set(key, v); apply(); } }

  function paint(): void {
    for (const id of ORDER) {
      const on = core.isDown(id), a = core.aimed[id];
      put('p' + id, on, () => el[id].classList.toggle('on', on));
      const deg = a ? `${Math.round((Math.atan2(a.y, a.x) * 180) / Math.PI)}deg` : '';
      put('a' + id, deg, () => { el[id].classList.toggle('aimed', !!a); if (a) el[id].style.setProperty('--dir', deg); });
    }
    const s = core.stick, bx = s ? s.bx : rest.x, by = s ? s.by : rest.y;
    let kx = s ? s.x - bx : 0, ky = s ? s.y - by : 0;
    const d = Math.hypot(kx, ky), max = RIM * core.scale;
    if (d > max) { kx *= max / d; ky *= max / d; }
    const tb = `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px)`, tk = `translate(${(bx + kx).toFixed(1)}px,${(by + ky).toFixed(1)}px)`;
    put('base', tb, () => { base.style.transform = tb; moveLabel.style.transform = tb; });
    put('knob', tk, () => { knob.style.transform = tk; });
    put('stick', !!s, () => layer.classList.toggle('steer', !!s));
    const full = Math.max(Math.abs(core.tilt.x), Math.abs(core.tilt.y)) >= 0.75;
    put('full', full, () => layer.classList.toggle('full', full));
  }

  function layout(): void {
    const box = layer.getBoundingClientRect(), r = safe.getBoundingClientRect();
    if (!r.width) return;
    const s = scaleFor(box.height), ult = core.spots.find((p) => p.id === 'ULT')?.on ?? false;
    core.scale = s;
    core.split = box.left + box.width * 0.47;
    core.spots = layoutSpots(r.right, r.bottom, s);
    core.spots.find((p) => p.id === 'ULT')!.on = ult;
    for (const p of core.spots) Object.assign(el[p.id].style, { left: `${p.x - r.left - p.r}px`, top: `${p.y - r.top - p.r}px`, width: `${p.r * 2}px`, height: `${p.r * 2}px` });
    layer.style.setProperty('--s', String(s));
    rest = { x: r.left - box.left + 104 * s, y: r.bottom - box.top - 92 * s };
    paint();
  }

  function clear(): void { core.clear(); if (!layer.hidden) paint(); }

  function onDown(e: PointerEvent): void {
    if ((e.target as Element).closest?.('.tc-pause') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    try { layer.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    core.down(e.pointerId, e.clientX, e.clientY);
    paint();
  }
  function onMove(e: PointerEvent): void {
    if (!e.buttons || (e.target as Element).closest?.('.tc-pause')) return;
    core.move(e.pointerId, e.clientX, e.clientY);
  }
  function onUp(e: PointerEvent): void { core.up(e.pointerId); }

  function mount(root: HTMLElement): void {
    root.append(layer);
    layer.addEventListener('pointerdown', onDown);
    layer.addEventListener('pointermove', onMove);
    layer.addEventListener('pointerup', onUp);
    layer.addEventListener('pointercancel', clear);
    layer.addEventListener('contextmenu', (e) => e.preventDefault());
    // iOS: no magnifier, no double-tap zoom, no edge swipe while playing.
    for (const t of ['touchstart', 'touchmove'] as const) layer.addEventListener(t, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    // Pointer events, not click: browsers send no click for a second finger.
    pause.addEventListener('pointerdown', () => { pause.classList.add('on'); buzz(7); });
    pause.addEventListener('pointercancel', () => pause.classList.remove('on'));
    pause.addEventListener('pointerup', (e) => {
      pause.classList.remove('on');
      const r = pause.getBoundingClientRect(), m = 14;
      if (e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m) { clear(); api.onPause?.(); }
    });
    window.addEventListener('blur', clear);
    window.addEventListener('pagehide', clear);
    document.addEventListener('visibilitychange', clear);
    new ResizeObserver(() => { clear(); layout(); }).observe(safe);
    // The notch can change sides without the size changing.
    window.addEventListener('orientationchange', () => setTimeout(layout, 120));
    layout();
  }

  function highlight(btn: 'JUMP' | 'SPECIAL' | 'ATTACK' | null, up = false): void {
    layer.classList.toggle('tipping', !!btn);
    for (const id of ORDER) { el[id].classList.toggle('tip', id === btn); el[id].classList.toggle('up', id === btn && up); }
  }

  function setVisible(on: boolean): void {
    if (layer.hidden === !on) return;
    clear();
    layer.hidden = !on;
    if (on) { cache.clear(); layout(); }
  }

  function sync(world: World, fighterId: number): void {
    const f = world.fighters[fighterId];
    if (!f) return;
    const now = world.frame, own = f.char === 'gavel' ? f.owned : null, tint = OWNER_FX[f.char];
    put('char', f.char, () => { layer.dataset.char = f.char; for (const k of ['main', 'light', 'dark'] as const) layer.style.setProperty(`--${k}`, tint[k]); layer.style.setProperty('--ink', INK); });

    // Off the roof, and which way home is.
    const { x1, x2 } = world.stage.main;
    core.rescue = f.grounded || f.state === 'ledge' ? 0 : f.x < x1 ? 1 : f.x > x2 ? -1 : 0;
    put('face', f.facing > 0, () => layer.style.setProperty('--face', f.facing > 0 ? '0deg' : '180deg'));
    // Nobody plays during a title card, so the controls get out of the picture. They still read.
    put('cine', !!world.cinematic, () => layer.classList.toggle('cine', !!world.cinematic));
    const seat = `${fighterId}/${world.fighters.length}/${core.spots[0]?.x}`;
    put('card', seat, () => {
      const b = layer.getBoundingClientRect(), r = safe.getBoundingClientRect();
      core.card = hudCard(fighterId, world.fighters.length, b.width, b.height, true, r.left - b.left, b.right - r.right);
      core.card.x += b.left; core.card.y += b.top;
    });

    // Ultimate.
    const ready = f.meter >= 100, u = core.spots.find((p) => p.id === 'ULT');
    if (u) u.on = ready;
    put('ult', ready, () => { el.ULT.classList.toggle('ready', ready); if (ready) buzz(20); });

    // Special: show the slot the stick is asking for.
    const { x, y } = core.aimed.SPECIAL ?? core.tilt, ax = Math.abs(x), ay = Math.abs(y);
    const slot: SpecialSlot = y < -0.35 && ay >= ax * 0.7 ? 'uspecial' : y > 0.35 && ay >= ax * 0.9 ? 'dspecial' : ax > 0.35 ? 'sspecial' : 'nspecial';
    const bought = slot === 'nspecial' && own, from = bought ? own.from : f.char, real = bought ? own.slot : slot;
    put('icon', from + real, () => { icon.innerHTML = svg(SPECIALS[from][real]); });
    put('lot', bought ? from : '', () => {
      el.SPECIAL.classList.toggle('lot', !!bought);
      if (bought) { el.SPECIAL.style.setProperty('--lot', OWNER_FX[from].main); }
    });
    const n = bought ? `x${own.uses}` : '';
    put('uses', n, () => { uses.textContent = n; });
    const isSold = (s: SpecialSlot) => (f.sold[s] ?? 0) > now;
    const sold = isSold(slot);
    put('sold', sold, () => el.SPECIAL.classList.toggle('sold', sold));

    // Cooldown wipe. A placed pane can always be shattered, whatever its cooldown says.
    const left = (s: SpecialSlot) => {
      if (f.char === 'fresnel' && s === 'nspecial' && world.entities.some((e) => e.kind === 'pane' && e.owner === f.id && !e.dead)) return 0;
      return Math.max(0, (f.cooldown[s] ?? 0) - now);
    };
    const total = FIGHTERS[from].moves[real].cooldown || FIGHTERS[from].moves[real].params?.cooldown || 60;
    const w = `${Math.round(clamp(left(slot) / total, 0, 1) * 60) * 6}deg`;
    put('wipe', w, () => wipe.style.setProperty('--left', w));
    for (const [s, list] of pips) {
      const st = isSold(s) ? 'gone' : left(s) > 0 ? 'cool' : '';
      put('pip' + s, st, () => { for (const p of list) { p.classList.toggle('gone', st === 'gone'); p.classList.toggle('cool', st === 'cool'); } });
    }

    // First match only: names on the buttons and the swipe arrows.
    if (hints && !layer.hidden) {
      const t = performance.now();
      if (hintFrom < 0) layer.classList.add('teach');
      if (hintFrom < 0 && world.phase === 'fight') hintFrom = t;
      if (hintFrom >= 0 && t - hintFrom > HINT_MS) { hints = false; markSeen(); layer.classList.remove('teach'); }
    }
  }

  return api;
}
