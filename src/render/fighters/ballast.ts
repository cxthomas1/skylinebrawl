/** BALLAST, Bram Okonjo: salvage diver. A barrel with a grin, one open porthole, and an anchor on a short chain. */
import { INK } from '../cel';
import { clip } from '../poses';
import { K, type Pose } from '../rig';
import { idOf, circle, curve, ellipse, line, once, rect, type Painter } from './paint';
import { at, chainLinks, eye, hand, gripHand, mouth, type DrawState, type FighterArt, type Mats } from './parts';

const S = once(() => ({
  boot: curve([[-10, -8], [0, -10], [9, -8.5], [12, -4], [19, -1.5], [23, 4], [23, 10.2, 1], [-12.6, 10.2, 1], [-13, 0]]),
  cap: curve([[11, -5, 1], [18.5, -2], [24, 4], [24, 10.2, 1], [11.5, 10.2, 1]]),
  sole: rect(-14, 6.6, 40, 4),
  strap: curve([[-12, -4, 1], [10, -6.5, 1], [11.5, -2.4, 1], [-13, 0.6, 1]]),
  dome: curve([[-21, 3], [-22, -9], [-14, -21], [0, -25], [14, -21.5], [21.5, -9.5], [21, 4], [14, 13.5], [0, 16.5], [-14, 13.5]]),
  ring: ellipse(4.4, -2.6, 15.8, 16.2), glass: ellipse(4.8, -2.6, 13, 13.4), inside: ellipse(5.2, -2.4, 11.2, 11.6),
  face: curve([[-3.6, -13], [8, -15], [15.4, -10], [16.2, -3], [16, 5], [10, 11], [1, 10], [-5.4, 3], [-6, -7]]),
  beard: curve([[-7, -4, 1], [-3.8, -2.4], [-1.2, 1.6], [3.8, 1.2], [8, 0.4], [13, 1.4], [15.6, -1], [18, -3, 1], [17, 12, 1], [-6, 12, 1]]),
  hair: curve([[-6, -4, 1], [-4, -10.4], [3, -11.8], [10, -12.4], [15.4, -9.6], [18, -16, 1], [-6, -18, 1]]),
  nose: curve([[7.6, -5.6], [10.8, -4], [12.2, -1.4], [9.8, 0.2], [6.6, -0.4], [6.4, -2.4]]),
  valve: curve([[-5, -24, 1], [-4.6, -29], [0, -30.6], [4.6, -29], [5, -24, 1]]),
  yoke: curve([[-22, 0], [-14, -7], [0, -9], [13, -7], [23, -1], [24.5, 8], [15, 14.5], [1, 17], [-14, 14.5], [-24, 8]]),
  band: curve([[-15, 8], [0, 11.5], [16, 8.4]], false),
  anchorShank: rect(-33, -2.8, 38, 5.6, 2),
  anchorArms: curve([[-9.5, -21, 1], [-8, -13], [-2.5, -6.6], [-1.5, 0], [-2.5, 6.6], [-8, 13], [-9.5, 21, 1], [1.2, 15], [8.5, 7], [12.6, 0], [8.5, -7], [1.2, -15]]),
  fluke1: curve([[-15.5, -21.5, 1], [-2, -22, 1], [-1.6, -11.4, 1], [-7, -13.4]]), fluke2: curve([[-15.5, 21.5, 1], [-2, 22, 1], [-1.6, 11.4, 1], [-7, 13.4]]),
  stock: rect(-28.5, -14.5, 5.4, 29, 2.6),
  eyelet: (() => { const q = circle(-36.5, 0, 6); q.moveTo(-33.7, 0); q.arc(-36.5, 0, 2.8, 0, Math.PI * 2, true); return q; })(),
  knee: curve([[-10.6, -4.4], [0, -5.4], [11, -4.4, 1], [10.8, 4.6, 1], [0, 5.6], [-10.6, 4.6]]),
  elbow: curve([[-4.5, -9.6], [0, -10], [4.5, -9.4], [5, 0], [4.5, 9.6], [0, 10.2], [-4.5, 10], [-5, 0]]),
  wrap: rect(-9.8, -2.2, 19.6, 4.4, 2.2), wrapL: (() => { const q = line(-3.4, -2.2, -3.4, 2.2); q.moveTo(3.4, -2.2); q.lineTo(3.4, 2.2); return q; })(),
  wrist: rect(-13, -9.6, 6.4, 19.2, 2.4),
}));

