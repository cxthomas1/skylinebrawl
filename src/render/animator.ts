/**
 * Turns sim state into joints. Reads the fighter, never writes it.
 * Attacks are timed from the move's own frames and the striking limb is solved onto the live hitbox (the IK rule).
 */
import type { ActiveMove, Fighter, HitDef, World } from '../sim/types';
import type { FighterArt } from './fighters/parts';
import { CLIPS, clipFor, gait, S, type Clip, type Face } from './poses';
import { apply, Chain, K, lerpPose, newJoints, newPose, P, solve, swapSides, type Joints, type Pose, type Reach } from './rig';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const outCubic = (t: number) => { t = 1 - clamp(t, 0, 1); return 1 - t * t * t; };

/** Ticks spent blending into a state. Attacks do their own easing. */
const BLEND: Partial<Record<Fighter['state'], number>> = {
  idle: 7, walk: 5, run: 4, dash: 2.5, brake: 3.5, crouch: 4, jumpsquat: 1.5, air: 5, land: 1.2, helpless: 8,
  shield: 2.5, shieldstun: 1, dizzy: 6, spotdodge: 2.5, roll: 2.5, airdodge: 3, hold: 3, held: 2, hitstun: 0, tumble: 4,
  knockdown: 2.5, getup: 3, getuproll: 3, tech: 1.5, techroll: 2, ledge: 2.5, ledgeclimb: 3, ledgeroll: 3, reel: 3, respawn: 4, taunt: 5, win: 10, lose: 12,
};

/** Narrowest a figure gets as it turns. Limbs foreshorten instead of the body squeezing. */
const TURN = 0.88;

export interface TrailPt { x: number; y: number; age: number }

interface Timing { fa: number; la: number; total: number }

export class Animator {
  readonly pose: Pose = newPose();
  readonly j: Joints = newJoints();
  readonly reach: Reach = { w: 0, limb: 'none', x: 0, y: 0 };
  readonly chains: Chain[];
  /** Cloth spines in fighter space. */
  readonly local: Float64Array[];
  /** Smear left by the striking limb, in fighter space with the turn already applied, oldest first. */
  trail: TrailPt[] = [];
  trailW = 0;
  /** Limb reach smear is drawn for. */
  face: Face = 'neutral';
  blink = 0;
  /** Free-running clock in ticks (stops in hitstop and time stop). */
  clock = 0;
  /** Horizontal scale from squash and yaw, and vertical scale. */
  scaleX = 1; scaleY = 1;
  clip = ''; limb = '';
  charge = 0; charging = false;
  open = { F: false, B: false };

  private from: Pose = newPose();
  private target: Pose = newPose();
  private tmp: Pose = newPose();
  private tmp2: Pose = newPose();
  private bt = 0; private bn = 0;
  private state: Fighter['state'] | '' = '';
  private sf = 0; private t = 0;
  private move: ActiveMove | null = null;
  private mf = 0; private struck = false;
  private phase = 0;
  private lx = 0; private ly = 0; private first = true;
  private sq = 0; private sqv = 0;
  private jumps = 0; private flip = 99; private spinAcc = 0;
  private pumMax = 1;
  private hitAlt = 0; private stagger = 1;
  private pend = 0; private pendV = 0; private pvx = 0;
  private wasGround = true; private lastVy = 0;
  private P: Record<'idle' | 'walk' | 'run' | 'crouch' | 'rise' | 'peak' | 'fall' | 'helpless' | 'shield' | 'dizzy' | 'hold' | 'respawn', Pose>;
  private seed = Math.random() * 400;

  constructor(readonly art: FighterArt) {
    const s = art.style, air = { pa: s.carryAir };
    const over = (b: Pose, ...x: (Parameters<typeof apply>[1] | undefined)[]) => { const p = P({}, b); for (const q of x) if (q) apply(p, q); return p; };
    const idle = P(s.idle);
    this.P = {
      idle, walk: over(idle, s.walk), run: over(P({ lean: 20, head: -8, hy: 0.92, pa: s.carry }), s.run),
      crouch: over(S.crouch, { pa: s.carryAir }, s.crouch), rise: over(S.rise, air, s.rise), peak: over(S.peak, air, { hF: (s.fall ?? s.rise)?.hF, pa: (s.fall ?? s.rise)?.pa }), fall: over(S.fall, air, s.fall),
      helpless: over(S.helpless, s.helpless), shield: over(S.shield, s.shield), dizzy: over(P({ hy: 0.9, lean: 14, head: 20, hF: [-0.1, -0.9], hB: [0.25, -0.9], pa: -22 }), s.dizzy),
      hold: over(S.hold, s.hold), respawn: over(S.respawn, s.respawn),
    };
    this.chains = art.chains.map((c) => new Chain(c.spec));
    this.local = this.chains.map((c) => new Float64Array(c.n * 2));
    this.pose.set(idle);
  }

