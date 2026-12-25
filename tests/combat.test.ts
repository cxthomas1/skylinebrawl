import { describe, expect, it, test } from 'vitest';
import { FIGHTERS } from '../src/data';
import { startMove } from '../src/sim/fighter';
import { FIGHTER_IDS, NO_INPUT, type Fighter, type FighterId, type InputFrame, type MoveSlot, type SimEvent, type SpecialSlot, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

// ── helpers ──

type In = Partial<InputFrame>;
const I = (o: In = {}): InputFrame => ({ ...NO_INPUT, ...o });
const NEAR: MoveSlot[] = ['jab', 'jab2', 'jab3', 'ftilt', 'utilt', 'dtilt', 'fheavy', 'uheavy', 'dheavy', 'grab', 'ledgeattack', 'getupattack'];
const HIT = { ATTACK: 2, SPECIAL: 4, HEAVY: 8, SHIELD: 16, ULT: 64 };
const N: In = { buttons: 4 }, U: In = { y: -1, buttons: 4 }, D: In = { y: 1, buttons: 4 }, ULT: In = { buttons: 64 };
const S = (face: number): In => ({ x: face, buttons: 4 });

/** Attacker at 0, victim `gap` in front, both on the roof. */
function duel(a: FighterId, b: FighterId, gap = 60, face: 1 | -1 = 1, training = true): { w: World; p: Fighter; q: Fighter } {
  const w = createWorld([{ char: a }, { char: b }], { stocks: 3, time: 0, training });
  w.phase = 'fight';
  const [p, q] = w.fighters;
  p.x = p.px = 0; q.x = q.px = gap * face; p.facing = face; q.facing = -face as 1 | -1;
  return { w, p, q };
}
function lift(f: Fighter, x: number, y: number): void { f.x = f.px = x; f.y = f.py = y; f.grounded = false; f.state = 'air'; f.vx = f.vy = 0; }
function ground(f: Fighter, x: number): void {
  f.x = f.px = x; f.y = f.py = 0; f.grounded = true; f.platform = -1; f.state = 'idle'; f.move = null;
  f.vx = f.vy = f.kx = f.ky = 0; f.hitstop = 0; f.pending = null; f.invuln = 0;
}
type Ev<T extends SimEvent['t']> = Extract<SimEvent, { t: T }>;
const evs = <T extends SimEvent['t']>(w: World, t: T) => w.events.filter((e): e is Ev<T> => e.t === t);
/** Step n ticks. `inp` gives both inputs per tick. Returns every event. */
function run(w: World, n: number, inp: (i: number) => [In, In] = () => [{}, {}], stop?: () => boolean): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = inp(i);
    step(w, [I(a), I(b)]);
    out.push(...w.events);
    if (stop?.()) break;
  }
  return out;
}
const press = (k: In, at = 0) => (i: number): [In, In] => [i === at ? k : {}, {}];
const hits = (e: SimEvent[], to = 1) => e.filter((x): x is Ev<'hit'> => x.t === 'hit' && x.to === to);
const cues = (e: SimEvent[], name: string) => e.filter((x) => x.t === 'cue' && x.name === name).length;
const free = (f: Fighter) => f.hitstop === 0 && !['hitstun', 'held', 'reel'].includes(f.state);
const finite = (w: World) => w.fighters.every((f) => [f.x, f.y, f.vx, f.vy, f.kx, f.ky, f.damage, f.meter].every(Number.isFinite));

// ── normals ──

