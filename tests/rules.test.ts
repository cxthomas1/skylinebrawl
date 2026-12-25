/** Match rules and the fixes that came out of review: 2 to 4 fighters, time matches, sudden death, time stop. */
import { describe, expect, test } from 'vitest';
import { createCpu } from '../src/ai/cpu';
import { FIGHTERS, STAGES } from '../src/data';
import { startMove } from '../src/sim/fighter';
import { Btn, FIGHTER_IDS, NO_INPUT, type Fighter, type FighterId, type InputFrame, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { standings } from '../src/ui/screens/results';

const make = (chars: FighterId[], o: { stocks?: number; time?: number; timed?: boolean; stage?: string } = {}) =>
  createWorld(chars.map((char) => ({ char })), { stocks: o.stocks ?? 3, time: o.time ?? 420, timed: o.timed, training: false }, 7, o.stage ?? 'cornice');
const run = (w: World, n: number, input: (i: number) => InputFrame[] = () => w.fighters.map(() => NO_INPUT)) => {
  const all: World['events'] = [];
  for (let i = 0; i < n; i++) { step(w, input(i)); all.push(...w.events); }
  return all;
};

/** Loses a stock the honest way: outside the blast line. */
const out = (w: World, f: Fighter) => { f.state = 'air'; f.grounded = false; f.x = w.stage.blast.left - 50; f.y = -200; run(w, 1); };

describe('rules', () => {
  test('the count lands on three even beats, then the fight starts', () => {
    const w = make(['gavel', 'fresnel']), at: number[] = [];
    for (let i = 0; i < 125; i++) { step(w, []); if (w.events.some((e) => e.t === 'count')) at.push(w.frame); }
    expect(at).toEqual([1, 60, 120]);
    expect(w.phase).toBe('fight');
  });

  test('a stock match with four fighters ends with one standing', () => {
    const w = make([...FIGHTER_IDS]);
    run(w, 130);
    for (let n = 0; n < 9; n++) { const v = w.fighters[1 + (n % 3)]; if (v.stocks > 0) out(w, v); run(w, 70); }
    expect(w.phase).toBe('end');
    expect(w.winner).toBe(0);
  });

  test('a time match counts KOs minus falls and never runs out of stocks', () => {
    const w = make(['gavel', 'ballast', 'fresnel'], { timed: true, time: 20 });
    run(w, 130);
    w.fighters[2].lastHitBy = 1; w.fighters[2].v.steady = 0;
    out(w, w.fighters[2]);
    const ev = run(w, 60 * 21);
    expect(ev.filter((e) => e.t === 'last').map((e) => (e as { n: number }).n)).toEqual([5, 4, 3, 2, 1]);
    expect(w.phase).toBe('end');
    expect(w.winner).toBe(1);
  });

  test('a fall long after the last hit is nobody\'s KO', () => {
    const w = make(['gavel', 'ballast']);
    run(w, 130);
    w.fighters[1].lastHitBy = 0; w.fighters[1].v.steady = 0;
    run(w, 100); // standing safely on the roof
    out(w, w.fighters[1]);
    expect([w.fighters[0].stats.kos, w.fighters[1].stats.falls]).toEqual([0, 1]);
  });

  test('a fall nobody caused is counted as a slip', () => {
    const w = make(['gavel', 'ballast']);
    run(w, 130);
    out(w, w.fighters[1]);
    w.fighters[0].lastHitBy = 1; w.fighters[0].v.steady = 0;
    Object.assign(w.fighters[0], { state: 'air', grounded: false, x: -1600, y: -200 });
    run(w, 2);
    expect(w.fighters.map((f) => f.stats.slips)).toEqual([0, 1]);
  });

  test('the winner always gets the victory shot', () => {
    let posed = 0, all = 0;
    for (let s = 1; s <= 60; s++) {
      const n = s % 2 ? 2 : 4, w = make(FIGHTER_IDS.map((_, i) => FIGHTER_IDS[(i + s) % 4]).slice(0, n), { stocks: 1, time: 60 }), c = w.fighters.map((_, i) => createCpu(9 as never, s * 7 + i));
      for (let t = 0; t < 60 * 100 && w.phase !== 'end'; t++) run(w, 1, () => c.map((k, i) => k.think(w, i)));
      if (w.winner < 0) continue;
      const f = w.fighters[w.winner];
      // Posing for at least the last 1.2 seconds before the results.
      let held = 0;
      for (let t = 0; t < 150; t++) { run(w, 1); expect(f.state === 'dead' && w.phaseFrame > 12).toBe(false); held = f.state === 'win' ? held + 1 : 0; }
      all++; if (held >= 72) posed++;
    }
    expect(all).toBeGreaterThan(40);
    expect(posed / all).toBeGreaterThanOrEqual(0.97);
  }, 60000);

  test('a winner flying off with the last blow still takes the applause', () => {
    const w = make(['gavel', 'ballast'], { stocks: 1 });
    run(w, 130);
    const [a, b] = w.fighters;
    Object.assign(a, { state: 'tumble', grounded: false, x: 1350, y: -300, kx: 40, launched: 40 });
    Object.assign(b, { state: 'air', grounded: false, x: -1600, y: -200 });
    run(w, 60);
    expect([w.winner, a.state, Math.abs(a.x) < 600]).toEqual([0, 'win', true]);
  });

  test('a level time match goes to one stock at 300%, and that always ends', () => {
    const w = make(['gavel', 'ballast'], { timed: true, time: 5 });
    const ev = run(w, 120 + 60 * 5);
    // TIME! first: a second in which nothing moves, then the reset, then a beat and a half to find yourself.
    expect(ev.some((e) => e.t === 'timeup')).toBe(true);
    expect([w.phase, w.phaseFrame]).toEqual(['time', 0]);
    const at = w.fighters.map((f) => f.x);
    run(w, 59);
    expect([w.phase, ...w.fighters.map((f) => f.x)]).toEqual(['time', ...at]);
    expect(run(w, 1).some((e) => e.t === 'sudden')).toBe(true);
    run(w, 89);
    expect(w.phase).toBe('intro');
    run(w, 1);
    expect(w.phase).toBe('fight');
    expect(w.fighters.every((f) => f.damage === 300 && f.stocks === 1)).toBe(true);
    run(w, 60 * 40);
    expect(w.phase).toBe('end');
  });

  test('the bare roof has no platforms and four CPUs can finish a match on it', () => {
    expect(STAGES.bareroof.platforms).toHaveLength(0);
    const w = make([...FIGHTER_IDS], { stocks: 1, time: 200, stage: 'bareroof' }), c = w.fighters.map((_, i) => createCpu(3 as never, i + 1));
    run(w, 60 * 240, () => c.map((k, i) => k.think(w, i)));
    expect(w.phase).toBe('end');
  });
});

describe('fixes from review', () => {
  test('a dodge that was active when time stopped wears off', () => {
    const w = make(['tourbillon', 'gavel']);
    run(w, 130);
    const [p, q] = w.fighters;
    p.x = -40; q.x = 40; p.meter = 100; p.facing = 1;
    let seen = false;
    run(w, 140, (i) => {
      if (w.timestop) seen = true;
      if (w.timestop?.ticks === 186) q.invuln = 3;
      return [{ ...NO_INPUT, buttons: i === 0 ? Btn.ULT : 0 }, NO_INPUT];
    });
    expect(seen).toBe(true);
    expect(q.invuln).toBe(0);
  });

  test('a bought Pane does not lock Buy It Now when it breaks', () => {
    const w = make(['gavel', 'fresnel']);
    run(w, 130);
    const g = w.fighters[0];
    g.owned = { slot: 'nspecial', char: 'fresnel', uses: 2, until: w.frame + 600 } as never;
    startMove(w, g, 'nspecial', FIGHTERS.fresnel.moves.nspecial, 'fresnel');
    run(w, 60);
    for (const e of w.entities) if (e.kind === 'pane') e.life = e.age + 1;
    run(w, 5);
    expect(g.cooldown.nspecial ?? 0).toBeLessThanOrEqual(w.frame);
  });

  test('one Dead Weight landing hits a foe once', () => {
    for (const gap of [0, 40, 60, 90]) {
      const w = make(['ballast', 'gavel']);
      run(w, 130);
      const [p, q] = w.fighters;
      p.x = 0; p.y = -150; p.grounded = false; p.state = 'air'; q.x = gap; q.y = 0;
      startMove(w, p, 'dspecial');
      const land = run(w, 60).filter((e) => e.t === 'hit' && e.to === 1);
      expect(land.length, `gap ${gap}`).toBeLessThanOrEqual(2); // the falling body, then one burst or wave
    }
  });

  test('FINAL BID remembers who went out first, so third and fourth place are right', () => {
    const w = make(['gavel', 'ballast', 'fresnel', 'tourbillon'], { stocks: 1 }); run(w, 130);
    w.fighters[0].stats.dealt = 900; out(w, w.fighters[0]); run(w, 120); out(w, w.fighters[1]); run(w, 60);
    for (const f of w.fighters.slice(2)) { f.state = 'air'; f.grounded = false; f.y = -200; f.x = w.stage.blast.left - 50; }
    run(w, 200); expect(w.sudden).toBe(true); out(w, w.fighters[3]);
    expect([w.phase, w.winner]).toEqual(['end', 2]);
    expect(standings(w).map((p) => [p.id, p.rank])).toEqual([[2, 1], [3, 2], [1, 3], [0, 4]]);
  });

  test('two last stocks lost on the same tick go to FINAL BID between those two', () => {
    for (const chars of [['gavel', 'ballast'], ['gavel', 'ballast', 'fresnel']] as FighterId[][]) {
      const w = make(chars, { stocks: 1 }); run(w, 130);
      if (w.fighters[2]) { out(w, w.fighters[2]); expect(w.phase).toBe('fight'); }
      for (const f of w.fighters.slice(0, 2)) { f.state = 'air'; f.grounded = false; f.y = -200; f.x = f.id ? w.stage.blast.right + 50 : w.stage.blast.left - 50; }
      const seen = run(w, 1); expect(seen.some((e) => e.t === 'timeup' && e.double)).toBe(true); expect(w.phase).toBe('time');
      const later = run(w, 70).find((e) => e.t === 'sudden'); expect(later && later.t === 'sudden' && later.ids).toEqual([0, 1]);
      expect(w.fighters.map((f) => f.stocks)).toEqual([1, 1, 0].slice(0, chars.length));
      // Only a second double KO, inside FINAL BID, is a real tie.
      run(w, 100); expect(w.phase).toBe('fight');
      for (const f of w.fighters.slice(0, 2)) { f.state = 'air'; f.grounded = false; f.invuln = 0; f.y = -200; f.x = f.id ? w.stage.blast.right + 50 : w.stage.blast.left - 50; }
      run(w, 1); expect([w.phase, w.winner]).toEqual(['end', -2]);
    }
  });
});
