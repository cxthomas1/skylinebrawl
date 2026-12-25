/** FRESNEL, Isolde Marrack: keeper of Skerry Nine. Ramrod straight, storm coat, silver braid, lamp on a boathook. */
import { INK } from '../cel';
import { K, type Pose } from '../rig';
import { idOf, circle, curve, ellipse, line, once, rect, type Painter, type Pt } from './paint';
import { at, eye, gripHand, hand, mid, mouth, spine, type DrawState, type FighterArt, type Mats } from './parts';

const S = once(() => ({
  boot: curve([[-5.6, -4.5], [0, -6.5], [5, -4.5], [7.6, -0.6], [13, 1.4], [16.5, 5], [16.2, 8.2, 1], [-7, 8.2, 1], [-7.4, 2]]),
  sole: rect(-8, 5.6, 25, 2.8),
  hair: curve([[4, -18], [-8, -18], [-13, -12], [-12.5, -4], [-8, 2], [-2, 3], [1, -5]]),
  face: curve([[-4, -17, 1], [10, -17, 1], [11, -12.5], [11, -10.4, 1], [17.4, -5], [16.2, -3.2], [12, -3, 1], [12.8, -0.8], [11.4, 0.4, 1], [12, 3], [8.6, 6.4], [2, 5], [-3.4, 0], [-5, -8]]),
  ear: curve([[-3.6, -9.5], [-0.4, -9.8], [0.2, -6], [-2.2, -3.6], [-4, -6]]),
  side: curve([[-5, -14, 1], [1.4, -14, 1], [0.8, -9], [-0.8, -5.5], [-3, -8]]),
  crown: curve([[-12.6, -16.5, 1], [-17, -21], [-13.5, -26.5], [-2, -29.5], [10, -31.5], [16.4, -28.5], [15.6, -23], [12.6, -18.4, 1]]),
  band: curve([[-12.8, -18, 1], [12.4, -20, 1], [13, -15.4, 1], [-12.6, -12.8, 1]]),
  peak: curve([[4.5, -16.4, 1], [13, -17.4], [20, -14.5], [23, -10.2], [20.5, -9.6], [13, -12.4], [4.8, -12.8, 1]]),
  gleam: curve([[9, -15.4, 1], [15, -15.4], [19, -12.4, 1], [14.5, -13.8]]),
  badge: circle(9.2, -24, 4.7), lens: circle(9.2, -24, 2.7),
  collarB: curve([[-9, 4, 1], [-13, -6], [-11.5, -13, 1], [-3, -7], [6, -6], [12, -10.5, 1], [13, -3], [9, 5, 1]]),
  collarN: curve([[-10, 5, 1], [-14.5, -5], [-13, -12.5, 1], [-5.5, -5.5], [2.5, 1], [3, 6, 1]]),
  epau: curve([[-6, -5.4], [3, -6.4], [8, -2], [6.5, 1.2], [-1, 0.6], [-6.5, 0]]),
  lampBase: rect(-11, -7, 4.5, 14, 1.2), lampCap: curve([[7, -7.5, 1], [11, -5], [14, -1.6, 1], [17, 0], [14, 1.6, 1], [11, 5], [7, 7.5, 1]]),
  lensBody: curve([[-7, -6.5, 1], [-3.5, -11, 1], [3.8, -11, 1], [7.6, -6.8, 1], [7.6, 6.8, 1], [3.8, 11, 1], [-3.5, 11, 1], [-7, 6.5, 1]]),
  facets: (() => { const q = new Path2D(); for (const y of [-5.4, 5.4]) { q.moveTo(-6.6, y * 0.86); q.lineTo(-3, y); q.lineTo(3, y); q.lineTo(7, y * 0.86); } q.moveTo(-3, -10); q.lineTo(-3, 10); q.moveTo(3.2, -10); q.lineTo(3.2, 10); return q; })(),
  core: curve([[-3, -5.4, 1], [3.2, -5.4, 1], [3.2, 5.4, 1], [-3, 5.4, 1]]),
  hook: curve([[-15, 1], [-11, 13], [1, 19], [11, 16.5], [14, 10.5]], false),
  tipHook: curve([[10, 13, 1], [18, 12, 1], [14, 4, 1]]),
}));

