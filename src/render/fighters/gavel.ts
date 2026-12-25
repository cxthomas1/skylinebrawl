/** GAVEL, Sterling Prowse: auctioneer. All shoulders and showmanship on two tiny polished shoes. */
import { INK } from '../cel';
import { K, type Pose } from '../rig';
import { idOf, circle, curve, ellipse, line, once, rect, type Painter } from './paint';
import { at, eye, gripHand, hand, mouth, spine, type DrawState, type FighterArt, type Mats } from './parts';

const S = once(() => ({
  shoe: curve([[-4.4, -3], [0, -4], [4, -3], [6.4, 0], [11.4, 2], [14, 5], [13.8, 7, 1], [-5.8, 7, 1], [-6, 1]]),
  spat: curve([[-5, -5, 1], [4.8, -5, 1], [8, 1.4, 1], [2.4, 4.4], [-5.8, 4, 1]]),
  gleam: curve([[8.6, 2.2], [11.6, 3.4], [12.4, 4.6], [9.4, 3.8]]),
  face: curve([[-6, -17, 1], [9, -17.4, 1], [11, -13], [10.8, -10.6, 1], [16.6, -7.4], [17.2, -4.6], [13.4, -3, 1], [13.4, 0.6], [14.6, 4.4], [12.6, 9.6], [6, 10], [-1.6, 5], [-6, -4]]),
  jaw: curve([[-6, -6, 1], [-2, 0], [3, 6], [13, 7.4, 1], [12, 10.4], [5.6, 10.6], [-3.4, 5]]),
  ear: curve([[-5.6, -11], [-1.6, -12], [-0.2, -7.6], [-2.6, -3.8], [-5.6, -6]]),
  hair: curve([[11.6, -13.6, 1], [15.8, -20.6, 1], [9.6, -24.6], [0, -24], [-8.4, -20], [-12.4, -13], [-12.8, -7], [-18, -2.4, 1], [-11, -2.4], [-8.4, -6, 1], [-6.6, -11.4], [-3.6, -12.6, 1], [-2.2, -8.4, 1], [-0.2, -13.6, 1], [5.4, -15.4]]),
  h1: curve([[11, -17.6], [3, -18.4], [-4.6, -15.4], [-9, -9]], false), h2: curve([[4, -21.2], [-4.4, -18.4], [-10, -11.4]], false),
  hlit: curve([[-3, -22.4], [3, -23.2], [10, -22], [3.6, -21.2]]),
  mouF: curve([[10, -3, 1], [6, -2.4], [1.6, -2], [-1.6, -4.2], [-2.2, -8, 1], [-4.8, -4.6], [-3, 0], [2.4, 1.6], [7, 0.8], [10.4, -0.6, 1]]),
  mouB: curve([[10, -3, 1], [13.6, -2.4], [17, -3], [19.4, -7.4, 1], [21.4, -3.6], [18.6, 0.6], [14, 1], [10.4, -0.6, 1]]),
  cravat: curve([[-5, -6, 1], [9, -7, 1], [11, -1], [8, 5], [10, 11], [4.4, 15.6, 1], [-1, 11.6], [0.6, 4.6], [-4.6, 0]]),
  lapelN: curve([[-7, -6, 1], [-14.6, 1], [-12, 8, 1], [-15, 11, 1], [1, 25, 1], [-0.4, 10], [-3, 0]]),
  lapelF: curve([[9, -6, 1], [15.4, 0], [14.6, 7, 1], [17, 9.4, 1], [8.4, 24, 1], [9, 10], [9.4, 0]]),
  headB: rect(-10.5, -20, 21, 40, 3.4), cap1: rect(-12, -22, 24, 9, 3), cap2: rect(-12, 13, 24, 9, 3), litB: rect(-7, -10, 2.4, 20, 1),
  collarRing: rect(-15.4, -4.6, 5, 9.2, 1.6), knob: circle(0, 0, 4.6),
  tag: curve([[0, -1, 1], [4.6, 3.6, 1], [4.6, 13.4, 1], [-4.6, 13.4, 1], [-4.6, 3.6, 1]]),
  tagL: (() => { const q = line(-2.4, 7, 2.4, 7); q.moveTo(-2.4, 10); q.lineTo(1.4, 10); return q; })(),
  paddle: ellipse(0, -19, 11.4, 13), paddleIn: ellipse(0, -19, 8, 9.6),
  seven: curve([[-4, -24, 1], [4, -24, 1], [-0.6, -14, 1]], false),
  cuff: rect(-13.4, -8, 7, 16, 2), shirt: rect(-8, -6.6, 4.4, 13.2, 1.6),
}));