  update(f: Fighter, world: World, x: number, y: number, dt: number): void {
    const frozen = !!world.timestop && world.timestop.ticks > 0 && world.timestop.owner !== f.id;
    const stop = f.hitstop > 0 || frozen;
    const h = stop ? 0 : Math.min(dt, 4);
    this.clock += h;
    if (this.first) { this.lx = x; this.ly = y; this.jumps = f.jumps; }
    let dx = x - this.lx; if (Math.abs(dx) > 30 * Math.max(1, h) + 10) dx = 0; // moved by something else than legs
    this.lx = x; this.ly = y;

    // ── state change ──
    const newMove = f.state === 'attack' && f.move && (f.move !== this.move && (this.move === null || f.move.slot !== this.move.slot || f.move.frame < this.mf || f.move.from !== this.move.from));
    if (f.state !== this.state || f.sf < this.sf || newMove) {
      const rehit = f.state === 'hitstun' && f.sf < this.sf;
      if (f.state !== this.state || newMove || rehit) this.enter(f);
      this.t = Math.max(0, f.sf - 1);
    }
    this.sf = f.sf;
    if (f.move) { this.move = f.move; } else this.move = null;
    this.t = clamp(this.t + h, f.sf - 1, f.sf);

    // ── target pose ──
    const g = this.target;
    this.reach.w = 0; this.reach.limb = 'none'; this.reach.keepHand = false;
    this.clip = ''; this.limb = ''; this.charging = false; this.charge = 0;
    this.open.F = false; this.open.B = false;
    this.face = 'neutral';
    this.evaluate(f, world, g, dx, h);

    // air jump flourish on top of whatever is going on in the air
    if (!f.grounded && f.state === 'air' && (f.jumps < this.jumps || f.v.jumped > 0 && f.v.jumped < 3 && this.flip > 3)) this.flip = 0;
    this.jumps = f.jumps;
    if (this.flip < 24 && f.state === 'air') {
      this.flip += h;
      const u = smooth(this.flip / 22), k = Math.sin(clamp(this.flip / 22, 0, 1) * Math.PI);
      if (this.art.style.airJump === 'twirl') { g[K.yaw] += 360 * u; g[K.hFx] += (0.1 - g[K.hFx]) * k * 0.7; g[K.hFy] += (0.6 - g[K.hFy]) * k * 0.7; g[K.pa] += (95 - g[K.pa]) * k; }
      else { lerpPose(g, g, S.tuck, k * 0.85); g[K.hy] = Math.max(0.8, g[K.hy]); g[K.rot] += 360 * u; }
    } else if (f.state !== 'air') this.flip = 99;

    // ── blend ──
    const p = this.pose;
    if (this.bt < this.bn) {
      this.bt += h;
      const u = outCubic(this.bt / this.bn);
      lerpPose(p, this.from, g, u);
    } else p.set(g);

    this.pendulum(f, h);

    // ── squash and stretch ──
    if (!this.wasGround && f.grounded && f.state !== 'ledge') { this.sq = -clamp(0.06 + Math.abs(this.lastVy) * 0.012, 0.08, 0.24); this.sqv = 0; }
    if (this.wasGround && !f.grounded && f.vy < -3) { this.sq = 0.17; this.sqv = 0; }
    this.wasGround = f.grounded; if (!f.grounded) this.lastVy = f.vy;
    // Whole-tick steps at most: one long step makes the spring explode when a phone drops frames.
    for (let r = h; r > 0; r -= 1) { const q = Math.min(1, r); this.sqv += (-this.sq * 0.16 - this.sqv * 0.32) * q; this.sq += this.sqv * q; }
    this.sq = clamp(this.sq, -0.3, 0.3);
    const st = this.sq + (f.grounded || f.state === 'tumble' ? 0 : clamp(Math.abs(f.vy) - 6, 0, 14) * 0.005);
    const yaw = Math.cos((p[K.yaw] * Math.PI) / 180), ys = Math.abs(yaw) < TURN ? (yaw < 0 ? -TURN : TURN) : yaw;
    this.scaleY = p[K.sy] * (1 + st); this.scaleX = p[K.sx] * (1 - st * 0.7) * ys;

    this.reach.ground = f.grounded;
    solve(this.foreshorten(p, Math.abs(yaw)), this.art.pr, this.j, this.reach);
    this.smear(f, h);

    // ── cloth ──
    const fl = f.grounded ? y - 1 : 1e9, sx = f.facing * this.scaleX;
    for (let i = 0; i < this.chains.length; i++) {
      const c = this.chains[i], a = this.art.chains[i], q = a.at(this.j), l = this.local[i];
      if (this.first) c.reset();
      c.step(x + q[0] * sx, y + q[1] * this.scaleY, f.facing, a.ang(this.j), h, fl, Math.sin(this.clock * 0.045 + i) * 0.03 - f.facing * 0.02);
      for (let k = 0; k < c.n; k++) { l[k * 2] = (c.x[k] - x) / sx; l[k * 2 + 1] = (c.y[k] - y) / this.scaleY; }
    }

    // blinking
    const b = (this.clock + this.seed) % 170;
    this.blink = b < 5 || (b > 12 && b < 16) ? 1 : 0;
    this.first = false;
  }

  /** Halfway through a turn hands, feet and weapon point at the viewer: pull them in and square the shoulders. */
  private foreshorten(p: Pose, c: number): Pose {
    if (c >= TURN) return p;
    const q = this.turned, k = 0.3 + 0.7 * (c / TURN); q.set(p);
    for (const i of [K.hFx, K.hBx, K.fFx, K.fBx, K.tw, K.htw]) q[i] *= k;
    q[K.grip] -= (1 - k) * 0.45;
    return q;
  }
  private turned: Pose = newPose();

  /** Forget motion history (new match). */
  reset(): void { this.first = true; this.trail.length = 0; this.state = ''; }

