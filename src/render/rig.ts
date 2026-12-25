/**
 * The one skeleton every fighter shares, plus cloth chains.
 *
 * A pose is a flat array of numbers so it can be blended with a plain loop. Conventions used when AUTHORING poses:
 *  - facing right, +x forward, +y UP (hands are relative to their own shoulder in arm-lengths, feet to the ground
 *    point between the feet in standing-hip-heights), angles in degrees.
 *  - body angles (rot, lean, bend, head, foot) are positive when tipping FORWARD (clockwise on screen).
 *  - `pa` (prop angle) reads like a hit angle: 0 forward, 90 up, 180 back, -90 down.
 *  - F is the near side of the body, B the far side.
 */
export const enum K {
  hx, hy, rot, lean, bend, head, tw, htw,
  hFx, hFy, hBx, hBy, eF, eB,
  fFx, fFy, fBx, fBy, aF, aB, kF, kB,
  pa, two, sx, sy, px, py, grip, yaw,
  N,
}
export type Pose = Float64Array;

export interface PoseSpec {
  hx?: number; hy?: number; rot?: number; lean?: number; bend?: number; head?: number; tw?: number; htw?: number;
  hF?: [number, number]; hB?: [number, number]; eF?: number; eB?: number;
  fF?: [number, number]; fB?: [number, number]; aF?: number; aB?: number; kF?: number; kB?: number;
  pa?: number; two?: number; sx?: number; sy?: number; px?: number; py?: number; grip?: number; yaw?: number;
}

export function newPose(): Pose { return new Float64Array(K.N); }

const SINGLE: [keyof PoseSpec, K][] = [
  ['hx', K.hx], ['hy', K.hy], ['rot', K.rot], ['lean', K.lean], ['bend', K.bend], ['head', K.head], ['tw', K.tw], ['htw', K.htw],
  ['eF', K.eF], ['eB', K.eB], ['aF', K.aF], ['aB', K.aB], ['kF', K.kF], ['kB', K.kB], ['pa', K.pa], ['two', K.two],
  ['sx', K.sx], ['sy', K.sy], ['px', K.px], ['py', K.py], ['grip', K.grip], ['yaw', K.yaw],
];

/** Write a spec over an existing pose. */
export function apply(p: Pose, s: PoseSpec): Pose {
  for (const [k, i] of SINGLE) { const v = s[k] as number | undefined; if (v !== undefined) p[i] = v; }
  if (s.hF) { p[K.hFx] = s.hF[0]; p[K.hFy] = s.hF[1]; }
  if (s.hB) { p[K.hBx] = s.hB[0]; p[K.hBy] = s.hB[1]; }
  if (s.fF) { p[K.fFx] = s.fF[0]; p[K.fFy] = s.fF[1]; }
  if (s.fB) { p[K.fBx] = s.fB[0]; p[K.fBy] = s.fB[1]; }
  return p;
}

const BASE: PoseSpec = {
  hx: 0, hy: 0.96, rot: 0, lean: 3, bend: 0, head: 0, tw: 0, htw: 0,
  hF: [-0.1, -0.8], hB: [0.3, -0.62], eF: 1, eB: 1,
  fF: [-0.24, 0], fB: [0.24, 0], aF: 0, aB: 0, kF: 1, kB: 1,
  pa: 60, two: 0, sx: 1, sy: 1, px: 0, py: 0, grip: 0, yaw: 0,
};
/** A full pose from a spec, everything else neutral. */
export function P(s: PoseSpec, base?: Pose): Pose {
  const p = newPose();
  if (base) p.set(base); else apply(p, BASE);
  return apply(p, s);
}

