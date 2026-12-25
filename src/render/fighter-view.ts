/** One drawable fighter: animator + cloth + the character's drawing code. */
import type { Fighter, FighterId, World } from '../sim/types';
import type { FighterDrawOpts, FighterView, JointName } from './api';
import { Animator } from './animator';
import { INK } from './cel';
import { ART } from './fighters';
import { addCurve, curve, Painter, type Pt, type Tint } from './fighters/paint';
import type { DrawState } from './fighters/parts';
import { OWNER_FX, PALETTES } from './palette';

let scratch: HTMLCanvasElement | null = null;
const painter = new Painter();
/**
 * Draw rigid pieces from cached bitmaps instead of vectors. Off by default: in software rendering it saves about 14% of the
 * drawing time, but it adds about 0.5 ms of script per frame and up to 20 MB, and nobody has measured it on a phone's GPU yet.
 */
export function setStamps(on: boolean): void { painter.cache = on; }

export function createFighterView(char: FighterId, palette: number): FighterView {
  const art = ART[char], pal = PALETTES[char][((palette % 4) + 4) % 4], fx = OWNER_FX[char];
  const an = new Animator(art);
  const d: DrawState = { j: an.j, pose: an.pose, t: 0, face: 'neutral', blink: 0, chains: an.local, bare: false, open: an.open, state: 'idle', clip: '', limb: '', taunt: -1, taunts: 0, mirrored: false };
  let X = 0, Y = 0, facing = 1, tint: Tint = 'none', flash = 0, wasStop = false, shake = 0, tick = 0, dead = false, bare = false;

  function update(f: Fighter, world: World, x: number, y: number, dt: number): void {
    dead = f.state === 'dead';
    if (dead) { an.reset(); return; }
    an.update(f, world, x, y, dt);
    X = x; Y = y; facing = f.facing; tick += dt;
    const hit = f.hitstop > 0 && f.stopVictim;
    if (hit && !wasStop) flash = 2.2;
    wasStop = hit;
    flash = Math.max(0, flash - dt);
    shake = hit ? (Math.floor(tick * 0.5) % 2 ? 1 : -1) * Math.min(3.4, 1.4 + f.hitstop * 0.14) : 0;
    const frozen = !!world.timestop && world.timestop.ticks > 0 && world.timestop.owner !== f.id;
    const dodge = f.state === 'spotdodge' || f.state === 'roll' || f.state === 'airdodge' || f.state === 'techroll' || f.state === 'tech' || f.state === 'getuproll' || f.state === 'ledgeroll';
    const inv = f.invuln > 0 && world.phase !== 'end' && f.state !== 'win' && f.state !== 'lose';
    tint = flash > 0 ? 'flash' : frozen ? 'frozen' : inv && (dodge || Math.floor(tick / 4) % 2 === 0) ? 'invuln' : f.state === 'helpless' ? 'spent' : 'none';
    bare = false;
    for (const e of world.entities) if (e.kind === 'anchor' && e.owner === f.id && !e.dead && char === 'ballast') bare = true;
    d.taunt = f.state === 'taunt' ? f.sf : -1; d.taunts = f.v.taunts || 0; d.mirrored = f.facing * an.scaleX < 0;
    d.t = an.clock; d.face = an.face; d.blink = an.blink; d.state = f.state; d.clip = an.clip; d.limb = an.limb;
  }

  function figure(ctx: CanvasRenderingContext2D, opts?: FighterDrawOpts): void {
    ctx.save();
    ctx.translate(X + shake, Y);
    if (!opts?.flat) { ctx.save(); ctx.scale(facing, 1); smear(ctx); ctx.restore(); }
    ctx.scale(facing * an.scaleX, an.scaleY);
    const z = Math.hypot(ctx.getTransform().c, ctx.getTransform().d);
    painter.begin(ctx, z > 2.2 ? 2 : z < 0.8 ? 0 : 1, z > 2.2 ? 0.8 : 1);
    d.bare = bare || !!opts?.bare;
    art.draw(painter, d, pal.m);
    painter.flush(ctx, tint, opts?.flat);
    if (!opts?.flat) glint(ctx);
    ctx.restore();
  }

  function smear(ctx: CanvasRenderingContext2D): void {
    const T = an.trail, W = an.trailW;
    if (T.length < 3 || W <= 0) return;
    const n = T.length, xs = T.map((q) => q.x), ys = T.map((q) => q.y), at: number[] = [0];
    for (let r = 0; r < 8; r++) for (let i = 1, ax = xs[0], ay = ys[0]; i < n - 1; i++) { const x = (ax + xs[i] * 2 + xs[i + 1]) / 4, y = (ay + ys[i] * 2 + ys[i + 1]) / 4; ax = xs[i]; ay = ys[i]; xs[i] = x; ys[i] = y; }
    let len = 0, turn = 0;
    for (let i = 1; i < n; i++) { len += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]); at.push(len); if (i > 1) turn += (xs[i - 1] - xs[i - 2]) * (ys[i] - ys[i - 1]) - (ys[i - 1] - ys[i - 2]) * (xs[i] - xs[i - 1]); }
    if (len < 14) return;
    const L: Pt[] = [], R: Pt[] = [], C: Pt[] = [], side = turn > 0 ? -1 : 1, fade = Math.max(0, 1 - T[n - 1].age / 6);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = xs[b] - xs[a], dy = ys[b] - ys[a], l = Math.hypot(dx, dy) || 1;
      const u = at[i] / len, w = W * fade * Math.pow(u, 0.8) * (an.flung ? 1.15 * (1 - u ** 7) : 1), nx = (-dy / l) * side, ny = (dx / l) * side, k = i === 0 || i === n - 1 ? 1 : 0;
      L.push([xs[i] + nx * w, ys[i] + ny * w, k] as Pt); R.push([xs[i] - nx * w, ys[i] - ny * w, k] as Pt); C.push([xs[i] + nx * w * 0.25, ys[i] + ny * w * 0.25] as Pt);
    }
    const path = curve(L.concat(R.slice().reverse()));
    ctx.lineJoin = 'round'; ctx.lineWidth = 4.4; ctx.strokeStyle = INK; ctx.stroke(path);
    ctx.fillStyle = fx.main; ctx.fill(path);
    const core = new Path2D();
    const from = Math.min(n - 2, Math.floor(n * 0.3));
    addCurve(core, C.slice(from).concat(L.slice(from).map((q) => [q[0], q[1]] as Pt).reverse()));
    ctx.save(); ctx.clip(path); ctx.fillStyle = fx.light; ctx.fill(core); ctx.restore();
  }

  function glint(ctx: CanvasRenderingContext2D): void {
    if (!an.charging) return;
    const e = an.limb === 'prop' ? an.j.tip : an.limb === 'handB' ? an.j.haB : an.limb === 'footF' ? an.j.anF : an.limb === 'footB' ? an.j.anB : an.j.haF;
    const ph = (an.clock % 16) / 16, r = (5 + 9 * an.charge) * Math.sin(ph * Math.PI);
    if (r < 1) return;
    const p = new Path2D();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + ph, q = i % 2 ? r * 0.28 : r * (i % 4 ? 0.7 : 1.2); if (i) p.lineTo(e[0] + Math.cos(a) * q, e[1] + Math.sin(a) * q); else p.moveTo(e[0] + Math.cos(a) * q, e[1] + Math.sin(a) * q); }
    p.closePath(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(p); ctx.fillStyle = an.charge > 0.98 ? '#ffffff' : fx.light; ctx.fill(p);
  }

  return {
    update,
    draw(ctx, opts) {
      if (dead) return;
      const alpha = opts?.alpha ?? 1;
      if (alpha >= 1) { figure(ctx, opts); return; }
      if (alpha <= 0) return;
      // Compose off screen so overlapping parts do not show through each other.
      const m = ctx.getTransform(), z = Math.hypot(m.a, m.b), R = 190 * z, size = Math.ceil(R * 2);
      scratch ??= document.createElement('canvas');
      if (scratch.width < size) scratch.width = scratch.height = size;
      const s = scratch.getContext('2d')!;
      s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, size, size);
      const cx = m.a * X + m.c * (Y - 70) + m.e, cy = m.b * X + m.d * (Y - 70) + m.f, ox = Math.round(cx - R), oy = Math.round(cy - R);
      s.setTransform(m.a, m.b, m.c, m.d, m.e - ox, m.f - oy);
      figure(s, opts);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha *= alpha; ctx.drawImage(scratch, 0, 0, size, size, ox, oy, size, size); ctx.restore();
    },
    joint(name: JointName) {
      const j = an.j;
      const q = name === 'handF' ? j.haF : name === 'handB' ? j.haB : name === 'footF' ? j.anF : name === 'footB' ? j.anB : name === 'head' ? j.head : name === 'chest' ? j.ch : name === 'hip' ? j.hip : bare ? j.haF : j.tip;
      return { x: X + q[0] * facing * an.scaleX, y: Y + q[1] * an.scaleY };
    },
  };
}
