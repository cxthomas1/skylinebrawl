/**
 * Impact, dust, smoke, KO and money effects. All state lives in fixed-size pools that recycle their oldest slot,
 * so a busy frame costs the same memory as a quiet one. Everything is flat shapes with ink edges: nothing fades
 * with alpha when it can shrink instead.
 *
 * The first section is the small helper kit the other scene files (stage, entities, hud, announce) share.
 */
import { G } from '../data';
import type { Entity, Fighter, FighterId, HitFx, SimEvent, SpecialSlot, World } from '../sim/types';
import { ENTER } from './api';
import { INK, mix, star } from './cel';
import { OWNER_FX, PALETTES } from './palette';

type Ctx = CanvasRenderingContext2D;

// ───────────────────────────── shared kit ─────────────────────────────

export const CREAM = '#fff4dc';
export const DISPLAY = 'Bungee, Impact, sans-serif';
export const READ = '"Barlow Condensed", "Arial Narrow", sans-serif';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);
export const easeIn = (t: number) => t * t * t;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** Overshoots past 1 and settles. */
export const easeBack = (t: number) => { const c = 2.2; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
/** Stable 0..1 pseudo-random from an integer. */
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export interface OwnerColors {
  /** Identity colour: the coat. HUD plates, dark end of effects. */
  main: string; shade: string;
  /** Effect colour: the big flat shape of anything they create. */
  accent: string; accentShade: string;
  /** Nearly white, tinted. Cores and highlights. */
  pale: string;
}

const own = new Map<string, OwnerColors>();
/** Effect colours of a fighter. Canonical ones come from OWNER_FX; other costumes recolour their effects to match. */
export function ownerColors(id: FighterId, palette = 0): OwnerColors {
  const key = id + palette;
  let c = own.get(key);
  if (!c) {
    const p = PALETTES[id][palette] ?? PALETTES[id][0], m = p.m;
    let accent = OWNER_FX[id].main, pale = OWNER_FX[id].light;
    if (palette > 0 && p !== PALETTES[id][0]) {
      const src = { fresnel: [m.glow.shade, m.glow.base], ballast: [m.coat.base, m.glow.base], tourbillon: [m.glow.base, m.glow.lit ?? CREAM], gavel: [m.inner.base, m.glow.base] }[id];
      accent = src[0]; pale = mix(src[1], CREAM, 0.35);
    }
    c = { main: p.main, shade: mix(p.main, '#1c1033', 0.45), accent, accentShade: mix(accent, '#4a1d5e', 0.4), pale };
    own.set(key, c);
  }
  return c;
}
export const colorsOf = (f: Fighter | undefined): OwnerColors => ownerColors(f ? f.char : 'fresnel', f ? f.palette : 0);

export interface TextOpts {
  font?: string; weight?: number; align?: CanvasTextAlign; base?: CanvasTextBaseline;
  stroke?: string; strokeW?: number;
  /** Hard drop: the glyphs are repeated down-right in this colour. */
  drop?: string; dropX?: number; dropY?: number;
}
const NO_TEXT: TextOpts = {};
export function text(ctx: Ctx, s: string, x: number, y: number, size: number, fill: string, o: TextOpts = NO_TEXT): void {
  ctx.font = `${o.weight ?? 400} ${size}px ${o.font ?? DISPLAY}`;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.base ?? 'alphabetic';
  ctx.lineJoin = 'round';
  if (o.drop) {
    const dx = o.dropX ?? size * 0.07, dy = o.dropY ?? size * 0.09;
    ctx.fillStyle = o.drop;
    if (o.strokeW) { ctx.strokeStyle = o.stroke ?? INK; ctx.lineWidth = o.strokeW; ctx.strokeText(s, x + dx, y + dy); }
    ctx.fillText(s, x + dx, y + dy);
  }
  if (o.strokeW) { ctx.strokeStyle = o.stroke ?? INK; ctx.lineWidth = o.strokeW; ctx.strokeText(s, x, y); }
  ctx.fillStyle = fill;
  ctx.fillText(s, x, y);
}

/** Slanted plate. skew = how far the top edge leans right. */
export function slab(ctx: Ctx, x: number, y: number, w: number, h: number, skew: number): void {
  ctx.beginPath();
  ctx.moveTo(x + skew, y); ctx.lineTo(x + w + skew, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h);
  ctx.closePath();
}

export const SLOT_LABEL: Record<SpecialSlot, string> = { nspecial: 'NEUTRAL', sspecial: 'SIDE', uspecial: 'UP', dspecial: 'DOWN' };

/** Four-point glint. */
export function glint(ctx: Ctx, x: number, y: number, r: number, thin = 0.16): void {
  const t = r * thin;
  ctx.moveTo(x, y - r); ctx.lineTo(x + t, y - t); ctx.lineTo(x + r, y); ctx.lineTo(x + t, y + t);
  ctx.lineTo(x, y + r); ctx.lineTo(x - t, y + t); ctx.lineTo(x - r, y); ctx.lineTo(x - t, y - t);
  ctx.closePath();
}

export function coin(ctx: Ctx, x: number, y: number, r: number, turn: number, line = 2.4): void {
  const w = Math.max(0.18, Math.abs(Math.cos(turn)));
  ctx.beginPath(); ctx.ellipse(x, y, r * w, r, 0, 0, 7);
  ctx.fillStyle = '#ffc940'; ctx.fill();
  ctx.lineWidth = line; ctx.strokeStyle = INK; ctx.stroke();
  if (w > 0.45) {
    ctx.beginPath(); ctx.ellipse(x + r * 0.08, y + r * 0.08, r * w * 0.6, r * 0.62, 0, 0, 7);
    ctx.fillStyle = '#d9852b'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(x - r * 0.04, y - r * 0.05, r * w * 0.5, r * 0.52, 0, 0, 7);
    ctx.fillStyle = '#ffe08a'; ctx.fill();
  }
}

// ───────────────────────────── pools ─────────────────────────────

interface Bit { on: boolean; k: number; x: number; y: number; vx: number; vy: number; r: number; vr: number; s: number; a: number; life: number; c: string; c2: string; g: number; d: number; to: number }
const bit = (): Bit => ({ on: false, k: 0, x: 0, y: 0, vx: 0, vy: 0, r: 0, vr: 0, s: 0, a: 0, life: 1, c: INK, c2: INK, g: 0, d: 1, to: -1 });

class Pool<T extends { on: boolean }> {
  items: T[]; next = 0;
  constructor(n: number, make: () => T) { this.items = Array.from({ length: n }, make); }
  get(): T { const it = this.items[this.next]; this.next = (this.next + 1) % this.items.length; it.on = true; return it; }
  clear() { for (const i of this.items) i.on = false; }
}

interface Burst { on: boolean; fx: HitFx; x: number; y: number; /** Core radius. */ s: number; /** Length of the spokes past the core. */ reach: number; a: number; life: number; rot: number; seed: number; c: OwnerColors; dir: number }
interface Ring { on: boolean; x: number; y: number; r0: number; r1: number; w: number; a: number; life: number; c: string; sides: number; flat: number; rot: number }
interface Word { on: boolean; s: string; x: number; y: number; size: number; rot: number; a: number; life: number; c: string; drop: string; small: boolean }
interface Column { on: boolean; x: number; y: number; side: 'left' | 'right' | 'top' | 'bottom'; a: number; life: number; c: OwnerColors; big: boolean }
interface Stamp { on: boolean; a: number; from: number; to: number; x: number; y: number; label: string }

// Bit kinds
const SHARD = 0, SPARK = 1, DROP = 2, COG = 3, CHIP = 4, GLINT = 5, PAPER = 6;

/** Smoke and dust tones: [lit, shade]. */
const TONES: [string, string][] = [
  ['#f7ead3', '#b9a2b4'], // dust
  ['#e9e2ee', '#8f86a8'], // smoke
];
const TONE_DUST = 0, TONE_SMOKE = 1; // 2.. are per-fighter accents

const BIG_WORDS: Record<HitFx, string[]> = {
  blunt: ['THUDD!', 'KRUMP!', 'WHUMP!'],
  slash: ['SHRIK!', 'ZWIP!'],
  light: ['FWASH!', 'GLARE!'],
  metal: ['KLONG!', 'KRANGG!'],
  gear: ['TOKK!', 'KRIKK!'],
  gavel: ['BONK!', 'KNOKK!'],
  water: ['SPLOOSH!', 'GLUBB!'],
  coin: ['KA-CHUNK!', 'JINGG!'],
};

/**
 * Some falls off the top get the long goodbye instead of the column: 'far' twinkles out over the skyline, 'lens' hits the camera.
 * Picked from the match itself so a replay looks the same. Never on the last stock or while the clock is counting out loud.
 */
export function goodbye(w: World, e: Extract<SimEvent, { t: 'ko' }>): 'far' | 'lens' | null {
  if (e.side !== 'top' || e.last || w.sudden || (w.clock >= 0 && w.clock <= 360)) return null;
  const h = hash(w.frame * 3 + e.f * 17);
  return h < 0.3 ? 'far' : h < 0.45 ? 'lens' : null;
}

export interface Fx {
  reset(world: World): void;
  tick(world: World): void;
  update(world: World, pos: Float32Array, dt: number): void;
  /** Call once per tick `t` of a fighter's entrance. x, y: their spot. tool: business end of the weapon as last drawn. */
  enter(f: Fighter, t: number, x: number, y: number, tool: { x: number; y: number }): void;
  drawBehind(ctx: Ctx): void;
  /** l, r: what the camera shows, so that shouted words stay inside it. */
  drawFront(ctx: Ctx, world: World, pos: Float32Array): void;
  /** Shouted words, kept inside l and r and below t (world units). Player tags go underneath. */
  drawWords(ctx: Ctx, l: number, r: number, t: number): void;
  /** KO columns, in device pixels. */
  drawScreen(ctx: Ctx, W: number, H: number, toX: (x: number) => number, toY: (y: number) => number): void;
  /** Ticks left of the full-screen two-tone print, and its colours. */
  print: { ticks: number; paper: string; x: number; y: number; s: number };
  allowFlash: boolean;
}

export function createFx(): Fx {
  const bits = new Pool<Bit>(260, bit);
  const puffs = new Pool<Bit>(150, bit);
  const coins = new Pool<Bit>(40, bit);
  const bursts = new Pool<Burst>(18, () => ({ on: false, fx: 'blunt', x: 0, y: 0, s: 0, reach: 0, a: 0, life: 1, rot: 0, seed: 1, c: ownerColors('fresnel'), dir: 0 }));
  const rings = new Pool<Ring>(24, () => ({ on: false, x: 0, y: 0, r0: 0, r1: 0, w: 0, a: 0, life: 1, c: INK, sides: 0, flat: 1, rot: 0 }));
  const words = new Pool<Word>(8, () => ({ on: false, s: '', x: 0, y: 0, size: 0, rot: 0, a: 0, life: 1, c: INK, drop: INK, small: false }));
  const columns = new Pool<Column>(4, () => ({ on: false, x: 0, y: 0, side: 'left', a: 0, life: 1, c: ownerColors('fresnel'), big: false }));
  const stamps = new Pool<Stamp>(3, () => ({ on: false, a: 0, from: 0, to: 0, x: 0, y: 0, label: 'SOLD' }));

  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const span = (a: number, b: number) => a + (b - a) * rnd();

  const trailX = new Float32Array(8), trailY = new Float32Array(8);
  const tones: [string, string][] = [...TONES];
  let wordCd = 0, printCd = 0;
  /** What an entity was, kept until its expire event: by then the sim has already dropped it from the world. */
  const known = new Map<number, { type: number; h: number }>();

  const fx: Fx = {
    print: { ticks: 0, paper: CREAM, x: 0, y: 0, s: 0 },
    allowFlash: true,
    reset(world) {
      bits.clear(); puffs.clear(); coins.clear(); bursts.clear(); rings.clear(); words.clear(); columns.clear(); stamps.clear();
      wordCd = 0; printCd = 0; fx.print.ticks = 0; known.clear();
      tones.length = 2;
      for (const f of world.fighters) { const c = colorsOf(f); tones.push([c.accent, c.accentShade]); }
    },
    tick, update, enter, drawBehind, drawFront, drawWords, drawScreen,
  };

  // ── emitters ──
  function shard(k: number, x: number, y: number, ang: number, sp: number, s: number, c: string, c2: string, life: number, g = 0.35, d = 0.955) {
    const b = bits.get();
    b.k = k; b.x = x; b.y = y; b.vx = Math.cos(ang) * sp; b.vy = Math.sin(ang) * sp; b.r = span(0, 6.28); b.vr = span(-0.3, 0.3);
    b.s = s; b.a = 0; b.life = life; b.c = c; b.c2 = c2; b.g = g; b.d = d;
  }
  function puff(x: number, y: number, vx: number, vy: number, s: number, tone: number, life: number) {
    const p = puffs.get();
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.s = s; p.k = tone; p.a = 0; p.life = life; p.d = 0.9; p.g = 0;
  }
  function ring(x: number, y: number, r0: number, r1: number, w: number, life: number, c: string, sides = 0, flat = 1, rot = 0) {
    const r = rings.get();
    r.x = x; r.y = y; r.r0 = r0; r.r1 = r1; r.w = w; r.life = life; r.a = 0; r.c = c; r.sides = sides; r.flat = flat; r.rot = rot;
  }
  function word(s: string, x: number, y: number, size: number, c: string, drop: string, life = 40, small = false) {
    const w = words.get();
    w.s = s; w.x = x; w.y = y; w.size = size; w.c = c; w.drop = drop; w.a = 0; w.life = life; w.small = small;
    w.rot = small ? 0 : span(-0.16, 0.1);
  }
  function burst(kind: HitFx, x: number, y: number, s: number, reach: number, dir: number, c: OwnerColors, life: number) {
    const b = bursts.get();
    b.fx = kind; b.x = x; b.y = y; b.s = s; b.reach = reach; b.dir = dir; b.c = c; b.a = 0; b.life = life; b.rot = span(0, 6.28); b.seed = 1 + Math.floor(rnd() * 9999);
  }
  function dust(x: number, y: number, n: number, sp: number, s: number, dir = 0) {
    for (let i = 0; i < n; i++) {
      const side = dir || (i % 2 ? 1 : -1);
      puff(x + side * span(10, 30), y - span(3, 10), side * span(0.45, 1.1) * sp * 1.3, -span(0.1, 1), s * span(0.75, 1.3), TONE_DUST, span(16, 27));
    }
  }

  function enter(f: Fighter, t: number, x: number, y: number, tool: { x: number; y: number }) {
    const c = colorsOf(f), d = f.facing, land = t === ENTER.land[f.char];
    if (f.char === 'fresnel') {
      if (t === 0) { shard(GLINT, x - 150 * d, y - 66, 0, 0, 120, c.pale, INK, 16, 0); ring(x - 150 * d, y - 66, 20, 120, 10, 16, c.accent); }
      if (t === ENTER.land.fresnel + 12) { shard(GLINT, tool.x, tool.y, 0, 0, 64, c.pale, INK, 16, 0); ring(tool.x, tool.y, 12, 74, 7, 14, c.accent); }
    } else if (f.char === 'ballast') {
      if (land) { dust(x, y, 14, 9, 19); ring(x, y, 30, 180, 13, 14, CREAM, 0, 0.2); }
    } else if (f.char === 'tourbillon') {
      if (t === 0) ring(x + 210 * d, y - 60, 110, 16, 9, 13, c.accent, 12);
      if (t > 0 && t < 16 && t % 3 === 0) dust(x + 210 * d * Math.pow(1 - t / ENTER.land.tourbillon, 2) + 18 * d, y, 2, 3.4, 11, d);
      if (land) { ring(x, y - 62, 16, 96, 8, 14, c.pale, 12); for (let i = 0; i < 5; i++) shard(COG, x, y - 62, -0.3 - i * 0.63, span(4, 7), span(7, 11), c.accent, c.accentShade, span(16, 24), 0.25); }
    } else {
      if (t === 0 || t === ENTER.sink + 6) dust(x, y, 6, 5, 13);
      if (t === ENTER.rap) { ring(tool.x, tool.y, 8, 54, 8, 11, c.pale); for (let i = 0; i < 6; i++) shard(SPARK, tool.x, tool.y, span(-3.1, 0), span(7, 13), span(12, 20), i % 2 ? '#ffd27a' : CREAM, INK, span(8, 13), 0.4, 0.9); }
    }
  }

  function hit(e: Extract<SimEvent, { t: 'hit' }>, w: World) {
    const by = w.fighters[e.by], to = w.fighters[e.to];
    const c = colorsOf(by);
    const power = clamp(e.launch / 34, 0, 1.25);
    // The mark sits on the contact point and never covers a fighter (they are about 120 tall): the core is 40 to 72 wide,
    // everything past it is thin spokes, and all of it is gone in six frames.
    const core = 18 + clamp(e.dmg / 24 + power, 0, 1.5) * 12, reach = 20 + power * 72;
    const rad = (-e.angle * Math.PI) / 180;
    const dir = by && to && Math.cos(rad) >= 0 && to.x < by.x && !e.projectile ? Math.PI - rad : rad;
    burst(e.fx, e.x, e.y, core, reach, dir, c, 4 + Math.min(2, power * 2));

    const n = Math.round(3 + power * 9);
    for (let i = 0; i < n; i++) {
      const a = dir + span(-0.75, 0.75);
      const sp = span(6, 13) + power * span(4, 14);
      switch (e.fx) {
        case 'light': shard(SHARD, e.x, e.y, a, sp, span(7, 15), i % 2 ? c.pale : c.accent, c.accentShade, span(16, 28), 0.2); break;
        case 'metal': shard(SPARK, e.x, e.y, a, sp * 1.5, span(16, 34), i % 3 ? '#ffd27a' : c.pale, c.main, span(9, 17), 0.5, 0.93); break;
        case 'gear': shard(i % 3 ? SPARK : COG, e.x, e.y, a, sp * (i % 3 ? 1.4 : 0.8), i % 3 ? span(14, 26) : span(9, 14), i % 3 ? c.pale : c.accent, c.accentShade, span(14, 26), 0.4); break;
        case 'gavel': shard(CHIP, e.x, e.y, a, sp, span(7, 14), i % 2 ? '#c98b52' : c.accent, i % 2 ? '#7d4a3c' : c.accentShade, span(16, 28), 0.55); break;
        case 'water': shard(DROP, e.x, e.y, a - 0.3, sp * 0.9, span(6, 13), i % 2 ? '#bdf6f2' : '#5fd7e0', '#2b8fb0', span(16, 28), 0.6); break;
        case 'coin': shard(i % 2 ? SPARK : SHARD, e.x, e.y, a, sp, span(8, 16), '#ffd65c', '#d9852b', span(14, 24), 0.5); break;
        case 'slash': shard(SPARK, e.x, e.y, a, sp * 1.7, span(20, 40), i % 2 ? c.pale : c.accent, c.accentShade, span(8, 14), 0.1, 0.9); break;
        default: shard(i % 2 ? SPARK : SHARD, e.x, e.y, a, sp * 1.1, span(9, 18), i % 2 ? CREAM : c.accent, c.accentShade, span(10, 20), 0.4);
      }
    }
    if (e.fx === 'coin') for (let i = 0; i < 3; i++) looseCoin(e.x, e.y, dir + span(-0.6, 0.6), span(6, 11));
    if (!e.big || !deadly(e, dir, w)) return;
    // Only a hit that should take the stock gets the thin ring, the shout and the print.
    ring(e.x, e.y, 60, 190, 6, 10, c.pale);
    if (wordCd <= 0) {
      const list = BIG_WORDS[e.fx], away = Math.cos(dir) >= 0 ? -1 : 1;
      word(list[Math.floor(rnd() * list.length)], e.x + away * 190, e.y - 128, 46, c.accent, c.main, 34);
      wordCd = 100;
    }
    if (printCd <= 0 && fx.allowFlash) {
      fx.print.ticks = 2; fx.print.paper = c.accent; fx.print.x = e.x; fx.print.y = e.y; fx.print.s = 190;
      printCd = 50;
    }
  }
  /** Would this launch carry the victim past the blast zone if they did nothing? distance = launch² / 2·drag. */
  function deadly(e: Extract<SimEvent, { t: 'hit' }>, dir: number, w: World) {
    const d = (e.launch * e.launch) / (2 * G.launch.drag), x = e.x + Math.cos(dir) * d, y = e.y + Math.sin(dir) * d, b = w.stage.blast;
    return x < b.left || x > b.right || y < b.top || y > b.bottom;
  }
  function looseCoin(x: number, y: number, a: number, sp: number) {
    const b = coins.get();
    b.x = x; b.y = y; b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp - 3; b.r = span(0, 6); b.vr = span(0.25, 0.5); b.s = span(8, 11); b.a = 0; b.life = 40; b.to = -1; b.k = 0;
  }

  function breakEntity(kind: Entity['kind'], x: number, y: number, broken: boolean, owner: Fighter | undefined, e: { type: number; h: number } | undefined) {
    const c = colorsOf(owner);
    const h = e?.h || 172;
    if (kind === 'pane') {
      const n = broken ? 14 : 7;
      for (let i = 0; i < n; i++) shard(SHARD, x + span(-12, 12), y - span(0, h), span(-3.6, 0.5), broken ? span(4, 11) : span(1, 3), span(10, 22), i % 3 ? c.accent : c.pale, c.accentShade, span(20, 38), 0.42);
      if (broken) burst('light', x, y - h / 2, 28, 70, -1.57, c, 6);
    } else if (kind === 'step') {
      for (let i = 0; i < 7; i++) shard(SHARD, x + span(-45, 45), y + span(0, 8), span(0.6, 2.5), span(0.5, 3), span(7, 13), i % 2 ? c.accent : c.pale, c.accentShade, span(16, 26), 0.4);
    } else if (kind === 'lot') {
      const t = e?.type ?? 0;
      if (t === 0) for (let i = 0; i < 12; i++) shard(SHARD, x, y, span(-3.3, 0.2), span(4, 10), span(8, 16), i % 2 ? '#7fd0c4' : CREAM, '#3f8f93', span(18, 30), 0.5);
      else if (t === 1) for (let i = 0; i < 10; i++) shard(i % 2 ? CHIP : PAPER, x, y, span(-3.3, 0.2), span(4, 9), span(9, 17), i % 2 ? '#e0a63c' : CREAM, i % 2 ? '#96592c' : '#c4a5a8', span(18, 30), 0.45);
      else { for (let i = 0; i < 6; i++) looseCoin(x, y, span(-2.6, -0.5), span(6, 12)); dust(x, y, 8, 7, 18); }
    } else if (kind === 'gear') {
      for (let i = 0; i < 5; i++) shard(COG, x, y, span(-3.1, 0), span(2, 6), span(7, 11), c.accent, c.accentShade, span(14, 24), 0.4);
    } else if (kind === 'podium') {
      dust(x, y, 6, 4, 14);
    } else if (kind === 'shard') {
      for (let i = 0; i < 3; i++) shard(SHARD, x, y, span(0, 6.28), span(2, 6), span(5, 9), i % 2 ? c.accent : c.pale, c.accentShade, span(8, 15), 0.3);
    } else if (kind === 'anchor' && broken) {
      for (let i = 0; i < 6; i++) shard(SPARK, x, y, span(0, 6.28), span(7, 14), span(12, 20), '#ffd27a', INK, span(8, 13), 0.4, 0.9);
    }
  }

  // ── events ──
  function tick(w: World) {
    for (const e of w.events) {
      switch (e.t) {
        case 'hit': hit(e, w); break;
        case 'shieldhit': {
          const c = colorsOf(w.fighters[e.to]);
          ring(e.x, e.y, 14, 46 + e.dmg * 2, 8, 10, c.pale, 6, 1, 0.5);
          for (let i = 0; i < 5; i++) shard(SHARD, e.x, e.y, span(0, 6.28), span(4, 9), span(6, 11), c.accent, c.accentShade, span(9, 16), 0.1);
          break;
        }
        case 'parry': {
          const c = colorsOf(w.fighters[e.to]);
          ring(e.x, e.y, 30, 150, 14, 14, CREAM, 6, 1, 0.5);
          ring(e.x, e.y, 16, 92, 8, 12, c.accent, 6, 1, 0);
          shard(GLINT, e.x, e.y, 0, 0, 96, CREAM, INK, 12, 0);
          word('PERFECT', e.x, e.y - 92, 26, CREAM, c.main, 34, true);
          break;
        }
        case 'shieldbreak': {
          const c = colorsOf(w.fighters[e.f]);
          for (let i = 0; i < 18; i++) shard(SHARD, e.x, e.y - 60, span(0, 6.28), span(6, 15), span(10, 22), i % 2 ? c.accent : c.pale, c.accentShade, span(22, 40), 0.3);
          ring(e.x, e.y - 60, 40, 190, 16, 18, CREAM, 6, 1, 0.5);
          word('SHATTERED!', e.x, e.y - 170, 40, c.accent, c.main, 50);
          break;
        }
        case 'armor': {
          const c = colorsOf(w.fighters[e.f]);
          ring(e.x, e.y, 20, 70, 10, 10, '#cfd8e6', 8, 1, 0.39);
          for (let i = 0; i < 8; i++) shard(SPARK, e.x, e.y, span(0, 6.28), span(9, 18), span(14, 26), i % 2 ? '#ffd27a' : CREAM, c.main, span(7, 13), 0.4, 0.9);
          break;
        }
        case 'clank':
          shard(GLINT, e.x, e.y, 0, 0, 62, CREAM, INK, 9, 0);
          for (let i = 0; i < 8; i++) shard(SPARK, e.x, e.y, span(0, 6.28), span(8, 17), span(14, 24), i % 2 ? '#ffd27a' : CREAM, INK, span(7, 13), 0.4, 0.9);
          break;
        case 'launch': {
          const f = w.fighters[e.f];
          if (f) { trailX[f.id] = f.x; trailY[f.id] = f.y - 60; }
          if (e.launch > 18 && f) for (let i = 0; i < 6; i++) puff(f.x + span(-20, 20), f.y - 60 + span(-26, 26), span(-2, 2), span(-2, 2), span(16, 26), TONE_SMOKE, span(18, 30));
          break;
        }
        case 'jump':
          if (e.kind === 'air') { ring(e.x, e.y + 2, 12, 46, 7, 11, CREAM, 0, 0.3); }
          else if (e.kind === 'wall') { const f = w.fighters[e.f]; dust(e.x, e.y - 30, 5, 3.5, 11, f ? f.facing : 1); }
          else dust(e.x, e.y, 6, 3.6, 12);
          break;
        case 'land': dust(e.x, e.y, e.hard ? 10 : 6, e.hard ? 7 : 3.8, e.hard ? 17 : 11); if (e.hard) ring(e.x, e.y, 20, 95, 8, 12, CREAM, 0, 0.18); break;
        case 'dash': { const f = w.fighters[e.f]; dust(e.x - (f ? f.facing * 14 : 0), e.y, 7, 5.2, 14, f ? -f.facing : 0); break; }
        case 'fastfall': shard(GLINT, e.x, e.y - 10, 1.57, 1, 26, CREAM, INK, 9, 0); break;
        case 'dodge': ring(e.x, e.y, 60, 24, 5, 9, CREAM, 0, 1); break;
        case 'grab': ring(e.x, e.y, 46, 12, 7, 8, CREAM, 0, 1); break;
        case 'throw': ring(e.x, e.y, 16, 70, 8, 11, CREAM, 0, 1); dust(e.x, e.y, 3, 3, 11); break;
        case 'ledge':
          shard(GLINT, e.x, e.y, 0, 0, 40, '#ffe08a', INK, 12, 0);
          for (let i = 0; i < 4; i++) shard(SPARK, e.x, e.y, span(-2.8, -0.3), span(4, 8), span(9, 15), '#ffe08a', INK, span(8, 13), 0.4);
          break;
        case 'knockdown': dust(e.x, e.y, 9, 6, 15); break;
        case 'tech': dust(e.x, e.y, 4, 5, 11); ring(e.x, e.y - 20, 18, 66, 7, 11, '#bfe8ff', 0, 1); break;
        case 'special': break;
        case 'spawn': {
          const n = w.entities.find((q) => q.id === e.id);
          known.set(e.id, { type: n?.data.type ?? 0, h: n?.h ?? 0 });
          if (known.size > 64) known.delete(known.keys().next().value!);
          if (e.kind === 'pane' || e.kind === 'step') { const c = colorsOf(w.fighters[e.owner]); shard(GLINT, e.x, e.y - (e.kind === 'pane' ? 70 : 0), 0, 0, 60, c.pale, INK, 10, 0); }
          else if (e.kind === 'podium') dust(e.x, e.y, 8, 5, 14);
          break;
        }
        case 'expire': breakEntity(e.kind, e.x, e.y, e.broken, w.fighters[e.owner], known.get(e.id)); known.delete(e.id); break;
        case 'cue': cue(e, w); break;
        case 'buy': buy(e, w); break;
        case 'returned': {
          const f = w.fighters[e.f];
          if (f) word(`${SLOT_LABEL[e.slot]} SPECIAL IS BACK`, f.x, f.y - 172, 20, '#bdf6d8', INK, 60, true);
          break;
        }
        case 'ko': {
          if (goodbye(w, e)) break;
          const f = w.fighters[e.f], c = colorsOf(f);
          const k = columns.get();
          k.x = e.x; k.y = e.y; k.side = e.side; k.a = 0; k.life = e.last ? 40 : 52; k.c = c; k.big = e.last;
          const inward = e.side === 'left' ? 0 : e.side === 'right' ? Math.PI : e.side === 'top' ? Math.PI / 2 : -Math.PI / 2;
          const st = w.stage.blast, m = 330;
          const ex = clamp(e.x, st.left + m, st.right - m), ey = clamp(e.y, st.top + m * 0.7, st.bottom - m * 0.8);
          for (let i = 0; i < 26; i++) shard(i % 3 ? PAPER : SHARD, ex, ey, inward + span(-0.6, 0.6), span(8, 34), span(10, 24), i % 2 ? c.accent : c.main, i % 2 ? c.accentShade : c.shade, span(34, 70), 0.22, 0.95);
          break;
        }
        case 'respawn': {
          const c = colorsOf(w.fighters[e.f]);
          ring(e.x, e.y - 60, 20, 120, 10, 18, c.accent, 0, 1); ring(e.x, e.y - 60, 10, 76, 7, 16, CREAM, 0, 1);
          break;
        }
        case 'taunt': {
          const f = w.fighters[e.f]; if (!f) break;
          const c = colorsOf(f);
          ring(f.x, f.y - 62, 40, 104, 6, 14, c.accent);
          for (let i = 0; i < 3; i++) shard(GLINT, f.x + (i - 1) * 46, f.y - 128 - (i === 1 ? 26 : 0), -1.57, 0.8, i === 1 ? 26 : 18, c.pale, INK, 20 + i * 6, 0);
          break;
        }
        case 'ult': { const f = w.fighters[e.f]; if (f) ring(f.x, f.y - 60, 30, 260, 18, 22, colorsOf(f).accent, 0, 1); break; }
        default: break;
      }
    }
  }

  function cue(e: Extract<SimEvent, { t: 'cue' }>, w: World) {
    const f = w.fighters[e.f], c = colorsOf(f), n = e.n ?? 0;
    const sparks = (k: number, sp: number) => { for (let i = 0; i < k; i++) shard(SPARK, e.x, e.y, span(0, 6.28), span(sp * 0.5, sp), span(12, 22), i % 2 ? '#ffd27a' : CREAM, INK, span(7, 13), 0.4, 0.9); };
    switch (e.name) {
      // ── light ──
      case 'chime': ring(e.x, e.y, 12, n ? 58 : 84, 7, 12, c.pale, 6); break;
      case 'beam': ring(e.x, e.y, 10, 44, 7, 9, c.pale, 6); break;
      case 'focus': ring(e.x, e.y, 16, 82, 9, 12, c.pale, 6); break;
      case 'shatter': ring(e.x, e.y, 30, 150, 12, 14, c.pale, 6); break;
      case 'reflect': ring(e.x, e.y, 26, 104, 9, 12, c.pale, 6); ring(e.x, e.y, 16, 66, 7, 10, c.accent, 6, 1, 0.5); break;
      // ── iron and water ──
      case 'throwchain': sparks(4, 12); break;
      case 'climb': ring(e.x, e.y + 50, 14, 62, 8, 12, CREAM, 0, 0.3); break;
      case 'hook': shard(GLINT, e.x, e.y, 0, 0, 60, CREAM, INK, 10, 0); sparks(7, 15); break;
      case 'slam': ring(e.x, e.y, 30, 190, 14, 14, CREAM, 0, 0.2); dust(e.x, e.y, 12, 10, 20); break;
      case 'splash':
        for (let i = 0; i < 18; i++) shard(DROP, e.x + span(-90, 90), e.y, span(-2.5, -0.65), span(8, 20), span(8, 17), i % 2 ? '#bdf6f2' : '#5fd7e0', '#2b8fb0', span(24, 44), 0.6);
        ring(e.x, e.y, 60, 330, 18, 18, '#d8fbf5', 0, 0.2); dust(e.x, e.y, 10, 12, 24);
        break;
      // ── clockwork ──
      case 'tick': ring(e.x, e.y, 20, n === 9 ? 78 : 40, n === 9 ? 6 : 4, n === 9 ? 10 : 7, n === 9 ? c.accent : c.pale); break;
      case 'echo': shard(GLINT, e.x, e.y, 0, 0, 44, c.pale, INK, 9, 0); break;
      case 'spring': for (let i = 0; i < 4; i++) ring(e.x, e.y - i * 17, 8, 34 + i * 7, 7, 10 + i * 3, i % 2 ? c.pale : c.accent, 0, 0.32); break;
      case 'rewind':
        ring(e.x, e.y, 130, 14, 10, 15, c.accent, 12); ring(e.x, e.y, 80, 8, 7, 13, c.pale, 12, 1, 0.26);
        break;
      case 'arrive':
        ring(e.x, e.y, 20, 128, 11, 16, c.accent, 12); ring(e.x, e.y, 12, 84, 7, 14, c.pale, 12, 1, 0.26);
        for (let i = 0; i < 8; i++) shard(COG, e.x, e.y, (i / 8) * 6.28, span(4, 8), span(8, 13), c.accent, c.accentShade, span(16, 26), 0.1);
        break;
      case 'timestop': ring(e.x, e.y - 60, 60, 1300, 46, 26, c.accent, 13); ring(e.x, e.y - 60, 30, 900, 20, 28, c.pale, 13); break;
      case 'timestart': ring(e.x, e.y - 60, 1200, 40, 30, 16, c.pale, 13); word('XIII!', e.x, e.y - 330, 90, c.accent, c.main, 44); break;
      // ── the sale ──
      case 'toss': for (let i = 0; i < 2; i++) puff(e.x + (f ? f.facing * 34 : 0), e.y, span(-1, 1), span(-1, 0), 11, TONE_DUST, 15); break;
      case 'refuse':
        ring(e.x, e.y, 120, 36, 10, 10, c.accent, 4, 1, 0.78); ring(e.x, e.y, 30, 120, 12, 14, c.pale, 4, 1, 0.78);
        word('REFUSED!', e.x, e.y - 158, 32, c.pale, c.accent, 38);
        break;
      case 'gavel':
        if (n < 2) { ring(e.x, e.y, 26, 96, 9, 12, c.pale, 0, 0.24); break; }
        ring(e.x, e.y, 40, 380, 22, 18, CREAM, 0, 0.2); dust(e.x, e.y, 14, 14, 24);
        for (let i = 0; i < 12; i++) shard(CHIP, e.x + span(-80, 80), e.y, span(-2.7, -0.4), span(8, 19), span(9, 19), '#c98b52', '#7d4a3c', span(20, 38), 0.6);
        break;
      case 'soldout': word('SOLD', e.x, e.y - 34, 22, '#ff8a7a', INK, 26, true); break;
      case 'cooldown': word('NOT YET', e.x, e.y - 34, 18, '#cfc6de', INK, 22, true); break;
      case 'wallhit': { const s = clamp(n / 24, 0.3, 1.2); ring(e.x, e.y, 14, 60 + 70 * s, 9, 11, CREAM, 0, 1); dust(e.x, e.y + 10, 5, 5, 13 * s + 4, f ? (Math.sign(-f.kx) || 1) : 1); break; }
      case 'clash': shard(GLINT, e.x, e.y, 0, 0, 70, CREAM, INK, 10, 0); sparks(8, 17); break;
      default: break;
    }
  }

  function buy(e: Extract<SimEvent, { t: 'buy' }>, w: World) {
    const s = stamps.get();
    s.a = 0; s.from = e.from; s.to = e.by; s.x = e.x; s.y = e.y; s.label = 'SOLD!';
    const seller = w.fighters[e.from], buyer = w.fighters[e.by];
    if (!seller || !buyer) return;
    const n = clamp(Math.round(e.price / 3), 6, 14);
    for (let i = 0; i < n; i++) {
      const b = coins.get();
      b.x = buyer.x + buyer.facing * 40; b.y = buyer.y - 80; b.a = -i * 1.8; b.life = 34; b.to = e.from; b.k = 1; b.s = 11; b.r = span(0, 6); b.vr = 0.4;
      b.vx = span(-70, 70); b.vy = span(-150, -60);
    }
  }

  // ── simulation of particles ──
  function update(w: World, pos: Float32Array, dt: number) {
    if (wordCd > 0) wordCd -= dt;
    if (printCd > 0) printCd -= dt;

    // Smoke behind fast launches: one puff per stretch travelled, so the trail is even at any frame rate.
    for (const f of w.fighters) {
      const i = f.id, x = pos[i * 2], y = pos[i * 2 + 1] - 60;
      const flying = (f.state === 'hitstun' || f.state === 'tumble') && f.hitstop <= 0;
      const sp = Math.hypot(f.kx + f.vx, f.ky + f.vy);
      if (!flying || sp < 6) { trailX[i] = x; trailY[i] = y; continue; }
      const dx = x - trailX[i], dy = y - trailY[i], d = Math.hypot(dx, dy);
      const size = clamp(sp * 1.15, 8, 38), gap = Math.max(15, size * 0.8);
      if (d > 400) { trailX[i] = x; trailY[i] = y; continue; }
      const hot = f.launched > 25 && f.lastHitBy >= 0;
      for (let k = gap; k <= d; k += gap) {
        const q = k / d;
        puff(trailX[i] + dx * q + span(-7, 7), trailY[i] + dy * q + span(-7, 7), span(-0.6, 0.6), span(-0.8, 0.2), size * span(0.75, 1.15), hot && rnd() < 0.36 ? 2 + f.lastHitBy : TONE_SMOKE, span(16, 24) + size * 0.4);
      }
      const used = Math.floor(d / gap) * gap;
      if (used > 0) { trailX[i] += dx * (used / d); trailY[i] += dy * (used / d); }
    }

    for (const b of bits.items) {
      if (!b.on) continue;
      b.a += dt; if (b.a >= b.life) { b.on = false; continue; }
      const d = Math.pow(b.d, dt);
      b.vx *= d; b.vy = b.vy * d + b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
    }
    for (const p of puffs.items) {
      if (!p.on) continue;
      p.a += dt; if (p.a >= p.life) { p.on = false; continue; }
      const d = Math.pow(p.d, dt);
      p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (const b of coins.items) {
      if (!b.on) continue;
      b.a += dt; b.r += b.vr * dt;
      if (b.a >= b.life) { b.on = false; if (b.k === 1) ring(pos[b.to * 2], pos[b.to * 2 + 1] - 70, 8, 34, 5, 7, '#ffe08a'); continue; }
      if (b.k === 0) { b.vy += 0.55 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
    }
    for (const b of bursts.items) if (b.on && (b.a += dt) >= b.life) b.on = false;
    for (const r of rings.items) if (r.on && (r.a += dt) >= r.life) r.on = false;
    for (const t of words.items) if (t.on && (t.a += dt) >= t.life) t.on = false;
    for (const c of columns.items) if (c.on && (c.a += dt) >= c.life) c.on = false;
    for (const s of stamps.items) if (s.on && (s.a += dt) >= 62) s.on = false;
    if (fx.print.ticks > 0) fx.print.ticks -= Math.max(dt, 0.5);
  }

  // ── drawing ──
  function puffR(p: Bit) { const t = p.a / p.life; return p.s * (t < 0.18 ? 0.55 + (t / 0.18) * 0.45 : 1 - easeIn((t - 0.18) / 0.82)); }

  function drawBehind(ctx: Ctx) {
    // Three passes over all puffs so overlapping ones fuse into a single inked cloud.
    ctx.fillStyle = INK;
    ctx.beginPath();
    let any = false;
    for (const p of puffs.items) { if (!p.on) continue; any = true; const r = puffR(p) + 3; ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 7); }
    if (!any) return;
    ctx.fill();
    for (let pass = 0; pass < 2; pass++) for (let t = 0; t < tones.length; t++) {
      ctx.beginPath();
      let n = 0;
      for (const p of puffs.items) {
        if (!p.on || p.k !== t) continue;
        n++;
        const r = puffR(p);
        if (pass === 0) { ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 7); }
        else { const q = r * 0.76; ctx.moveTo(p.x - r * 0.15 + q, p.y - r * 0.2); ctx.arc(p.x - r * 0.15, p.y - r * 0.2, q, 0, 7); }
      }
      if (n) { ctx.fillStyle = tones[t][pass ? 0 : 1]; ctx.fill(); }
    }
  }

  function ringPath(ctx: Ctx, r: Ring, rad: number) {
    if (rad <= 0) return;
    if (r.sides) {
      for (let i = 0; i <= r.sides; i++) {
        const a = r.rot + (i / r.sides) * Math.PI * 2, x = r.x + Math.cos(a) * rad, y = r.y + Math.sin(a) * rad * r.flat;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
    } else { ctx.moveTo(r.x + rad, r.y); ctx.ellipse(r.x, r.y, rad, rad * r.flat, 0, 0, Math.PI * 2); }
  }

  function drawBit(ctx: Ctx, b: Bit) {
    const t = b.a / b.life, s = b.s * (t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1);
    if (s < 0.8) return;
    if (b.k === SPARK) {
      // Tapered streak along its own velocity.
      const v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v, l = s * clamp(v / 9, 0.35, 1.5), w = Math.min(3.4, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(b.x + ux * l * 0.35, b.y + uy * l * 0.35); ctx.lineTo(b.x - uy * w, b.y + ux * w); ctx.lineTo(b.x - ux * l, b.y - uy * l); ctx.lineTo(b.x + uy * w, b.y - ux * w); ctx.closePath();
      ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = b.c; ctx.fill();
      return;
    }
    if (b.k === GLINT) {
      const k = t < 0.25 ? 0.5 + t * 2 : 1 - (t - 0.25) / 0.75;
      if (k <= 0.05) return;
      ctx.beginPath(); glint(ctx, b.x, b.y, b.s * k); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = b.c; ctx.fill();
      return;
    }
    const c = Math.cos(b.r), n = Math.sin(b.r);
    const X = (x: number, y: number) => b.x + (x * c - y * n) * s, Y = (x: number, y: number) => b.y + (x * n + y * c) * s;
    ctx.beginPath();
    if (b.k === SHARD) { ctx.moveTo(X(1, 0), Y(1, 0)); ctx.lineTo(X(-0.55, 0.6), Y(-0.55, 0.6)); ctx.lineTo(X(-0.4, -0.55), Y(-0.4, -0.55)); }
    else if (b.k === CHIP) { ctx.moveTo(X(1, 0.2), Y(1, 0.2)); ctx.lineTo(X(-0.8, 0.45), Y(-0.8, 0.45)); ctx.lineTo(X(-1, -0.2), Y(-1, -0.2)); ctx.lineTo(X(0.7, -0.35), Y(0.7, -0.35)); }
    else if (b.k === PAPER) { const q = 0.25 + 0.75 * Math.abs(Math.sin(b.a * 0.22 + b.life)); ctx.moveTo(X(0.7, 0.5 * q), Y(0.7, 0.5 * q)); ctx.lineTo(X(-0.7, 0.5 * q), Y(-0.7, 0.5 * q)); ctx.lineTo(X(-0.7, -0.5 * q), Y(-0.7, -0.5 * q)); ctx.lineTo(X(0.7, -0.5 * q), Y(0.7, -0.5 * q)); }
    else if (b.k === DROP) {
      const a = Math.atan2(b.vy, b.vx), ux = Math.cos(a), uy = Math.sin(a), l = s * 1.5;
      ctx.moveTo(b.x - ux * l, b.y - uy * l); ctx.quadraticCurveTo(b.x - uy * s * 0.4, b.y + ux * s * 0.4, b.x + ux * s * 0.2 - uy * s * 0.6, b.y + uy * s * 0.2 + ux * s * 0.6);
      ctx.arc(b.x + ux * s * 0.2, b.y + uy * s * 0.2, s * 0.6, a + Math.PI / 2, a - Math.PI / 2, true);
    } else if (b.k === COG) {
      for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, q = i % 4 < 2 ? 1 : 0.68; const x = Math.cos(a) * q, y = Math.sin(a) * q; i ? ctx.lineTo(X(x, y), Y(x, y)) : ctx.moveTo(X(x, y), Y(x, y)); }
    }
    ctx.closePath();
    ctx.lineWidth = 4.4; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = b.c; ctx.fill();
    if (b.k === SHARD) { ctx.beginPath(); ctx.moveTo(X(1, 0), Y(1, 0)); ctx.lineTo(X(-0.55, 0.6), Y(-0.55, 0.6)); ctx.lineTo(X(-0.35, 0.05), Y(-0.35, 0.05)); ctx.closePath(); ctx.fillStyle = b.c2; ctx.fill(); }
    else if (b.k === COG) { ctx.beginPath(); ctx.arc(b.x, b.y, s * 0.28, 0, 7); ctx.fillStyle = INK; ctx.fill(); }
  }

  function drawBurst(ctx: Ctx, b: Burst) {
    const t = b.a / b.life, c = b.c, R = b.s;
    ctx.save();
    ctx.translate(b.x, b.y); ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
    if (b.fx === 'slash') {
      // A cut: one long lens along the launch line, crossed by a short one.
      ctx.rotate(b.dir);
      const l = R * 1.3 + b.reach * (0.8 + t * 0.7), w = R * 0.42 * (1 - t);
      const lens = (len: number, wid: number) => { ctx.beginPath(); ctx.moveTo(-len, 0); ctx.quadraticCurveTo(0, -wid * 2, len, 0); ctx.quadraticCurveTo(0, wid * 2, -len, 0); };
      lens(l + 8, w + 4); ctx.fillStyle = INK; ctx.fill();
      lens(l, w); ctx.fillStyle = t < 0.3 ? CREAM : c.accent; ctx.fill();
      lens(l * 0.8, w * 0.45); ctx.fillStyle = c.pale; ctx.fill();
      ctx.rotate(1.25); lens(l * 0.45 + 6, w * 0.8 + 3); ctx.fillStyle = INK; ctx.fill(); lens(l * 0.45, w * 0.8); ctx.fillStyle = CREAM; ctx.fill();
      ctx.restore();
      return;
    }
    // Spokes: thin wedges that leave the core and fly outward, longest along the launch line.
    const n = b.fx === 'metal' ? 9 : b.fx === 'light' ? 6 : 7;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = b.rot + ((i + hash(b.seed + i) * 0.5) / n) * Math.PI * 2, along = Math.max(0, Math.cos(a - b.dir));
      const len = b.reach * (0.55 + hash(b.seed + i * 3) * 0.5) * (1 + along * 0.7), r0 = R * 0.7 + len * t * 0.9, r1 = R + len * (0.5 + t * 0.8), w = (3 + R * 0.09) * (1 - t * 0.75);
      const ux = Math.cos(a), uy = Math.sin(a);
      ctx.moveTo(ux * r0 - uy * w, uy * r0 + ux * w); ctx.lineTo(ux * r1, uy * r1); ctx.lineTo(ux * r0 + uy * w, uy * r0 - ux * w); ctx.closePath();
    }
    ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = t < 0.3 ? CREAM : c.accent; ctx.fill();
    if (t < 0.72) {
      const k = t < 0.36 ? 1 : 1 - (t - 0.36) * 1.5, inner = b.fx === 'light' ? 0.4 : b.fx === 'gavel' ? 0.7 : 0.55, p = star(0, 0, R * k, R * k * inner, n + 1, b.rot, 0.2, b.seed);
      ctx.lineWidth = 6; ctx.stroke(p); ctx.fillStyle = t < 0.3 ? CREAM : c.accent; ctx.fill(p);
      if (t >= 0.3) { ctx.fillStyle = c.pale; ctx.fill(star(0, 0, R * k * 0.62, R * k * inner * 0.6, n + 1, b.rot, 0.2, b.seed)); }
    }
    ctx.restore();
  }

  function drawFront(ctx: Ctx, w: World, pos: Float32Array) {
    for (const r of rings.items) {
      if (!r.on) continue;
      const t = r.a / r.life, rad = lerp(r.r0, r.r1, easeOut(t)), wd = r.w * (1 - t) * (r.flat < 1 ? 0.8 : 1);
      if (wd < 0.6) continue;
      ctx.lineJoin = 'miter';
      ctx.beginPath(); ringPath(ctx, r, rad);
      ctx.lineWidth = wd + 5; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = wd; ctx.strokeStyle = r.c; ctx.stroke();
    }
    ctx.lineJoin = 'round';
    for (const b of bits.items) if (b.on) drawBit(ctx, b);
    for (const b of bursts.items) if (b.on) drawBurst(ctx, b);
    for (const b of coins.items) {
      if (!b.on || b.a < 0) continue;
      if (b.k === 1) {
        // Paid coins arc from the buyer's hand to the seller's chest, wherever they are now.
        const t = b.a / b.life, q = t * t * (3 - 2 * t), arc = Math.sin(t * Math.PI);
        const tx = pos[b.to * 2], ty = pos[b.to * 2 + 1] - 70;
        coin(ctx, lerp(b.x, tx, q) + b.vx * arc, lerp(b.y, ty, q) + b.vy * arc, b.s, b.r);
      } else coin(ctx, b.x, b.y, b.s * (b.a > b.life * 0.7 ? 1 - (b.a / b.life - 0.7) / 0.3 : 1), b.r);
    }
    for (const s of stamps.items) if (s.on) drawStamp(ctx, s, pos);
  }

  function drawWords(ctx: Ctx, left: number, right: number, top: number) {
    for (const t of words.items) {
      if (!t.on) continue;
      const k = t.a / t.life;
      const sc = t.a < 5 ? easeBack(t.a / 5) : k > 0.8 ? 1 - easeIn((k - 0.8) / 0.2) : 1;
      if (sc < 0.04) continue;
      ctx.save();
      const half = t.s.length * t.size * 0.4 + 12; // Bungee is about 0.75 em a letter
      ctx.translate(right - left > half * 2 ? clamp(t.x, left + half, right - half) : t.x, Math.max(top + t.size, t.y - (t.small ? k * 26 : k * 8))); ctx.rotate(t.rot); ctx.scale(sc, sc);
      text(ctx, t.s, 0, 0, t.size, t.c, { align: 'center', strokeW: t.small ? 6 : 10, drop: t.small ? undefined : t.drop });
      ctx.restore();
    }
  }

  function drawStamp(ctx: Ctx, s: Stamp, pos: Float32Array) {
    // Slams onto the seller, sits, then flies to the buyer as the title deed.
    const fx0 = pos[s.from * 2], fy0 = pos[s.from * 2 + 1] - 176, tx = pos[s.to * 2], ty = pos[s.to * 2 + 1] - 90;
    let sc: number, x = fx0, y = fy0, rot = -0.22;
    if (s.a < 6) sc = lerp(2.6, 1, easeIn(s.a / 6));
    else if (s.a < 36) sc = 1 + Math.max(0, 1 - (s.a - 6) / 5) * 0.12;
    else { const q = easeInOut(clamp((s.a - 36) / 24, 0, 1)); sc = lerp(1, 0.3, q); x = lerp(fx0, tx, q); y = lerp(fy0, ty, q) - Math.sin(q * Math.PI) * 90; rot -= q * 5.8; }
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
    ctx.beginPath(); ctx.rect(-66, -27, 132, 54);
    ctx.lineWidth = 12; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = CREAM; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = '#d02742'; ctx.strokeRect(-59, -20, 118, 40);
    text(ctx, s.label, 0, 2, 33, '#d02742', { align: 'center', base: 'middle' });
    ctx.restore();
  }

  function drawScreen(ctx: Ctx, W: number, H: number, toX: (x: number) => number, toY: (y: number) => number) {
    for (const k of columns.items) {
      if (!k.on) continue;
      const t = k.a / k.life, grow = easeOut(clamp(k.a / 7, 0, 1)), thin = t < 0.45 ? 1 : 1 - easeIn((t - 0.45) / 0.55);
      const horiz = k.side === 'left' || k.side === 'right';
      const L = (horiz ? W * 0.72 : H * 0.72) * grow * (k.big ? 1.12 : 1), wd = Math.min(W, H) * (k.big ? 0.24 : 0.17) * thin;
      if (wd < 1) continue;
      const px = clamp(toX(k.x), W * 0.08, W * 0.92), py = clamp(toY(k.y), H * 0.1, H * 0.8);
      ctx.save();
      if (k.side === 'left') ctx.translate(0, py);
      else if (k.side === 'right') { ctx.translate(W, py); ctx.rotate(Math.PI); }
      else if (k.side === 'top') { ctx.translate(px, 0); ctx.rotate(Math.PI / 2); }
      else { ctx.translate(px, H); ctx.rotate(-Math.PI / 2); }
      const sd = 11 + Math.floor(k.a / 3) * 7;
      const layer = (len: number, w: number, c: string) => {
        ctx.beginPath(); ctx.moveTo(-20, -w);
        const n = 7;
        for (let i = 1; i <= n; i++) { const q = i / n, ww = w * (1 - q * q) * (i % 2 ? 0.72 : 1.12) * (0.85 + hash(sd + i) * 0.3); ctx.lineTo(len * q * (0.94 + hash(sd + i * 3) * 0.08), -ww); }
        for (let i = n - 1; i >= 1; i--) { const q = i / n, ww = w * (1 - q * q) * (i % 2 ? 1.1 : 0.74) * (0.85 + hash(sd + i * 5) * 0.3); ctx.lineTo(len * q * (0.94 + hash(sd + i * 7) * 0.08), ww); }
        ctx.lineTo(-20, w); ctx.closePath(); ctx.fillStyle = c; ctx.fill();
      };
      const o = Math.min(W, H) * 0.011;
      layer(L + o * 5, wd + o, INK); layer(L, wd, k.c.main); layer(L * 0.86, wd * 0.7, k.c.accent); layer(L * 0.7, wd * 0.42, k.c.pale); layer(L * 0.52, wd * 0.18, CREAM);
      ctx.restore();
    }
  }

  return fx;
}

export { mix };
