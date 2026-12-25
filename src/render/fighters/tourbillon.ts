/** TOURBILLON, Odile Quarrell: clockmaker. Points and curves, a cresting wave of hair, a bustle of turning gears. */
import { INK } from '../cel';
import { K, type Pose } from '../rig';
import { idOf, circle, curve, ellipse, line, once, rect, type Painter, type Pt } from './paint';
import { at, eye, gearPath, gripHand, hand, mouth, spine, type DrawState, type FighterArt, type Mats } from './parts';

const S = once(() => ({
  boot: curve([[-4, -5], [0, -6], [4, -4.6], [6.4, 0.4], [12, 4.4], [18, 8, 1], [6.4, 8, 1], [1, 4.4], [-3.4, 3, 1], [-4.2, 8, 1], [-6.4, 8, 1], [-5.6, 0]]),
  face: curve([[-5, -15, 1], [8.6, -15.6, 1], [10, -11], [9.8, -8.6, 1], [14.6, -4.4], [13.4, -3.2], [10.4, -3.2, 1], [11.2, -1.4], [9.8, -0.2, 1], [10, 2.4], [7.4, 6.8], [3, 4.4], [-3.4, -1], [-5.6, -7]]),
  hairBack: curve([[-1, -2, 1], [-7, 0.6], [-13, -3], [-15.5, -10], [-13, -18], [-4, -22], [2, -12, 1]]),
  wave: curve([[9.4, -11.4, 1], [4.4, -18], [7, -25.4], [15.4, -27], [25, -20, 1], [26.6, -29.4], [18, -36.6], [5, -38.6], [-7, -34], [-14.6, -25], [-16.6, -15], [-24, -8.4, 1], [-14.6, -6], [-7, -6.4], [-3, -11.4], [3, -13.4]]),
  streak: curve([[25, -20, 1], [24.4, -28.6], [16.6, -33.4], [5, -34.4], [-5, -29.4], [-11, -20], [-13, -11, 1], [-6.6, -20], [0.6, -26.6], [8, -29.8], [16.6, -29.6]]),
  curl: curve([[4.6, -18], [-1, -21], [-6.6, -15], [-9, -8]], false),
  pin: curve([[0, -1.1, 1], [18, -1, 1], [20, -3.4], [23.4, -3], [28.4, 0, 1], [23.4, 3], [20, 3.4], [18, 1, 1], [0, 1.1, 1]]),
  gearL: gearPath(13, 9, 3.8, 4), gearM: gearPath(9.4, 7, 3.4, 2.8), gearS: gearPath(7, 6, 2.8, 2), gearC: gearPath(4.6, 6, 1.8),
  gearLB: circle(0, 0, 7), hand: curve([[8, -1.9, 1], [33, -1.5, 1], [35, -4.8], [41, -6.4], [46.4, -4.4], [48, -2.6, 1], [63, 0, 1], [48, 2.6, 1], [46.4, 4.4], [41, 6.4], [35, 4.8], [33, 1.5, 1], [8, 1.9, 1]]),
  moon: ellipse(41, 0, 4, 2.6), guard: curve([[3.4, -8.4], [8, -9.4], [9.4, -5], [8.4, 0], [9.4, 5], [8, 9.4], [3.4, 8.4], [5.4, 4], [5.6, 0], [5.4, -4]]),
  pommel: gearPath(4.2, 6, 1.4),
  collar: curve([[-8, 6, 1], [-13, -4], [-12.6, -13, 1], [-5, -6], [5, -5], [11, -10.6, 1], [11.6, -2], [8, 6, 1]]),
  puff: curve([[-7, 3], [-9, -4], [-4.6, -9.4, 1], [2, -8.4], [7.4, -3], [7, 3.6], [0, 6]]),
  cuff: curve([[-6.8, -3.4], [0, -2], [7, -5, 1], [6.6, 1.4, 1], [0, 2.6], [-6.6, 1.4, 1]]), band: rect(-2.6, -6.4, 4, 12.8, 1.8),
}));

function minuteHand(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), { j } = d;
  p.silK = 0.72;
  p.push(j.haF[0], j.haF[1], j.propA);
  p.push(-7.4, 0, d.t * 0.05); p.shape(s.pommel, m.metal, 1.4, 1.5); p.pop();
  p.tube([-5, 0, 1.8, 6, 0, 1.8], m.dark, 1);
  p.push(0, 0, 0, j.propL / 62, 2); p.rigid(`Tm${idOf(m)}`, 66, () => { p.shape(s.hand, m.metal, 2.4, 1.7); p.fill(s.moon, m.glow.base); p.stroke(s.moon, 1.4); }); p.pop();
  p.push(0, 0, 0, 1.15); p.rigid(`Tg${idOf(m)}`, 18, () => p.shape(s.guard, m.metal, 1.8, 1.6)); p.pop();
  p.pop();
  p.silK = 1;
}