describe.each(FIGHTER_IDS)('%s normals', (a) => {
  it.each(NEAR)('%s hits every standing opponent up close, both facings', (slot) => {
    for (const b of FIGHTER_IDS) for (const face of [1, -1] as const) {
      const { w, p, q } = duel(a, b, slot === 'utilt' || slot === 'uheavy' ? 40 : 60, face);
      startMove(w, p, slot);
      run(w, 40, undefined, () => q.damage > 0 || q.state === 'held');
      expect(q.damage > 0 || q.state === 'held', `${slot} vs ${b}`).toBe(true);
    }
  });

  it('dash attack hits from a normal dash-in distance', () => {
    const { w, p, q } = duel(a, 'gavel', 180);
    startMove(w, p, 'dash'); run(w, 30);
    expect(q.damage).toBeGreaterThan(0);
  });

  it.each(['nair', 'fair', 'bair', 'uair', 'dair'] as const)('%s can hit a standing opponent out of a jump', (slot) => {
    const dir: Record<string, In> = { nair: {}, fair: { x: 1 }, bair: { x: -1 }, uair: { y: -1 }, dair: { y: 1 } };
    let ok = false;
    for (const hold of [2, 20]) for (const gap of [20, 40, 60, 80, 100]) for (let t = 5; t < 55 && !ok; t++) {
      const { w, p, q } = duel(a, 'fresnel', slot === 'bair' ? -gap : gap);
      run(w, 90, (i) => [i === t ? { ...dir[slot], buttons: 2 | (i < hold ? 1 : 0) } : i === t + 4 ? { y: 1 } : { buttons: i < hold ? 1 : 0 }, {}],
        () => q.damage > 0 || (p.grounded && w.frame > t + 2));
      ok = q.damage > 0;
    }
    expect(ok).toBe(true);
  });

  it('jab 1-2-3 is a true combo at 0% and 60%', () => {
    for (const b of FIGHTER_IDS) for (const pct of [0, 60]) for (const gap of [45, 60, 75]) for (const di of [{}, { x: 1 }, { x: -1 }, { y: -1 }]) {
      const { w, q } = duel(a, b, gap);
      q.damage = pct;
      let n = 0, escaped = false;
      run(w, 110, (i) => [{ buttons: i % 4 < 2 ? 2 : 0 }, n ? di : {}], () => { n += evs(w, 'hit').length; if (n > 0 && n < 3 && free(q)) escaped = true; return n >= 3; });
      expect([n, escaped], `vs ${b} ${pct}% gap ${gap} ${JSON.stringify(di)}`).toEqual([3, false]);
    }
  });

  it('all four throws launch the right way for both facings', () => {
    for (const face of [1, -1] as const) for (const [slot, d] of [['fthrow', { x: face }], ['bthrow', { x: -face }], ['uthrow', { y: -1 }], ['dthrow', { y: 1 }]] as const) {
      const { w, p, q } = duel(a, 'gavel', 55, face);
      startMove(w, p, 'grab');
      let used = '';
      run(w, 80, () => [q.state === 'held' ? d : {}, {}], () => { used = p.move?.slot ?? used; return evs(w, 'launch').length > 0; });
      expect(used).toBe(slot);
      const away = q.kx * face;
      if (slot === 'fthrow') expect(away).toBeGreaterThan(5);
      else if (slot === 'bthrow') expect(away).toBeLessThan(-5);
      else { expect(-q.ky).toBeGreaterThan(8); expect(Math.abs(away)).toBeLessThan(5); }
    }
  });

  it('hits behind and in front both launch away, mirrored for facing', () => {
    for (const [slot, gap, air] of [['bair', -70, 1], ['fair', 70, 1], ['dheavy', 70, 0], ['dheavy', -80, 0], ['getupattack', -60, 0]] as const) {
      const kx = ([1, -1] as const).map((face) => {
        const { w, p, q } = duel(a, 'gavel', gap, face);
        if (air) lift(p, 0, -600);
        startMove(w, p, slot);
        // Airborne victims are held level with the attacker until the hit.
        run(w, 70, () => { if (air && !q.damage) lift(q, p.x + gap * face, p.y); return [{}, {}]; }, () => evs(w, 'launch').length > 0);
        return q.kx * face * Math.sign(gap);
      });
      expect(kx[0], slot).toBeGreaterThan(4);
      expect(kx[1], slot).toBeCloseTo(kx[0], 5);
    }
  });

  it('dair spikes downward off stage', () => {
    const { w, p, q } = duel(a, 'fresnel');
    lift(p, 850, -600);
    startMove(w, p, 'dair');
    run(w, 60, () => { if (!q.damage) lift(q, p.x + 10, p.y + 80); return [{}, {}]; }, () => evs(w, 'launch').length > 0);
    expect(q.ky).toBeGreaterThan(8);
  });

  it('charging raises damage and launch by the data amount', () => {
    const shot = (hold: number) => { const { w } = duel(a, 'gavel', 70); return hits(run(w, 160, (i) => [i <= hold ? { x: 1, buttons: 8 } : {}, {}]))[0]; };
    const tap = shot(0), full = shot(100), c = FIGHTERS[a].moves.fheavy.charge!;
    expect(full.dmg / tap.dmg).toBeCloseTo(c.dmg, 1);
    expect(full.launch / tap.launch).toBeGreaterThan(c.kb);
  });

  it('mirror trades give equal damage and equal hitstop', () => {
    for (const slot of ['jab', 'ftilt', 'dtilt'] as const) {
      const { w, p, q } = duel(a, a);
      p.x = -40; q.x = 40;
      startMove(w, p, slot); startMove(w, q, slot);
      run(w, 40, undefined, () => evs(w, 'hit').length > 0);
      expect(p.damage).toBeGreaterThan(0);
      expect([q.damage, q.hitstop]).toEqual([p.damage, p.hitstop]);
    }
  });

  it('grab beats shield; strikes do not', () => {
    for (const slot of ['grab', 'ftilt'] as const) {
      const { w, p, q } = duel(a, 'fresnel', 60);
      run(w, 10, () => [{}, { buttons: HIT.SHIELD }]);
      startMove(w, p, slot);
      run(w, 16, () => [{}, { buttons: HIT.SHIELD }], () => q.state === 'held');
      expect(q.state === 'held').toBe(slot === 'grab');
      expect(q.damage).toBe(0);
    }
  });
});