/** Taunt: the shutter opens at ticks 20 and 32. */
const lit = (t: number) => (t >= 20 && t < 27) || (t >= 32 && t < 41);
function blink(p: Painter, x: number, y: number, t: number, m: Mats): void {
  if (!lit(t)) return;
  const u = t >= 32 ? (t - 32) / 9 : (t - 20) / 7, r = (t >= 32 ? 46 : 38) * (1 - u * 0.55), star = (R: number) => { const q: Pt[] = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, k = i % 2 ? 0.3 : i % 4 ? 0.62 : 1; q.push([x + Math.cos(a) * R * k, y + Math.sin(a) * R * k, 1]); } return curve(q); };
  p.stroke(star(r), 6); p.fill(star(r), m.glow.base); p.fill(star(r * 0.62), '#ffffff');
}

function lampPole(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), { j } = d;
  const L = j.propL, tail = 108 - L;
  p.push(j.haF[0], j.haF[1], j.propA);
  p.tube([-tail, 0, 2.9, L - 12, 0, 3.1], m.wood, 2);
  p.tube([-tail - 1, 0, 3.6, -tail + 7, 0, 3.6], m.metal, 2);
  p.tube([L - 26, 0, 4, L - 12, 0, 4.8], m.metal, 2.4);
  p.push(L, 0, 0, 1.18); p.rigid(`Fl${d.taunt >= 0 && !lit(d.taunt) ? 'd' : ''}${idOf(m)}`, 34, () => {
  p.stroke(s.hook, 6.4, INK, null, true); p.stroke(s.hook, 3.2, m.metal2.base);
  p.shape(s.tipHook, m.metal2, 1.5, 1.5);
  p.shape(s.lampBase, m.metal, 2);
  p.shape(s.lensBody, d.taunt >= 0 && !lit(d.taunt) ? m.metal2 : m.glow, 5);
  p.fill(s.core, d.taunt >= 0 && !lit(d.taunt) ? m.metal.shade : '#ffffff');
  p.stroke(s.facets, 1.1, m.metal.shade);
  p.shape(s.lampCap, m.metal, 2.4);
  }); p.pop(); p.pop();
}

function leg(p: Painter, hp: [number, number], kn: [number, number], an: [number, number], ft: number, m: Mats): void {
  p.tube([hp[0], hp[1], 8.6, kn[0], kn[1], 6.6, an[0], an[1], 5], m.legs, 4);
  const a = mid(kn, an, 0.22), b = mid(kn, an, 0.92), g = Math.atan2(an[1] - kn[1], an[0] - kn[0]);
  p.tube([a[0], a[1], 7, b[0], b[1], 5.6], m.boots, 4);
  p.push(an[0], an[1], ft, 1.1, 1); p.rigid(`Fb${idOf(m)}`, 24, () => { p.shape(S().boot, m.boots, 3.6); p.fill(S().sole, m.dark.shade, S().boot); p.stroke(line(-7, 5.4, 16, 5.4), 1.2); }); p.pop();
  p.push(a[0], a[1], g - Math.PI / 2); p.shape(rect(-8, -2.6, 16, 6, 2.4), m.inner, 2.4); p.pop();
}

function arm(p: Painter, sh: [number, number], el: [number, number], ha: [number, number], fa: number, m: Mats, near: boolean): void {
  p.tube([sh[0], sh[1], 7.4, el[0], el[1], 6.2, ha[0] - Math.cos(fa) * 5, ha[1] - Math.sin(fa) * 5, 5.6], m.coat, 4);
  p.push(ha[0], ha[1], fa);
  p.rigid(`Fc${idOf(m)}`, 18, () => {
    p.shape(curve([[-14, -6.8, 1], [-4.4, -7.8, 1], [-4.4, 7.8, 1], [-14, 6.8, 1]]), m.coat, 4);
    p.fill(rect(-10.6, -8, 3, 16), m.trim.base, curve([[-14, -6.8, 1], [-4.4, -7.8, 1], [-4.4, 7.8, 1], [-14, 6.8, 1]]));
  });
  p.pop();
  if (near) { p.push(sh[0], sh[1], Math.atan2(el[1] - sh[1], el[0] - sh[0]) * 0.25 - 0.3); p.shape(S().epau, m.trim, 2.2); p.pop(); }
}

