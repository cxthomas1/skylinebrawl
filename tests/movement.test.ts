import { describe, expect, test } from 'vitest';
import { G, STAGES } from '../src/data';
import { hurl } from '../src/sim/combat';
import { Btn, FIGHTER_IDS, type Fighter, type FighterId, type InputFrame, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

// Movement, ledge, recovery and defence, driven only by scripted inputs.
// test.fails marks a confirmed bug: it goes red once the bug is fixed, then drop the `.fails`.

const I = (x = 0, y = 0, buttons = 0): InputFrame => ({ x, y, cx: 0, cy: 0, buttons });
const NONE = I();
const { JUMP, ATTACK, SPECIAL, SHIELD, GRAB, ULT } = Btn;
const EDGE = 600;

/** Training match with the opponent parked on the left. */
function arena(a: FighterId, b: FighterId = 'gavel'): { w: World; f: Fighter; o: Fighter } {
  const w = createWorld([{ char: a }, { char: b }], { stocks: 3, time: 0, training: true });
  const [f, o] = w.fighters;
  f.x = 0; o.x = -550;
  return { w, f, o };
}
function put(f: Fighter, x: number, y: number): void {
  Object.assign(f, { x, y, px: x, py: y, vx: 0, vy: 0, grounded: false, state: 'air', sf: 0, dur: 0 });
}
function run(w: World, n: number, p1: (t: number) => InputFrame = () => NONE, p2: (t: number) => InputFrame = () => NONE): void {
  for (let t = 0; t < n; t++) step(w, [p1(t), p2(t)]);
}
/** Tick until `done`, or fail. */
function until(w: World, done: () => boolean, inp: (t: number) => InputFrame = () => NONE, max = 400): number {
  for (let t = 0; t < max; t++) { step(w, [inp(t), NONE]); if (done()) return t + 1; }
  throw new Error('never happened');
}
const settled = (f: Fighter) => (f.state === 'idle' && f.grounded) || f.state === 'respawn';
function jumpHeight(c: FighterId, hold: number): number {
  const { w, f } = arena(c);
  f.x = 180; // clear of the platforms
  let top = 0;
  for (let t = 0; t < 70; t++) { step(w, [I(0, 0, t < hold ? JUMP : 0), NONE]); top = Math.min(top, f.y); }
  return -top;
}

describe.each(FIGHTER_IDS)('%s', (c) => {
  test('an ordinary tap is a short hop, a hold is a full jump', () => {
    const s = arena(c).f.def.stats;
    for (const hold of [1, 4, 5, 7]) expect(jumpHeight(c, hold) / s.shortHop, `held ${hold}`).toBeCloseTo(1, 1);
    for (const hold of [8, 9, 20]) expect(jumpHeight(c, hold) / s.jump, `held ${hold}`).toBeCloseTo(1, 1);
    // Still exact when an aerial has already begun.
    const { w, f } = arena(c);
    f.x = 180;
    let top = 0;
    for (let t = 0; t < 70; t++) { step(w, [I(0, 0, (t < 6 ? JUMP : 0) | (t === 2 ? ATTACK : 0)), NONE]); top = Math.min(top, f.y); }
    expect(-top / s.shortHop).toBeCloseTo(1, 1);
  });
  test('an aimed air dodge that misses the roof leaves you falling, one over the roof does not', () => {
    for (const [x, end] of [[900, 'helpless'], [0, 'air']] as const) {
      const { w, f } = arena(c);
      put(f, x, -500);
      step(w, [I(1, 0, SHIELD), NONE]);
      expect(f.state).toBe('airdodge');
      until(w, () => f.state !== 'airdodge', () => I(1));
      expect(f.state).toBe(end);
    }
  });
  test('a taunt starts from standing, gives way after a moment, and pays only at the end', () => {
    const go = (rest: (t: number) => InputFrame, n: number) => { const a = arena(c); run(a.w, 5); step(a.w, [I(0, 0, Btn.TAUNT), NONE]); expect(a.f.state).toBe('taunt'); run(a.w, n, rest); return a; };
    const full = go(() => NONE, G.taunt.dur + 1);
    expect([full.f.state, full.f.meter]).toEqual(['idle', G.taunt.meter]);
    expect(go(() => I(0, 0, SHIELD), G.taunt.cancel - 2).f.state).toBe('taunt');
    const cut = go(() => I(0, 0, SHIELD), G.taunt.cancel + 1);
    expect([cut.f.state, cut.f.meter]).toEqual(['shield', 0]);
    const hit = go(() => NONE, 10);
    hit.o.x = hit.f.x - 60; hit.o.facing = 1;
    run(hit.w, 8, () => NONE, (t) => I(0, 0, t === 0 ? ATTACK : 0));
    expect(hit.f.state).not.toBe('taunt');
    // Shield wins over a taunt pressed with it, and a second one has to wait.
    const both = arena(c); step(both.w, [I(0, 0, Btn.TAUNT | SHIELD), NONE]); expect(both.f.state).toBe('shield');
    step(full.w, [I(0, 0, Btn.TAUNT), NONE]); expect(full.f.state).toBe('idle');
  });
  test('walk, dash, run, brake, idle', () => {
    const { w, f } = arena(c);
    run(w, 20, () => I(0.5));
    expect(f.state).toBe('walk');
    expect(f.vx).toBeCloseTo(f.def.stats.walk * 0.5, 1);
    run(w, 30);
    expect(f.state).toBe('idle');
    const seen = new Set<string>();
    f.x = -300;
    run(w, 30, () => { seen.add(f.state); return I(1); });
    expect(seen.has('dash')).toBe(true);
    expect(f.state).toBe('run');
    expect(f.vx).toBeCloseTo(f.def.stats.run, 1);
    run(w, 3);
    expect(f.state).toBe('brake');
    run(w, 30);
    expect(f.state).toBe('idle');
    expect(f.vx).toBe(0);
  });

  // BUG: land() accepts 5 units past the edge but stayOn() does not, so a slow walk is caught, set down and repeated for ever.
  test('a slow walk goes over the edge of the roof', () => {
    const { w, f } = arena(c);
    f.x = 560;
    run(w, 300, () => I(0.4));
    if (f.grounded) throw new Error(`still on the roof at ${f.x}`);
  });

  test('dash-dance never leaves dash', () => {
    const { w, f } = arena(c);
    const faces = new Set<number>();
    run(w, 60, (t) => { if (t > 0) { expect(f.state).toBe('dash'); faces.add(f.facing); } return I(t % 12 < 6 ? 1 : -1); });
    expect(faces.size).toBe(2);
  });

  test('full hop is within 5% of its stat', () => {
    const { jump } = arena(c).f.def.stats;
    expect(Math.abs(jumpHeight(c, 30) / jump - 1)).toBeLessThan(0.05);
  });
  // BUG: jumpSpeed uses sqrt(2gh), but the first tick already loses a full step of gravity, so short hops are 5.6-6.6% low.
  test('short hop is within 5% of its stat', () => {
    const { shortHop } = arena(c).f.def.stats;
    expect(Math.abs(jumpHeight(c, 1) / shortHop - 1)).toBeLessThan(0.05);
  });

  test('coyote jump keeps the air jump; a late press uses it', () => {
    for (const [late, left] of [[1, 1], [20, 0]] as const) {
      const { w, f } = arena(c);
      f.x = 520;
      until(w, () => !f.grounded, () => I(1));
      run(w, late, () => I(1, 0.7)); // down: do not snap to the ledge
      step(w, [I(1, 0.7, JUMP), NONE]);
      expect(f.vy).toBeLessThan(-8);
      expect(f.jumps).toBe(left);
    }
  });

  test('lands on a platform, stays, and drops through on held down', () => {
    const { w, f } = arena(c);
    put(f, 350, -300);
    until(w, () => f.grounded);
    expect([f.platform, f.y]).toEqual([1, STAGES.cornice.platforms[1].y]);
    run(w, 30);
    expect(f.y).toBe(STAGES.cornice.platforms[1].y);
    until(w, () => f.grounded && f.platform === -1, () => I(0, 1), 60);
    expect(f.y).toBe(0);
  });

  test('holding down never drops through the roof', () => {
    const { w, f } = arena(c);
    run(w, 120, () => { expect(f.y).toBe(0); return I(0, 1); });
  });

  test('fast fall reaches its speed and keeps it', () => {
    const { w, f } = arena(c);
    put(f, 180, -500);
    run(w, 5);
    run(w, 6, () => I(0, 1));
    expect(f.fastfall).toBe(true);
    expect(f.vy).toBe(f.def.stats.fastFall);
  });

  test('air dodge into the ground slides', () => {
    const { w, f } = arena(c);
    run(w, 5, () => I(0, 0, JUMP));
    step(w, [I(0.8, 0.6, SHIELD), NONE]);
    expect(f.state).toBe('airdodge');
    until(w, () => f.grounded, () => I(0.8, 0.6), 10);
    expect(f.state).toBe('land');
    const x = f.x;
    run(w, 9);
    expect(f.x - x).toBeGreaterThan(40);
  });

  test('one wall jump per airtime', () => {
    const { w, f } = arena(c);
    put(f, 622, 250);
    let walls = 0;
    run(w, 60, (t) => { walls += w.events.filter((e) => e.t === 'jump' && e.kind === 'wall').length; return I(-1, 0, t % 14 === 13 ? JUMP : 0); });
    expect(walls).toBe(1);
  });

  test.each([-950, 950])('recovers from x=%i, y=0 with jump and up special', (x0) => {
    const { w, f } = arena(c);
    put(f, x0, 0);
    const d = -Math.sign(x0);
    until(w, () => f.grounded || f.state === 'ledge', (t) => I(d, t === 40 ? -1 : 0, t === 0 ? JUMP : t === 40 ? SPECIAL : 0), 200);
    expect(Math.abs(f.x)).toBeLessThan(EDGE + 40);
  });
  test('recovers from under the ledge with up special alone', () => {
    const { w, f } = arena(c);
    put(f, 680, 330); f.jumps = 0;
    until(w, () => f.grounded || f.state === 'ledge', (t) => I(t < 12 ? 0 : -1, t === 0 ? -1 : 0, t === 0 ? SPECIAL : 0), 120);
    expect(f.x).toBeLessThan(EDGE + 40);
  });

  describe('ledge', () => {
    const hang = (grabs = 0) => {
      const s = arena(c);
      put(s.f, 630, 60); s.f.ledgeGrabs = grabs;
      step(s.w, [NONE, NONE]);
      return s;
    };
    test('full invulnerability on the first grab only, and a cap', () => {
      expect(hang().f.invuln).toBe(G.ledge.invuln);
      const again = hang(1).f;
      expect([again.state, again.invuln]).toEqual(['ledge', 0]);
      expect(hang(G.ledge.grabs).f.state).toBe('air');
    });
    test.each([
      ['climb', I(0, -1), 'ledgeclimb'], ['climb in', I(-1), 'ledgeclimb'], ['roll', I(0, 0, SHIELD), 'ledgeroll'], ['attack', I(0, 0, ATTACK), 'attack'],
    ] as const)('%s ends idle on the roof', (_n, inp, state) => {
      const { w, f } = hang();
      run(w, 9);
      step(w, [inp, NONE]);
      expect(f.state).toBe(state);
      run(w, 60);
      expect([f.state, f.y, f.platform]).toEqual(['idle', 0, -1]);
      if (state !== 'attack') expect(f.ledgeGrabs).toBe(0);
      expect(f.x).toBeLessThan(EDGE);
    });
    // BUG: the ledge attack puts you on the roof without clearing ledgeGrabs, so the next grab counts as a regrab.
    test('ledge attack counts as landing', () => {
      const { w, f } = hang();
      run(w, 9);
      step(w, [I(0, 0, ATTACK), NONE]);
      run(w, 60);
      put(f, 630, 60);
      step(w, [NONE, NONE]);
      if (f.state !== 'ledge') return; // would show up as an unexpected pass
      expect(f.invuln).toBe(G.ledge.invuln);
    });
    test('jump clears the roof', () => {
      const { w, f } = hang();
      run(w, 9);
      step(w, [I(0, 0, JUMP), NONE]);
      let top = 0;
      run(w, 90, (t) => { top = Math.min(top, f.y); return I(t < 30 ? -1 : 0); });
      expect(top).toBeLessThan(-150);
      expect(f.grounded).toBe(true);
    });
    test('drop and let go', () => {
      for (const inp of [I(0, 1), I(1)]) {
        const { w, f } = hang();
        run(w, 9);
        step(w, [inp, NONE]);
        expect([f.state, f.invuln]).toEqual(['air', 0]);
        run(w, 10);
        expect(f.y).toBeGreaterThan(150);
      }
    });
    test('hanging forever is not possible', () => {
      const { w, f } = hang();
      until(w, () => f.state !== 'ledge', undefined, G.ledge.max + 2);
    });
  });

  test('shield drains, breaks, recovers', () => {
    const { w, f } = arena(c);
    run(w, 60, () => I(0, 0, SHIELD));
    expect(f.state).toBe('shield');
    expect(f.shield).toBeLessThan(G.shield.max);
    until(w, () => f.state === 'dizzy', () => I(0, 0, SHIELD), 600);
    until(w, () => f.state === 'idle', undefined, 400);
    expect(f.shield).toBeGreaterThanOrEqual(G.shield.afterBreak);
  });
  test('roll, spot dodge and shield grab', () => {
    for (const [inp, state] of [[I(1, 0, SHIELD), 'roll'], [I(0, 1, SHIELD), 'spotdodge'], [I(0, 0, SHIELD | GRAB), 'attack']] as const) {
      const { w, f } = arena(c);
      run(w, 12, () => I(0, 0, SHIELD));
      step(w, [inp, NONE]);
      expect(f.state).toBe(state);
      if (state === 'attack') expect(f.move!.slot).toBe('grab');
      else { let inv = 0; run(w, 34, () => { if (f.invuln > 0) inv++; return NONE; }); expect(inv).toBeGreaterThan(12); }
      run(w, 60);
      expect([f.state, f.invuln]).toEqual(['idle', 0]);
      if (state === 'roll') expect(Math.abs(f.x - G.dodge.roll.dist)).toBeLessThan(25);
    }
  });
  test('perfect guard takes no chip, a late guard does', () => {
    const jab = (early: number) => {
      const { w, f, o } = arena(c);
      f.x = 0; f.facing = -1; o.x = -70; o.facing = 1;
      const at = o.def.moves.jab.hits[0].from;
      let parry = 0;
      run(w, at + 25, (t) => { parry += w.events.filter((e) => e.t === 'parry').length; return I(0, 0, t >= 20 + at - 1 - early ? SHIELD : 0); }, (t) => I(0, 0, t === 20 ? ATTACK : 0));
      return { parry, dmg: f.damage };
    };
    expect(jab(2)).toEqual({ parry: 1, dmg: 0 });
  });

  test('knockdown and every way up', () => {
    for (const [inp, state] of [[I(0, -1), 'getup'], [I(1), 'getuproll'], [I(0, 0, ATTACK), 'attack'], [NONE, 'getup']] as const) {
      const { w, f } = arena(c);
      put(f, 0, -120);
      hurl(w, f, 20, 300, 1, 5);
      until(w, () => f.state === 'knockdown');
      until(w, () => f.state === state, () => (f.sf >= G.down.min - 1 ? inp : NONE), 120);
      until(w, () => settled(f), undefined, 80);
    }
  });
  test('tech in place and tech roll', () => {
    for (const x of [0, 1]) {
      const { w, f } = arena(c);
      put(f, 0, -120);
      hurl(w, f, 20, 300, 1, 5);
      until(w, () => f.grounded, (t) => I(x, 0, t === 5 ? SHIELD : 0), 60);
      expect(f.state).toBe(x ? 'techroll' : 'tech');
      run(w, 40);
      expect(settled(f)).toBe(true);
    }
  });

  test('a press keeps the stick direction it was made with', () => {
    const { w, f } = arena(c);
    Object.assign(f, { state: 'land', sf: 0, dur: 6 });
    step(w, [I(0, -1, ATTACK), NONE]);
    until(w, () => !!f.move, () => I(1), 8);
    expect(f.move!.slot).toBe('utilt');
  });

  test('maximum downward launch does not go through the roof', () => {
    for (const y of [-1, -20, -89, -90, -300]) {
      const { w, f } = arena(c);
      put(f, 180, y);
      hurl(w, f, 90, 270, 1, 5);
      run(w, 60, () => { expect(f.y).toBeLessThanOrEqual(0); return NONE; });
    }
  });

  // BUG: SDI moves the body without a floor check. Below the roof line land() ignores it and walls() throws it to the stage edge.
  test('SDI down just above the roof does not teleport to the edge', () => {
    const { w, f } = arena(c);
    put(f, 0, -3);
    hurl(w, f, 12, 40, 1, 12);
    run(w, 20, (t) => I(0, t % 2 ? 1 : 0));
    expect(Math.abs(f.x)).toBeLessThan(300);
  });

  // BUG: 14 tick window with no lockout, so pressing shield every 14 ticks techs everything.
  test('mashing shield does not tech every landing', () => {
    let techs = 0;
    for (let k = 0; k < 10; k++) {
      const { w, f } = arena(c);
      put(f, 0, -300);
      hurl(w, f, 22, 290, 1, 10);
      until(w, () => f.grounded || f.state === 'airdodge', (t) => I(0, 0, (t + k) % 10 < 2 ? SHIELD : 0), 200);
      if (f.state === 'tech') techs++;
    }
    expect(techs).toBeLessThan(10);
  });
});

test('trump: the second grab takes the ledge and its invulnerability', () => {
  const { w, f, o } = arena('gavel', 'ballast');
  put(f, 630, 60);
  run(w, 10);
  put(o, 640, 60);
  run(w, 1);
  expect([o.state, o.invuln, f.state, f.invuln]).toEqual(['ledge', G.ledge.invuln, 'air', 0]);
  run(w, 8);
  expect(f.state).toBe('air');
});

// BUG: landing on her own step refunds jump and up special, so she never has to come back.
test('Fresnel cannot live off stage on her own steps', () => {
  const { w, f } = arena('fresnel');
  put(f, 1000, 300); f.jumps = 0;
  const t = until(w, () => f.state === 'dead', () => {
    if (f.input.buttons || f.y < -300) return NONE;
    if (f.grounded && f.state === 'idle') return I(0, 0, JUMP);
    return f.state === 'air' && f.vy > (f.jumps ? 4 : 0) ? I(0, -1, SPECIAL) : NONE;
  }, 3600);
  expect(t).toBeLessThan(3600);
});

// BUG: Cast Anchor reels to the ledge past the regrab cap, then pops up, for ever.
test('Ballast cannot reel to the wall for ever', () => {
  const { w, f } = arena('ballast');
  put(f, 800, 0);
  const t = until(w, () => f.state === 'dead', (n) => {
    if (f.state === 'ledge') return n % 2 ? I(0, 1) : NONE;
    return f.state === 'air' && !f.input.buttons && f.y > (f.ledgeGrabs < 5 ? 20 : 60) && f.vy >= 0 ? I(-1, 0, SPECIAL) : NONE;
  }, 3600);
  expect(t).toBeLessThan(3600);
});

// BUG: the reel sets move.total = 999 and nothing restores it when the anchor dies early (here on Fresnel's own pane).
test('Cast Anchor ends when a pane breaks the reel', () => {
  const { w, f, o } = arena('ballast', 'fresnel');
  f.x = -200; f.facing = 1; o.x = 200; o.facing = -1;
  run(w, 60, undefined, (t) => I(0, 0, t === 0 ? SPECIAL : 0));
  const p = w.entities.find((e) => e.kind === 'pane')!;
  f.x = p.x - 150; o.x = p.x; // standing inside her own pane
  step(w, [I(1, 0, SPECIAL), NONE]);
  run(w, 200);
  expect(f.state).not.toBe('attack');
});

/** Random play: no NaN, nobody inside the building, no endless invulnerability, clones agree, everything settles. */
test.each(Array.from({ length: 32 }, (_, i) => i))('fuzz %i', (g) => {
  let seed = g + 1;
  const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = (a: number[]) => a[Math.floor(R() * a.length)];
  const w = createWorld([{ char: FIGHTER_IDS[g % 4] }, { char: FIGHTER_IDS[(g >> 2) % 4] }], { stocks: 99, time: 0, training: true }, g);
  const text = (v: World) => JSON.stringify(v, (k, x) => (k === 'def' || k === 'stage' ? undefined : x));
  let twin: World | null = null, ults = 0;
  const cur = [NONE, NONE], left = [0, 0], inv = [0, 0];
  for (let t = 0; t < 1500; t++) {
    if (t % 400 === 0) for (const v of [w, twin]) v?.fighters.forEach((f) => { f.meter = 100; });
    // Clone at odd moments, including the ultimate freeze and stopped time.
    if (t % 150 === 120 || w.timestop?.ticks === 60 || w.cinematic?.ticks === 20) twin = JSON.parse(JSON.stringify(w));
    for (const p of [0, 1]) if (--left[p] <= 0) {
      left[p] = 1 + Math.floor(R() * 12);
      const toward = Math.sign(w.fighters[1 - p].x - w.fighters[p].x);
      cur[p] = I(R() < 0.5 ? toward : pick([-1, -0.5, 0, 0.5, 1]), pick([-1, 0, 0, 0, 1]), t % 400 < 3 ? ULT : R() < 0.6 ? 1 << Math.floor(R() * 7) : 0);
    }
    step(w, cur);
    if (w.events.some((e) => e.t === 'ult')) ults++;
    if (twin) { step(twin, cur); if (t % 25 === 0) expect(text(twin)).toBe(text(w)); }
    for (const f of w.fighters) {
      expect([f.x, f.y, f.vx, f.vy, f.kx, f.ky, f.shield, f.damage].every(Number.isFinite)).toBe(true);
      // Climbs cut the corner on purpose. Hit states are left out because of the SDI bug above.
      if (!['dead', 'ledgeclimb', 'ledgeroll', 'hitstun', 'reel'].includes(f.state)) expect(f.y > 2 && Math.abs(f.x) < EDGE - 2, `${f.state} inside the building at ${f.x},${f.y}`).toBe(false);
      if (!w.cinematic && !w.timestop) inv[f.id] = f.invuln > 0 && f.state !== 'respawn' ? inv[f.id] + 1 : 0;
      expect(inv[f.id]).toBeLessThan(200);
    }
  }
  expect(ults).toBeGreaterThan(0);
  // Hands off: longest honest wait is two ultimates, a fall from the top, respawn hover, land.
  run(w, 1200);
  for (const f of w.fighters) expect(settled(f), f.state).toBe(true);
});

/** Every state that can be reached is left again with no input. */
test('no state is a dead end', () => {
  const waiting = new Set(['idle', 'dead', 'respawn']);
  for (let g = 0; g < 24; g++) {
    let seed = g + 77;
    const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const w = createWorld([{ char: FIGHTER_IDS[g % 4] }, { char: FIGHTER_IDS[(g >> 2) % 4] }], { stocks: 99, time: 0, training: true }, g);
    let a = NONE, b = NONE;
    for (let t = 0; t < 1200; t++) {
      if (t % 7 === 0) { a = I(Math.sign(R() - 0.5), Math.round(R() * 2 - 1), 1 << Math.floor(R() * 6)); b = I(Math.sign(R() - 0.5), 0, 1 << Math.floor(R() * 6)); }
      step(w, [a, b]);
      if (t % 60 !== 59) continue;
      const v: World = JSON.parse(JSON.stringify(w)), seen = v.fighters.map(() => false);
      for (let n = 0; n < 700; n++) { step(v, [NONE, NONE]); v.fighters.forEach((f, i) => { if (waiting.has(f.state)) seen[i] = true; }); }
      expect(seen, v.fighters.map((f) => f.state).join()).toEqual([true, true]);
    }
  }
}, 60000);
