/** Strings of hits that must connect, and launches that must not be cancelled by the attacker's own weaker hit. */
import { describe, expect, test } from 'vitest';
import { startMove } from '../src/sim/fighter';
import { FIGHTER_IDS, NO_INPUT, type FighterId, type InputFrame, type MoveSlot, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

function hitWith(a: FighterId, slot: MoveSlot, b: FighterId, o: { gap: number; pct?: number; y?: number; di?: number; dy?: number }) {
  const w: World = createWorld([{ char: a }, { char: b }], { stocks: 3, time: 420, training: false }, 3, 'bareroof');
  for (let i = 0; i < 125; i++) step(w, []);
  const [f, v] = w.fighters;
  f.x = f.px = 0; f.facing = 1; v.x = v.px = o.gap; v.facing = -1; v.damage = o.pct ?? 0;
  if (o.y) for (const p of [f, v]) { p.y = p.py = o.y; p.grounded = false; p.platform = -1; p.state = 'air'; }
  startMove(w, f, slot);
  let hits = 0, ko = false, top = 0;
  const di: InputFrame = { ...NO_INPUT, x: o.di ?? 0, y: o.dy ?? 0 };
  for (let i = 0; i < 160 && !ko; i++) {
    step(w, [NO_INPUT, hits ? di : NO_INPUT]);
    for (const e of w.events) { if (e.t === 'hit' && e.by === 0) hits++; if (e.t === 'ko' && e.f === 1 && e.side === 'top') ko = true; }
    top = Math.min(top, v.y);
  }
  return { hits, ko, top };
}

describe('rising multi-hits', () => {
  for (const [who, n] of [['tourbillon', 5], ['gavel', 3]] as const) for (const b of FIGHTER_IDS) test(`${who}'s up special keeps hold of ${b}, whatever they hold`, () => {
    for (const gap of [0, 20, 40]) for (const di of [-1, 0, 1]) expect(hitWith(who, 'uspecial', b, { gap, di }).hits, `gap ${gap} di ${di}`).toBe(n);
  });
  test('no up special takes a stock at 0%, even high up and with the worst DI', () => {
    for (const a of FIGHTER_IDS) for (const b of FIGHTER_IDS) for (const y of [-405, -500, -600]) for (const gap of [0, 25, 50]) for (const di of [-1, 0, 1]) for (const dy of [0, -1])
      expect(hitWith(a, 'uspecial', b, { gap, y, di, dy }).ko, `${a} on ${b} y ${y} gap ${gap} di ${di},${dy}`).toBe(false);
  });
});

test('Dead Weight: the stomp launches properly, its own shockwave does not cancel it', () => {
  for (const b of FIGHTER_IDS) for (const gap of [40, 60, 90]) {
    const r = hitWith('ballast', 'dspecial', b, { gap, pct: 100 });
    expect(r.hits, `${b} ${gap}`).toBe(1);
    expect(r.top, `${b} ${gap}`).toBeLessThan(-350);
  }
});

test('being hit does not hand back a spent double jump, but does hand back the up special', () => {
  const w = createWorld([{ char: 'gavel' }, { char: 'fresnel' }], { stocks: 3, time: 420, training: false }, 3, 'bareroof');
  for (let i = 0; i < 125; i++) step(w, []);
  const [f, v] = w.fighters;
  f.x = f.px = 0; f.facing = 1; v.x = v.px = 60; v.y = v.py = -60; v.grounded = false; v.state = 'air'; v.jumps = 0; v.usedUp = true;
  startMove(w, f, 'jab');
  let hit = false;
  for (let i = 0; i < 12 && !hit; i++) { step(w, []); hit = w.events.some((e) => e.t === 'hit'); }
  expect(hit).toBe(true);
  expect([v.jumps, v.usedUp]).toEqual([0, false]);
});

test('Haul Swing has a real blind spot: chest to chest is safe, a step away is not', () => {
  const whirl = (gap: number) => {
    const w = createWorld([{ char: 'ballast' }, { char: 'fresnel' }], { stocks: 3, time: 420, training: false }, 3, 'bareroof');
    for (let i = 0; i < 125; i++) step(w, []);
    const [f, v] = w.fighters;
    f.x = f.px = 0; f.facing = 1; v.x = v.px = gap; v.facing = -1;
    for (let i = 0; i < 80; i++) step(w, [{ ...NO_INPUT, buttons: 4 }, NO_INPUT]);
    return v.damage;
  };
  for (const gap of [45, 52, 58]) expect(whirl(gap), `gap ${gap}`).toBe(0);
  for (const gap of [75, 100, 135]) expect(whirl(gap), `gap ${gap}`).toBeGreaterThan(0);
});