function anchor(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), { j } = d, L = j.propL;
  const c = Math.cos(j.propA), n = Math.sin(j.propA);
  if (L > 46) chainLinks(p, j.haF[0], j.haF[1], j.haF[0] + c * (L - 43), j.haF[1] + n * (L - 43), m.metal2, 1);
  p.push(j.haF[0] + c * L, j.haF[1] + n * L, j.propA, 1.14); p.rigid(`Ba${idOf(m)}`, 54, () => {
  p.shape(s.eyelet, m.metal2, 1.6);
  p.shape(s.anchorShank, m.wood, 2.6);
  p.shape(s.stock, m.wood, 2.4);
  p.shape(s.anchorArms, m.wood, 4.4);
  p.shape(s.fluke1, m.inner, 2.6); p.shape(s.fluke2, m.inner, 2.6);
  }); p.pop();
}

function leg(p: Painter, hp: [number, number], kn: [number, number], an: [number, number], ft: number, m: Mats): void {
  const s = S();
  p.tube([hp[0], hp[1], 12.5, kn[0], kn[1], 11, an[0], an[1] - 2, 9.4], m.legs, 6);
  p.push(kn[0], kn[1], (Math.atan2(an[1] - hp[1], an[0] - hp[0]) - Math.PI / 2) * 0.6); p.shape(s.knee, m.inner, 3.4); p.pop();
  p.push(an[0], an[1], ft); p.rigid(`Bb${idOf(m)}`, 32, () => {
  p.shape(s.boot, m.boots, 5); p.shape(s.cap, m.metal2, 3); p.shape(s.strap, m.dark, 0, 1.4, false);
  p.fill(s.sole, m.dark.shade, s.boot); p.stroke(line(-13, 6.4, 23.4, 6.4), 1.3);
  }); p.pop();
}

function arm(p: Painter, sh: [number, number], el: [number, number], ha: [number, number], fa: number, m: Mats, wrap: boolean): void {
  const s = S(), cx = Math.cos(fa), sx = Math.sin(fa);
  p.tube([sh[0], sh[1], 11.6, el[0], el[1], 9.6, ha[0] - cx * 7, ha[1] - sx * 7, 8.8], m.coat, 5.5);
  p.push(el[0], el[1], fa); p.shape(s.elbow, m.inner, 3.6); p.pop();
  if (wrap) for (let i = 0; i < 3; i++) { // anchor chain wound round the far forearm
    const t = 7 + i * 5.2; p.push(el[0] + cx * t, el[1] + sx * t, fa + 1.35); p.rigid(`Bw${idOf(m)}`, 16, () => { p.shape(s.wrap, m.metal2, 1.4, 1.5); p.stroke(s.wrapL, 1.3); }); p.pop();
  }
  p.push(ha[0], ha[1], fa); p.shape(s.wrist, m.metal2, 2.8); p.pop();
}

