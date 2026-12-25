import { FIGHTERS } from '../data';
import { Btn, NO_INPUT, type FighterId, type InputFrame, type MoveSlot, type World } from '../sim/types';
import { createWorld, step } from '../sim/world';
import type { Cpu } from './cpu';

/**
 * Scripted players for measuring the CPU: beginners, and people with only one idea. Used by tests and tools/balance.ts,
 * never by the game. They are models, not people: read their win rates as a ladder, not as a promise.
 */
interface Seen { x: number; y: number; state: string; grounded: boolean }
export interface Habits {
  /** Ticks before they notice where the other one is, and ticks between presses. */
  late: number; gap: [number, number];
  /** Whether they have learned to block, and to use the up special to get home. */
  shield?: boolean; up?: boolean;
}
export const SLOW: Habits = { late: 24, gap: [25, 60] };
export const QUICK: Habits = { late: 15, gap: [12, 30] };
export const TAUGHT: Habits = { late: 15, gap: [12, 30], shield: true, up: true };

function dice(seed: number): () => number {
  let s = Math.imul(seed + 1, 2654435761) | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const at = (x: number, y = 0, buttons = 0): InputFrame => ({ ...NO_INPUT, x, y, buttons });
const sgn = (v: number) => (v < 0 ? -1 : 1);

/** Everything a bot needs: late eyes on the other fighter, one press at a time, and a plain way home. */
function body(late: number, idea: (w: World, id: number, foe: Seen, tap: (i: InputFrame, hold?: number) => InputFrame, t: number) => InputFrame): Cpu {
  const past: Seen[] = [];
  let t = 0, held: InputFrame | null = null, until = 0, quiet = 0;
  const tap = (i: InputFrame, hold = 3) => {
    if (t < quiet) return at(i.x, i.y); // fingers come off before the next press
    held = i; until = t + hold; quiet = until + 2;
    return i;
  };
  return {
    think(w, id) {
      const o = w.fighters.find((p) => p.id !== id && p.stocks > 0) ?? w.fighters[1 - id];
      past.push({ x: o.x, y: o.y, state: o.state, grounded: o.grounded });
      if (past.length > late + 1) past.shift();
      t++;
      if (w.phase !== 'fight') { held = null; return NO_INPUT; }
      if (held && t < until) return held;
      held = null;
      return idea(w, id, past[0], tap, t);
    },
  };
}

const offRoof = (w: World, f: { x: number; y: number }) => f.x < w.stage.main.x1 || f.x > w.stage.main.x2 || f.y > w.stage.main.y + 4;
/** Hold toward the roof, air jump on the way down, then the up special if they know it. */
function goHome(w: World, id: number, up: boolean, tap: (i: InputFrame, hold?: number) => InputFrame): InputFrame {
  const f = w.fighters[id], d = f.x < 0 ? 1 : -1;
  if (f.vy > 2 && f.y > -60 && f.jumps > 0) return tap(at(d, 0, Btn.JUMP));
  if (up && f.vy > 0 && f.y > 0 && !f.usedUp && f.jumps < 1) return tap(at(d, -1, Btn.SPECIAL));
  return at(d);
}

/** Runs at you and presses things. */
export function createLearner(h: Habits, seed: number): Cpu {
  const rnd = dice(seed);
  let next = 0, block = 0;
  return body(h.late, (w, id, foe, tap, t) => {
    const f = w.fighters[id], dx = foe.x - f.x, d = sgn(dx), dist = Math.abs(dx);
    if (f.state === 'ledge') return t % 20 === 0 ? at(-sgn(f.x)) : NO_INPUT;
    if (!f.grounded && offRoof(w, f)) return goHome(w, id, !!h.up, tap);
    if (t < block) return at(0, 0, Btn.SHIELD);
    if (h.shield && foe.state === 'attack' && dist < 200 && f.grounded && rnd() < 0.05) { block = t + 20; return at(0, 0, Btn.SHIELD); }
    if (t >= next) {
      next = t + h.gap[0] + rnd() * (h.gap[1] - h.gap[0]);
      const r = rnd();
      if (dist < 150) {
        if (r < 0.4) return tap(at(d * 0.5, 0, Btn.ATTACK));
        if (r < 0.52) return tap(at(d, 0, Btn.HEAVY));
        if (r < 0.62) return tap(at(0, -1, foe.y < f.y - 60 ? Btn.HEAVY : Btn.ATTACK));
        if (r < 0.7) return tap(at(0, 1, Btn.ATTACK));
        if (r < 0.78) return tap(at(d * 0.4, 0, Btn.GRAB));
        if (r < 0.9) return tap(at(d, 0, Btn.JUMP), 5);
        return tap(at(d, 0, Btn.SPECIAL));
      }
      if (r < 0.2) return tap(at(d, 0, Btn.JUMP), rnd() < 0.5 ? 3 : 11);
      if (r < 0.5) return tap(at(rnd() < 0.5 ? d : 0, 0, Btn.SPECIAL));
    }
    // Does not run off after someone.
    const edge = w.stage.main.x2 - 60;
    return dist < 70 || (Math.abs(f.x) > edge && f.x * d > 0) ? NO_INPUT : at(d);
  });
}

/** Fresnel standing behind a pane, firing the beam through it, over and over. */
export function createLamplighter(seed: number, late = 12): Cpu {
  const rnd = dice(seed), p = FIGHTERS.fresnel.moves.sspecial.params!;
  return body(late, (w, id, foe, tap) => {
    const f = w.fighters[id], dx = foe.x - f.x, d = sgn(dx), dist = Math.abs(dx);
    if (f.state === 'ledge') return tap(at(-sgn(f.x)));
    if (offRoof(w, f)) return goHome(w, id, true, tap);
    if (foe.state === 'dead' || foe.state === 'respawn') return Math.abs(f.x) > 300 ? at(-sgn(f.x) * 0.6) : NO_INPUT;
    if (!f.grounded) return at(Math.abs(f.x) > 450 ? -sgn(f.x) : 0);
    const mine = w.entities.find((e) => e.kind === 'pane' && e.owner === id && !e.dead), ahead = mine ? (mine.x - f.x) * d : -1;
    if (dist < 105) return tap(rnd() < 0.5 ? at(0, 1, Btn.SPECIAL) : at(d * 0.5, 0, Btn.ATTACK));
    if (!mine && dist > 130 && (f.cooldown.nspecial ?? 0) <= w.frame) return f.facing === d ? tap(at(0, 0, Btn.SPECIAL)) : at(d * 0.4);
    const level = Math.abs(foe.y - f.y) < 90, lit = ahead > 0 && ahead < p.ox + p.len;
    if (level && foe.state !== 'ledge' && dist < (lit ? p.focusLen : p.len) + p.ox) return tap(at(d, 0, Btn.SPECIAL));
    if (foe.y < f.y - 90 && dist < 120) return tap(at(0, -1, Btn.HEAVY));
    return NO_INPUT;
  });
}

/** Walks into range and repeats one ground move or special forever. */
export function createOneTrick(slot: MoveSlot, seed: number, late = 12): Cpu {
  const rnd = dice(seed);
  const [btn, y] = slot.endsWith('special') ? [Btn.SPECIAL, slot[0] === 'd' ? 1 : slot[0] === 'u' ? -1 : 0] : slot.endsWith('heavy') ? [Btn.HEAVY, slot[0] === 'd' ? 1 : slot[0] === 'u' ? -1 : 0]
    : slot === 'grab' ? [Btn.GRAB, 0] : [Btn.ATTACK, slot[0] === 'd' && slot !== 'dash' ? 1 : slot[0] === 'u' ? -1 : 0];
  return body(late, (w, id, foe, tap) => {
    const f = w.fighters[id], dx = foe.x - f.x, d = sgn(dx), dist = Math.abs(dx);
    if (f.state === 'ledge') return tap(at(-sgn(f.x)));
    if (!f.grounded && offRoof(w, f)) return goHome(w, id, true, tap);
    if (f.state === 'hold') return tap(at(sgn(f.x)));
    const push = slot === 'nspecial' || slot === 'jab' || y ? 0 : slot === 'ftilt' ? d * 0.5 : d;
    const range = slot === 'dash' ? 190 : slot.endsWith('special') && slot !== 'dspecial' ? 330 : slot === 'grab' ? 95 : 125;
    if (dist < range && f.grounded && (f.facing === d || push)) {
      if (slot === 'dash' && f.state !== 'run' && f.state !== 'dash') return at(d);
      return tap(at(push, y, btn), 3 + Math.floor(rnd() * 3));
    }
    return Math.abs(f.x) > w.stage.main.x2 - 60 && f.x * d > 0 ? NO_INPUT : at(dist > 200 ? d : d * 0.6);
  });
}

/** Plays one match to the end without a screen. `watch` sees the world after every tick. */
export function bout(chars: FighterId[], minds: Cpu[], seed: number, stage?: string, watch?: (w: World) => void): World {
  const w = createWorld(chars.map((char) => ({ char })), { stocks: 3, time: 420, training: false }, seed, stage);
  for (let t = 0; t < 60 * 460 && w.phase !== 'end'; t++) { step(w, minds.map((c, i) => c.think(w, i))); watch?.(w); }
  return w;
}