  private enter(f: Fighter): void {
    const prev = this.state;
    this.from.set(this.pose);
    // unwind spins so blends take the short way round
    this.from[K.rot] = ((((this.from[K.rot] + 180) % 360) + 360) % 360) - 180;
    this.from[K.yaw] = ((((this.from[K.yaw] + 180) % 360) + 360) % 360) - 180;
    this.bt = 0;
    this.bn = this.first ? 0 : BLEND[f.state] ?? 4;
    if (f.state === 'attack' && f.move) {
      const { fa } = timing(f.move);
      this.bn = Math.min(4, Math.max(0, fa - 1.5));
      this.struck = f.move.frame >= fa; this.trail.length = 0;
      this.mf = f.move.frame;
    }
    if (f.state === 'hitstun') { this.hitAlt++; this.stagger = this.hitAlt % 2 ? 1 : -1; }
    if (f.state === 'tumble' && prev !== 'tumble') this.spinAcc = this.pose[K.rot];
    if (f.state !== 'attack') this.trail.length = 0;
    if (f.state === 'run' && prev !== 'dash') this.phase = 0.1;
    if (f.state === 'dash') this.phase = 0.05;
    if (prev !== 'walk' && prev !== 'dash' && prev !== 'run') this.gv = Math.abs(f.vx);
    if (f.state === 'respawn') for (const c of this.chains) c.reset();
    this.state = f.state;
  }

  // ───────────────────────────── states ─────────────────────────────

  private idle(g: Pose): void {
    const s = this.art.style, b = Math.sin((this.clock / s.breathT) * Math.PI * 2);
    g.set(this.P.idle);
    g[K.hy] -= s.breath * (0.5 - 0.5 * b); g[K.bend] += b * 1.2; g[K.hFy] += b * 0.018; g[K.hBy] += b * 0.02;
    s.idleFn?.(g, this.clock);
  }

  private air(g: Pose, f: Fighter): void {
    const F = f.def.stats.fall, v = clamp(1 + f.vy / (F * 0.7), 0, 1), w = clamp((f.vy - 1) / (F * 0.55), 0, 1);
    lerpPose(g, this.P.rise, this.P.peak, smooth(v));
    lerpPose(g, g, this.P.fall, smooth(w));
    if (f.fastfall) lerpPose(g, g, S.fastfall, 0.7);
    const flap = Math.sin(this.clock * 0.55) * w;
    g[K.hFy] += flap * 0.05; g[K.hBy] -= flap * 0.05;
    const drift = clamp(f.vx * f.facing, -6, 6);
    g[K.lean] += drift * 1.6;
  }

  /**
   * Walk or run cycle driven by distance travelled. Stride length and time off the ground both grow with speed so a cycle never
   * gets shorter than about `ticks`, and a planted foot moves back exactly as fast as the body moves on. Returns the body's
   * bob: 1 over the planted foot, -1 in mid flight.
   */
  private stride(g: Pose, mv: number, h: number, H: number, base: number, ticks: number, lift: number, kick: number): number {
    if (h > 0) this.gv += (Math.abs(mv) / h - this.gv) * (1 - Math.pow(0.72, h));
    const q = Math.max(0.02, (this.gv * ticks) / (2 * H)), half = clamp(q * 0.36, base, 0.6), duty = clamp(half / q, 0.26, 0.5);
    // Whichever foot is down stays exactly where it is, even while the stride is changing.
    const t0 = this.phase - Math.floor(this.phase), on = t0 < this.gd ? 0 : t0 >= 0.5 && t0 - 0.5 < this.gd ? 0.5 : -1;
    if (on >= 0 && mv > 0) {
      const at = this.gh * (1 - (2 * (t0 - on)) / this.gd) - mv / H, t = clamp((duty * (1 - at / half)) / 2, 0, 0.5);
      this.phase = Math.floor(this.phase) + on + t;
    } else this.phase += (duty * mv) / (2 * half * H);
    this.gh = half; this.gd = duty;
    gait(g, this.phase, half, lift, kick, duty);
    return Math.cos((this.phase - duty / 2) * Math.PI * 4);
  }
  /** Smoothed ground speed in units per tick, and the stride in use: half length and share of the cycle a foot is down. */
  private gv = 0; private gh = 0.4; private gd = 0.5;

  private neutral(g: Pose, f: Fighter): void { if (f.grounded) this.idle(g); else this.air(g, f); }