function head(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), fine = p.detail > 1, f = d.face;
  // hinged porthole door, swung open past the front edge
  p.push(24, -2.6, 0.08);
  p.shape(ellipse(0, 0, 6.2, 15.4), m.metal2, 2.4);
  p.fill(ellipse(0.4, 0, 3.4, 11.6), m.glow.base); p.stroke(ellipse(0.4, 0, 3.4, 11.6), 1.4);
  p.fill(curve([[-1.6, -6, 1], [1.6, -9, 1], [2.4, -5, 1], [-1.4, -1, 1]]), '#ffffff');
  p.pop();
  p.shape(s.valve, m.metal2, 2.6);
  p.shape(s.dome, m.metal, 7.5);
  p.fill(curve([[-16.5, -8], [-13, -15.5], [-6, -20], [-7.6, -16.4], [-12.4, -11.6]]), m.metal.lit!);
  p.shape(circle(-16.5, 1.5, 2), m.metal2, 1, 1.3, false); p.shape(circle(-11.5, 9.5, 2), m.metal2, 1, 1.3, false);
  p.shape(s.ring, m.metal2, 3.4);
  p.fill(s.glass, m.glow.base); p.stroke(s.glass, 1.5);
  p.fill(s.inside, m.dark.base);
  p.fill(s.face, m.skin.base, s.inside);
  p.fill(curve([[-8, -14, 1], [18, -16, 1], [18, -9.4], [6, -9.6], [-2, -6], [-3.4, 4, 1], [-8, 4, 1]]), m.skin.shade, s.inside); // rim shadow
  p.fill(s.beard, m.hair.base, s.inside);
  p.fill(s.hair, m.hair.base, s.inside);
  eye(p, 3, -5.4, f, d.blink, { w: 5, h: 4.4, iris: INK, brow: m.hair.base, browW: 2.2, browY: -4 });
  eye(p, 11.6, -5.8, f, d.blink, { w: 4.2, h: 4.2, iris: INK, brow: m.hair.base, browW: 2, browY: -4 }, true);
  p.fill(s.nose, m.skin.shade); p.fill(curve([[7.4, -5.4], [10.2, -4], [11, -1.8], [7.4, -1.6]]), m.skin.base);
  if (f === 'neutral' || f === 'smug' || f === 'calm' || f === 'effort') { // the grin
    const w = f === 'calm' ? 0.55 : 1;
    const g = curve([[7.8 - 6 * w, 2.6, 1], [7.8, 3.8], [7.8 + 6.2 * w, 1.8, 1], [7.8 + 3.6 * w, 7.2 * (0.45 + 0.55 * w)], [7.8 - 2.6 * w, 7.6 * (0.45 + 0.55 * w)]]);
    p.fill(g, m.streak.base); p.stroke(g, 1.3);
    if (f === 'effort') p.stroke(line(2.8, 4.9, 13.4, 4.2), 1);
    if (fine) for (const x of [5, 7.8, 10.6]) p.stroke(line(x, 3.2, x, 7), 0.7);
  } else mouth(p, 8, 4.6, 3.8, f);
  p.stroke(s.inside, 1.3);
}

/** Ring marks off the brass for a few ticks after a knock. */
function clang(p: Painter, x: number, y: number, t: number, m: Mats): void {
  if (t < 0 || t > 9) return;
  const a = 14 + t * 2.2, b = a + 12 * (1 - t / 10);
  for (const g of [-2.75, -2.1, -1.05, -0.4]) { const q = line(x + Math.cos(g) * a, y + Math.sin(g) * a, x + Math.cos(g) * b, y + Math.sin(g) * b); p.stroke(q, 7); p.stroke(q, 3.2, m.glow.base); }
}

