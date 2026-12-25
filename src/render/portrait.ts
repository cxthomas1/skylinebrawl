/**
 * Portraits and head icons, drawn with the same parts as the fighters: one design, finer line up close.
 * Everything is transparent behind the figure and reframes itself for the tile: a wide card gets a close head and
 * shoulders, a squarish tile a bust with the weapon, a tall panel most of the body.
 */
import type { FighterId } from '../sim/types';
import type { DrawPortrait } from './api';
import { outline } from './cel';
import { ART } from './fighters';
import { Painter } from './fighters/paint';
import type { DrawState } from './fighters/parts';
import { PALETTES } from './palette';
import type { Face } from './poses';
import { apply, Chain, K, newJoints, newPose, P, solve, type Pose, type PoseSpec, type Reach } from './rig';

type Shot = 'select' | 'win' | 'lose' | 'splash';
interface Framing {
  pose: PoseSpec;
  face: Face;
  /** Head centre inside the tile, 0..1. */
  at: [number, number];
  /** Figure units that must fit across and down in a squarish tile. */
  span: [number, number];
  /** Camera tilt in degrees. */
  tilt?: number;
  /** Wind on cloth and hair. */
  wind?: number;
}

const SHOTS: Record<FighterId, Record<Shot, Framing>> = {
  fresnel: {
    select: { pose: { hy: 0.98, lean: 4, bend: -4, tw: 0.35, head: -4, hF: [0.86, -0.3], hB: [-0.45, -0.5], eB: 1.1, fF: [-0.3, 0], fB: [0.3, 0], pa: 76, grip: -0.1 }, face: 'neutral', at: [0.42, 0.36], span: [104, 112], wind: 0.12 },
    win: { pose: {}, face: 'smug', at: [0.42, 0.36], span: [160, 190] },
    lose: { pose: {}, face: 'calm', at: [0.5, 0.4], span: [120, 120] },
    splash: { pose: { lean: 14, bend: 2, tw: 0.7, head: -6, hF: [0.98, -0.12], hB: [-0.5, 0], pa: 62, grip: -0.2 }, face: 'effort', at: [0.4, 0.5], span: [92, 78], tilt: -7, wind: 0.2 },
  },
  ballast: {
    select: { pose: { hy: 0.97, lean: 5, bend: 2, tw: 0.35, head: -4, hF: [0.12, -0.02], hB: [0.66, -0.12], fF: [-0.48, 0], fB: [0.46, 0], pa: 138, grip: 0.04 }, face: 'smug', at: [0.54, 0.4], span: [122, 116] },
    win: { pose: {}, face: 'smug', at: [0.52, 0.36], span: [150, 176] },
    lose: { pose: {}, face: 'calm', at: [0.55, 0.36], span: [130, 124] },
    splash: { pose: { lean: 16, bend: 4, tw: 0.9, head: -8, hF: [0.95, -0.35], hB: [-0.2, 0.1], pa: 24, grip: -0.3 }, face: 'shout', at: [0.42, 0.46], span: [100, 84], tilt: -6 },
  },
  tourbillon: {
    select: { pose: { hy: 0.98, lean: -7, bend: -4, tw: 0.4, head: 0, hF: [0.72, -0.32], hB: [-0.4, 0.05], eB: 1, fF: [0.26, 0], fB: [-0.26, 0], pa: 62 }, face: 'smug', at: [0.42, 0.46], span: [102, 104], wind: 0.1 },
    win: { pose: {}, face: 'smug', at: [0.46, 0.33], span: [140, 166] },
    lose: { pose: {}, face: 'calm', at: [0.5, 0.42], span: [112, 112] },
    splash: { pose: { lean: 12, bend: 0, tw: 0.7, head: -4, hF: [0.75, 0.05], hB: [-0.6, 0.2], pa: 34 }, face: 'smug', at: [0.4, 0.55], span: [92, 78], tilt: -8, wind: 0.2 },
  },
  gavel: {
    select: { pose: { hy: 0.98, lean: -6, bend: -2, tw: 0.15, head: -2, hF: [-0.1, -0.12], hB: [0.62, 0.3], eB: 1, fF: [-0.2, 0], fB: [0.2, 0], pa: 128, grip: 0 }, face: 'smug', at: [0.5, 0.38], span: [118, 114] },
    win: { pose: {}, face: 'smug', at: [0.42, 0.3], span: [146, 170] },
    lose: { pose: {}, face: 'calm', at: [0.45, 0.38], span: [124, 122] },
    splash: { pose: { lean: 12, bend: 4, tw: 0.5, head: -8, hF: [1.0, -0.3], hB: [0.3, -0.7], pa: 66, two: 0 }, face: 'shout', at: [0.4, 0.5], span: [96, 80], tilt: -7 },
  },
};