it('repeating a move stales it, down to 60%', () => {
  const { w, p, q } = duel('gavel', 'gavel', 70);
  const d: number[] = [];
  for (let n = 0; n < 9; n++) { ground(p, 0); ground(q, 70); p.facing = 1; startMove(w, p, 'ftilt'); d.push(hits(run(w, 40))[0].dmg); }
  expect(d[0]).toBe(10);
  for (let i = 1; i < d.length; i++) expect(d[i]).toBeLessThanOrEqual(d[i - 1]);
  expect(d[8]).toBe(6);
});

it('no normal or special true-combos into itself more than three times', () => {
  // Really repeats the move, as soon as the attacker is free, stepping in if that is what it takes. Nobody holds DI.
  const long: string[] = [];
  for (const a of FIGHTER_IDS) for (const v of FIGHTER_IDS) for (const slot of ['ftilt', 'utilt', 'dtilt', 'nspecial', 'sspecial', 'dspecial'] as const) for (const pct of [0, 40, 80]) for (const step of [0, 3]) {
    if (FIGHTERS[a].moves[slot].cooldown) continue; // cannot repeat anyway
    const { w, p, q } = duel(a, v, 55);
    q.damage = pct;
    let row = 0, tries = 1, counted = 0, wait = 0;
    startMove(w, p, slot);
    run(w, 600, () => [wait > 0 ? { x: Math.sign(q.x - p.x) || 1 } : {}, {}], () => {
      const got = evs(w, 'hit').some((e) => e.to === q.id);
      if (got && counted < tries) { row++; counted = tries; } // one per repeat, however many hits it has
      if (row && !evs(w, 'hit').length && free(q)) return true;
      if (p.state === 'attack' || p.hitstop > 0 || !p.grounded || !row) return false;
      if (wait++ >= step) { p.facing = q.x >= p.x ? 1 : -1; wait = 0; tries++; startMove(w, p, slot); }
      return false;
    });
    if (row > 4) long.push(`${a} ${slot} on ${v} from ${pct}%: ${row}`);
  }
  expect(long).toEqual([]);
});

// ── Fresnel ──