function hammer(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), { j } = d, L = j.propL, tail = Math.max(4, 66 - L);
  p.push(j.haF[0], j.haF[1], j.propA);
  p.push(-tail - 2, 0); p.shape(s.knob, m.metal, 2); p.pop();
  p.tube([-tail, 0, 3.2, L - 8, 0, 3.8], m.wood, 2.4);
  p.push(L, 0, 0, 1.12); p.rigid(`Gm${idOf(m)}`, 32, () => {
  p.shape(s.collarRing, m.metal, 2);
  p.shape(s.headB, m.wood, 6);
  p.fill(s.litB, m.wood.lit!);
  p.shape(s.cap1, m.metal, 3.6); p.shape(s.cap2, m.metal, 3.6);
  }); p.pop(); p.pop();
}

/** Digits as single strokes on a 6 by 10 grid. */
const DIGIT: number[][][] = [
  [[0, 0, 6, 0, 6, 10, 0, 10, 0, 0]], [[0.8, 2.4, 3.2, 0, 3.2, 10], [0.4, 10, 6, 10]], [[0, 1, 1, 0, 6, 0, 6, 4.6, 0, 10, 6, 10]], [[0, 0, 6, 0, 3, 4, 6, 6, 6, 10, 0, 10]], [[4.6, 10, 4.6, 0, 0, 6.6, 6.6, 6.6]],
  [[6, 0, 0, 0, 0, 4.6, 6, 4.6, 6, 10, 0, 10]], [[5, 0, 0, 4, 0, 10, 6, 10, 6, 5, 0, 5]], [[0, 0, 6, 0, 2, 10]], [[0, 0, 6, 0, 6, 10, 0, 10, 0, 0], [0, 4.8, 6, 4.8]], [[6, 5, 0, 5, 0, 0, 6, 0, 6, 6, 1.4, 10]],
];
/** `bid` writes that number instead of his usual seven. */
function paddle(p: Painter, x: number, y: number, a: number, m: Mats, bid = 0, flip = false): void {
  const s = S();
  if (bid) {
    p.push(x, y, a, 1.55); p.tube([0, 8, 2, 0, -8, 2], m.wood, 1.6, 1.6);
    p.shape(s.paddle, m.lining, 2.6, 1.8); p.fill(s.paddleIn, '#fff6e2'); p.stroke(s.paddleIn, 1.2);
    const ds = String(Math.min(99, bid)), k = ds.length > 1 ? 0.92 : 1.3;
    p.push(0, -19, -a, flip ? -k : k, k); // upright whatever the wrist does
    [...ds].forEach((c, i) => { for (const l of DIGIT[+c]) p.stroke(line(...l.map((v, q) => (q % 2 ? v - 5 : v - 3 + (i - (ds.length - 1) / 2) * 8.6))), 2.7); });
    p.pop(); p.pop(); return;
  }
  p.push(x, y, a); p.rigid(`Gp${idOf(m)}`, 44, () => {
  p.tube([0, 10, 2.2, 0, -8, 2.2], m.wood, 1.6, 1.6);
  p.shape(s.paddle, m.lining, 2.6, 1.8); p.fill(s.paddleIn, '#fff6e2'); p.stroke(s.paddleIn, 1.2);
  p.stroke(s.seven, 2.6);
  }); p.pop();
}

function leg(p: Painter, hp: [number, number], kn: [number, number], an: [number, number], ft: number, m: Mats): void {
  const s = S();
  p.tube([hp[0], hp[1], 9.6, kn[0], kn[1], 6.4, an[0], an[1] - 1, 4.2], m.legs, 4);
  p.stroke(line(hp[0] - 1, hp[1] + 6, kn[0], kn[1], an[0], an[1] - 4), 1.1, m.legs.shade);
  p.push(an[0], an[1], ft); p.rigid(`Gs${idOf(m)}`, 22, () => { p.shape(s.shoe, m.boots, 2); p.fill(s.gleam, '#ffffff'); p.shape(s.spat, m.gloves, 2.2, 1.6); }); p.pop();
}

function arm(p: Painter, sh: [number, number], el: [number, number], ha: [number, number], fa: number, m: Mats): void {
  const s = S();
  p.tube([sh[0], sh[1], 12, el[0], el[1], 9, ha[0] - Math.cos(fa) * 7, ha[1] - Math.sin(fa) * 7, 6.8], m.coat, 5);
  p.push(ha[0], ha[1], fa); p.rigid(`Gc${idOf(m)}`, 24, () => { p.shape(s.cuff, m.lining, 2.6); p.shape(s.shirt, m.gloves, 2, 1.5); }); p.pop();
}

