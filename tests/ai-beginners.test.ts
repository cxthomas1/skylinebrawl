import { afterEach, describe, expect, it } from 'vitest';
import { createCpu, type Level } from '../src/ai/cpu';
import { QUICK, SLOW, bout, createLearner, type Habits } from '../src/ai/sparring';
import { FIGHTER_IDS } from '../src/sim/types';
import { scriptWins } from './script-wins';

// Long matches hog the thread: let the test runner get a word in.
afterEach(() => new Promise<void>((r) => { setTimeout(r); }));

describe('beginners', () => {
  const climb = (h: Habits, levels: Level[]) => levels.map((l) => scriptWins(l, 32, (s) => createLearner(h, s)));

  it('levels 1 to 5 are a slope for someone quick, not a wall', () => {
    const r = climb(QUICK, [1, 2, 3, 4, 5]);
    expect(r[0]).toBeGreaterThanOrEqual(0.7);
    expect(r[2]).toBeGreaterThanOrEqual(0.4);
    expect(r[3]).toBeGreaterThanOrEqual(0.2);
    expect(r[4]).toBeLessThanOrEqual(0.3);
    for (let i = 1; i < r.length; i++) { expect(r[i], `${r}`).toBeLessThanOrEqual(r[i - 1] + 0.05); expect(r[i - 1] - r[i], `${r}`).toBeLessThanOrEqual(0.5); }
  }, 120000);

  it('someone slow can win at level 1 and has a chance at 3', () => {
    const r = climb(SLOW, [1, 3]);
    expect(r[0]).toBeGreaterThanOrEqual(0.6);
    expect(r[1]).toBeGreaterThanOrEqual(0.15);
    expect(r[1]).toBeLessThanOrEqual(0.6);
  }, 60000);

  it('level 1 shuffles about instead of freezing', () => {
    let idle = 0, all = 0, worst = 0;
    for (let s = 1; s <= 16; s++) {
      const a = FIGHTER_IDS[s % 4], b = FIGHTER_IDS[(s >> 2) % 4], still = [0, 0];
      bout([a, b], [createCpu(1, s, a), createCpu(1, s + 500, b)], s, undefined, (w) => {
        if (w.phase !== 'fight' || w.cinematic || w.timestop) return;
        w.fighters.forEach((f, i) => {
          all++; if (f.state === 'idle') idle++;
          still[i] = f.state === 'idle' && w.fighters[1 - i].grounded ? still[i] + 1 : 0;
          worst = Math.max(worst, still[i]);
        });
      });
    }
    expect(idle / all).toBeLessThan(0.2);
    expect(worst).toBeLessThanOrEqual(90);
  }, 60000);
});
