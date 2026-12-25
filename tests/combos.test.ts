/** Combos that must exist, and combos that must not. A true combo: the victim was never free between the two hits. */
import { describe, expect, it } from 'vitest';
import { startMove } from '../src/sim/fighter';
import { Btn, FIGHTER_IDS, NO_INPUT, type Fighter, type FighterId, type InputFrame, type MoveSlot, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const I = (o: Partial<InputFrame> = {}): InputFrame => ({ ...NO_INPUT, ...o });
const DI = [{}, { x: 1 }, { x: -1 }, { y: -1 }, { y: 1 }];
const free = (f: Fighter) => f.hitstop === 0 && !['hitstun', 'held', 'reel'].includes(f.state);

function duel(a: FighterId, b: FighterId, gap: number, percent = 0): { w: World; p: Fighter; q: Fighter } {
  const w = createWorld([{ char: a }, { char: b }], { stocks: 3, time: 0, training: true }, 1, 'bareroof');
  w.phase = 'fight';
  const [p, q] = w.fighters;
  p.x = p.px = 0; q.x = q.px = gap; p.facing = 1; q.facing = -1; q.damage = percent;
  return { w, p, q };
}

// ── after a down throw ──

/** The world at the first tick the thrower can act, or null if the victim could already act. */
function thrown(a: FighterId, percent: number, di: Partial<InputFrame>): World | null {
  const { w, p, q } = duel(a, 'gavel', 55, percent);
  startMove(w, p, 'grab');
  let gone = false;
  for (let t = 0; t < 140; t++) {
    step(w, [I(q.state === 'held' ? { y: 1 } : {}), I(q.state === 'hitstun' ? di : {})]);
    gone ||= w.events.some((e) => e.t === 'launch');
    if (gone && p.state !== 'attack') return free(q) ? null : w;
  }
  throw new Error('the throw never came');
}

type Script = (t: number) => Partial<InputFrame>;
function connects(from: World, act: Script, di: Partial<InputFrame>): MoveSlot | null {
  const w = structuredClone(from), q = w.fighters[1];
  for (let t = 0; t < 45; t++) {
    step(w, [I(act(t)), I(di)]);
    const e = w.events.find((k) => k.t === 'hit' && k.to === 1);
    if (e && e.t === 'hit') return e.slot;
    if (free(q)) return null;
  }
  return null;
}
/** Every plain way of pressing one ground move: step in or not, then the button. */
function grounded(btn: number, aims: Partial<InputFrame>[]): Script[] {
  const out: Script[] = [];
  for (const aim of aims) for (const go of [1, -1]) for (let wait = 0; wait <= 16; wait += 2) out.push((t) => (t < wait ? { x: go } : t < wait + 3 ? { ...aim, buttons: btn } : {}));
  return out;
}
const TILTS = grounded(Btn.ATTACK, [{ y: -1 }, { x: 0.5 }, { x: -0.5 }, { y: 1 }, {}]);
const HEAVIES = grounded(Btn.HEAVY, [{ y: -1 }, { x: 1 }, { x: -1 }, { y: 1 }]);
const AERIALS: Script[] = [];
for (const hold of [2, 12]) for (const drift of [0, 1, -1]) for (const aim of [{ x: 0, y: -1 }, { x: 0 }, { x: 1 }, { x: -1 }]) for (let at = 6; at <= 24; at += 2) {
  AERIALS.push((t) => ({ ...(t >= at && t < at + 3 ? aim : { x: drift }), buttons: (t < hold ? Btn.JUMP : 0) | (t >= at && t < at + 3 ? Btn.ATTACK : 0) }));
}

describe.each(FIGHTER_IDS)('%s', (a) => {
  it('down throw leads somewhere whichever way the victim leans', () => {
    for (const percent of [0, 40, 80]) for (const di of DI) {
      const w = thrown(a, percent, di);
      expect(w && [...TILTS, ...AERIALS].some((s) => connects(w, s, di)), `${percent}% leaning ${JSON.stringify(di)}`).toBe(true);
    }
  });

  it('down throw sets up a heavy early, never at KO percent', () => {
    const early = thrown(a, 40, {});
    expect(early && HEAVIES.some((s) => connects(early, s, {}))).toBe(true);
    const found: string[] = [];
    for (const percent of [110, 130]) for (const di of DI) {
      const w = thrown(a, percent, di), slot = w && HEAVIES.map((s) => connects(w, s, di)).find(Boolean);
      if (slot) found.push(`${slot} at ${percent}% leaning ${JSON.stringify(di)}`);
    }
    expect(found).toEqual([]);
  });

  it('up tilt leaves you free no later than the victim at 30%', () => {
    const { w, p, q } = duel(a, 'gavel', 30, 30);
    startMove(w, p, 'utilt');
    let hit = false, mine = -1, theirs = -1;
    for (let t = 0; t < 90 && (mine < 0 || theirs < 0); t++) {
      step(w, []);
      hit ||= q.damage > 30;
      if (hit && mine < 0 && p.state !== 'attack') mine = t;
      if (hit && theirs < 0 && free(q)) theirs = t;
    }
    expect(hit).toBe(true);
    expect(theirs - mine).toBeGreaterThanOrEqual(0);
  });

  it('back air takes a stock from the middle of the roof between 110 and 150%', () => {
    let lowest = 0;
    for (let percent = 60; percent <= 200 && !lowest; percent += 5) {
      const { w, p, q } = duel(a, 'gavel', -65, percent);
      q.def = { ...q.def, stats: { ...q.def.stats, weight: 100 } };
      const lift = (f: Fighter, x: number) => { f.x = f.px = x; f.y = f.py = -70; f.vx = f.vy = 0; f.grounded = false; f.state = 'air'; };
      lift(p, 0);
      startMove(w, p, 'bair');
      for (let t = 0; t < 200; t++) {
        if (q.damage === percent) lift(q, -65);
        step(w, []);
        if (w.events.some((e) => e.t === 'ko' && e.f === 1)) { lowest = percent; break; }
        if (q.damage > percent && free(q)) break;
      }
    }
    expect(lowest).toBeGreaterThanOrEqual(110);
    expect(lowest).toBeLessThanOrEqual(150);
  });
});

// ── the answer to Rewind ──

it('a foe one step from the ghost who swings as she rewinds hits her', () => {
  const { w, p, q } = duel('tourbillon', 'gavel', 500);
  for (let t = 0; t < 100; t++) step(w, []);
  const ghost = p.history[0].x;
  p.x = p.px = -420; q.x = q.px = ghost + 95; q.facing = -1;
  startMove(w, p, 'dspecial');
  for (let t = 0; t < 60; t++) step(w, [NO_INPUT, I(t >= 12 && t < 15 ? { x: -0.5, buttons: Btn.ATTACK } : {})]);
  expect(p.damage).toBeGreaterThan(0);
  expect(q.damage).toBe(0);
});