const painter = new Painter(), pose: Pose = newPose(), still: Reach = { w: 0, limb: 'none', x: 0, y: 0 };
interface Cloth { chains: Chain[]; local: Float64Array[]; t: number }
const cloths = new Map<string, Cloth>();
const step01 = (v: number) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };

function figure(ctx: CanvasRenderingContext2D, char: FighterId, w: number, h: number, shot: Shot, pal: number, t: number, facing: 1 | -1): void {
  const art = ART[char], F = SHOTS[char][shot], j = newJoints();
  pose.set(P(art.style.idle));
  if (shot === 'win') { art.style.idleFn?.(pose, t); art.style.win(pose, t + 40); }
  else if (shot === 'lose') art.style.lose(pose, t + 60);
  else {
    apply(pose, F.pose);
    const b = Math.sin(t / 24);
    pose[K.hy] += b * 0.008; pose[K.bend] += b * 1.1; pose[K.head] += Math.sin(t / 41) * 1.6; pose[K.pa] += Math.sin(t / 33) * 1.8;
  }
  solve(pose, art.pr, j, still);

  // Cloth lives on between frames; the first look at a portrait starts already settled.
  const key = char + shot; let c = cloths.get(key);
  if (!c) { c = { chains: art.chains.map((q) => new Chain(q.spec)), local: art.chains.map((q) => new Float64Array((q.spec.seg.length + 1) * 2)), t: NaN }; cloths.set(key, c); }
  const fresh = !(t - c.t >= 0 && t - c.t < 30), steps = fresh ? 50 : 1, dt = fresh ? 1 : Math.min(4, t - c.t);
  c.t = t;
  for (let i = 0; i < c.chains.length; i++) {
    const q = c.chains[i], a = art.chains[i], at = a.at(j), l = c.local[i];
    if (fresh) q.reset();
    for (let k = 0; k < steps + (fresh ? 1 : 0); k++) q.step(at[0], at[1], 1, a.ang(j), dt, -1, -(F.wind ?? 0.03) * (1 + 0.6 * Math.sin((t - steps + k) * 0.07 + i)));
    for (let k = 0; k < q.n; k++) { l[k * 2] = q.x[k]; l[k * 2 + 1] = q.y[k]; }
  }

  // ── framing ──
  const hb = art.headBox, a = w / h, full = shot === 'win';
  let s = Math.min(w / F.span[0], h / F.span[1]);
  let ax = F.at[0], ay = F.at[1];
  const wide = step01((a - 1.25) / 2.2), tall = step01((0.72 - a) / 0.34);
  if (wide > 0 && !full) { const near = Math.min(w / F.span[0], h / ((hb.r + 2.5) * 2.95)); s += (near - s) * wide; ay += (0.57 - ay) * wide; }
  if (tall > 0) { const big = Math.max(s, Math.min(h / 178, w / (full ? 100 : 72))); s += (big - s) * tall; ay += ((full ? 0.36 : 0.33) - ay) * tall; }
  const hx = j.head[0] + hb.x, hy = j.head[1] + hb.y;
  ctx.save();
  ctx.translate(facing > 0 ? w * ax : w * (1 - ax), h * ay);
  ctx.scale(facing * s, s);
  if (F.tilt) ctx.rotate((F.tilt * Math.PI) / 180);
  ctx.translate(-hx, -hy);
  const d: DrawState = { j, pose, t, face: F.face, blink: t % 190 >= 184 ? 1 : 0, chains: c.local, bare: false, open: { F: false, B: false }, state: shot === 'win' || shot === 'lose' ? shot : 'idle', clip: '', limb: '', taunt: -1, taunts: 0, mirrored: false };
  ink(ctx, s, () => art.draw(painter, d, PALETTES[char][pal].m));
  ctx.restore();
}