function head(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), fine = p.detail > 1, f = d.face;
  p.shape(s.face, m.skin, 4);
  p.fill(s.jaw, m.skin.shade, s.face);
  if (fine) { p.stroke(curve([[1.4, -4.4], [4, -3.2], [6.6, -3.6]], false), 1, m.skin.shade); p.stroke(line(-1, -9.6, -3, -10.4), 0.9, m.skin.shade); p.stroke(curve([[5.8, 6.4], [8, 7], [10, 6.2]], false), 0.9); }
  p.shape(s.ear, m.skin, 1.6, 1.4, false);
  eye(p, 4.4, -9.2, f, d.blink, { w: 5, h: 4.2, iris: '#4a3550', brow: m.hair.base, browW: 2.6, browY: -4.4 });
  eye(p, 11, -9.6, f, d.blink, { w: 3.8, h: 4, iris: '#4a3550', brow: m.hair.base, browW: 2.4, browY: -4.4 }, true);
  if (f !== 'hurt' && f !== 'dizzy') { // half-moon spectacles, low on the nose
    const g = curve([[1, -7, 1], [8, -7.4, 1], [7, -4.2], [4.4, -3.2], [1.8, -4.2]]), h = curve([[10, -7.4, 1], [14.6, -7.8, 1], [14, -5], [12.2, -4], [10.6, -5]]);
    p.fill(g, '#ffffff'); p.fill(h, '#ffffff'); p.stroke(g, 1.5, m.metal.shade); p.stroke(h, 1.5, m.metal.shade); p.stroke(line(8, -7.4, 10, -7.4), 1.4, m.metal.shade); p.stroke(line(1, -7, -3.4, -8.4), 1.3, m.metal.shade);
  }
  if (f !== 'neutral' && f !== 'smug' && f !== 'calm') mouth(p, 10, 4.6, 3, f); else if (f === 'smug') { const g = curve([[5.6, 3.4, 1], [10, 4], [14, 2.6, 1], [12, 6.4], [8, 6.6]]); p.fill(g, '#ffffff'); p.stroke(g, 1.3); } else p.stroke(curve([[6.6, 4.4], [10, 5.4], [13, 3.8]], false), 1.6);
  p.shape(s.mouB, m.dark, 0, 1.4); p.shape(s.mouF, m.dark, 0, 1.4); p.stroke(curve([[8, -1.8], [3, -0.8], [-1.6, -2.6]], false), 1, m.legs.base);
  p.shape(s.hair, m.hair, 4.6);
  p.stroke(s.h1, 1.5, m.hair.shade, s.hair); p.stroke(s.h2, 1.5, m.hair.shade, s.hair); p.fill(s.hlit, '#ffffff', s.hair);
}

