import { afterEach, describe, expect, it } from 'vitest';
import { createCpu, type Level } from '../src/ai/cpu';
import { bout } from '../src/ai/sparring';
import { FIGHTER_IDS } from '../src/sim/types';

// Long matches hog the thread: let the test runner get a word in.
afterEach(() => new Promise<void>((r) => { setTimeout(r); }));

describe('taunts', () => {
  it('come now and then from level 5, with room to spare, and never below', () => {
    for (const [level, min] of [[4, 0], [6, 1]] as const) {
      let taunts = 0, kos = 0;
      for (let s = 1; s <= 12; s++) bout(['gavel', 'ballast'], [createCpu(level, s, 'gavel'), createCpu(level, s + 500, 'ballast')], s, undefined, (w) => {
        for (const e of w.events) {
          if (e.t === 'ko') kos++;
          if (e.t !== 'taunt') continue;
          taunts++;
          const f = w.fighters[e.f], o = w.fighters[1 - e.f];
          expect(f.grounded && (o.state === 'dead' || Math.hypot(o.x - f.x, o.y - f.y) > 450)).toBe(true);
        }
      });
      if (!min) expect(taunts).toBe(0);
      else { expect(taunts).toBeGreaterThanOrEqual(min); expect(taunts).toBeLessThan(kos * 0.5); }
    }
  }, 60000);
});

describe('three and four at once', () => {
  it.each([[3, 'cornice'], [4, 'cornice'], [4, 'bareroof']] as const)('%i CPUs fight to the end on %s, all of them taking part', (n, stage) => {
    for (let s = 1; s <= 4; s++) {
      const chars = FIGHTER_IDS.map((_, i) => FIGHTER_IDS[(i + s) % 4]).slice(0, n), landed = chars.map(() => 0);
      const w = bout(chars, chars.map((c, i) => createCpu((s * 2) as Level, s * 9 + i, c)), s, stage, (v) => { for (const e of v.events) if (e.t === 'hit') landed[e.by]++; });
      expect(w.phase).toBe('end');
      expect(w.fighters.filter((f) => f.stocks > 0)).toHaveLength(1);
      expect(Math.min(...landed)).toBeGreaterThan(5);
    }
  }, 60000);
});