  private evaluate(f: Fighter, world: World, g: Pose, dx: number, h: number): void {
    const t = this.t, u = f.dur > 0 ? clamp(t / f.dur, 0, 1) : clamp(t / 20, 0, 1), st = this.art.style, H = this.art.pr.hip;
    const mv = f.facing * dx;
    switch (f.state) {
      case 'idle': this.idle(g); break;
      case 'walk': {
        g.set(this.P.walk);
        const b = this.stride(g, mv, h, H, st.stride, 21, 0.12, 0.02), brisk = clamp((this.gv - 4) / 5, 0, 1);
        g[K.hy] = 0.955 - brisk * 0.045 - b * (0.012 + st.bounce * 0.5 + brisk * 0.016); g[K.lean] += brisk * 5;
        g[K.tw] += Math.cos(this.phase * Math.PI * 2) * -0.18; g[K.hBx] += Math.cos(this.phase * Math.PI * 2) * 0.16; g[K.hFx] -= Math.cos(this.phase * Math.PI * 2) * 0.06;
        g[K.lean] += clamp(f.vx * f.facing, -4, 4) * 0.8;
        break;
      }
      case 'dash': case 'run': {
        g.set(this.P.run);
        const b = -this.stride(g, mv, h, H, 0.4, 16.5, 0.2, 0.34), c = Math.cos(this.phase * Math.PI * 2);
        g[K.hy] = 0.875 + b * 0.04; g[K.tw] -= c * 0.55; g[K.bend] += b * 2;
        g[K.hBx] += c * 0.62; g[K.hBy] += Math.max(0, c) * 0.3; g[K.hFx] -= c * 0.14; g[K.hFy] -= Math.min(0, c) * 0.08;
        if (f.state === 'dash') { const k = 1 - clamp(t / 9, 0, 1); g[K.lean] += 16 * k; g[K.hx] += 0.1 * k; g[K.hy] -= 0.12 * k; g[K.head] -= 10 * k; }
        this.face = 'neutral';
        break;
      }
      case 'brake': g.set(S.brake); g[K.pa] = st.carry; break;
      case 'crouch': g.set(this.P.crouch); g[K.hy] += Math.sin(this.clock * 0.06) * 0.008; break;
      case 'jumpsquat': g.set(S.jumpsquat); g[K.pa] = st.carry; break;
      case 'air': this.air(g, f); break;
      case 'land': {
        this.idle(g);
        const k = 1 - smooth(u); lerpPose(g, g, S.jumpsquat, 0.25 + k * 0.6);
        g[K.hy] = 0.95 - 0.34 * k; g[K.pa] = this.P.idle[K.pa] * (1 - k) + st.carry * k;
        break;
      }
      case 'helpless': {
        g.set(this.P.helpless); const q = this.clock * 0.4;
        g[K.hFy] += Math.sin(q) * 0.08; g[K.hBy] += Math.sin(q + 2) * 0.08; g[K.fFx] += Math.sin(q * 0.7) * 0.05; g[K.lean] += Math.sin(q * 0.35) * 5; g[K.rot] += Math.sin(q * 0.35) * 7; this.face = 'hurt'; this.open.B = true;
        break;
      }
      case 'shield': case 'shieldstun': {
        g.set(this.P.shield); g[K.hy] += Math.sin(this.clock * 0.12) * 0.006;
        if (f.state === 'shieldstun') { const k = 1 - smooth(u); g[K.hx] -= 0.09 * k; g[K.lean] -= 11 * k; g[K.hFx] -= 0.12 * k; g[K.hy] -= 0.05 * k; }
        this.face = f.state === 'shieldstun' ? 'effort' : 'neutral'; this.open.B = true;
        break;
      }
      case 'dizzy': {
        g.set(this.P.dizzy); const q = this.clock * 0.09;
        g[K.hx] = Math.sin(q) * 0.09; g[K.lean] += Math.cos(q) * 9; g[K.head] += Math.sin(q * 1.0 + 1) * 14; g[K.hFx] += Math.sin(q + 1.4) * 0.12; g[K.hBx] += Math.sin(q + 1) * 0.14;
        this.face = 'dizzy'; this.open.B = true; break;
      }
      case 'spotdodge': {
        this.idle(g); const k = Math.sin(clamp(u * 1.15, 0, 1) * Math.PI); lerpPose(g, g, S.spotdodge, smooth(k * 1.6)); g[K.pa] = st.carry * smooth(k * 1.6) + g[K.pa] * (1 - smooth(k * 1.6)); break;
      }
      case 'roll': case 'getuproll': case 'techroll': case 'ledgeroll': {
        const dir = f.vx * f.facing < -0.05 ? -1 : 1;
        this.idle(g);
        const k = smooth(Math.min(u / 0.16, (1 - u) / 0.22));
        lerpPose(g, f.state === 'getuproll' && u < 0.3 ? S.lying : g, S.tuck, k);
        g[K.hy] = g[K.hy] * (1 - k) + 0.44 * k;
        g[K.pa] = st.carry * k + g[K.pa] * (1 - k);
        g[K.rot] = 360 * dir * smooth(clamp((u - 0.06) / 0.8, 0, 1)); break;
      }
      case 'airdodge': {
        this.air(g, f); const k = smooth(Math.min(u / 0.12, (1 - u) / 0.3)); lerpPose(g, g, S.airdodge, k); g[K.pa] = st.carry * k + g[K.pa] * (1 - k); g[K.yaw] = 360 * smooth(clamp(u / 0.6, 0, 1)); break;
      }
      case 'hold': g.set(this.P.hold); g[K.hy] += Math.sin(this.clock * 0.1) * 0.008; g[K.hBx] += Math.sin(this.clock * 0.17) * 0.015; this.face = 'smug';
        if (f.v.pummel > 0) { // a knee to the ribs
          this.pumMax = Math.max(this.pumMax, f.v.pummel);
          const q = 1 - f.v.pummel / this.pumMax, k = q < 0.12 ? q / 0.12 : 1 - smooth((q - 0.2) / 0.5);
          g[K.lean] -= 12 * k; g[K.hx] += 0.1 * k; g[K.fFx] += 0.75 * k; g[K.fFy] += 0.55 * k; g[K.aF] += 20 * k; g[K.hBx] -= 0.14 * k; this.face = 'effort';
        }
        break;
      case 'held': {
        g.set(S.held); const q = this.clock * 0.5; g[K.fFx] += Math.sin(q) * 0.1; g[K.fBx] -= Math.sin(q) * 0.1; g[K.lean] += Math.sin(q * 0.6) * 3; this.face = 'hurt'; break;
      }
      case 'hitstun': this.reelPose(g, f, u); break;
      case 'tumble': {
        g.set(S.tumble);
        const dir = (Math.abs(f.kx) > 0.4 ? f.kx : f.vx) * f.facing >= 0 ? 1 : -1;
        this.spinAcc += dir * clamp(Math.hypot(f.kx, f.ky) * 1.1 + 5, 5, 22) * h;
        g[K.rot] = this.spinAcc; const q = this.clock * 0.35;
        g[K.hFx] += Math.sin(q) * 0.12; g[K.hBy] += Math.cos(q) * 0.12; g[K.fFx] += Math.sin(q + 1) * 0.08; g[K.fBy] += Math.cos(q + 2) * 0.07;
        this.face = 'hurt'; this.open.B = true; break;
      }
      case 'knockdown': { g.set(S.lying); const k = Math.exp(-t * 0.18) * Math.abs(Math.sin(t * 0.32)); g[K.py] = k * 12; g[K.fBy] += k * 0.3; g[K.hBy] += k * 0.3 - 0.7 * smooth(t / 12); g[K.hBx] += 0.35 * smooth(t / 12); this.face = t < 24 ? 'hurt' : 'calm'; this.open.B = true; break; }
      case 'getup': {
        if (u < 0.4) lerpPose(g, S.lying, S.getupA, smooth(u / 0.4));
        else if (u < 0.7) lerpPose(g, S.getupA, S.getupB, smooth((u - 0.4) / 0.3));
        else { this.idle(this.tmp); lerpPose(g, S.getupB, this.tmp, smooth((u - 0.7) / 0.3)); }
        this.face = 'effort'; break;
      }
      case 'tech': { this.idle(this.tmp); lerpPose(g, S.tech, this.tmp, smooth((u - 0.4) / 0.6)); this.face = 'effort'; break; }
      case 'ledge': this.ledgePose(g, f); break;
      case 'ledgeclimb': {
        // Sim moves the feet; we go from hanging to a crouch to standing.
        this.idle(this.tmp);
        if (u < 0.45) { this.ledgePose(this.tmp2, f); lerpPose(g, this.tmp2, S.climbA, smooth(u / 0.45)); }
        else if (u < 0.75) lerpPose(g, S.climbA, S.getupB, smooth((u - 0.45) / 0.3));
        else lerpPose(g, S.getupB, this.tmp, smooth((u - 0.75) / 0.25));
        this.face = 'effort'; break;
      }
      case 'reel': {
        g.set(S.reel);
        const a = Math.atan2(-(f.vy + f.ky), Math.abs((f.vx + f.kx)) + 0.01) * 57.3;
        const fwd = (f.vx + f.kx) * f.facing >= -0.1;
        if (fwd) g[K.rot] = clamp(-a * 0.6, -60, 40); else { g.set(S.reelBack); g[K.fFx] = 0.5; g[K.fFy] = 0.3; g[K.fBx] = 0.7; g[K.fBy] = 0.35; this.face = 'hurt'; }
        break;
      }
      case 'respawn': g.set(this.P.respawn); { const b = Math.sin(this.clock * 0.05); g[K.hy] += b * 0.006; } this.face = 'neutral'; break;
      case 'taunt': this.idle(g); st.taunt(g, t, f.v.taunts || 1); this.face = 'smug'; this.open.B = true; break;
      case 'win': this.idle(g); st.win(g, t < 1 ? t : this.t + (this.clock % 1)); this.face = 'smug'; break;
      case 'lose': this.idle(g); st.lose(g, this.t); this.face = 'calm'; break;
      case 'attack': if (f.move) this.attack(g, f, f.move, world, h); else this.neutral(g, f); break;
      default: this.neutral(g, f);
    }
  }