function draw(p: Painter, d: DrawState, m: Mats): void {
  const { j } = d, s = S();
  const two = d.pose[K.two] > 0.5 && !d.bare, bid = d.limb === 'handB' && (d.clip === 'swing' || d.clip === 'highkick' || d.clip === 'castfwd') || d.state === 'idle' || d.state === 'taunt' || d.state === 'win' || d.state === 'respawn';
  const c0 = d.chains[0], c1 = d.chains[1], tag = d.chains[2];
  p.ribbon(spine(c1, [6, 7.6, 7, 4.6]), m.lining, 3, 1.7, 7);
  if (!bid) { const q = at(j.hip, j.leanA, -13, -2); paddle(p, q[0], q[1], j.leanA - 0.62, m); }
  arm(p, j.shB, j.elB, j.haB, j.faB, m);
  if (d.taunt >= 0) { const a = j.faB + 1.57; paddle(p, j.haB[0], j.haB[1], a, m, d.taunts || 1, d.mirrored); gripHand(p, j.haB[0], j.haB[1], a - Math.PI / 2, 9, m.gloves); }
  else if (bid) { const a = d.clip ? j.faB + 1.2 : j.faB * 0.35 + 0.75; paddle(p, j.haB[0], j.haB[1], a, m); gripHand(p, j.haB[0], j.haB[1], a - Math.PI / 2, 9, m.gloves); }
  else if (!two) hand(p, j.haB[0], j.haB[1], j.faB, 9.2, m.gloves, d.open.B || d.clip === '' && d.pose[K.hBy] > -0.4);
  leg(p, j.hpB, j.knB, j.anB, j.ftB, m);
  p.ribbon(spine(c0, [8, 11, 10.5, 7.6], 2), m.lining, 2, 1.7, 8);
  p.ribbon(spine(c0, [8, 10, 9, 6], -1), m.coat, 5, 1.7, 8);
  leg(p, j.hpF, j.knF, j.anF, j.ftF, m);

  const H = (x: number, y: number, k: 0 | 1 = 0) => at(j.hip, j.leanA, x, y, k), C = (x: number, y: number, k: 0 | 1 = 0) => at(j.ch, j.chestA, x, y, k);
  p.shape(curve([C(-9, -3), C(-20, 2), C(-22, 14), H(-13, -12), H(-11, 3), H(-2, 6.4, 1), H(4, 2.4), H(8.6, 6, 1), H(12, 1), H(14.6, -12), C(23, 14), C(20, 2), C(8, -3)]), m.inner, 7);
  p.push(j.ch[0], j.ch[1], j.chestA);
  for (const y of [21, 28, 35]) p.shape(circle(5.4, y, 1.9), m.trim, 0, 1.2, false);
  p.pop();
  { const q = curve([H(3.6, -10), H(8, -5.6), H(13, -9.4)], false); p.stroke(q, 3.2); p.stroke(q, 1.6, m.trim.base); }
  // coat: big shoulders, cut away at the waist
  p.shape(curve([C(-7, -6), C(-24, -5), C(-29, 6), C(-25, 18), H(-14.6, -11), H(-12.4, 4, 1), H(-4, 1), H(-3, -12), C(-1, 22), C(-2.6, 4), C(-4, -5, 1)]), m.coat, 7);
  p.shape(curve([C(8, -6, 1), C(24, -5), C(29, 6), C(25, 18), H(15.6, -12), H(13.4, -2, 1), H(11.6, -11), C(10.4, 22), C(9.8, 4)]), m.coat, 3.4);
  p.push(j.ch[0], j.ch[1], j.chestA); p.rigid(`Gl${idOf(m)}`, 36, () => {
  p.shape(s.lapelF, m.coat, 2, 1.7, false); p.shape(s.lapelN, m.coat, 3, 1.7, false);
  p.shape(s.cravat, m.gloves, 3, 1.8, false);
  p.stroke(curve([[-0.6, 2], [3, 4.6], [7.6, 3]], false), 1.3, m.gloves.shade); p.shape(circle(3.4, 0.6, 2.6), m.trim, 1.4, 1.3, false);
  }); p.pop();
  p.tube([j.ch[0] + 1, j.ch[1] - 1, 7.6, j.head[0], j.head[1] + 1, 7], m.gloves, 3.4);
  // price tag swinging from the lapel
  p.push(tag[0], tag[1], Math.atan2(tag[3] - tag[1], tag[2] - tag[0]) - Math.PI / 2);
  p.rigid(`Gt${idOf(m)}`, 26, () => { p.stroke(line(0, 0, 0, 4), 1.4); p.push(0, 3); p.shape(s.tag, m.gloves, 2, 1.6, false); p.fill(circle(0, 3, 1.2), INK); p.stroke(s.tagL, 1.3, m.lining.base); p.pop(); }); p.pop();
  p.push(j.head[0], j.head[1], j.headA, 1.2); p.rigid(`Gh${idOf(m)}${d.face}${d.blink}`, 36, () => head(p, d, m)); p.pop();
  if (!d.bare) hammer(p, d, m);
  arm(p, j.shF, j.elF, j.haF, j.faF, m);
  if (d.bare) hand(p, j.haF[0], j.haF[1], j.faF, 9.4, m.gloves, d.open.F);
  else gripHand(p, j.haF[0], j.haF[1], j.propA, 9, m.gloves);
  if (two) gripHand(p, j.haB[0], j.haB[1], j.propA, 8.6, m.gloves);
}

