import { afterEach, describe, expect, it } from 'vitest';
import { createCpu, type Level } from '../src/ai/cpu';
import { FIGHTER_IDS, NO_INPUT, type FighterId, type InputFrame } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

/** Drop a fighter off stage, let the CPU drive, and see if it gets back. The other fighter stands far away. */
function recovers(char: FighterId, level: Level, seed: number, at: { x: number; y: number; vx?: number; jumps?: number; kx?: number; stun?: number }): boolean {
  const w = createWorld([{ char }, { char: 'gavel' }], { stocks: 3, time: 0, training: true }, seed);
  const f = w.fighters[0], cpu = createCpu(level, seed, char), side = at.x < 0 ? 1 : -1;
  w.fighters[1].x = side * 560;
  for (let t = 0; t < 30; t++) step(w, [NO_INPUT, NO_INPUT]);
  Object.assign(f, { x: at.x, px: at.x, y: at.y, py: at.y, vx: at.vx ?? 0, vy: 0, kx: at.kx ?? 0, grounded: false, state: at.stun ? 'hitstun' : 'air', sf: 0, dur: at.stun ?? 0, jumps: at.jumps ?? 1, history: [], move: null });
  for (let t = 0; t < 700; t++) {
    step(w, [cpu.think(w, 0), NO_INPUT]);
    if (w.events.some((e) => e.t === 'ko' && e.f === 0)) return false;
    if (f.grounded && f.platform < 1000 && Math.abs(f.x) < 600) return true;
  }
  return false;
}

// Long matches hog the thread: let the test runner get a word in.
afterEach(() => new Promise<void>((r) => { setTimeout(r); }));

describe('recovery', () => {
  const spots = [
    { x: -720, y: 40 }, { x: 760, y: 160 }, { x: -900, y: -120 }, { x: 980, y: -260 }, { x: -650, y: 260 },
    { x: 700, y: 60, jumps: 0 }, { x: -760, y: -60, jumps: 0 }, { x: -800, y: -150, kx: -9, stun: 25 }, { x: 640, y: 180, vx: 4 },
  ];
  for (const char of FIGHTER_IDS) {
    it(`${char} gets home from off stage`, () => {
      const lost: string[] = [];
      for (const level of [4, 6, 9] as const) for (const s of spots) for (const seed of [1, 2, 3]) if (!recovers(char, level, seed, s)) lost.push(`L${level} #${seed} ${JSON.stringify(s)}`);
      expect(lost).toEqual([]);
    });

    it(`${char} is lost far out without a jump, and only then`, () => {
      const lost = (jumps: number) => { const out: string[] = []; for (let x = 700; x <= 1450; x += 75) for (let y = -300; y <= 500; y += 100) if ((jumps || (x > 1200 && y >= 300)) && !recovers(char, 9, 1, { x, y, jumps })) out.push(`${x},${y}`); return out; };
      expect(lost(1)).toEqual([]);
      expect(lost(0).length).toBeGreaterThan(0);
    }, 30000);
  }
});

function play(a: FighterId, la: Level, b: FighterId, lb: Level, seed: number, check?: (i: InputFrame[]) => void): number {
  const w = createWorld([{ char: a }, { char: b }], { stocks: 3, time: 420, training: false }, seed);
  const c = [createCpu(la, seed, a), createCpu(lb, seed + 500, b)];
  for (let t = 0; t < 60 * 440 && w.phase !== 'end'; t++) { const i = c.map((k, n) => k.think(w, n)); check?.(i); step(w, i); }
  expect(w.phase).toBe('end');
  return w.winner;
}

describe('matches', () => {
  it('level 9 beats level 1 at least 80% of the time', () => {
    let wins = 0;
    for (let n = 0; n < 20; n++) {
      const a = FIGHTER_IDS[n % 4], b = FIGHTER_IDS[(n * 3 + (n >> 2)) % 4], first = n % 2 === 0;
      const r = first ? play(a, 9, b, 1, n + 1) : play(b, 1, a, 9, n + 1);
      if (r === (first ? 0 : 1)) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(16);
  }, 60000);

  it('each step up the ladder is harder', () => {
    // Level 6 against level 3: clearly better, not perfect.
    let wins = 0;
    for (let n = 0; n < 16; n++) { const a = FIGHTER_IDS[n % 4], b = FIGHTER_IDS[(n >> 2) % 4]; if ((n % 2 ? play(b, 3, a, 6, n + 1) : play(a, 6, b, 3, n + 1)) === n % 2) wins++; }
    expect(wins).toBeGreaterThanOrEqual(10);
  }, 60000);

  it('is deterministic and never sends a broken stick value', () => {
    const log = () => { let h = 0; play('tourbillon', 6, 'gavel', 6, 9, (i) => { for (const k of i) { if (!(Math.abs(k.x) <= 1 && Math.abs(k.y) <= 1)) throw new Error('bad stick'); h = (h * 31 + Math.round(k.x * 100) + k.buttons * 7) | 0; } }); return h; };
    expect(log()).toBe(log());
  }, 60000);
});