  private reelPose(g: Pose, f: Fighter, u: number): void {
    let kx = f.kx, ky = f.ky;
    if (f.pending) { const a = (f.pending.angle * Math.PI) / 180; kx = Math.cos(a) * f.pending.launch * f.pending.dir; ky = -Math.sin(a) * f.pending.launch; }
    const l = Math.hypot(kx, ky), fwd = kx * f.facing;
    let q = S.reelBack;
    if (ky < -Math.abs(kx) * 1.15) q = S.reelUp;
    else if (ky > Math.abs(kx) * 0.8) q = S.reelGut;
    else if (fwd > 0.2) q = S.reelFwd;
    else if (this.stagger < 0) q = S.reelGut;
    this.neutral(this.tmp, f);
    const power = clamp(0.62 + Math.max(l, f.launched || 0) * 0.05, 0.62, 1.12);
    const back = f.grounded ? 1 - smooth((u - 0.45) / 0.55) : 1 - 0.4 * smooth((u - 0.6) / 0.4);
    lerpPose(g, this.tmp, q, power * back);
    if (!f.grounded) { // legs trail the launch
      const s = clamp(fwd * 0.06, -0.5, 0.5); g[K.fFx] -= s * 0.8; g[K.fBx] -= s * 0.6; g[K.fFy] += 0.12; g[K.fBy] += 0.2; g[K.aF] = 40; g[K.aB] = 20;
      g[K.rot] += clamp(fwd * 1.6, -24, 24) * Math.min(1, this.t / 6);
    }
    this.face = 'hurt'; this.open.B = true;
  }

  /** Far hand on the corner, weapon hanging from the near one, body just outside the wall. The face stays clear. */
  private ledgePose(g: Pose, f: Fighter): void {
    const pr = this.art.pr, sw = Math.sin(this.clock * 0.05) * 0.03;
    apply(g, { hx: -0.1 + sw, hy: 0.99, rot: 0, lean: -6, bend: -6, head: -14, tw: -0.3, hF: [-0.42 + sw, -0.72], htw: 0, eF: 1, eB: -0.5, kF: 1, kB: 1, fF: [-0.16 + sw * 2, -0.02], fB: [0.06 + sw * 1.4, 0.16], aF: 60, aB: 50, two: 0, sx: 1, sy: 1, px: 0, py: 0, grip: -0.1, yaw: 0, pa: -112 + sw * 120 });
    const w0 = this.reach.w; this.reach.w = 0;
    solve(g, pr, this.j, this.reach); this.reach.w = w0;
    const cx = f.def.stats.width * 0.42 + 3, cy = -f.def.stats.height * 0.98 - 1, AL = pr.upper + pr.fore;
    g[K.hBx] = (cx + 3 - this.j.shB[0]) / AL; g[K.hBy] = -(cy - this.j.shB[1]) / AL;
  }