export function lerpPose(out: Pose, a: Pose, b: Pose, t: number): Pose {
  for (let i = 0; i < K.N; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

/** Swap near and far limbs, for clips authored on the other hand or foot. */
export function swapSides(out: Pose, a: Pose, hands: boolean, feet: boolean): Pose {
  if (out !== a) out.set(a);
  const sw = (i: K, j: K) => { const t = out[i]; out[i] = out[j]; out[j] = t; };
  if (hands) { sw(K.hFx, K.hBx); sw(K.hFy, K.hBy); sw(K.eF, K.eB); out[K.tw] = -out[K.tw]; }
  if (feet) { sw(K.fFx, K.fBx); sw(K.fFy, K.fBy); sw(K.aF, K.aB); sw(K.kF, K.kB); out[K.htw] = -out[K.htw]; }
  return out;
}

export interface Proportions {
  hip: number;          // standing hip height
  ankle: number;        // ankle height above the sole
  toe: number;          // ankle to toe tip
  thigh: number; shin: number;
  torso: number;        // hip to shoulder line
  neck: number;         // shoulder line to head pivot
  neckX: number;        // head pivot pushed forward
  upper: number; fore: number;
  shoulder: number;     // half spread of the shoulders
  hipW: number;         // half spread of the hips
  /** Prop: grip point to business end. The grip may slide between min and max. */
  prop: number; propMin: number; propMax: number;
  /** Where the far hand holds a two-handed prop, measured from the near hand along the prop. */
  second: number;
}

export interface Joints {
  hip: [number, number]; mid: [number, number]; ch: [number, number]; head: [number, number];
  leanA: number; chestA: number; headA: number;
  shF: [number, number]; elF: [number, number]; haF: [number, number]; faF: number;
  shB: [number, number]; elB: [number, number]; haB: [number, number]; faB: number;
  hpF: [number, number]; knF: [number, number]; anF: [number, number]; ftF: number;
  hpB: [number, number]; knB: [number, number]; anB: [number, number]; ftB: number;
  /** Prop: screen-space angle (y down) and drawn length from grip to business end. */
  propA: number; propL: number; tip: [number, number];
}

export function newJoints(): Joints {
  const z = (): [number, number] => [0, 0];
  return {
    hip: z(), mid: z(), ch: z(), head: z(), leanA: 0, chestA: 0, headA: 0,
    shF: z(), elF: z(), haF: z(), faF: 0, shB: z(), elB: z(), haB: z(), faB: 0,
    hpF: z(), knF: z(), anF: z(), ftF: 0, hpB: z(), knB: z(), anB: z(), ftB: 0,
    propA: 0, propL: 0, tip: z(),
  };
}

const D = Math.PI / 180;

/** Two-bone IK. `bend` is +1/-1 (values between fold the joint toward the camera). Writes joint and end. */
export function ik(root: [number, number], tx: number, ty: number, a: number, b: number, bend: number, stretch: number, joint: [number, number], end: [number, number]): void {
  let dx = tx - root[0], dy = ty - root[1];
  let d = Math.hypot(dx, dy);
  if (d < 0.001) { dx = 0; dy = 1; d = 1; }
  const max = a + b;
  let s = 1;
  if (d > max * 0.995) { s = Math.min(stretch, d / (max * 0.995)); }
  const A = a * s, B = b * s;
  const dc = Math.min(Math.max(d, Math.abs(A - B) + 0.5), (A + B) * 0.995);
  const ux = dx / d, uy = dy / d;
  end[0] = root[0] + ux * dc; end[1] = root[1] + uy * dc;
  const m = (A * A - B * B + dc * dc) / (2 * dc);
  const h = Math.sqrt(Math.max(0, A * A - m * m)) * bend;
  // For a limb hanging straight down, +1 puts the joint toward +x (a knee).
  joint[0] = root[0] + ux * m + uy * h;
  joint[1] = root[1] + uy * m - ux * h;
}

export interface Reach {
  /** 0..1 how strongly the limb is pulled to the target. */
  w: number;
  limb: 'handF' | 'handB' | 'footF' | 'footB' | 'prop' | 'none';
  x: number; y: number;
  /** Standing on something: the weapon must not dip through the floor. */
  ground?: boolean;
  /** Keep the posed hand and let the weapon span the gap (whirling overhead). */
  keepHand?: boolean;
}

/** Solve a pose into joints, in fighter space: facing right, y DOWN, feet at the origin. */
export function solve(p: Pose, pr: Proportions, j: Joints, reach: Reach): void {
  const H = pr.hip;
  j.hip[0] = p[K.hx] * H + p[K.px]; j.hip[1] = -p[K.hy] * H - p[K.py];
  const la = p[K.lean] * D, ca = (p[K.lean] + p[K.bend]) * D;
  j.leanA = la; j.chestA = ca;
  const lo = pr.torso * 0.42, up = pr.torso * 0.58;
  j.mid[0] = j.hip[0] + Math.sin(la) * lo; j.mid[1] = j.hip[1] - Math.cos(la) * lo;
  j.ch[0] = j.mid[0] + Math.sin(ca) * up; j.ch[1] = j.mid[1] - Math.cos(ca) * up;
  const na = ca * 0.7 + p[K.head] * D * 0.3;
  j.head[0] = j.ch[0] + Math.sin(na) * pr.neck + Math.cos(na) * pr.neckX;
  j.head[1] = j.ch[1] - Math.cos(na) * pr.neck + Math.sin(na) * pr.neckX;
  j.headA = (p[K.head] + (p[K.lean] + p[K.bend]) * 0.3) * D;

  const c = Math.cos(ca), s = Math.sin(ca), S = pr.shoulder, tw = p[K.tw];
  const sf = S * (-0.62 + tw * 0.75), sb = S * (0.72 - tw * 0.85);
  j.shF[0] = j.ch[0] + c * sf - s * 3; j.shF[1] = j.ch[1] + s * sf + c * 3;
  j.shB[0] = j.ch[0] + c * sb - s * 2; j.shB[1] = j.ch[1] + s * sb + c * 2;
  const W = pr.hipW, hw = p[K.htw];
  j.hpF[0] = j.hip[0] + W * (-0.5 + hw); j.hpF[1] = j.hip[1] + 1;
  j.hpB[0] = j.hip[0] + W * (0.6 - hw); j.hpB[1] = j.hip[1];

  // Out of range: lean the whole body into it before stretching anything.
  if (reach.w > 0 && reach.limb !== 'none') {
    const l = reach.limb, r0 = l === 'footF' ? j.hpF : l === 'footB' ? j.hpB : l === 'handB' ? j.shB : j.shF;
    const max = l[0] === 'f' ? pr.thigh + pr.shin : pr.upper + pr.fore + (l === 'prop' ? pr.propMax : 0);
    const dx = reach.x - r0[0], dy = reach.y - r0[1], d = Math.hypot(dx, dy) || 1, miss = Math.min(22, d - max) * reach.w;
    if (miss > 0) for (const q of [j.hip, j.mid, j.ch, j.head, j.shF, j.shB, j.hpF, j.hpB]) { q[0] += (dx / d) * miss; q[1] += (dy / d) * miss * 0.4; }
  }

  // Feet
  // (a pitched foot stands on its toe or heel, so the ankle rises and nothing sinks through the floor)
  const pitch = (a: number) => (a > 0 ? Math.sin(Math.min(a, 90) * D) * pr.toe : Math.sin(Math.min(-a, 90) * D) * pr.toe * 0.5);
  let fx = p[K.fFx] * H + p[K.px], fy = -pr.ankle - p[K.fFy] * H - p[K.py] - pitch(p[K.aF]);
  let bx = p[K.fBx] * H + p[K.px], by = -pr.ankle - p[K.fBy] * H - p[K.py] - pitch(p[K.aB]);
  const w = reach.w;
  let stF = 1.06, stB = 1.06;
  if (w > 0 && reach.limb === 'footF') { fx += (reach.x - fx) * w; fy += (reach.y - fy) * w; stF = 1.3; }
  if (w > 0 && reach.limb === 'footB') { bx += (reach.x - bx) * w; by += (reach.y - by) * w; stB = 1.3; }
  ik(j.hpF, fx, fy, pr.thigh, pr.shin, p[K.kF], stF, j.knF, j.anF);
  ik(j.hpB, bx, by, pr.thigh, pr.shin, p[K.kB], stB, j.knB, j.anB);
  j.ftF = p[K.aF] * D; j.ftB = p[K.aB] * D;

  // Hands
  const AL = pr.upper + pr.fore;
  let hx = j.shF[0] + p[K.hFx] * AL, hy = j.shF[1] - p[K.hFy] * AL;
  let gx = j.shB[0] + p[K.hBx] * AL, gy = j.shB[1] - p[K.hBy] * AL;
  let pa = -p[K.pa] * D, pl = pr.prop + p[K.grip] * pr.prop;
  let shF = 1.05, shB = 1.05;
  if (w > 0) {
    if (reach.limb === 'handF') { hx += (reach.x - hx) * w; hy += (reach.y - hy) * w; shF = 1.25; }
    else if (reach.limb === 'handB') { gx += (reach.x - gx) * w; gy += (reach.y - gy) * w; shB = 1.25; }
    else if (reach.limb === 'prop') {
      // Compromise between the posed hand and the hand that would keep the posed weapon angle, then fit arm and shaft.
      const reachMax = AL * 1.12, Sx = j.shF[0], Sy = j.shF[1];
      const P0 = Math.min(Math.max(Math.hypot(reach.x - Sx, reach.y - Sy) - AL * 0.62, pr.propMin), pr.propMax);
      const d1 = Math.hypot(reach.x - hx, reach.y - hy), behind = (reach.x - hx) * Math.cos(pa) + (reach.y - hy) * Math.sin(pa) < 0;
      const k = reach.keepHand ? 0 : behind ? 1 : d1 >= pr.propMin && d1 <= pr.propMax ? 0.35 : 0.8;
      let X = hx + (reach.x - Math.cos(pa) * P0 - hx) * k, Y = hy + (reach.y - Math.sin(pa) * P0 - hy) * k;
      const fit = () => { const ox = X - Sx, oy = Y - Sy, od = Math.hypot(ox, oy); if (od > reachMax) { X = Sx + (ox / od) * reachMax; Y = Sy + (oy / od) * reachMax; } };
      fit();
      let dx = reach.x - X, dy = reach.y - Y, d = Math.hypot(dx, dy) || 1;
      if (d > pr.propMax) { X += (dx / d) * (d - pr.propMax); Y += (dy / d) * (d - pr.propMax); fit(); }
      else if (d < pr.propMin) { X -= (dx / d) * (pr.propMin - d); Y -= (dy / d) * (pr.propMin - d); fit(); }
      dx = reach.x - X; dy = reach.y - Y; d = Math.hypot(dx, dy) || 1;
      let ta = Math.atan2(dy, dx);
      while (ta - pa > Math.PI) ta -= 2 * Math.PI;
      while (ta - pa < -Math.PI) ta += 2 * Math.PI;
      const tl = Math.min(Math.max(d, pr.propMin), pr.propMax * 1.3);
      hx += (X - hx) * w; hy += (Y - hy) * w; pa += (ta - pa) * w; pl += (tl - pl) * w;
      shF = 1.15;
    }
  }
  ik(j.shF, hx, hy, pr.upper, pr.fore, -p[K.eF], shF, j.elF, j.haF);
  if (reach.ground && Math.abs(p[K.rot]) < 1 && j.haF[1] + Math.sin(pa) * pl > -11) {
    const q = (-11 - j.haF[1]) / pl;
    if (q > 0.97) pl = Math.max(pr.propMin * 0.6, -11 - j.haF[1]);
    else { const n = Math.asin(Math.max(-1, q)); let t = Math.cos(pa) >= 0 ? n : Math.PI - n; while (t - pa > Math.PI) t -= 2 * Math.PI; while (t - pa < -Math.PI) t += 2 * Math.PI; pa = t; }
  }
  j.propA = pa; j.propL = pl;
  const two = p[K.two];
  if (two > 0.01 && !(w > 0.5 && reach.limb === 'handB')) {
    const tx = j.haF[0] + Math.cos(pa) * pr.second, ty = j.haF[1] + Math.sin(pa) * pr.second;
    gx += (tx - gx) * two; gy += (ty - gy) * two;
  }
  ik(j.shB, gx, gy, pr.upper, pr.fore, -p[K.eB], shB, j.elB, j.haB);

  if (Math.abs(p[K.rot]) > 0.01) {
    const r = p[K.rot] * D, co = Math.cos(r), si = Math.sin(r);
    const ox = j.hip[0] + (j.mid[0] - j.hip[0]) * 0.8, oy = j.hip[1] + (j.mid[1] - j.hip[1]) * 0.8;
    const R = (q: [number, number]) => { const x = q[0] - ox, y = q[1] - oy; q[0] = ox + x * co - y * si; q[1] = oy + x * si + y * co; };
    R(j.hip); R(j.mid); R(j.ch); R(j.head);
    R(j.shF); R(j.elF); R(j.haF); R(j.shB); R(j.elB); R(j.haB);
    R(j.hpF); R(j.knF); R(j.anF); R(j.hpB); R(j.knB); R(j.anB);
    j.leanA += r; j.chestA += r; j.headA += r; j.ftF += r; j.ftB += r; j.propA += r;
  }
  j.faF = Math.atan2(j.haF[1] - j.elF[1], j.haF[0] - j.elF[0]);
  j.faB = Math.atan2(j.haB[1] - j.elB[1], j.haB[0] - j.elB[0]);
  j.tip[0] = j.haF[0] + Math.cos(j.propA) * j.propL; j.tip[1] = j.haF[1] + Math.sin(j.propA) * j.propL;
}

// ───────────────────────────── cloth ─────────────────────────────

export interface ChainSpec {
  /** Segment lengths. */
  seg: number[];
  /** Rest direction of each segment, degrees from straight down, positive = backward. */
  rest: number[];
  /** Pull toward rest per tick, 0..1. */
  stiff: number;
  gravity?: number;
  /** Velocity kept per tick. */
  keep?: number;
}

/** A hanging chain in WORLD space. Position-based, so it stays stable at any dt. */
export class Chain {
  readonly n: number;
  x: Float64Array; y: Float64Array;
  private vx: Float64Array; private vy: Float64Array;
  private fresh = true;
  constructor(public spec: ChainSpec) {
    this.n = spec.seg.length + 1;
    this.x = new Float64Array(this.n); this.y = new Float64Array(this.n);
    this.vx = new Float64Array(this.n); this.vy = new Float64Array(this.n);
  }
  reset(): void { this.fresh = true; }
  /** base = world angle offset added to the rest directions (body rotation), facing mirrors them. */
  step(rx: number, ry: number, facing: number, base: number, dt: number, floor: number, wind = 0): void {
    const { x, y, vx, vy, n } = this;
    const sp = this.spec;
    const jx = rx - x[0], jy = ry - y[0];
    if (this.fresh) {
      x[0] = rx; y[0] = ry;
      for (let i = 1; i < n; i++) {
        const a = (sp.rest[i - 1] * D) + base;
        x[i] = x[i - 1] - Math.sin(a) * facing * sp.seg[i - 1]; y[i] = y[i - 1] + Math.cos(a) * sp.seg[i - 1];
        vx[i] = vy[i] = 0;
      }
      this.fresh = false;
      return;
    }
    const far = 55 * Math.max(1, Math.min(dt, 4));
    if (jx * jx + jy * jy > far * far) { // teleport or a very long frame: carry the cloth along, keep its shape
      for (let i = 0; i < n; i++) { x[i] += jx; y[i] += jy; vx[i] *= 0.3; vy[i] *= 0.3; }
    }
    if (dt <= 0) { const dx = rx - x[0], dy = ry - y[0]; if (dx || dy) for (let i = 0; i < n; i++) { x[i] += dx; y[i] += dy; } return; }
    // Whole-tick steps at most, whatever the frame rate.
    dt = Math.min(dt, 4);
    const steps = Math.ceil(dt - 0.001) || 1, h = dt / steps;
    const g = (sp.gravity ?? 0.55) * h, keep = Math.pow(sp.keep ?? 0.88, h);
    const k = 1 - Math.pow(1 - sp.stiff, h);
    const sx = x[0], sy = y[0];
    for (let q = 1; q <= steps; q++) {
      x[0] = sx + (rx - sx) * (q / steps); y[0] = sy + (ry - sy) * (q / steps);
      for (let i = 1; i < n; i++) {
        const ox = x[i], oy = y[i];
        vx[i] = (vx[i] + wind * h) * keep; vy[i] = vy[i] * keep + g;
        let nx = ox + vx[i] * h, ny = oy + vy[i] * h;
        const L = sp.seg[i - 1];
        const a = sp.rest[i - 1] * D + base;
        const tx = x[i - 1] - Math.sin(a) * facing * L, ty = y[i - 1] + Math.cos(a) * L;
        nx += (tx - nx) * k; ny += (ty - ny) * k;
        let dx = nx - x[i - 1], dy = ny - y[i - 1];
        const d = Math.hypot(dx, dy) || 1;
        nx = x[i - 1] + (dx / d) * L; ny = y[i - 1] + (dy / d) * L;
        if (ny > floor) {
          ny = floor;
          const hh = ny - y[i - 1]; dx = nx - x[i - 1];
          const w = Math.sqrt(Math.max(0, L * L - hh * hh));
          nx = x[i - 1] + (dx >= 0 ? w : -w);
        }
        const m = 14;
        vx[i] = Math.max(-m, Math.min(m, (nx - ox) / h)); vy[i] = Math.max(-m, Math.min(m, (ny - oy) / h));
        x[i] = nx; y[i] = ny;
      }
    }
  }
}