describe('Fresnel specials', () => {
  function withPane(b: FighterId = 'ballast', gap = 400, face: 1 | -1 = 1) {
    const d = duel('fresnel', b, gap, face);
    run(d.w, 50, press(N));
    return { ...d, pane: d.w.entities.find((e) => e.kind === 'pane')! };
  }
  it('Pane stops the foe but not her, then expires', () => {
    const { w, p, q, pane } = withPane();
    run(w, 120, () => [{}, { x: -0.6 }]);
    expect(q.x).toBeGreaterThan(pane.x);
    q.x = 500;
    run(w, 50, () => [{ x: 0.6 }, {}]);
    expect(p.x).toBeGreaterThan(pane.x + 20);
    run(w, 420);
    expect(w.entities.some((e) => e.kind === 'pane')).toBe(false);
  });
  it('Pane breaks under attack', () => {
    const { w, q, pane } = withPane('ballast', 180);
    for (let i = 0; i < 4 && !pane.dead; i++) { startMove(w, q, 'ftilt'); run(w, 50); }
    expect(pane.dead).toBe(true);
  });
  it('shatters away from her, on either side', () => {
    for (const side of [1, -1] as const) {
      const { w, p, q, pane } = withPane('gavel', 260);
      p.x = pane.x - 100 * side; q.x = pane.x + 120 * side;
      run(w, 60, press(N));
      expect(q.damage).toBeGreaterThan(0);
      expect((q.x - pane.x) * side).toBeGreaterThan(120);
    }
  });
  it('Leading Light is focused by her own pane', () => {
    for (const face of [1, -1] as const) {
      const bare = duel('fresnel', 'gavel', 500, face);
      run(bare.w, 60, press(S(face)));
      expect(bare.q.damage).toBe(0);
      const { w, q } = withPane('gavel', 500, face);
      const e = run(w, 60, press(S(face)));
      expect(cues(e, 'focus')).toBe(1);
      expect(q.damage).toBe(13);
    }
  });
  it("a rival keeper's pane blocks the beam and thrown things", () => {
    for (const [b, k] of [['fresnel', S(-1)], ['tourbillon', N], ['gavel', S(-1)], ['ballast', S(-1)], ['ballast', N]] as const) {
      const { w, p } = withPane(b, 300);
      run(w, 150, (i) => [{}, i === 0 ? k : {}]);
      expect(p.damage, b).toBe(0);
    }
  });
  it('Occulting Flash sends gear, lot and shockwave back', () => {
    for (const [b, k] of [['tourbillon', N], ['gavel', S(-1)], ['ballast', D]] as const) {
      let best = 0;
      for (let d = 0; d < 50 && !best; d++) {
        const { w, p, q } = duel('fresnel', b, 240);
        const e = run(w, 150, (i) => [i === d ? D : {}, i === 0 ? k : {}]);
        if (cues(e, 'reflect') && p.damage === 0) best = q.damage;
      }
      expect(best, b).toBeGreaterThan(0);
    }
  });
});

// ── Ballast ──

describe('Ballast specials', () => {
  it('Cast Anchor hooks, reels and pops up, both facings', () => {
    for (const face of [1, -1] as const) for (const gap of [120, 250, 430]) {
      const { w, p, q } = duel('ballast', 'fresnel', gap, face);
      const states = new Set<string>();
      const e = run(w, 120, (i) => { states.add(q.state); return [i === 0 ? S(face) : {}, {}]; });
      expect(states.has('reel')).toBe(true);
      expect(hits(e)).toHaveLength(2);
      expect((q.x - p.x) * face).toBeGreaterThan(0);
      expect(p.state).toBe('idle');
    }
  });
  it('Cast Anchor whiffs out of range and stops at shield', () => {
    const far = duel('ballast', 'fresnel', 560);
    run(far.w, 90, press(S(1)));
    expect([far.q.damage, far.p.state]).toEqual([0, 'idle']);
    const g = duel('ballast', 'fresnel', 250);
    run(g.w, 90, (i) => [i === 0 ? S(1) : {}, { buttons: HIT.SHIELD }]);
    expect([g.q.damage, g.q.state, g.p.state]).toEqual([0, 'shield', 'idle']);
  });
  it('Cast Anchor bites the wall from both sides and reels him to the ledge', () => {
    for (const side of [1, -1] as const) for (const dx of [100, 250, 400]) {
      const { w, p } = duel('ballast', 'fresnel', 0);
      lift(p, side * (600 + dx), 100); p.facing = -side as 1 | -1;
      run(w, 90, press(S(-side)), () => p.state === 'ledge');
      expect([p.state, p.ledgeSide]).toEqual(['ledge', side]);
    }
  });
  it('Haul Swing hits harder the longer it is held, and always lets go', () => {
    const dmg = [30, 60, 140].map((hold) => {
      const { w, p, q } = duel('ballast', 'fresnel', 330);
      run(w, 240, (i) => [i < hold ? N : {}, {}]);
      expect(p.state).toBe('idle');
      return q.damage;
    });
    expect(dmg[0]).toBeGreaterThan(0);
    expect(dmg[1]).toBeGreaterThan(dmg[0]);
    expect(dmg[2]).toBeGreaterThan(dmg[1]);
  });
  it('Dead Weight: armor on the ground, lands with lag, bails out off stage', () => {
    const g = duel('ballast', 'fresnel', 55);
    run(g.w, 5, press(D));
    startMove(g.w, g.q, 'jab');
    const e = run(g.w, 10);
    expect(e.some((x) => x.t === 'armor')).toBe(true);
    expect([g.p.state, g.p.damage]).toEqual(['attack', 2.5]);

    const a = duel('ballast', 'fresnel', 40);
    lift(a.p, 0, -200);
    run(a.w, 60, press(D), () => a.p.state === 'land');
    expect(a.p.state).toBe('land');

    const o = duel('ballast', 'fresnel', 40);
    lift(o.p, 900, -900);
    run(o.w, 90, press(D), () => o.w.frame > 3 && o.p.state !== 'attack');
    expect(o.p.state).not.toBe('attack');
  });

  // BUG: if the reeled foe is knocked loose (here by Ballast's own ultimate) the throw keeps total = 999 and he stands frozen.
  test('Cast Anchor ends soon after the foe is knocked off the hook', () => {
    let longest = 0;
    for (let d = 40; d < 60; d++) {
      const { w, p, q } = duel('ballast', 'fresnel', 150);
      p.meter = 100;
      let t = 0;
      run(w, 500, (i) => [i === 0 ? ULT : i === 105 + d ? S(p.x < q.x ? 1 : -1) : {}, {}], () => { t = p.move?.slot === 'sspecial' ? t + 1 : 0; longest = Math.max(longest, t); return false; });
    }
    expect(longest).toBeLessThan(90);
  });
});