  // ───────────────────────────── attacks ─────────────────────────────

  /** A long weapon cannot point at its owner's own ribs: fade the pull out when the target is inside the grip. */
  private near(limb: string): number {
    if (limb !== 'prop') return 1;
    const pr = this.art.pr, d = Math.hypot(this.reach.x, this.reach.y + pr.hip + pr.torso * 0.8);
    return smooth((d - pr.propMin * 0.45) / (pr.propMin * 0.5));
  }

  /** Hits on both sides of the body: turn the figure so the limb points at the live one. */
  private turnToHit(g: Pose, hits: HitDef[]): void {
    let xm = 1; for (const h of hits) xm = Math.max(xm, Math.abs(h.x), Math.abs(h.x2 ?? 0));
    const c = clamp(this.reach.x / xm, -1, 1);
    g[K.yaw] = (Math.acos(c) * 180) / Math.PI;
    this.reach.x = (Math.max(0.45, Math.abs(c)) * xm) / Math.max(TURN, Math.abs(c));
    if (this.reach.y > -45) this.reach.y += 9 * (1 - c * c); // passing in front of the feet, so nearer the viewer
  }

  /** Live hitbox centre at frame fr, in fighter space: the one furthest from the body. Between hits it glides to the next. */
  private liveHit(hits: HitDef[], fr: number, limb: string): boolean {
    let best: HitDef | null = null, prev: HitDef | null = null, next: HitDef | null = null, score = -1e9;
    const ry = limb[0] === 'f' ? -this.art.pr.hip : -(this.art.pr.hip + this.art.pr.torso);
    for (const q of hits) {
      if (fr >= q.from - 0.01 && fr <= q.to + 0.99) {
        const s = Math.hypot(q.x, q.y - ry) + (q.x > 0 ? 8 : 0); if (s > score) { score = s; best = q; }
      } else if (q.to < fr) { if (!prev || q.to > prev.to) prev = q; } else if (!next || q.from < next.from) next = q;
    }
    // A hitbox wrapped round the body is not something to point at: let the pose carry it.
    const src = best ?? prev ?? next;
    if (!src || Math.hypot(src.x, (src.y - ry) * 0.8) < src.r * 1.05) return false;
    const r = this.reach;
    if (best) {
      const u = best.to > best.from ? clamp((fr - best.from) / (best.to - best.from), 0, 1) : 0;
      r.x = best.x + ((best.x2 ?? best.x) - best.x) * u; r.y = best.y + ((best.y2 ?? best.y) - best.y) * u; this.trailR = best.r;
      return true;
    }
    if (prev && next) {
      const u = clamp((fr - prev.to) / (next.from - prev.to), 0, 1), px = prev.x2 ?? prev.x, py = prev.y2 ?? prev.y;
      r.x = px + (next.x - px) * u; r.y = py + (next.y - py) * u; return true;
    }
    if (prev) { r.x = prev.x2 ?? prev.x; r.y = prev.y2 ?? prev.y; return true; }
    if (next) { r.x = next.x; r.y = next.y; this.trailR = next.r; return true; }
    return false;
  }
  private trailR = 14;

  private sided(out: Pose, src: Pose, c: Clip, limb: string): Pose {
    const hands = (c.by === 'handF' || c.by === 'prop') && limb === 'handB' || c.by === 'handB' && (limb === 'handF' || limb === 'prop');
    const feet = c.by === 'footF' && limb === 'footB' || c.by === 'footB' && limb === 'footF';
    swapSides(out, src, hands, feet);
    if (limb !== 'prop' && c.by === 'prop' || hands) out[K.two] = 0;
    if (hands && limb === 'handB') out[K.pa] = this.art.style.carry; // weapon rests while the other hand works
    if (this.art.dangle && (limb[0] === 'h' || limb[0] === 'f') && Math.abs(out[K.hFy]) < 0.7) out[K.pa] = limb[0] === 'h' && !hands ? -98 : 150;
    return out;
  }