function leg(p: Painter, hp: [number, number], kn: [number, number], an: [number, number], ft: number, m: Mats): void {
  const s = S();
  p.tube([hp[0], hp[1], 7.4, kn[0], kn[1], 5], m.legs, 3.4);
  const tx = kn[0] + (hp[0] - kn[0]) * 0.28, ty = kn[1] + (hp[1] - kn[1]) * 0.28;
  p.tube([tx, ty, 6, kn[0], kn[1], 5.2, an[0], an[1], 3.6], m.boots, 3.2);
  p.push(tx, ty, Math.atan2(kn[1] - hp[1], kn[0] - hp[0]) - Math.PI / 2); p.shape(s.cuff, m.metal, 1.8, 1.6); p.pop();
  p.push(an[0], an[1], ft, 1.12, 1); p.rigid(`Tb${idOf(m)}`, 22, () => p.shape(s.boot, m.boots, 2.8)); p.pop();
}

function arm(p: Painter, sh: [number, number], el: [number, number], ha: [number, number], m: Mats): void {
  p.tube([sh[0], sh[1], 5.8, el[0], el[1], 4.6], m.coat, 3);
  const t = 0.42, gx = el[0] + (sh[0] - el[0]) * t, gy = el[1] + (sh[1] - el[1]) * t;
  p.tube([gx, gy, 5.6, el[0], el[1], 4.6, ha[0], ha[1], 3.9], m.gloves, 3);
  p.push(gx, gy, Math.atan2(el[1] - sh[1], el[0] - sh[0])); p.shape(S().band, m.metal, 1.6, 1.5); p.pop();
}

function head(p: Painter, d: DrawState, m: Mats): void {
  const s = S(), fine = p.detail > 1, f = d.face, ef = f === 'effort' || f === 'shout';
  p.silK = 0.75; p.push(-4, -24, -2.36, 1.05); p.shape(s.pin, m.metal, 1.6, 1.6); p.pop();
  p.push(-8, -19, -2.95, 0.95); p.shape(s.pin, m.metal, 1.6, 1.6); p.pop();
  p.silK = 1; p.shape(s.hairBack, m.hair, 4);
  p.shape(s.face, m.skin, 3);
  p.fill(curve([[-6, -13, 1], [11, -17, 1], [10.4, -11.6], [2, -11], [-3, -6.4], [-3.4, -1, 1], [-7, -2, 1]]), m.skin.shade, s.face);
  if (fine) { p.stroke(curve([[4.6, 1.4], [5.2, 3.2], [6.6, 4.2]], false), 0.9, m.skin.shade); p.fill(circle(8.2, 3.6, 0.7), INK); p.stroke(line(11.6, -3, 13, -3.4), 1); }
  eye(p, 9, -7.6, f, d.blink, { w: 3.6, h: 4, iris: m.coat.base }, true);
  p.stroke(curve([[7.4, -11.4 + (ef ? 1.6 : 0)], [9.2, -12.2 + (ef ? 1.2 : 0)], [11.2, -11.2]], false), 1.8);
  // loupe over the near eye
  p.stroke(line(-0.4, -9, -10.5, -12.5), 2.6);
  if (f === 'hurt' || f === 'dizzy') { // knocked up onto her forehead
    eye(p, 3.4, -7.2, f, 0, { w: 4.4, h: 4.4, iris: INK });
    p.push(2.4, -15); p.shape(ellipse(0, 0, 5.4, 3.6, -0.3), m.metal, 1.6, 1.5); p.fill(ellipse(0, 0, 3.2, 1.8, -0.3), m.glow.base); p.pop();
  } else {
    p.shape(circle(3.2, -7.2, 5.3), m.metal, 2, 1.7);
    p.fill(circle(3.6, -7.2, 3.5), m.glow.base); p.stroke(circle(3.6, -7.2, 3.5), 1.2);
    if (ef) p.fill(curve([[1.4, -8.4, 1], [6, -6.6, 1], [5.6, -5.6, 1], [1.4, -7, 1]]), '#ffffff');
    else { p.fill(circle(4.2, -7, 1.35), INK); p.fill(curve([[1.6, -8.4, 1], [3.6, -10.2, 1], [4.4, -9.8, 1], [2, -7.4, 1]]), '#ffffff'); }
    p.stroke(line(-1, -13.6 + (f === 'smug' ? -0.8 : 0), 5.8, -13.2 + (ef ? 1.4 : 0)), 1.9);
  }
  if (f === 'neutral' || f === 'smug' || f === 'calm') p.stroke(curve([[5.6, 0.6], [8, 1.5], [10.6, f === 'neutral' ? 0.4 : -0.8]], false), 2.1, '#8a2348');
  else mouth(p, 8, 0.9, 2.4, f);
  p.shape(s.wave, m.hair, 5.5);
  p.fill(s.streak, m.streak.base, s.wave);
  p.stroke(curve([[24, -21], [16.6, -29.6], [8, -29.8], [0.6, -26.6], [-6.6, -20], [-13, -11]], false), 1.5, INK, s.wave);
  p.stroke(s.curl, 1.3, INK, s.wave);
  p.fill(curve([[-10.6, -26.6], [-5, -33], [2, -36.2], [-2.6, -32.4], [-8, -25.6]]), m.hair.lit!, s.wave);
}