// ── Tourbillon ──

describe('Tourbillon specials', () => {
  it('the gear goes out, comes back and expires, both facings', () => {
    for (const face of [1, -1] as const) {
      const { w, p, q } = duel('tourbillon', 'ballast', 0);
      ground(p, -500 * face); ground(q, 590 * face); p.facing = face;
      const xs: number[] = [];
      run(w, 300, press(N), () => { const g = w.entities.find((e) => e.kind === 'gear'); if (g) xs.push((g.x - p.x) * face); return false; });
      expect(Math.max(...xs)).toBeCloseTo(470, 0);
      expect(xs[xs.length - 1]).toBeLessThan(80);
      expect(w.entities.some((e) => e.kind === 'gear')).toBe(false);
    }
  });
  it('the gear can be hit out of the air', () => {
    let clean = 0;
    for (let d = 10; d < 40; d++) {
      const { w, q } = duel('tourbillon', 'ballast', 330);
      const e = run(w, 80, (i) => { if (i === d) startMove(w, q, 'ftilt'); return [i === 0 ? N : {}, {}]; });
      if (q.damage === 0 && e.some((x) => x.t === 'expire' && x.kind === 'gear' && x.broken)) clean++;
    }
    expect(clean).toBeGreaterThan(3);
  });
  it('Second Hand hits, then its echo hits from the start point', () => {
    for (const face of [1, -1] as const) {
      const { w } = duel('tourbillon', 'ballast', 120, face);
      expect(hits(run(w, 90, press(S(face)))).map((h) => h.projectile)).toEqual([false, true]);
    }
  });
  it('Rewind goes to the ghost, on the ground and from off stage, with the jumps of that moment', () => {
    const { w, p } = duel('tourbillon', 'ballast', 500);
    run(w, 110);
    lift(p, 850, 80); p.jumps = 0; p.usedUp = true;
    run(w, 10, press(D));
    expect(p.x).toBeCloseTo(0, 0);
    expect(p.jumps).toBe(1);
    expect(p.usedUp).toBe(false);
    run(w, 40);
    expect(p.state).toBe('idle');
  });
  it('Rewind to a ghost off stage takes her off stage: no free safety', () => {
    const { w, p } = duel('tourbillon', 'ballast', 500);
    run(w, 100, () => { lift(p, 900, 200); return [{}, {}]; });
    lift(p, 0, -5);
    run(w, 6);
    run(w, 9, press(D));
    expect(p.x).toBeGreaterThan(700);
  });

  // BUG: `every` counts world ticks, which keep running while the attacker is in hitstop, so every hit shortens the next wait.
  test('Balance Wheel re-hits every 5 move frames as written', () => {
    const { w, p, q } = duel('tourbillon', 'gavel', 20);
    lift(p, 0, -600);
    startMove(w, p, 'nair');
    // The victim is held in place, so only the re-hit timer decides. Frames 5-14, every 5: two hits.
    const e = run(w, 60, () => { lift(q, p.x + 20, p.y); return [{}, {}]; }, () => (p.move?.frame ?? 99) > 14);
    expect(hits(e)).toHaveLength(2);
  });
  // BUG: she falls out of her own multi-hit. Goes away with the double-physics bug at the end of this file.
  test('Mainspring ends with its launching hit', () => {
    const { w, p } = duel('tourbillon', 'gavel', 30);
    startMove(w, p, 'uspecial');
    expect(hits(run(w, 60)).at(-1)!.dmg).toBeGreaterThan(2);
  });
});