function head(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), fine = p.detail > 1;
  p.shape(s.hair, m.hair, 4);
  p.stroke(curve([[-11, -10], [-9, -4], [-5, 0]], false), 1.2); 
  p.shape(s.face, m.skin, 3.6);
  p.fill(curve([[-5, -14, 1], [12, -15, 1], [12, -11.6], [4, -11], [-5, -9.5, 1]]), m.skin.shade, s.face); // cap shadow
  if (fine) {
    p.stroke(curve([[8, -4.6], [6.8, -2], [8, 1]], false), 1, m.skin.shade); // smile line
    p.stroke(line(1.6, -9.2, -0.4, -10.2, 1.6, -8, -0.4, -7.6), 0.9, m.skin.shade);
    p.stroke(curve([[4.6, -5], [7, -4.4], [9, -5]], false), 0.9, m.skin.shade);
    p.stroke(line(13.8, -3, 15.4, -3.3), 1.2);
  } else p.stroke(curve([[7.2, -4], [6.4, -1.6], [7.4, 0.8]], false), 1.1, m.skin.shade);
  p.shape(s.ear, m.skin, 1.5, 1.3, false);
  p.shape(s.side, m.hair, 2, 1.3, false);
  eye(p, 4.8, -8.2, d.face, d.blink, { w: 5, h: 4.2, iris: '#3b6ea8', brow: m.hair.base, browW: 2.2, browY: -4.2 });
  eye(p, 10.2, -8.4, d.face, d.blink, { w: 3.6, h: 4, iris: '#3b6ea8', brow: m.hair.base, browW: 2, browY: -4.2 }, true);
  mouth(p, 9.2, 1.3, 2.8, d.face);
  p.shape(s.crown, m.coat, 5);
  p.shape(s.band, m.trim, 2.4);
  p.shape(s.peak, m.dark, 2);
  p.fill(s.gleam, m.coat.lit!, s.peak);
  p.shape(s.badge, m.metal, 2); p.fill(s.lens, m.glow.base); if (fine) p.stroke(s.lens, 0.9);
}

function braid(p: Painter, d: DrawState, m: Mats): void {
  const c = d.chains[2], n = c.length / 2;
  for (let i = n - 2; i >= 0; i--) {
    const x = (c[i * 2] + c[i * 2 + 2]) / 2, y = (c[i * 2 + 1] + c[i * 2 + 3]) / 2;
    const g = Math.atan2(c[i * 2 + 3] - c[i * 2 + 1], c[i * 2 + 2] - c[i * 2]);
    if (i === n - 2) { // tail tuft and gold tie
      p.push(x, y, g);
      p.rigid(`Ft${idOf(m)}`, 14, () => { p.shape(curve([[-3, -3.2, 1], [3, -4.6], [11, 0, 1], [3, 4.6], [-3, 3.2, 1]]), m.hair, 2.4);
      p.shape(rect(-5, -3.8, 4.6, 7.6, 1.4), m.trim, 1.8); });
      p.pop();
    } else {
      const w = 7.6 - i * 0.4, k = i % 2 ? 1 : -1;
      p.push(x, y, g + k * 0.42);
      p.rigid(`Fr${i}${idOf(m)}`, 11, () => p.shape(ellipse(0, 0, 7.4, w * 0.86), m.hair, 3));
      p.pop();
    }
  }
}