/** Pocket watch, only out while she taunts. The lid shuts at tick 42. */
function watch(p: Painter, x: number, y: number, t: number, m: Mats, pin: Pt): void {
  const wx = x + 4, wy = y - 9, shut = t >= 42, r = 9;
  p.stroke(curve([pin, [(pin[0] + wx) / 2, Math.max(pin[1], wy) + 9], [wx, wy + r]], false), 3.4); p.stroke(curve([pin, [(pin[0] + wx) / 2, Math.max(pin[1], wy) + 9], [wx, wy + r]], false), 1.5, m.metal.base);
  p.push(wx, wy);
  if (!shut) { p.push(r - 1, -r + 1, 0.7); p.shape(ellipse(5, 0, 3.6, r), m.metal, 2, 1.7); p.pop(); }
  p.shape(circle(0, 0, r), m.metal, shut ? 3.4 : 2, 1.8);
  if (shut) p.stroke(circle(0, 0, r * 0.55), 1.2, m.metal.shade);
  else { p.fill(circle(0, 0, r - 2.6), '#fffdf2'); const a = (Math.floor(t / 12) * Math.PI) / 6 - 1.2; p.stroke(line(Math.cos(a) * 5, Math.sin(a) * 5, 0, 0, 0, -3.6), 1.6); }
  if (shut && t < 50) { const k = 8 + (t - 42) * 1.6; for (const g of [-2.5, -1.57, -0.64]) { const q = line(Math.cos(g) * (k + 4), Math.sin(g) * (k + 4), Math.cos(g) * (k + 11 - (t - 42)), Math.sin(g) * (k + 11 - (t - 42))); p.stroke(q, 5.4); p.stroke(q, 2.4, m.glow.base); } }
  p.pop();
}