// ── Gavel ──

describe('Gavel specials', () => {
  const LOTS = FIGHTER_IDS.flatMap((v) => (['nspecial', 'sspecial', 'dspecial'] as SpecialSlot[]).filter((s) => FIGHTERS[v].moves[s].script !== 'buy').map((s) => [v, s] as const));
  it.each(LOTS)('buys and uses %s %s, both facings', (v, slot) => {
    for (const face of [1, -1] as const) {
      const { w, p, q } = duel('gavel', v, 80, face);
      q.lastSpecial = slot;
      const e = run(w, 45, press(N));
      expect(e.filter((x) => x.t === 'buy').map((x) => (x as Ev<'buy'>).slot)).toEqual([slot]);
      expect(q.meter).toBeGreaterThanOrEqual(FIGHTERS.gavel.moves.nspecial.params!.price);
      expect(q.sold[slot]).toBeGreaterThan(w.frame);
      ground(p, 0); ground(q, 70 * face); p.facing = face; q.damage = 0;
      let ran = '';
      run(w, 200, press(N), () => { if (p.move) ran ||= `${p.move.from}.${p.move.def.name}`; return false; });
      expect(ran).toBe(`${v}.${FIGHTERS[v].moves[slot].name}`);
      expect(p.state).not.toBe('attack');
      expect(finite(w)).toBe(true);
      if (slot !== 'dspecial' || v !== 'gavel') expect(q.damage).toBeGreaterThan(0);
      run(w, 500);
      expect(q.sold[slot]).toBeUndefined();
    }
  });
  it('a bought move hits harder than the original, thrown things included', () => {
    const boost = FIGHTERS.gavel.moves.nspecial.params!.boost;
    expect(boost).toBeGreaterThan(1);
    for (const [v, slot] of [['tourbillon', 'sspecial'], ['fresnel', 'sspecial'], ['ballast', 'dspecial']] as const) {
      const dealt = (c: FighterId) => {
        const { w, p, q } = duel(c, 'gavel', 70);
        if (c === 'gavel') p.owned = { from: v, slot, uses: 1, until: w.frame + 600 };
        q.x = q.px = slot === 'dspecial' ? 40 : 90;
        const e = run(w, 60, press(c === 'gavel' ? N : { ...N, x: slot === 'sspecial' ? 1 : 0, y: slot === 'dspecial' ? 1 : 0 }));
        return (e.find((x) => x.t === 'hit') as Ev<'hit'>).dmg;
      };
      expect(dealt('gavel') / dealt(v), `${v} ${slot}`).toBeCloseTo(boost, 1);
    }
  });
  it('never sells a recovery or another paddle', () => {
    for (const v of FIGHTER_IDS) {
      const { w, q } = duel('gavel', v, 80);
      q.lastSpecial = v === 'gavel' ? 'nspecial' : 'uspecial';
      run(w, 45, press(N));
      expect(Object.keys(q.sold)).toEqual([v === 'gavel' ? 'sspecial' : 'nspecial']);
    }
  });
  it('Reserve Price refuses small hits, takes 12+ in full, and loses to grabs', () => {
    for (const [a, slot, refused] of [['fresnel', 'jab', 1], ['fresnel', 'ftilt', 1], ['ballast', 'ftilt', 1], ['fresnel', 'fheavy', 0], ['ballast', 'grab', 0]] as const) {
      const { w, p, q } = duel('gavel', a, 70);
      run(w, 9, press(D));
      startMove(w, q, slot);
      const e = run(w, 28);
      expect(cues(e, 'refuse'), slot).toBe(refused);
      if (refused) { expect(p.damage).toBe(0); expect(q.damage).toBeGreaterThanOrEqual(8); } else if (slot === 'grab') expect(p.state).toBe('held');
      else expect(p.damage).toBeGreaterThanOrEqual(12);
    }
  });
  it('lots come out in a fixed order', () => {
    const { w } = duel('gavel', 'ballast', 590);
    const types: number[] = [];
    for (let n = 0; n < 4; n++) run(w, 60, press(S(1)), () => { for (const e of evs(w, 'spawn')) if (e.kind === 'lot') types.push(w.entities.find((x) => x.id === e.id)!.data.type); return false; });
    expect(types).toEqual([0, 1, 2, 0]);
  });

  // BUG: he outruns the foe after hit two, so the third hit never lands on anyone standing.
  test('Rising Bid lands all three hits on a foe standing next to him', () => {
    for (const b of FIGHTER_IDS) { const { w, p } = duel('gavel', b, 40); startMove(w, p, 'uspecial'); expect(hits(run(w, 60)), b).toHaveLength(3); }
  });
  it('every hit of a bought move is a quarter harder, echoes and landings too', () => {
    for (const v of ['tourbillon', 'fresnel', 'ballast'] as const) for (const slot of ['nspecial', 'sspecial', 'dspecial'] as const) {
      let met = 0;
      for (const gap of [40, 90, 170]) {
        // The target is put back every tick, so both versions meet it in the same place.
        const hits = (c: FighterId) => {
          const { w, p, q } = duel(c, 'gavel', 70), out: Ev<'hit'>[] = [];
          if (c === 'gavel') p.owned = { from: v, slot, uses: 1, until: w.frame + 600 };
          run(w, 80, press(c === 'gavel' ? N : { ...N, x: slot === 'sspecial' ? 1 : 0, y: slot === 'dspecial' ? 1 : 0 }), () => {
            for (const e of w.events) if (e.t === 'hit' && e.by === p.id) out.push(e);
            q.x = q.px = gap; q.y = q.py = 0; q.vx = q.vy = q.kx = q.ky = 0; q.damage = 0; q.invuln = 0; q.hitstop = 0; q.state = 'idle'; q.grounded = true; q.move = null; q.grabId = -1;
            return false;
          });
          return out;
        };
        const own = hits(v), bought = hits('gavel');
        for (let i = 0; i < Math.min(own.length, bought.length); i++) { met++; expect(bought[i].dmg / own[i].dmg, `${v} ${slot} at ${gap}, hit ${i}`).toBeCloseTo(1.25, 1); expect(bought[i].angle).toBe(own[i].angle); }
      }
      if (!(v === 'fresnel' && slot === 'nspecial')) expect(met, `${v} ${slot} never landed`).toBeGreaterThan(0); // placing a pane hits nobody
    }
  });
  // BUG: the bought move's cooldown is written to Gavel's own neutral special.
  test('a used-up Rewind does not lock Buy It Now', () => {
    const { w, p, q } = duel('gavel', 'tourbillon', 80);
    q.lastSpecial = 'dspecial';
    run(w, 45, press(N));
    p.owned!.uses = 1;
    run(w, 60, press(N));
    expect(p.owned).toBeNull();
    let slot = '';
    run(w, 5, press(N), () => { slot ||= p.move?.slot ?? ''; return false; });
    expect(slot).toBe('nspecial');
  });
  // BUG: in a trade the first strike ends the second fighter's move, so its hit() script is skipped. Port 1 buys, port 2 does not.
  test('both paddles buy when they trade', () => {
    const { w, p, q } = duel('gavel', 'gavel');
    p.x = -40; q.x = 40;
    startMove(w, p, 'nspecial'); startMove(w, q, 'nspecial');
    run(w, 20);
    expect([p.stats.buys, q.stats.buys]).toEqual([1, 1]);
  });
});