  private attack(g: Pose, f: Fighter, m: ActiveMove, world: World, h: number): void {
    const def = m.def, gone = !!m.v.flown, limb = gone || m.v.shatter ? 'none' as const : def.anim.limb, tm = timing(m);
    const c = gone ? clipFor('whirl', 'gone') : m.v.shatter ? CLIPS.castdown : this.art.style.clips?.[def.anim.clip] ?? clipFor(def.anim.clip, limb, m.hits[0]?.y);
    this.clip = def.anim.clip; this.limb = limb;
    // continuous frame
    this.mfC = clamp((this.mf <= m.frame ? this.mfC : m.frame - 1) + h, m.frame - 1, m.frame); this.mf = m.frame;
    const fr = f.hitstop > 0 ? m.frame : this.mfC;
    const { fa, la, total } = tm;
    const w = this.sided(this.tmp, c.w, c, limb), s = this.sided(this.tmp2, c.s, c, limb);
    this.charge = m.charge; this.charging = m.charging;
    this.face = c.face;
    const cross = c.axis === 'yaw' && limb !== 'none' && crosses(m.hits) && (def.anim.clip === 'spin' || def.anim.clip === 'sweep' || def.anim.clip === 'slide');

    if (fr < fa - 1 + 0.001) { // windup: ease in, then a slow creep further back
      const span = Math.max(1, fa - 1), u = clamp(fr / span, 0, 1), e = outCubic(u / 0.75);
      this.neutral(g, f);
      lerpPose(g, g, w, e);
      const ext = 0.07 * u + 0.12 * m.charge;
      for (let i = 0; i < K.N; i++) g[i] += (w[i] - s[i]) * ext;
      if (m.charging) { const q = this.clock * 2.1; g[K.px] += Math.sin(q) * (0.5 + m.charge * 0.9); g[K.hFy] += Math.sin(q * 1.3) * 0.012; g[K.hBy] += Math.cos(q * 1.3) * 0.012; }
    } else if (fr <= la + 0.999 && !(la + 1 > total)) this.strikePose(g, w, s, c, fr, tm, f, m, limb, cross);
    else if (fr <= la) this.strikePose(g, w, s, c, fr, tm, f, m, limb, cross);
    else {
      const rec = Math.max(1, total - la), v = clamp((fr - la) / rec, 0, 1);
      const fol = this.sided(this.tmp, c.f, c, limb);
      this.neutral(g, f);
      const back2 = smooth((v - 0.38) / 0.62);
      // s -> f early, then f -> neutral
      const q = outCubic(v / 0.42);
      for (let i = 0; i < K.N; i++) { const k = s[i] + (fol[i] - s[i]) * q; g[i] = k + (g[i] - k) * back2; }
      if (limb !== 'none' && this.liveHit(m.hits, fr, limb)) {
        this.reach.limb = limb; this.reach.w = (1 - smooth(v / 0.34)) * this.near(limb);
        if (cross) { this.turnToHit(g, m.hits); g[K.yaw] *= 1 - back2; }
      }
      if (v > 0.75) this.face = 'neutral';
    }
    if (def.anim.spin && !cross) {
      const n = def.anim.spin, end = Math.max(la, Math.min(total, la + 3)), u = clamp((fr - (fa - 1)) / (end - fa + 1), 0, 1);
      if (c.axis === 'roll') g[K.rot] += 360 * n * u; else g[K.yaw] += 360 * n * u;
    }
    if (!f.grounded && !c.air) { // ground clip in the air: let the legs hang and tuck
      const k = fr < fa - 1 ? clamp(fr / fa, 0, 1) : fr > la ? 1 - clamp((fr - la) / (total - la), 0, 1) : 1;
      g[K.hy] += (Math.max(g[K.hy], 0.94) - g[K.hy]) * k;
      if (limb !== 'footF') { g[K.fFx] += (-0.32 - g[K.fFx]) * k * 0.8; g[K.fFy] += (0.22 - g[K.fFy]) * k; g[K.aF] = g[K.aF] * (1 - k) + 50 * k; }
      if (limb !== 'footB') { g[K.fBx] += (0.18 - g[K.fBx]) * k * 0.8; g[K.fBy] += (0.36 - g[K.fBy]) * k; g[K.aB] = g[K.aB] * (1 - k) + 25 * k; }
    }
    const cast = this.clip.startsWith('cast') || this.clip === 'ult' || this.clip === 'grab' || this.clip.startsWith('throw') || this.clip === 'rewind';
    this.open.B = cast; this.open.F = cast;
    void world;
  }
  private mfC = 0;

  private strikePose(g: Pose, w: Pose, s: Pose, c: Clip, fr: number, tm: Timing, f: Fighter, m: ActiveMove, limb: string, cross: boolean): void {
    const { fa, la } = tm;
    // A dash attack hits with the body first: the weapon stays tucked until its own hitbox is live.
    let out = fa;
    if (m.slot === 'dash' && limb === 'prop') for (const q of [...m.hits].reverse()) if (Math.abs(q.x) > 50) out = q.from;
    const k = out > fa && fr < out - 1 ? 0.3 * clamp(fr - (fa - 1), 0, 1) : out > fa ? 0.3 + 0.7 * clamp(fr - (out - 1), 0, 1) : clamp(fr - (fa - 1), 0, 1);
    lerpPose(g, w, s, k);
    if (k < 1 && out > fa) { g[K.lean] = Math.max(g[K.lean], 24); g[K.hx] = s[K.hx]; g[K.hy] = s[K.hy]; for (let i = K.fFx; i <= K.fBy; i++) g[i] = s[i]; }
    const push = clamp((fr - fa) / Math.max(2, la - fa + 1), 0, 1); // keep driving through the active frames
    g[K.lean] += 2.5 * push; g[K.hx] += 0.015 * push;
    const has = limb !== 'none' && this.liveHit(m.hits, Math.max(fr, fa), limb);
    if (has) {
      this.reach.limb = limb as Reach['limb']; this.reach.w = (k < 1 && out > fa ? 0 : k) * this.near(limb); this.reach.keepHand = m.def.anim.clip === 'whirl';
      if (cross) this.turnToHit(g, m.hits);
    }
    if (!this.struck && fr >= out - 0.35) { this.struck = true; this.seedTrail(w, s, c, limb, f, has); }
  }