function draw(p: Painter, d: DrawState, m: Mats): void {
  const { j } = d, s = S();
  const c0 = d.chains[0], c1 = d.chains[1];
  // the short far tail, then the bustle, then the long near tail
  p.ribbon(spine(c1, [6, 7.5, 4]), m.lining, 3, 1.7, 9);
  arm(p, j.shB, j.elB, j.haB, m);
  hand(p, j.haB[0], j.haB[1], j.faB, 7, m.gloves, d.open.B || d.face === 'smug' && d.clip === '');
  leg(p, j.hpB, j.knB, j.anB, j.ftB, m);
  p.push(j.hip[0], j.hip[1], j.leanA);
  p.shape(circle(-15, -3, 13), m.glow, 3, 0);
  p.push(-23, 8, -d.t * 0.026 * 9 / 7 + 0.2); p.rigid(`T1${idOf(m)}`, 13, () => p.shape(s.gearM, m.metal2, 2.2, 1.6)); p.pop();
  p.push(-14, -8, d.t * 0.026); p.rigid(`T2${idOf(m)}`, 16, () => { p.shape(s.gearL, m.metal, 2.8, 1.7); p.stroke(s.gearLB, 1.2, m.metal.shade); }); p.pop();
  p.push(-29.5, -8.5, -d.t * 0.026 * 9 / 6); p.rigid(`T3${idOf(m)}`, 11, () => p.shape(s.gearS, m.glow, 1.8, 1.6)); p.pop();
  p.pop();
  p.ribbon(spine(c0, [6.5, 9, 9.5, 6], 1), m.lining, 2, 1.8, 14);
  p.ribbon(spine(c0, [6.5, 8, 7.6, 4], -1.6), m.coat, 4, 1.7, 14);
  leg(p, j.hpF, j.knF, j.anF, j.ftF, m);

  const H = (x: number, y: number, k: 0 | 1 = 0) => at(j.hip, j.leanA, x, y, k), C = (x: number, y: number, k: 0 | 1 = 0) => at(j.ch, j.chestA, x, y, k);
  p.shape(curve([C(-5, -3), C(-11.5, 1), C(-10, 9), H(-6, -11), H(-9, 1), H(-6, 6), H(7, 5), H(8, 0), H(5.6, -11), C(11.4, 10), C(10.4, 2), C(4.4, -3)]), m.inner, 3);
  // cutaway coat: long on the near side, clipped short on the far side
  p.shape(curve([C(-5, -4), C(-12, 0), C(-10.6, 9), H(-6.6, -11), H(-9.8, 2), H(-7, 7.4, 1), H(2.6, 0.4), H(-0.6, -9), C(-3.4, 14), C(-1, 2), C(-2, -4, 1)]), m.coat, 4);
  p.shape(curve([C(4.4, -4, 1), C(11, 0.6), C(12.4, 9), H(6.6, -11), H(8.4, -4, 1), H(4, -8, 1), C(9, 14), C(8.4, 3)]), m.coat, 2);
  // clockwork cage at the sternum
  const q = C(2.6, 10.4);
  p.push(q[0], q[1], j.chestA);
  p.rigid(`Tc${idOf(m)}`, 9, () => { p.shape(circle(0, 0, 6.4), m.metal, 2.2, 1.7); p.fill(circle(0, 0, 4.4), m.glow.base); p.stroke(circle(0, 0, 4.4), 1.2); });
  p.push(0, 0, -d.t * 0.045); p.fill(s.gearC, m.coat.shade); p.fill(circle(0, 0, 1.3), m.glow.base); p.pop();
  p.pop();
  p.push(j.ch[0], j.ch[1], j.chestA); p.shape(s.collar, m.lining, 2, 1.7); p.pop();
  p.tube([j.ch[0] + 0.5, j.ch[1] - 1, 4.4, j.head[0] - 0.5, j.head[1] + 1, 3.8], m.skin, 2.4);
  p.push(j.ch[0], j.ch[1], j.chestA); // jabot
  p.shape(curve([[-2, -4, 1], [6, -4, 1], [7, 0], [4.4, 3.6], [1.6, 5.4, 1], [-0.6, 3], [-3, 0]]), m.inner, 2, 1.5);
  p.pop();
  p.push(j.head[0], j.head[1], j.headA, 1.16); p.rigid(`Th${idOf(m)}${d.face}${d.blink}`, 50, () => head(p, d, m)); p.pop();
  if (!d.bare) minuteHand(p, d, m);
  arm(p, j.shF, j.elF, j.haF, m);
  p.push(j.shF[0], j.shF[1], j.chestA * 0.6 + (Math.atan2(j.elF[1] - j.shF[1], j.elF[0] - j.shF[0]) - Math.PI / 2) * 0.35); p.shape(s.puff, m.coat, 3.4); p.stroke(curve([[-5, 2.4], [0, 3.8], [6, 2]], false), 1.4, m.trim.base); p.pop();
  if (d.taunt > 3) watch(p, j.haB[0], j.haB[1], d.taunt, m, C(3, 14));
  if (d.bare) hand(p, j.haF[0], j.haF[1], j.faF, 7.4, m.gloves, d.open.F);
  else gripHand(p, j.haF[0], j.haF[1], j.propA, 6.6, m.gloves);
}