export const gavel: FighterArt = {
  pr: { hip: 50, ankle: 7, toe: 12, thigh: 23, shin: 22, torso: 39, neck: 5, neckX: 3, upper: 23, fore: 22, shoulder: 24, hipW: 9, prop: 50, propMin: 26, propMax: 64, second: 16 },
  style: {
    idle: { hy: 0.98, lean: -5, bend: -2, tw: -0.05, hF: [1.04, -0.36], hB: [0.5, 0.05], eB: 1, fF: [-0.2, 0], fB: [0.18, 0], aB: -4, pa: -86, grip: 0, head: -3 },
    breath: 0.014, breathT: 120,
    idleFn: (p: Pose, t: number) => { // works the room with the free hand
      const u = t % 260; const k = u < 40 ? Math.sin((u / 40) * Math.PI) : 0;
      p[K.hBx] += Math.sin(t / 26) * 0.05 + 0.16 * k; p[K.hBy] += Math.cos(t / 26) * 0.05 + 0.2 * k; p[K.head] += Math.sin(t / 52) * 3 - k * 6; p[K.lean] -= k * 3;
    },
    walk: { lean: -4, tw: 0, hF: [-0.4, 0.05], hB: [0.35, -0.45], pa: 140 },
    run: { lean: 16, head: -8, hF: [-0.42, -0.05], hB: [0.4, -0.35], pa: 156, hy: 0.93 },
    stride: 0.34, runStride: 0.62, bounce: 0.035,
    crouch: { hF: [0.1, -0.3], pa: 130, hB: [0.5, -0.5] },
    rise: { hF: [-0.3, 0.1] }, fall: { hF: [-0.45, 0.35], hB: [0.7, 0.5] },
    shield: { hy: 0.82, lean: -2, hF: [1, -0.42], hB: [0.4, 0.2], pa: 74, two: 1 },
    hold: { hF: [-0.45, 0.1], pa: 130 },
    taunt: (p, t) => { // raises the bid, holds it up for the room, and nods
      const s = Math.min(1, t / 14), u = s - 1, e = 1 + 2.6 * u * u * u + 1.6 * u * u, nod = t > 26 && t < 44 ? Math.sin(((t - 26) / 9) * Math.PI) : 0;
      p[K.hBx] = 0.5 + 0.12 * e; p[K.hBy] = 0.05 + 0.86 * e; p[K.eB] = 1; p[K.lean] = -5 - 5 * e; p[K.head] = -3 - 4 * e + 7 * nod; p[K.hy] = 0.98 + 0.015 * e; p[K.fBx] = 0.24;
      p[K.hFx] = 1.04 - 0.1 * e; p[K.hFy] = -0.36 - 0.06 * e;
    },
    win: (p, t) => { // SOLD: raps the gavel down, then opens his arms to the crowd
      const u = t % 100, r = u < 14 ? u / 14 : u < 18 ? 1 - (u - 14) / 4 : 0, o = u > 26 ? Math.min(1, (u - 26) / 10) * Math.min(1, (100 - u) / 10) : 0;
      p[K.hFx] = 1.02 - 0.4 * r; p[K.hFy] = -0.36 + 0.95 * r; p[K.pa] = -86 + 170 * r; p[K.lean] = -4 - 6 * o - 4 * r; p[K.head] = -4 - 10 * o;
      p[K.hBx] = 0.55 + 0.2 * o; p[K.hBy] = -0.1 + 0.75 * o; p[K.eB] = 1;
    },
    lose: (p, t) => { // counts the losses on his fingers, shoulders gone
      p[K.lean] = 14; p[K.bend] = 14; p[K.head] = 24 + Math.sin(t / 28) * 3; p[K.hy] = 0.9; p[K.hFx] = 0.85; p[K.hFy] = -0.5; p[K.pa] = -84; p[K.hBx] = 0.26; p[K.hBy] = 0.12; p[K.eB] = 1; p[K.fFx] = -0.14; p[K.fBx] = 0.14;
    },
    respawn: { tw: -0.05, hF: [1.04, -0.36], hB: [0.5, 0], pa: -86 },
    airJump: 'twirl', carry: 150, carryAir: 120,
  },
  chains: [
    { spec: { seg: [14, 14, 13], rest: [26, 22, 14], stiff: 0.12, gravity: 0.55, keep: 0.86 }, at: (j) => at(j.hip, j.leanA, -7, -4) as unknown as [number, number], ang: (j) => j.leanA },
    { spec: { seg: [13, 13, 12], rest: [14, 14, 10], stiff: 0.12, gravity: 0.55, keep: 0.86 }, at: (j) => at(j.hip, j.leanA, 0, -4) as unknown as [number, number], ang: (j) => j.leanA },
    { spec: { seg: [14], rest: [0], stiff: 0.05, gravity: 0.9, keep: 0.9 }, at: (j) => at(j.ch, j.chestA, -9, 10) as unknown as [number, number], ang: () => 0 },
  ],
  draw, head,
  headBox: { x: 1.5, y: -9, r: 20.5 },
};
