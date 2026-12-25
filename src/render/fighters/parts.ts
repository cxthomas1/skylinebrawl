/** Pieces every fighter needs: gloves, eyes, gears, chain. All in raw world units. */
import { INK, type Mat } from '../cel';
import type { MatKey } from '../palette';
import type { Face, Style } from '../poses';
import type { ChainSpec, Joints, Pose, Proportions } from '../rig';
import { circle, curve, ellipse, idOf, line, once, type Painter, type Pt } from './paint';

export type Mats = Record<MatKey, Mat>;

export interface DrawState {
  j: Joints;
  pose: Pose;
  /** Ticks, for things that move on their own (gears, blinking). */
  t: number;
  face: Face;
  /** 1 = eyes shut. */
  blink: number;
  /** Cloth spines in figure space: [x, y, x, y, ...]. */
  chains: Float64Array[];
  /** Weapon hidden (thrown, or drawn bare). */
  bare: boolean;
  /** Hand shapes. */
  open: { F: boolean; B: boolean };
  /** Sim state, for costume business such as what the free hand is doing. */
  state: string;
  /** Name of the running clip, or ''. */
  clip: string;
  /** Limb the running move strikes with. */
  limb: string;
  /** Ticks into a taunt, or -1, and how many so far this match. */
  taunt: number; taunts: number;
  /** Drawn flipped left to right: anything written has to be flipped back. */
  mirrored: boolean;
}

export interface FighterArt {
  pr: Proportions;
  style: Style;
  chains: { spec: ChainSpec; at: (j: Joints) => [number, number]; ang: (j: Joints) => number }[];
  draw(p: Painter, d: DrawState, m: Mats): void;
  /** Head only, in head space (pivot at the top of the neck, y up is negative). */
  head(p: Painter, d: DrawState, m: Mats): void;
  /** Rough centre and radius of the head in head space, for icons. */
  headBox: { x: number; y: number; r: number };
  /** Weapon hangs from the hand like a pendulum. */
  dangle?: boolean;
}

const HAND = once(() => ({
  fist: curve([[-0.8, -0.72], [0.1, -0.95], [0.95, -0.7], [1.15, 0], [0.95, 0.75], [0.1, 0.95], [-0.8, 0.7]]),
  thumb: curve([[-0.45, -0.5], [0.35, -0.55], [0.75, -0.15], [0.5, 0.25], [-0.2, 0.1]]),
  lines: line(0.62, 0.3, 1.1, 0.26),
  lines2: line(0.55, 0.62, 0.98, 0.62),
  grip: curve([[-1.02, -0.75], [0, -0.98], [1.0, -0.75], [1.12, 0.1], [0.9, 0.85], [0, 0.95], [-0.95, 0.85], [-1.12, 0]]),
  g1: line(-0.42, -0.88, -0.42, 0.25), g2: line(0.12, -0.92, 0.12, 0.25), g3: line(0.62, -0.84, 0.62, 0.2),
  gthumb: curve([[-0.95, 0.35], [-0.1, 0.12], [0.7, 0.22], [0.8, 0.62], [0, 0.78], [-0.9, 0.8]]),
  open: curve([[-0.85, -0.6], [0, -0.8], [0.5, -0.95], [1.5, -1.35], [1.78, -1.05], [1.05, -0.55, 1], [1.95, -0.5], [2.05, -0.12], [1.15, -0.02, 1], [1.85, 0.32], [1.8, 0.68], [1.0, 0.45, 1], [1.45, 0.98], [1.2, 1.25], [0.4, 0.9], [-0.3, 0.85], [-0.85, 0.6]]),
  othumb: curve([[-0.2, -0.55], [0.1, -1.1], [0.5, -1.65], [0.85, -1.5], [0.7, -0.9], [0.55, -0.4]]),
}));

/** Free hand at the end of a forearm. */
export function hand(p: Painter, x: number, y: number, ang: number, size: number, mat: Mat, open: boolean, flip = 1): void {
  const H = HAND();
  p.push(x, y, ang, size, size * flip);
  p.rigid(`h${open ? 1 : 0}${idOf(mat)}.${size}`, 2.4, () => {
    if (open) {
      p.shape(H.othumb, mat, 2);
      p.shape(H.open, mat, 3);
    } else {
      p.shape(H.fist, mat, 3.2);
      p.shape(H.thumb, mat, 0, 1.5, false);
      p.stroke(H.lines, 1.5); p.stroke(H.lines2, 1.5);
    }
  });
  p.pop();
}