function draw(p: Painter, d: DrawState, m: Mats): void {
  const { j } = d, s = S();
  const behind = !d.bare && Math.cos(j.propA) < -0.25; // slung over the shoulder or wound up behind him
  if (behind) anchor(p, d, m);
  const knock = d.taunt >= 0; // his far fist comes down on the crown, so it goes in front
  // An arm reaching up passes behind the helmet: the grin is never covered.
  const over = j.haF[1] < j.head[1] + 10 && Math.abs(j.haF[0] - j.head[0]) < 30;
  const nearArm = () => {
    if (!d.bare && !behind) anchor(p, d, m);
    arm(p, j.shF, j.elF, j.haF, j.faF, m, false);
    if (d.bare) hand(p, j.haF[0], j.haF[1], j.faF, 10.6, m.gloves, d.open.F);
    else gripHand(p, j.haF[0], j.haF[1], j.propA, 10, m.gloves);
  };
  arm(p, j.shB, j.elB, j.haB, j.faB, m, true);
  if (!knock) hand(p, j.haB[0], j.haB[1], j.faB, 10.2, m.gloves, d.open.B);
  leg(p, j.hpB, j.knB, j.anB, j.ftB, m);
  leg(p, j.hpF, j.knF, j.anF, j.ftF, m);
  const H = (x: number, y: number, k: 0 | 1 = 0) => at(j.hip, j.leanA, x, y, k), C = (x: number, y: number, k: 0 | 1 = 0) => at(j.ch, j.chestA, x, y, k);
  const body = curve([C(-10, -3), C(-24, 3), C(-28, 16), H(-27, -14), H(-22, 5), H(-6, 12), H(8, 11.5), H(22, 4), H(28, -13), C(30, 16), C(24, 3), C(10, -3)]);
  p.shape(body, m.coat, 9);
  // cream patch band and a sewn repair
  p.fill(curve([H(-32, -17, 1), H(0, -10), H(33, -17.5, 1), H(33, -9.5, 1), H(0, -2), H(-32, -9, 1)]), m.inner.base, body);
  p.fill(curve([H(9, -11), H(33, -17, 1), H(33, -8, 1), H(8, -3, 1)]), m.inner.shade, body);
  p.stroke(curve([H(-32, -17), H(0, -10), H(33, -17.5)], false), 1.7, INK, body); p.stroke(curve([H(-32, -9), H(0, -2), H(33, -9.5)], false), 1.7, INK, body);
  p.push(j.ch[0], j.ch[1], j.chestA); p.rigid(`Bp${idOf(m)}`, 36, () => {
  p.shape(curve([[7, 19, 1], [18, 17, 1], [19.5, 26, 1], [8.6, 28, 1]]), m.trim, 2.4, 1.5, false);
  { const q = line(6, 21.4, 9, 21); q.moveTo(16.8, 24); q.lineTo(20.6, 23.4); q.moveTo(12, 16.6); q.lineTo(12.4, 19.4); p.stroke(q, 1.2); }
  }); p.pop();
  // weight belt
  p.push(j.hip[0], j.hip[1], j.leanA); p.rigid(`Bt${idOf(m)}`, 30, () => {
  p.shape(curve([[-24, -2, 1], [0, 4], [25, -2.6, 1], [24, 4.4, 1], [0, 11], [-22.6, 5, 1]]), m.dark, 2.4);
  for (const [x, y, r] of [[-12, 2.6, 0.12], [13, 2.6, -0.16]] as const) { p.push(x, y + 2, r); p.shape(rect(-5, -4.8, 10, 9.6, 2), m.boots, 3); p.pop(); }
  p.push(1, 6.6); p.shape(rect(-5, -5, 10, 10, 2.4), m.metal2, 2.6); p.stroke(line(0, -2, 0, 2.6), 1.6); p.pop();
  }); p.pop();
  // chain slung over the near shoulder and across the chest
  const A = C(-19, 1), B = C(-6, 22), E = H(17, -5);
  chainLinks(p, A[0], A[1], B[0], B[1], m.metal2, 0.92, false); chainLinks(p, B[0], B[1], E[0], E[1], m.metal2, 0.92, false, 1);
  // brass corselet
  p.push(j.ch[0], j.ch[1], j.chestA); p.rigid(`By${idOf(m)}`, 36, () => {
  p.shape(s.yoke, m.metal, 5);
  p.stroke(s.band, 1.4, m.metal.shade);
  for (const [x, y] of [[-17.5, 6.6], [-6.5, 11.4], [6.5, 11.8], [17.6, 6.6]] as const) p.shape(circle(x, y, 2.3), m.metal2, 0, 1.3, false);
  }); p.pop();
  if (over) nearArm();
  p.push(j.head[0], j.head[1], j.headA, 1.06); p.rigid(`Bh${idOf(m)}${d.face}${d.blink}`, 44, () => head(p, d, m)); p.pop();
  if (knock) { hand(p, j.haB[0], j.haB[1], j.faB, 10.6, m.gloves, false); clang(p, j.haB[0], j.haB[1] + 8, d.taunt >= 30 ? d.taunt - 30 : d.taunt - 18, m); }
  if (!over) nearArm();
}