export const tourbillon: FighterArt = {
  pr: { hip: 51, ankle: 8, toe: 16, thigh: 23.6, shin: 22, torso: 26, neck: 5.5, neckX: 1.5, upper: 19.5, fore: 19, shoulder: 11.5, hipW: 7, prop: 62, propMin: 40, propMax: 72, second: -8 },
  style: {
    idle: { hx: -0.03, hy: 0.97, lean: -5, bend: -2, tw: 0.35, htw: 0.1, hF: [0.62, -0.5], hB: [-0.35, 0.18], eB: 1, fF: [0.3, 0], fB: [-0.3, 0], aB: 20, pa: 38, head: 2 },
    breath: 0.014, breathT: 96,
    idleFn: (p: Pose, t: number) => { p[K.pa] += Math.sin(t / 15.3) * 5; p[K.hBx] += Math.sin(t / 31) * 0.04; p[K.hBy] += Math.cos(t / 31) * 0.05; const u = (t % 60) / 5, k = Math.floor(t / 60) % 2 ? 1 : -1; p[K.head] += k * 3 * Math.min(1, u) - k * 3 * (1 - Math.min(1, u)); },
    walk: { lean: 0, tw: 0.2, hF: [0.5, -0.5], hB: [-0.4, -0.2], pa: 30 },
    run: { lean: 30, bend: 6, head: -20, tw: 0, hF: [-0.62, 0.0], hB: [-0.35, -0.2], pa: 188, hy: 0.86 },
    stride: 0.42, runStride: 0.72, bounce: 0.012,
    crouch: { hy: 0.42, lean: 20, hF: [0.55, -0.35], hB: [-0.4, 0.2], pa: 14, fF: [0.3, 0], fB: [-0.4, 0], aF: 0, aB: 50 },
    rise: { fF: [-0.12, -0.06], aF: 75, fB: [0.14, 0.36], aB: 60, hF: [-0.55, -0.5], hB: [0.3, 0.85], pa: 212 }, fall: { hF: [-0.75, 0.12], hB: [0.7, 0.55], fF: [-0.18, 0.1], fB: [0.14, -0.02], aB: 20, pa: 162 },
    shield: { hy: 0.8, lean: -6, hF: [0.98, -0.25], hB: [-0.35, 0.1], pa: 84, fF: [0.3, 0], fB: [-0.32, 0] },
    hold: { hF: [-0.3, 0.5], pa: 20, lean: 4 },
    taunt: (p, t) => { // looks up the time, taps a foot, is not impressed, snaps the watch shut at 42
      const s = Math.min(1, t / 9), e = s * s * (3 - 2 * s), done = t < 40 ? 0 : Math.min(1, (t - 40) / 5), snap = t >= 42 ? Math.exp(-(t - 42) * 0.3) : 0;
      p[K.tw] = 0.35 - 0.35 * e; p[K.lean] = -5 + 6 * e - 7 * done; p[K.hBx] = -0.35 + 1.0 * e + 0.12 * done; p[K.hBy] = 0.18 + 0.02 * e + 0.2 * done - 0.12 * snap; p[K.eB] = 1;
      p[K.hFx] = 0.62 - 1.0 * e; p[K.hFy] = -0.5 - 0.2 * e; p[K.pa] = 38 + 140 * e; p[K.eF] = 1; // sword arm folded behind her
      p[K.head] = 2 + 15 * e - 24 * done; p[K.aF] = -16 * Math.max(0, Math.sin(((t % 12) / 12) * Math.PI * 2)) * e * (1 - done);
    },
    win: (p, t) => { // checks the time, flicks the hand like a metronome
      const s = Math.min(1, t / 18), k = Math.floor(t / 30) % 2 ? 1 : -1, u = Math.min(1, (t % 30) / 5);
      p[K.lean] = -6; p[K.tw] = 0.2; p[K.hFx] = 0.5 + 0.3 * s; p[K.hFy] = -0.35 + 0.15 * s; p[K.pa] = 62 + k * 20 * (2 * u - 1);
      p[K.hBx] = -0.25; p[K.hBy] = -0.5; p[K.eB] = 1.1; p[K.head] = -6; p[K.fFx] = 0.16; p[K.fBx] = -0.1; p[K.aB] = 40;
    },
    lose: (p, t) => {
      p[K.hy] = 0.56; p[K.fFx] = 0.3; p[K.aF] = 0; p[K.fBx] = -0.5; p[K.aB] = 70; p[K.lean] = 30; p[K.bend] = 14; p[K.head] = 22 + Math.sin(t / 34) * 2;
      p[K.hFx] = 0.4; p[K.hFy] = -0.35; p[K.pa] = -78; p[K.hBx] = 0.32; p[K.hBy] = 0.3; p[K.eB] = 1;
    },
    respawn: { hF: [0.5, -0.4], pa: 80, hB: [-0.3, -0.45], fF: [0.12, 0], fB: [-0.12, 0], aB: 30 },
    airJump: 'flip', carry: 186, carryAir: 200,
  },
  chains: [
    { spec: { seg: [14, 14, 12], rest: [22, 26, 34], stiff: 0.12, gravity: 0.42, keep: 0.86 }, at: (j) => at(j.hip, j.leanA, -6, -3) as unknown as [number, number], ang: (j) => j.leanA },
    { spec: { seg: [10, 10], rest: [10, 20], stiff: 0.12, gravity: 0.42, keep: 0.86 }, at: (j) => at(j.hip, j.leanA, 1, -3) as unknown as [number, number], ang: (j) => j.leanA },
  ],
  draw, head,
  headBox: { x: 2, y: -17, r: 27.5 },
};