/** Record and flush with a pen that gets finer as the picture gets bigger. Portraits keep their outline even when the fight view has it off. */
function ink(ctx: CanvasRenderingContext2D, s: number, record: () => void): void {
  const m = ctx.getTransform(), z = Math.hypot(m.a, m.b), k = Math.min(1, Math.max(0.42, 1.15 / Math.sqrt(Math.max(s, 0.01))));
  painter.begin(ctx, z > 1.6 ? 2 : z > 0.9 ? 1 : 0, k);
  const keep = painter.outScale, ow = outline.width;
  outline.width = Math.max(ow, 3); painter.outScale = k;
  try { record(); painter.flush(ctx); } finally { outline.width = ow; painter.outScale = keep; }
}

let iconState: DrawState | null = null;
function icon(ctx: CanvasRenderingContext2D, char: FighterId, w: number, h: number, pal: number, facing: 1 | -1): void {
  const art = ART[char], b = art.headBox, s = (Math.min(w, h) * 0.5) / (b.r + 3.4);
  iconState ??= { j: newJoints(), pose: newPose(), t: 0, face: 'neutral', blink: 0, chains: [], bare: true, open: { F: false, B: false }, state: 'idle', clip: '', limb: '', taunt: -1, taunts: 0, mirrored: false };
  iconState.face = char === 'ballast' || char === 'gavel' ? 'smug' : 'neutral';
  ctx.save();
  ctx.translate(w / 2, h / 2); ctx.scale(facing * s, s); ctx.translate(-b.x, -b.y);
  ink(ctx, s, () => art.head(painter, iconState!, PALETTES[char][pal].m));
  ctx.restore();
}

const wrap = (p: number | undefined) => (((p ?? 0) % 4) + 4) % 4;

/** `time` is in ticks (60 a second). Leave it out for a still. Draws at 0,0 to w,h; clip it yourself if the tile is not the canvas. */
export const drawPortrait: DrawPortrait = (ctx, char, w, h, opts = {}) => {
  const shot = opts.pose ?? 'select', facing = opts.facing ?? 1, pal = wrap(opts.palette);
  if (w < 2 || h < 2) return;
  if (shot === 'icon') icon(ctx, char, w, h, pal, facing);
  else figure(ctx, char, w, h, shot, pal, opts.time ?? 0, facing);
};

const icons = new Map<string, HTMLCanvasElement>();
/**
 * A fighter's head centred on x, y and `size` tall: stock counters, off-screen bubbles, select tiles.
 * Cached at the size it lands on screen, so it costs one drawImage. `spent` greys it out for a lost stock.
 */
export function drawStockIcon(ctx: CanvasRenderingContext2D, char: FighterId, palette: number, x: number, y: number, size: number, spent = false): void {
  const m = ctx.getTransform(), px = Math.max(8, Math.min(512, Math.ceil(size * Math.hypot(m.a, m.b)))), key = `${char}${wrap(palette)}.${px}${spent ? 's' : ''}`;
  let c = icons.get(key);
  if (!c) {
    if (icons.size > 160) icons.clear(); // the window is being resized
    c = document.createElement('canvas'); c.width = c.height = px;
    const g = c.getContext('2d')!;
    icon(g, char, px, px, wrap(palette), 1);
    if (spent) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.72; g.fillStyle = '#4b4462'; g.fillRect(0, 0, px, px); }
    icons.set(key, c);
  }
  ctx.drawImage(c, x - size / 2, y - size / 2, size, size);
}
