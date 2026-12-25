import { G } from '../data';
import { Btn, type Entity, type Fighter, type FighterId, type FighterState, type SimEvent, type World } from './types';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);
export const sgn = (v: number): 1 | -1 => (v < 0 ? -1 : 1);
export const DEG = Math.PI / 180;

/** Right stick, stored in the same buffer as buttons. */
export const CSTICK = 1024;
export const BUFFERED = [Btn.JUMP, Btn.ATTACK, Btn.SPECIAL, Btn.HEAVY, Btn.SHIELD, Btn.GRAB, Btn.ULT, Btn.TAUNT];

export function emit(w: World, e: SimEvent): void { w.events.push(e); }
export function cue(w: World, name: string, f: number, x: number, y: number, n?: number): void {
  w.events.push({ t: 'cue', name, f, x, y, n });
}

/** Seeded random 0..1 (mulberry32). The only randomness the sim may use. */
export function rand(w: World): number {
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(w.rng ^ (w.rng >>> 15), 1 | w.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const held = (f: Fighter, b: number) => (f.input.buttons & b) !== 0;
export const pressed = (f: Fighter, b: number) => f.buf[b].age <= G.input.buffer;
export const consume = (f: Fighter, b: number) => { f.buf[b].age = 99; };

/** Stick direction for a buffered press: as it was at the press, or now if it was neutral then. */
export function aim(f: Fighter, b: number): { x: number; y: number } {
  const p = f.buf[b], t = G.input.tiltThreshold;
  if (Math.abs(p.x) > t || Math.abs(p.y) > t) return { x: p.x, y: p.y };
  return b === CSTICK ? { x: p.x, y: p.y } : { x: f.input.x, y: f.input.y };
}

export function setState(f: Fighter, s: FighterState, dur = 0): void {
  f.state = s; f.sf = 0; f.dur = dur;
}

/** Take-off speed that peaks at exactly `height`, given gravity acts before the first move. */
export const jumpSpeed = (f: Fighter, height: number) => { const g = f.def.stats.gravity; return g / 2 + Math.sqrt((g * g) / 4 + 2 * g * height); };
/** A bought move hits harder than the original: `boost` in the buyer's own paddle move. */
export const boostOf = (f: Fighter, from: FighterId) => (from === f.char ? 1 : f.def.moves.nspecial.params?.boost ?? 1);
export const slowOf = (f: Fighter) => f.v.slow || 1;
/** The nearest opponent still in play. Someone hovering in on a respawn is only picked if there is nobody else. */
export const other = (w: World, f: Fighter): Fighter | null => {
  let best: Fighter | null = null, d = Infinity;
  for (const o of w.fighters) {
    if (o.id === f.id || o.state === 'dead') continue;
    const q = Math.hypot(o.x - f.x, o.y - f.y) + (o.state === 'respawn' ? 1e5 : 0);
    if (q < d) { d = q; best = o; }
  }
  return best;
};

export interface Surface { x1: number; x2: number; y: number; id: number }
/** Everything that can be stood on this tick. Id: see Fighter.platform. */
export function surfaces(w: World): Surface[] {
  const out: Surface[] = [{ x1: w.stage.main.x1, x2: w.stage.main.x2, y: w.stage.main.y, id: -1 }];
  w.stage.platforms.forEach((p, i) => out.push({ x1: p.x1, x2: p.x2, y: p.y, id: i }));
  for (const e of w.entities) if (e.kind === 'step' && !e.dead) out.push({ x1: e.x - e.w / 2, x2: e.x + e.w / 2, y: e.y, id: 1000 + e.id });
  return out;
}
export const surfaceUnder = (w: World, id: number): Surface | null => {
  if (id === -1) return { ...w.stage.main, id };
  if (id < 1000) { const p = w.stage.platforms[id]; return p ? { ...p, id } : null; }
  const e = w.entities.find((n: Entity) => n.id === id - 1000 && !n.dead);
  return e ? { x1: e.x - e.w / 2, x2: e.x + e.w / 2, y: e.y, id } : null;
};
/** Y of the first surface below a point, or null over the void. */
export function floorBelow(w: World, x: number, y: number): number | null {
  let best: number | null = null;
  for (const s of surfaces(w)) if (x >= s.x1 && x <= s.x2 && s.y >= y - 2 && (best === null || s.y < best)) best = s.y;
  return best;
}
