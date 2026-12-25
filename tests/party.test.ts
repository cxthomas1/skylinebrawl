/** Three and four fighters at once. Each case was a real bug: the game was first written for two. */
import { describe, expect, test } from 'vitest';
import { createCpu } from '../src/ai/cpu';
import { startMove } from '../src/sim/fighter';
import { Btn, NO_INPUT, type FighterId, type InputFrame, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const make = (chars: FighterId[], at: number[], o: { timed?: boolean; time?: number; stage?: string } = {}) => {
  const w = createWorld(chars.map((char) => ({ char })), { stocks: 3, time: o.time ?? 420, timed: o.timed, training: false }, 5, o.stage ?? 'bareroof');
  for (let i = 0; i < 125; i++) step(w, []);
  w.fighters.forEach((f, i) => { f.x = f.px = at[i]; f.facing = at[i] > 0 ? -1 : 1; });
  return w;
};
const run = (w: World, n: number, input: (i: number) => (InputFrame | undefined)[] = () => []) => {
  const all: World['events'] = [];
  for (let i = 0; i < n; i++) { step(w, w.fighters.map((_, k) => input(i)[k] ?? NO_INPUT)); all.push(...w.events); }
  return all;
};

describe('hits from two sides', () => {
  test('a jab from a third fighter does not cancel a KO launch or steal the credit', () => {
    const w = make(['gavel', 'fresnel', 'tourbillon'], [-80, 0, 75]);
    w.fighters[1].damage = 130; w.fighters[1].facing = -1;
    startMove(w, w.fighters[0], 'fheavy');
    let jab = -1;
    run(w, 150, (i) => {
      if (jab < 0 && w.events.some((e) => e.t === 'hit' && e.by === 0)) { jab = i; startMove(w, w.fighters[2], 'jab'); }
      return [];
    });
    expect(jab).toBeGreaterThan(0);
    expect(w.fighters[1].stocks).toBe(2);
    expect(w.fighters[0].stats.kos).toBe(1);
  });

  test('a perfect guard holds against both attackers', () => {
    const w = make(['gavel', 'fresnel', 'gavel'], [-70, 0, 70]);
    startMove(w, w.fighters[0], 'fheavy'); startMove(w, w.fighters[2], 'fheavy');
    const from = w.fighters[0].def.moves.fheavy.hits[0].from;
    const ev = run(w, 40, (i) => [undefined, { ...NO_INPUT, buttons: i >= from - 3 ? Btn.SHIELD : 0 }]);
    expect(ev.some((e) => e.t === 'parry')).toBe(true);
    expect(w.fighters[1].damage).toBe(0);
  });

  test('stopping time does not cancel a launch someone else already landed', () => {
    const w = make(['gavel', 'fresnel', 'tourbillon'], [-80, 0, 520]);
    w.fighters[1].damage = 130; w.fighters[2].meter = 100;
    startMove(w, w.fighters[0], 'fheavy');
    const from = w.fighters[0].def.moves.fheavy.hits[0].from, at = w.fighters[2].def.moves.ultimate.params!.at;
    run(w, 700, (i) => [undefined, undefined, { ...NO_INPUT, buttons: i === from - at + 1 ? Btn.ULT : 0 }]);
    expect(w.fighters[2].stats.ults).toBe(1);
    expect(w.fighters[1].stocks).toBe(2);
    expect(w.fighters[0].stats.kos).toBe(1);
  });
});

describe('choosing between opponents', () => {
  test('grabs take the nearer foe whatever their player number', () => {
    for (const [a, b, want] of [[100, 45, 2], [45, 100, 1]] as const) {
      const w = make(['gavel', 'fresnel', 'fresnel'], [0, a, b]);
      startMove(w, w.fighters[0], 'grab');
      run(w, 14);
      expect(w.fighters[0].grabId).toBe(want);
    }
  });

  test('one paddle swing buys from one seller', () => {
    const w = make(['gavel', 'fresnel', 'ballast'], [0, 60, 75]);
    w.fighters[1].lastSpecial = 'sspecial'; w.fighters[2].lastSpecial = 'dspecial';
    startMove(w, w.fighters[0], 'nspecial');
    const ev = run(w, 30);
    expect(ev.filter((e) => e.t === 'buy')).toHaveLength(1);
    expect(w.fighters[0].owned?.from).toBe('fresnel');
    expect(w.fighters[2].sold).toEqual({});
  });

  test('ultimates go for the foe who can be hit, not the one respawning', () => {
    for (const char of ['gavel', 'ballast'] as const) {
      const w = make([char, 'fresnel', 'tourbillon'], [-90, 0, 480]);
      const r = w.fighters[1];
      r.state = 'respawn'; r.sf = 0; r.grounded = false; r.x = -90; r.y = -520;
      w.fighters[0].meter = 100;
      run(w, 320, (i) => [{ ...NO_INPUT, buttons: i === 0 ? Btn.ULT : 0 }]);
      expect(w.fighters[2].damage + w.fighters[2].stats.falls * 100, char).toBeGreaterThan(10);
    }
  });

  test('CPUs fight whoever is near and keep fighting when player one is out', () => {
    const w = make(['fresnel', 'gavel', 'ballast'], [-560, 100, 300]), c = [null, createCpu(6, 3), createCpu(6, 4)];
    w.fighters[0].stocks = 0; w.fighters[0].state = 'dead';
    const ev = run(w, 900, () => c.map((k, i) => k?.think(w, i)));
    expect(ev.filter((e) => e.t === 'hit').length).toBeGreaterThan(5);
    const v = make(['fresnel', 'gavel', 'ballast'], [-560, 100, 300]), d = createCpu(6, 3);
    run(v, 60, () => [undefined, d.think(v, 1)]);
    expect(v.fighters[1].x).toBeGreaterThan(60);
  });
});

describe('rules', () => {
  test('nothing after the bell changes the score', () => {
    const w = make(['gavel', 'fresnel', 'ballast'], [-300, 0, 300], { timed: true, time: 3 });
    w.fighters[0].stats.kos = 1;
    run(w, 60 * 3);
    expect(w.phase).toBe('end');
    const f = w.fighters[0];
    f.lastHitBy = 1; f.v.steady = 0; f.state = 'air'; f.grounded = false; f.x = -1600; f.y = -200;
    run(w, 3);
    expect([f.stats.falls, w.fighters[1].stats.kos, w.winner]).toEqual([0, 0, 0]);
  });

  test('two finalists start on opposite sides facing each other', () => {
    for (const pair of [[0, 2], [1, 3]]) {
      const w = make(['gavel', 'fresnel', 'ballast', 'tourbillon'], [-350, 350, -120, 120], { time: 3 });
      w.fighters.forEach((f) => { f.stocks = pair.includes(f.id) ? 2 : 1; });
      const ev = run(w, 60 * 3 + 65), s = ev.find((e) => e.t === 'sudden');
      expect(s && 'ids' in s ? s.ids : null).toEqual(pair);
      const [a, b] = pair.map((i) => w.fighters[i]);
      expect(Math.sign(b.x - a.x)).toBe(a.facing);
      expect(Math.sign(a.x - b.x)).toBe(b.facing);
      expect(Math.abs(a.x - b.x)).toBeGreaterThan(500);
    }
  });

  test('four fighters never respawn on the same spot', () => {
    const w = make(['gavel', 'fresnel', 'ballast', 'tourbillon'], [-350, 350, -120, 120]);
    for (const f of w.fighters) { f.state = 'air'; f.grounded = false; f.x = -1600; f.y = -200; }
    run(w, 62);
    expect(new Set(w.fighters.map((f) => f.x)).size).toBe(4);
  });
});