function draw(p: Painter, d: DrawState, m: Mats): void {
  const { j } = d, s = S();
  const two = d.pose[K.two] > 0.5 && !d.bare;
  const c0 = d.chains[0], c1 = d.chains[1];
  // far coat tail: we see its lamp-gold lining
  p.ribbon(spine(c0, [8, 11, 13.5, 14], 1), m.lining, 6, 1.9, 5);
  braid(p, d, m);
  arm(p, j.shB, j.elB, j.haB, j.faB, m, false);
  if (!two) hand(p, j.haB[0], j.haB[1], j.faB, 7.6, m.gloves, d.open.B, 1);
  leg(p, j.hpB, j.knB, j.anB, j.ftB, m);
  // near tail: navy outside, a slice of lining on the leading edge
  p.ribbon(spine(c1, [9, 12, 15, 16], 4, 1), m.lining, 3, 1.9, 6);
  p.ribbon(spine(c1, [9, 11, 13, 13.5], -2, -1), m.coat, 7, 1.7, 6);
  leg(p, j.hpF, j.knF, j.anF, j.ftF, m);

  // torso: jumper, then the two coat fronts
  const H = (x: number, y: number, k: 0 | 1 = 0) => at(j.hip, j.leanA, x, y, k), C = (x: number, y: number, k: 0 | 1 = 0) => at(j.ch, j.chestA, x, y, k);
  const body = curve([C(-7, -3), C(-15, 1), C(-14, 11), H(-9.5, -12), H(-11, 3, 1), H(10, 3, 1), H(9, -12), C(14, 12), C(13, 2), C(6, -3)]);
  p.shape(body, m.inner, 5);
  p.push(j.ch[0], j.ch[1], j.chestA);
  if (p.detail > 0) for (const y of [6, 12, 18]) p.stroke(line(3, y - 2, 5.6, y, 8.4, y - 2.4), 1.2, m.inner.shade);
  p.pop();
  p.shape(curve([C(-6, -4), C(-15, 0), C(-14.5, 11), H(-10, -12), H(-11.5, 4, 1), H(3.4, 4, 1), H(2, -12), C(2.6, 9), C(-1, -1, 1)]), m.coat, 6);
  p.shape(curve([C(7, -3, 1), C(13.4, 1), C(15, 12), H(10, -12), H(10.6, 4, 1), H(7.4, 4, 1), H(7, -12), C(9.6, 9)]), m.coat, 2.4);
  p.stroke(curve([C(-0.4, 0), C(3, 9), H(2.4, -12)], false), 1.8, m.trim.base);
  for (const [x, y] of [[-2.6, 9], [-2.4, 16]] as const) { const q = C(x, y); p.shape(circle(q[0], q[1], 1.9), m.trim, 1, 1.2, false); }
  p.push(j.hip[0], j.hip[1], j.leanA); p.rigid(`Fw${idOf(m)}`, 17, () => {
  p.shape(curve([[-10.6, -8.6, 1], [9.6, -9.4, 1], [10.2, -4, 1], [-11, -3, 1]]), m.dark, 2, 1.7);
  p.shape(rect(2.4, -10, 6.4, 7, 1.2), m.metal, 1.6, 1.5);
  });
  p.pop();

  // collar and neck
  p.push(j.ch[0], j.ch[1], j.chestA); p.shape(s.collarB, m.lining, 3); p.pop();
  p.tube([j.ch[0] + 1, j.ch[1] - 1, 6, j.head[0] - 0.5, j.head[1] + 1, 5.6], m.inner, 3);
  p.push(j.head[0], j.head[1], j.headA, 1.2); p.rigid(`Fh${idOf(m)}${d.face}${d.blink}`, 40, () => head(p, d, m)); p.pop();
  p.push(j.ch[0], j.ch[1], j.chestA); p.shape(s.collarN, m.coat, 3); p.stroke(curve([[-13, -12.5], [-5.5, -5.5], [2.5, 1]], false), 1.4, m.trim.base); p.pop();

  if (!d.bare) { blink(p, j.tip[0], j.tip[1], d.taunt, m); lampPole(p, d, m); }
  arm(p, j.shF, j.elF, j.haF, j.faF, m, true);
  if (d.bare) hand(p, j.haF[0], j.haF[1], j.faF, 8, m.gloves, d.open.F);
  else gripHand(p, j.haF[0], j.haF[1], j.propA, 7.6, m.gloves);
  if (two) gripHand(p, j.haB[0], j.haB[1], j.propA, 7.2, m.gloves);
}