// ── ultimates ──

describe.each(FIGHTER_IDS)('%s ultimate', (a) => {
  const LEFT = ['landfall', 'flood', 'greatanchor', 'greatgavel'];
  it('connects on the ground and in the air, then cleans up', () => {
    for (const face of [1, -1] as const) for (const air of [false, true]) {
      const { w, p, q } = duel(a, 'gavel', 80, face);
      if (air) lift(p, 0, -200);
      p.meter = 100;
      run(w, 420, (i) => [i === 0 ? ULT : w.timestop && !p.move ? { x: 0.5 * (Math.sign(q.x - p.x) || 1), buttons: i % 3 ? 0 : 2 } : {}, {}]);
      expect(p.stats.ults).toBe(1);
      expect(q.damage).toBeGreaterThan(5);
      expect(q.damage).toBeLessThan(45);
      expect(w.timestop).toBeNull();
      expect(w.entities.filter((e) => LEFT.includes(e.kind))).toHaveLength(0);
      expect(finite(w)).toBe(true);
    }
  });
  it('survives a KO of either fighter at any moment', () => {
    for (const who of [0, 1]) for (let t = 56; t < 330; t += 9) {
      const { w, p } = duel(a, 'gavel', 200, 1, false);
      p.meter = 100;
      run(w, 620, (i) => {
        if (i === t) { const f = w.fighters[who]; f.invuln = 0; f.hitstop = 0; f.grounded = false; f.x = 2000; }
        const jump = i % 50 === 1 ? { buttons: 1 } : {};
        return [i === 0 ? ULT : jump, jump];
      });
      const at = `${who ? 'victim' : 'owner'} @${t}`;
      expect(finite(w), at).toBe(true);
      expect(w.timestop, at).toBeNull();
      expect(w.fighters[who].stocks, at).toBeLessThan(3);
      expect(w.entities.filter((e) => LEFT.includes(e.kind)), at).toHaveLength(0);
      for (const f of w.fighters) expect(['attack', 'reel', 'held', 'hitstun'], at).not.toContain(f.state);
    }
  });
});

