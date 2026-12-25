import { G } from '../data';
import { hitPos, launchSpeed } from '../sim/combat';
import type { Fighter, FighterDef, HitDef, MoveDef, StageDef } from '../sim/types';
import { DEG, approach, clamp, jumpSpeed } from '../sim/util';

export interface Pt { x: number; y: number }
export type Path = (t: number) => Pt;
export interface Contact { hit: HitDef; frame: number; dir: 1 | -1 }

/** Does a circle touch a standing fighter's hurtbox? `slack` below 0 asks for a clean hit, not a graze. */
export function touches(cx: number, cy: number, r: number, foe: FighterDef, p: Pt, slack = -6): boolean {
  const w = foe.stats.width / 2, h = foe.stats.height * 0.94;
  const dy = cy - clamp(cy, p.y - h + w, p.y - w), dx = cx - p.x, rr = Math.max(4, r + w + slack);
  return dx * dx + dy * dy <= rr * rr;
}

/** First frame at which this move, started after `lead` ticks along `mine`, meets the foe on `theirs`. */
export function covers(def: MoveDef, mine: Path, facing: 1 | -1, lead: number, foe: FighterDef, theirs: Path, air: boolean): Contact | null {
  let best: Contact | null = null;
  for (const h of def.hits) {
    if (h.type === 'wind' || (h.only && (h.only === 'air') !== air)) continue;
    for (let f = h.from; f <= Math.min(h.to, h.from + 14); f++) {
      if (best && f >= best.frame) break;
      const a = mine(lead + f), b = theirs(lead + f), p = hitPos(h, f), cx = a.x + p.x * facing, cy = a.y + p.y;
      if (!touches(cx, cy, h.r, foe, b)) continue;
      best = { hit: h, frame: f, dir: b.x >= a.x ? 1 : -1 };
      break;
    }
  }
  return best;
}

/** My feet over time if I do this grounded move now. */
export function groundPath(f: Fighter, def: MoveDef, facing: 1 | -1, x1: number, x2: number): Path {
  const xs = [f.x]; let v = f.vx;
  return (t) => {
    while (xs.length <= t) {
      const fr = xs.length;
      v = approach(v, 0, f.def.stats.friction * 0.8);
      for (const k of def.motion ?? []) if (fr >= k.at && fr <= (k.to ?? k.at) && k.only !== 'air' && k.vx !== undefined) v = k.vx * facing;
      xs.push(clamp(xs[fr - 1] + v, x1, x2));
    }
    return { x: xs[t], y: f.y };
  };
}

/** My feet over time in the air. `jump` > 0 starts with a jumpsquat and that much upward speed. */
export function airPath(f: Fighter, drift: number, jump: number, floorY: number): Path {
  const s = f.def.stats, pts: Pt[] = [{ x: f.x, y: f.y }];
  let vx = f.vx, vy = f.vy, x = f.x, y = f.y;
  const squat = jump > 0 && f.grounded ? s.jumpsquat + 1 : 0;
  if (jump > 0 && !f.grounded) vy = -jump;
  return (t) => {
    while (pts.length <= t) {
      const n = pts.length;
      if (n <= squat) {
        vx = approach(vx, 0, s.friction);
        if (n === squat) { vy = -jump; vx = clamp(vx + drift * s.airSpeed * 0.55, -Math.max(s.airSpeed, s.run * G.input.runJumpCarry), Math.max(s.airSpeed, s.run * G.input.runJumpCarry)); }
      } else {
        vx = drift ? approach(vx, drift * s.airSpeed, s.airAccel) : approach(vx, 0, s.airFriction);
        vy = Math.min(s.fall, vy + s.gravity); y = Math.min(floorY, y + vy);
      }
      x += vx;
      pts.push({ x, y });
    }
    return pts[t];
  };
}
/** Tick (from now) at which the path above touches the floor again. */
export function airTime(f: Fighter, height: number): number {
  return Math.round((2 * jumpSpeed(f, height)) / f.def.stats.gravity);
}

/** Fly a launch forward. Returns ticks until the blast zone, or 0 if they live. `margin` is how close it came. */
export function flight(stage: StageDef, foe: FighterDef, at: Pt, launch: number, angle: number, dir: 1 | -1, turn = 0): { ko: number; margin: number } {
  const L = G.launch, b = stage.blast;
  const a = (angle > 180 && at.y >= stage.main.y - 1 && Math.abs(at.x) < stage.main.x2 ? 360 - angle : angle) * DEG;
  let ux = Math.cos(a) * dir, uy = -Math.sin(a);
  if (turn) { const c = Math.cos(turn), s = Math.sin(turn); [ux, uy] = [ux * c - uy * s, ux * s + uy * c]; }
  let kx = ux * launch, ky = uy * launch, vy = 0, x = at.x, y = at.y, margin = 1e9;
  const stun = launch * L.stunPerLaunch, half = foe.stats.height / 2;
  for (let t = 1; t < stun + 6; t++) {
    const k = Math.hypot(kx, ky), n = Math.max(0, k - L.drag) / (k || 1);
    kx *= n; ky *= n;
    vy = Math.min(foe.stats.fall * L.fallScale, vy + foe.stats.gravity * L.gravityScale);
    x += kx; y += ky + vy;
    if (y > stage.main.y && x > stage.main.x1 && x < stage.main.x2) { y = stage.main.y; if (ky > 0) ky = -ky * L.groundBounce; vy = 0; }
    margin = Math.min(margin, x - b.left, b.right - x, y - half - b.top, b.bottom - y + half);
    if (margin < 0) return { ko: t, margin };
  }
  return { ko: 0, margin };
}
export function kills(stage: StageDef, foe: FighterDef, damage: number, at: Pt, h: HitDef, dir: 1 | -1, kbMul = 1): boolean {
  const l = launchSpeed(h.kb, h.kbg, damage + h.dmg, foe.stats.weight) * kbMul;
  // A sensible opponent will steer the launch a little, so want some room to spare.
  return l > 14 && flight(stage, foe, at, l * 0.96, h.angle, dir).ko > 0;
}