/** Fist closed round a shaft that runs along `ang`. */
export function gripHand(p: Painter, x: number, y: number, ang: number, size: number, mat: Mat, flip = 1): void {
  const H = HAND();
  p.push(x, y, ang, size, size * flip);
  p.rigid(`g${idOf(mat)}.${size}`, 1.4, () => {
    p.shape(H.grip, mat, 3.2);
    p.stroke(H.g1, 1.4); p.stroke(H.g2, 1.4); p.stroke(H.g3, 1.4);
    p.shape(H.gthumb, mat, 0, 1.4, false);
  });
  p.pop();
}

export interface EyeOpts { w: number; h: number; iris?: string; white?: string; lid?: number; brow?: string; browW?: number; browY?: number; shadow?: string }

/** One eye with brow. Expressions read at 3px, so they are built from the lid line and the brow angle. */
export function eye(p: Painter, x: number, y: number, face: Face, blink: number, o: EyeOpts, far = false): void {
  const { w, h } = o;
  const k = far ? 0.78 : 1, W = w * k;
  const lid = o.lid ?? 1.7, by = o.browY ?? -h * 1.25;
  p.push(x, y);
  let bl = 0, br = 0, byy = by; // brow: left end, right end offsets
  const shut = blink > 0.5 && (face === 'neutral' || face === 'effort' || face === 'smug');
  if (face === 'hurt') {
    p.stroke(line(-W * 0.55, -h * 0.42, W * 0.5, 0, -W * 0.55, h * 0.42), lid);
    bl = 1; br = -1.2;
  } else if (face === 'dizzy') {
    p.fill(ellipse(0, 0, W * 0.62, h * 0.72), o.white ?? '#ffffff');
    p.stroke(ellipse(0, 0, W * 0.62, h * 0.72), lid * 0.8);
    p.stroke(ellipse(0, 0, W * 0.22, h * 0.26), lid * 0.7);
    bl = -1; br = 0.5; byy -= 1;
  } else if (shut || face === 'calm') {
    p.stroke(curve([[-W * 0.55, -h * 0.05], [0, h * 0.28], [W * 0.55, -h * 0.05]], false), lid);
  } else {
    const nar = face === 'effort' || face === 'shout' ? 0.78 : face === 'smug' ? 0.62 : 1;
    const e = curve([[-W * 0.58, h * 0.05, 1], [-W * 0.2, -h * 0.5 * nar], [W * 0.42, -h * 0.42 * nar], [W * 0.56, h * 0.1, 1], [W * 0.1, h * 0.5], [-W * 0.35, h * 0.42]]);
    p.fill(e, o.white ?? '#ffffff');
    p.fill(ellipse(W * 0.14, h * 0.02, h * 0.36, h * 0.46), o.iris ?? INK, e);
    if (p.detail > 1) { p.fill(circle(W * 0.14, h * 0.05, h * 0.2), INK, e); p.fill(circle(W * 0.02, -h * 0.14, h * 0.12), '#ffffff', e); p.stroke(curve([[-W * 0.35, h * 0.42], [W * 0.1, h * 0.5], [W * 0.5, h * 0.12]], false), 0.7); }
    p.stroke(curve([[-W * 0.62, h * 0.08], [-W * 0.2, -h * 0.5 * nar], [W * 0.42, -h * 0.42 * nar], [W * 0.6, h * 0.1]], false), lid);
    if (face === 'effort' || face === 'shout') { bl = -1.1; br = 1.3; }
    else if (face === 'smug') { bl = far ? 0.4 : -0.9; br = far ? 0.9 : -0.4; if (!far) byy -= 0.8; }
  }
  if (o.brow) {
    const bw = o.browW ?? 2;
    p.stroke(curve([[-W * 0.72, byy + bl], [0, byy - 0.7 + (bl + br) * 0.3], [W * 0.72, byy + br]], false), bw + (p.detail > 1 ? 1.1 : 1.3) * p.lw);
    p.stroke(curve([[-W * 0.72, byy + bl], [0, byy - 0.7 + (bl + br) * 0.3], [W * 0.72, byy + br]], false), bw * 0.75, o.brow);
  }
  p.pop();
}