it('Thirteenth Hour pays out once at the end and stays near its damage cap', () => {
  const { w, p, q } = duel('tourbillon', 'gavel', 70);
  p.meter = 100;
  const e = run(w, 330, (i) => [i === 0 ? ULT : w.timestop ? { x: p.x < q.x ? 1 : -1, buttons: i % 3 ? 0 : HIT.HEAVY } : {}, {}]);
  expect(q.damage).toBeGreaterThan(15);
  expect(q.damage).toBeLessThan(45);
  expect(hits(e).filter((h) => h.slot === 'ultimate')).toHaveLength(1);
});

// ── confirmed bugs in the shared code ──

describe('shared bugs', () => {
  // BUG: updateAttack() runs physics and then updateFighter() runs it again, so attacks move and fall at double speed.
  test('an attacking fighter moves by its velocity once per tick', () => {
    const { w, p } = duel('fresnel', 'gavel', 500);
    startMove(w, p, 'dash');
    run(w, 6);
    const x = p.x;
    run(w, 1);
    expect(p.x - x).toBeCloseTo(p.vx, 5);
  });
  // BUG: in a trade the second strike overwrites stopVictim on the fighter hit first, so only player 1 can SDI.
  test('both fighters can nudge themselves in the hitstop of a trade', () => {
    const { w, p, q } = duel('gavel', 'gavel');
    p.x = -40; q.x = 40;
    startMove(w, p, 'fheavy'); startMove(w, q, 'fheavy');
    run(w, 40, undefined, () => p.damage > 0);
    expect([p.stopVictim, q.stopVictim]).toEqual([true, true]);
  });
  // BUG: a dash attack started close slides past before its first active frame.
  test('dash attacks hit a foe 60 units ahead', () => {
    for (const a of FIGHTER_IDS) { const { w, p, q } = duel(a, 'gavel', 60); startMove(w, p, 'dash'); run(w, 30); expect(q.damage, a).toBeGreaterThan(0); }
  });
  // BUG: a Gavel frozen in Reserve Price still refuses, hits back, and then keeps 14 frames of invulnerability for the whole time stop.
  test('Thirteenth Hour is not cancelled out by a frozen Reserve Price', () => {
    const { w, p, q } = duel('tourbillon', 'gavel', 70);
    p.meter = 100;
    startMove(w, q, 'dspecial');
    run(w, 330, (i) => [i === 0 ? ULT : w.timestop ? { x: 0.5 * (p.x < q.x ? 1 : -1), buttons: i % 3 ? 0 : 2 } : {}, {}]);
    expect(q.damage).toBeGreaterThan(0);
  });
  // BUG: bodies still shoulder each other apart during the time stop, so she can walk a frozen foe along the roof.
  test('a foe frozen by Thirteenth Hour cannot be pushed', () => {
    const { w, p, q } = duel('tourbillon', 'gavel', 70);
    p.meter = 100;
    run(w, 240, (i) => [i === 0 ? ULT : w.timestop ? { x: 0.6 } : {}, {}]);
    expect(q.x).toBeCloseTo(70, 0);
  });
  // BUG (tuning): an even trade of 110% each fills 1.6 bars; the target is about one ultimate per stock.
  test('an even stock is worth about one ultimate', () => {
    const { w, p, q } = duel('gavel', 'gavel');
    let total = 0;
    for (let n = 0; n < 40 && p.damage < 110; n++) {
      ground(p, -40); ground(q, 40); p.facing = 1; q.facing = -1; p.stale = []; q.stale = [];
      const s = (['ftilt', 'fheavy', 'dtilt', 'jab'] as const)[n % 4];
      startMove(w, p, s); startMove(w, q, s);
      run(w, 30, undefined, () => { total += p.meter; p.meter = 0; return false; });
    }
    expect((total * 110) / p.damage).toBeLessThan(125);
  });
});