  /** Sweep the limb from windup to strike and lay the arc down as an instant smear. */
  private seedTrail(w: Pose, s: Pose, c: Clip, limb: string, f: Fighter, has: boolean): void {
    this.trail.length = 0;
    if (!c.smear || limb === 'none') { this.trailW = 0; return; }
    this.trailW = clamp(this.trailR * 0.72, 6, 24) * c.smear;
    const p = newPose(), j = newJoints(), r: Reach = { ...this.reach };
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const k = i / n; lerpPose(p, w, s, k); r.w = has ? k * k * this.near(limb) : 0; r.limb = limb as Reach['limb'];
      if (!f.grounded && !c.air) p[K.hy] = Math.max(p[K.hy], 0.94);
      solve(p, this.art.pr, j, r);
      const e = endOf(j, limb); this.trail.push({ x: e[0] * this.scaleX, y: e[1] * this.scaleY, age: (1 - k) * 3.2 });
    }
    this.flung = this.clip.startsWith('throw') && limb[0] === 'h' && f.move?.def.hits.length === 1;
    if (this.flung) { // the arc of whoever is thrown: round the chest, out past the hand, ending where the hand lets go
      const T = this.trail, e = T[T.length - 1], cx = this.j.ch[0] * this.scaleX, cy = this.j.ch[1], a1 = Math.atan2(e.y - cy, e.x - cx), way = this.clip;
      const span = way === 'throwback' ? -2.9 : way === 'throwup' ? -2.3 : way === 'throwdown' ? 2.5 : 2.7, R = Math.max(74, Math.hypot(e.x - cx, e.y - cy) + 16);
      const end = way === 'throwback' && a1 < 0 ? a1 + Math.PI * 2 : a1; // over the top, never through the floor
      T.length = 0;
      for (let i = 0; i <= 14; i++) { const k = i / 14, a = end - span * (1 - k); T.push({ x: cx + Math.cos(a) * R * (0.9 + 0.1 * k), y: cy + Math.sin(a) * R * (0.9 + 0.1 * k), age: (1 - k) * 2.6 }); }
      this.trailW = 17;
    }
  }

  /** The smear is a throw's: a crescent, sharp at both ends. */
  flung = false;

  private smear(f: Fighter, h: number): void {
    const T = this.trail;
    if (!T.length) return;
    for (const q of T) q.age += h;
    if (this.reach.w > 0.9 && f.state === 'attack' && this.trailW > 0 && !this.flung) {
      const q0 = endOf(this.j, this.limb), e = [q0[0] * this.scaleX, q0[1] * this.scaleY], l = T[T.length - 1];
      const dx = e[0] - l.x, dy = e[1] - l.y, dd = Math.hypot(dx, dy);
      if (dd > 2) {
        const q = T[Math.max(0, T.length - 3)], qx = l.x - q.x, qy = l.y - q.y;
        if (qx * dx + qy * dy < 0.1 * Math.hypot(qx, qy) * dd) T.splice(0, T.length - 1); // sharp turn: start a new stroke
        const n = Math.min(6, Math.ceil(dd / 14)), x0 = l.x, y0 = l.y, a0 = l.age;
        for (let i = 1; i <= n; i++) T.push({ x: x0 + (dx * i) / n, y: y0 + (dy * i) / n, age: a0 * (1 - i / n) });
      } else { l.x = e[0]; l.y = e[1]; l.age = 0; }
    }
    let k = 0; while (k < T.length && T[k].age > 6) k++;
    if (k) T.splice(0, k);
  }

  // ───────────────────────────── hanging weapon ─────────────────────────────

  private pendulum(f: Fighter, h: number): void {
    if (!this.art.dangle) return;
    const ax = clamp((f.vx + f.kx) * f.facing - this.pvx, -5, 5); this.pvx = (f.vx + f.kx) * f.facing;
    if (f.state === 'attack' && this.clip && !(this.clip === 'none')) { this.pend = clamp(this.pose[K.pa] + 90, -150, 150); this.pendV = 0; return; }
    if (h > 0) {
      const drag = clamp(-this.pvx * 5.5 + (f.grounded ? 0 : -f.vy * 1.5), -85, 85);
      this.pendV = clamp(this.pendV - ax * 2.2, -24, 24);
      for (let r = h; r > 0; r -= 1) { const q = Math.min(1, r); this.pendV = (this.pendV - (this.pend - drag) * 0.035 * q) * Math.pow(0.9, q); this.pend = clamp(this.pend + this.pendV * q, -140, 140); }
    }
    const keep = f.grounded || f.state === 'reel' ? 0 : 1;
    this.pose[K.pa] = this.pose[K.pa] * (1 - keep) + (-90 + this.pend + this.pose[K.rot]) * keep;
    if (!keep) this.pend *= Math.pow(0.9, h);
  }
}

function crosses(hits: HitDef[]): boolean {
  let lo = 0, hi = 0;
  for (const h of hits) { lo = Math.min(lo, h.x, h.x2 ?? h.x); hi = Math.max(hi, h.x, h.x2 ?? h.x); }
  return lo < -36 && hi > 36;
}

export function endOf(j: Joints, limb: string): [number, number] {
  return limb === 'handF' ? j.haF : limb === 'handB' ? j.haB : limb === 'footF' ? j.anF : limb === 'footB' ? j.anB : limb === 'prop' ? j.tip : j.ch;
}

/** Active window of a move. Moves without hitboxes use their params or a sensible slice of the total. */
export function timing(m: ActiveMove): Timing {
  const d = m.def;
  if (m.v.flown) { const l = d.params?.loop ?? 10; return { fa: l + 1, la: l + 7, total: Math.max(m.total, l + 8) }; }
  let fa = 1e9, la = 0;
  for (const h of m.hits) { if (h.from < fa) fa = h.from; if (h.to > la) la = h.to; }
  if (la === 0) {
    const p = d.params ?? {};
    const at = (m.v.shatter ? p.shatterAt : 0) || (p.at ?? p.fire ?? p.spawn ?? p.release ?? p.start ?? d.release ?? 0);
    fa = at > 0 ? at : Math.max(2, Math.round(m.total * 0.32)); la = Math.min(m.total - 1, fa + Math.max(3, Math.round(m.total * 0.16)));
  }
  la = Math.min(la, m.total);
  return { fa, la, total: Math.max(m.total, la + 1) };
}