/** Mouth by expression at x,y; w = half width. `dir` tilts the smirk. */
export function mouth(p: Painter, x: number, y: number, w: number, face: Face, lip = '#7a2f3f', teeth = '#ffffff'): void {
  p.push(x, y);
  switch (face) {
    case 'effort': {
      const q = curve([[-w, -w * 0.2, 1], [w * 0.9, -w * 0.45, 1], [w * 0.8, w * 0.5], [-w * 0.6, w * 0.55]]);
      p.fill(q, teeth); p.stroke(q, 1.3); break;
    }
    case 'shout': {
      const q = curve([[-w * 0.9, -w * 0.5], [0, -w * 0.8], [w * 0.9, -w * 0.7], [w * 0.8, w * 0.8], [0, w * 1.25], [-w * 0.8, w * 0.6]]);
      p.fill(q, '#4a1530'); p.fill(ellipse(0, w * 0.9, w * 0.6, w * 0.45), '#d8596a', q); p.stroke(q, 1.4); break;
    }
    case 'hurt': {
      const q = curve([[-w * 0.8, w * 0.4], [0, -w * 0.5], [w * 0.9, w * 0.1], [w * 0.4, w * 0.8], [-w * 0.3, w * 0.8]]);
      p.fill(q, '#4a1530'); p.stroke(q, 1.3); break;
    }
    case 'dizzy': p.stroke(curve([[-w, 0], [-w * 0.4, -w * 0.35], [w * 0.1, w * 0.3], [w * 0.7, -w * 0.2]], false), 1.4); break;
    case 'smug': p.stroke(curve([[-w, 0.1], [0, w * 0.45], [w * 0.9, -w * 0.5]], false), 1.5); break;
    case 'calm': p.stroke(curve([[-w * 0.8, 0], [0, w * 0.35], [w * 0.8, -w * 0.05]], false), 1.4); break;
    default: p.stroke(line(-w * 0.7, 0.2, w * 0.8, 0), 1.4);
  }
  void lip;
  p.pop();
}

/** Toothed wheel path centred on 0,0. */
export function gearPath(r: number, teeth: number, depth: number, hole = 0): Path2D {
  const pts: Pt[] = [];
  const st = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * st;
    for (const [q, R] of [[-0.28, r - depth], [-0.17, r], [0.17, r], [0.28, r - depth]] as const) pts.push([Math.cos(a + q * st) * R, Math.sin(a + q * st) * R, 1]);
  }
  const p = curve(pts);
  if (hole) { p.moveTo(hole, 0); p.arc(0, 0, hole, 0, Math.PI * 2, true); p.closePath(); }
  return p;
}

const LINK = once(() => {
  const face = new Path2D(); face.ellipse(0, 0, 4.6, 3.1, 0, 0, Math.PI * 2);
  face.moveTo(2.3, 0); face.ellipse(0, 0, 2.3, 1.1, 0, 0, Math.PI * 2, true);
  const edge = new Path2D(); edge.roundRect(-4.2, -1.3, 8.4, 2.6, 1.3);
  return { face, edge };
});
/** Chain links from a to b, alternating face-on and edge-on. */
export function chainLinks(p: Painter, ax: number, ay: number, bx: number, by: number, mat: Mat, scale = 1, sil = true, phase = 0): void {
  const d = Math.hypot(bx - ax, by - ay), st = 6 * scale, n = Math.max(1, Math.round(d / st));
  const g = Math.atan2(by - ay, bx - ax), L = LINK(), D = n * st;
  // A run of n links is one rigid piece, stretched the last few percent to fit.
  p.push((ax + bx) / 2, (ay + by) / 2, g, d / D || 1, 1);
  p.rigid(`c${n}${phase}${sil ? 1 : 0}${idOf(mat)}.${scale}`, D / 2 + 4, () => {
    for (let i = 0; i < n; i++) {
      p.push((i + 0.5) * st - D / 2, 0, 0, scale);
      if ((i + phase) % 2) p.shape(L.edge, mat, 1, 1.5, sil); else p.shape(L.face, mat, 1.4, 1.5, sil);
      p.pop();
    }
  });
  p.pop();
}

/** Interleave a chain spine with half widths for Painter.ribbon. dx shifts it sideways. */
export function spine(s: Float64Array, w: number[], dx = 0, dy = 0): number[] {
  const o: number[] = [];
  for (let i = 0; i < w.length; i++) o.push(s[i * 2] + dx, s[i * 2 + 1] + dy, w[i]);
  return o;
}

/** Point in a frame at (ox,oy) rotated by a. */
export function at(o: [number, number], a: number, x: number, y: number, k: 0 | 1 = 0): Pt {
  const c = Math.cos(a), s = Math.sin(a);
  return [o[0] + x * c - y * s, o[1] + x * s + y * c, k] as Pt;
}
export function mid(a: [number, number], b: [number, number], t: number): [number, number] { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