export const ballast: FighterArt = {
  pr: { hip: 45, ankle: 10, toe: 20, thigh: 19.5, shin: 18.5, torso: 41, neck: 17, neckX: 3, upper: 23, fore: 21, shoulder: 26, hipW: 15, prop: 62, propMin: 34, propMax: 118, second: 0 },
  dangle: true,
  style: {
    idle: { hy: 0.97, lean: 3, bend: 2, tw: 0.12, hF: [0.3, -0.12], hB: [0.62, -0.3], fF: [-0.46, 0], fB: [0.44, 0], pa: 142, grip: 0.12, head: -2 },
    breath: 0.03, breathT: 110,
    idleFn: (p: Pose, t: number) => { const u = t % 210, k = u < 26 ? Math.sin((u / 26) * Math.PI) : 0; p[K.pa] += Math.sin(t / 27) * 2.5 + k * 12; p[K.hFy] += k * 0.22; p[K.hBy] += Math.sin(t / 27) * 0.05; p[K.hx] += Math.sin(t / 55) * 0.03; p[K.head] += Math.sin(t / 55 + 0.6) * 3; },
    walk: { lean: 5, hF: [0.3, -0.12], hB: [0.35, -0.45], tw: 0, pa: 142, grip: 0.12 }, run: { lean: 20, bend: 4, head: -12, hF: [0.2, 0.0], hB: [0.35, -0.3], hy: 0.9, pa: 158, grip: 0.16 },
    stride: 0.46, runStride: 0.8, bounce: 0.05,
    crouch: { hy: 0.62, lean: 16, pa: 150, grip: 0.12, hF: [0.3, -0.1], hB: [0.5, -0.4], fF: [-0.5, 0], fB: [0.48, 0] },
    rise: { fF: [-0.34, 0], fB: [0.34, 0.36] }, fall: { fF: [-0.44, 0.2], fB: [0.42, 0.12] },
    shield: { hx: -0.1, hy: 0.8, lean: 4, bend: 4, hF: [1, -0.32], hB: [0.7, -0.5], fF: [-0.5, 0], fB: [0.46, 0], pa: -84, grip: -0.3, tw: 0.3 }, // anchor held before his belly, eyes over the top
    // He is as wide as he is tall: punches and throws go under his chin, never across the porthole.
    clips: {
      hook: clip(
        { hx: -0.12, hy: 0.88, lean: -8, bend: -4, tw: -1, hF: [-0.75, -0.1], hB: [0.6, -0.2], pa: 140, head: 4 },
        { hx: -0.16, hy: 0.93, lean: 1, bend: -2, tw: 1, htw: 0.4, hF: [1, -0.05], hB: [-0.5, -0.4], fF: [-0.52, 0], aF: 25, fB: [0.5, 0], pa: -96, head: -6 },
        { hF: [0.72, -0.45], lean: 6, tw: 0.9, pa: -96 }, { smear: 1.2 }),
      grab: clip(
        { hx: -0.1, hy: 0.88, lean: -6, tw: -0.2, hF: [0.1, -0.35], hB: [0.35, 0.15], pa: -96, head: 4 },
        { hx: -0.14, hy: 0.88, lean: 4, tw: 0.8, hF: [0.95, -0.15], hB: [1, 0.12], fF: [-0.5, 0], aF: 25, fB: [0.48, 0], pa: -96, head: -6 },
        { hF: [0.6, -0.4], hB: [0.75, -0.1], lean: 8 }, { smear: 0 }),
      uppercut: clip( // springs up helmet first, arms thrown back
        { hx: -0.02, hy: 0.6, lean: 22, bend: 10, tw: 0, hF: [-0.5, -0.5], hB: [0.4, -0.6], fF: [-0.4, 0], aF: 20, fB: [0.36, 0], pa: -130, head: 14 },
        { hx: 0.04, hy: 1.08, py: 9, lean: 4, bend: -4, tw: -0.3, hF: [-0.85, -0.3], hB: [0.55, -0.55], fF: [-0.3, -0.12], aF: 60, fB: [0.26, -0.1], aB: 45, pa: -120, head: -4 },
        { py: 0, hy: 0.98, hF: [-0.6, -0.5] }, { by: 'none', smear: 0 }),
      throwfwd: clip(
        { hx: -0.16, hy: 0.86, lean: -12, tw: -0.6, hF: [-0.3, -0.3], hB: [0.3, 0], pa: 150 },
        { hx: -0.02, hy: 0.88, lean: 10, tw: 0.8, htw: 0.3, hF: [0.95, -0.2], hB: [1, 0], fF: [-0.52, 0], aF: 35, fB: [0.5, 0], pa: -96, head: -6 },
        { hF: [0.8, -0.4], hB: [0.8, -0.2] }, { smear: 1.7 }),
      throwback: clip(
        { hx: 0.08, hy: 0.76, lean: 14, tw: 0.6, hF: [0.75, -0.4], hB: [0.8, -0.3], pa: -90 },
        { hx: 0.06, hy: 0.9, lean: -20, bend: -8, tw: -0.8, hF: [-1, -0.1], hB: [-0.5, 0.95], fF: [-0.46, 0], fB: [0.5, 0.04], aB: -22, pa: 178, head: 4 },
        { hF: [-0.9, -0.2], hB: [-0.3, 0.7], lean: -14 }, { smear: 1.8 }),
      throwup: clip(
        { hx: 0, hy: 0.6, lean: 14, tw: 0.2, hF: [0.55, -0.6], hB: [0.6, -0.5], pa: -80, head: -6 },
        { hx: -0.04, hy: 0.96, lean: -4, bend: -4, tw: 0.4, hF: [0.3, 1], hB: [0.5, 0.95], fF: [-0.4, 0], aF: 30, fB: [0.38, 0], aB: 15, pa: 92, head: -14 },
        { hF: [0.5, 0.8], hB: [0.6, 0.75] }, { smear: 1.8 }),
      throwdown: clip(
        { hx: 0, hy: 1, lean: -8, tw: -0.2, hF: [0.35, 0.8], hB: [0.6, 0.75], fB: [0.36, 0.08], pa: 150 },
        { hx: -0.06, hy: 0.66, lean: 26, bend: 6, tw: 0.6, hF: [0.8, -0.8], hB: [0.8, -0.7], fF: [-0.52, 0], aF: 35, fB: [0.5, 0], pa: 2, head: -14 },
        { hy: 0.7 }, { smear: 1.8 }),
    },
    taunt: (p, t) => { // knocks twice on his own helmet to show how much he cares: ticks 18 and 30
      const s = Math.min(1, t / 9), up = (a: number) => (t < a - 7 || t > a + 7 ? 0 : t < a - 1 ? Math.sin(((t - a + 7) / 6) * 1.57) : t < a ? 0.2 : 0), k = Math.max(up(18), up(30));
      const ring = t >= 30 ? t - 30 : t >= 18 ? t - 18 : 99, jolt = Math.exp(-ring * 0.22) * Math.cos(ring * 1.1);
      p[K.hFx] = 0.3 + 0.45 * s; p[K.hFy] = -0.12 - 0.35 * s; p[K.pa] = 142 - 232 * s; p[K.grip] = -0.25 * s; // anchor stood on the roof beside him
      p[K.hBx] = 0.62 - 0.5 * s; p[K.hBy] = -0.3 + s * (1.42 + 0.42 * k); p[K.eB] = 1;
      p[K.lean] = 3 - 5 * s; p[K.hy] = 0.97 - 0.03 * jolt; p[K.head] = -4 * s + 9 * jolt;
    },
    helpless: { hF: [0.62, -0.1], pa: 40 },
    hold: { hF: [0.2, -0.1], pa: 150, grip: 0.12 },
    win: (p, t) => { // pumps the anchor overhead like a dumbbell, big laugh
      const u = Math.sin(t / 11), s = Math.min(1, t / 16);
      p[K.hFx] = 0.3 - 0.75 * s; p[K.hFy] = -0.1 + s * (0.82 + 0.2 * u); p[K.pa] = 142 - 46 * s + Math.sin(t / 11 - 1) * 4; p[K.grip] = -0.25; p[K.eF] = -1;
      p[K.hBx] = 0.3; p[K.hBy] = -0.62; p[K.eB] = 1.1; p[K.lean] = -5 - u * 2; p[K.hy] = 0.94 + u * 0.03; p[K.head] = -10 + u * 4;
    },
    lose: (p, t) => { // sits down, scratches the back of his helmet
      p[K.hy] = 0.46; p[K.fFx] = 0.3; p[K.fBx] = 0.72; p[K.aB] = -12; p[K.lean] = 16; p[K.bend] = 10; p[K.head] = 14 + Math.sin(t / 30) * 3;
      p[K.hFx] = -0.5; p[K.hFy] = -0.75; p[K.pa] = 176; p[K.grip] = -0.36; p[K.hBx] = 0.1; p[K.hBy] = 0.78 + Math.sin(t / 7) * 0.03; p[K.eB] = 1;
    },
    respawn: { hF: [0.3, -0.12], hB: [0.45, -0.4], pa: 142, grip: 0.12, fF: [-0.4, 0], fB: [0.4, 0] },
    airJump: 'cannon', carry: 150, carryAir: -90,
  },
  chains: [],
  draw, head,
  headBox: { x: 2, y: -5, r: 28 },
};