export const fresnel: FighterArt = {
  pr: { hip: 57, ankle: 8, toe: 14, thigh: 26, shin: 25, torso: 33, neck: 5, neckX: 1.5, upper: 22, fore: 21, shoulder: 13, hipW: 8, prop: 62, propMin: 24, propMax: 80, second: 20 },
  style: {
    idle: { hy: 0.985, lean: -1.5, head: 0, tw: 0.05, hF: [1.02, -0.22], hB: [-0.62, -0.62], eB: 1, fF: [-0.17, 0], fB: [0.15, 0], aF: 0, pa: 86, grip: -0.14 },
    breath: 0.012, breathT: 150,
    idleFn: (p: Pose, t: number) => { p[K.head] += Math.sin(t / 130) * 5; },
    walk: { lean: 1, tw: 0.05, hF: [0.86, -0.36], hB: [-0.55, -0.55], pa: 84, grip: -0.1 },
    run: { lean: 20, bend: 4, head: -10, hF: [-0.35, -0.6], pa: 158, hB: [0.4, -0.45] },
    stride: 0.36, runStride: 0.62, bounce: 0.02,
    crouch: { pa: 70, hF: [0.55, -0.3], hB: [0.3, -0.7] },
    rise: { pa: 156, hF: [-0.2, -0.6] }, fall: { pa: 142, hF: [-0.5, -0.1] },
    shield: { hy: 0.8, hF: [0.62, -0.42], pa: 74, two: 1, grip: -0.1 },
    taunt: (p, t) => { // touches her cap and signals with the lamp
      const s = Math.min(1, t / 9), e = s * s * (3 - 2 * s), f = lit(t) ? 1 : 0;
      p[K.hFx] = 1.02 - 0.14 * e; p[K.hFy] = -0.22 + 0.34 * e; p[K.pa] = 86 - 26 * e; p[K.grip] = -0.14 + 0.1 * e; p[K.lean] = -1.5 - 3 * e - f; p[K.hy] = 0.985 + 0.012 * f;
      p[K.hBx] = -0.62 + 1.12 * e; p[K.hBy] = -0.62 + 1.32 * e; p[K.eB] = 1 - 1.9 * e; p[K.head] = -4 * e + (t > 44 ? 5 : 0); p[K.fFx] = -0.12; p[K.fBx] = 0.1;
    },
    win: (p, t) => { // lifts the lamp high, one hand on her hip, chin up
      const s = Math.min(1, t / 14), u = Math.sin(t / 34);
      p[K.lean] = -5 * s; p[K.hFx] = 1; p[K.hFy] = -0.2 + 0.12 * s + u * 0.03; p[K.pa] = 86 - 10 * s + u * 4; p[K.grip] = 0.05; p[K.head] = -10 * s + u * 2; // arm out in front, so it never crosses her face
      p[K.hBx] = 0.32; p[K.hBy] = -0.5; p[K.eB] = -0.9; p[K.fFx] = -0.24; p[K.fBx] = 0.22;
    },
    lose: (p, t) => {
      p[K.hy] = 0.6; p[K.fFx] = -0.5; p[K.aF] = 60; p[K.fBx] = 0.26; p[K.lean] = 20 + Math.sin(t / 40) * 2; p[K.bend] = 12; p[K.head] = 30;
      p[K.hFx] = 0.92; p[K.hFy] = 0.12; p[K.pa] = 88; p[K.grip] = -0.3; p[K.hBx] = 0.1; p[K.hBy] = -0.75;
    },
    respawn: { hF: [1.02, -0.22], pa: 90, grip: -0.14, hB: [-0.6, -0.6] },
    airJump: 'twirl', carry: 158, carryAir: 150,
  },
  chains: [
    { spec: { seg: [14, 14, 13], rest: [6, 12, 16], stiff: 0.1, gravity: 0.5, keep: 0.86 }, at: (j) => at(j.hip, j.leanA, 3, -5) as unknown as [number, number], ang: (j) => j.leanA },
    { spec: { seg: [14, 14, 13], rest: [16, 24, 28], stiff: 0.1, gravity: 0.5, keep: 0.86 }, at: (j) => at(j.hip, j.leanA, -4, -5) as unknown as [number, number], ang: (j) => j.leanA },
    { spec: { seg: [9, 9.5, 9.5, 9.5, 9.5], rest: [58, 36, 20, 14, 18], stiff: 0.09, gravity: 0.6, keep: 0.88 }, at: (j) => at(j.head, j.headA, -11, -5) as unknown as [number, number], ang: (j) => j.headA },
  ],
  draw, head,
  headBox: { x: 2.5, y: -13, r: 21 },
};
