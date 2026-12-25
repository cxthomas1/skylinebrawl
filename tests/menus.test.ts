import { describe, expect, it } from 'vitest';
import { nextLevel, outbid } from '../src/ui/match';
import { whyLost } from '../src/ui/copy';
import { createWorld } from '../src/sim/world';
import type { MatchConfig } from '../src/app-types';

const cfg = (cpu: number, over: Partial<MatchConfig> = {}) => ({ mode: 'brawl', players: [{ char: 'fresnel', device: 'keys1', cpu: 0 }, { char: 'gavel', device: 'cpu', cpu }], ...over }) as unknown as MatchConfig;
const ended = (winner: number, falls: number) => {
  const w = createWorld([{ char: 'fresnel', cpu: 0 }, { char: 'gavel', cpu: 3 }], { stocks: 3, time: 0, training: false } as never, 1, 'cornice');
  w.winner = winner; w.fighters[0].stats.falls = falls; return w;
};

describe('the offer after a match against one CPU', () => {
  it('goes one down after a loss, one up after a win, two up after a win without a fall', () => {
    expect(nextLevel(cfg(5), ended(1, 3))).toBe(4);
    expect(nextLevel(cfg(5), ended(0, 1))).toBe(6);
    expect(nextLevel(cfg(5), ended(0, 0))).toBe(7);
  });
  it('stays between 1 and 9 and disappears when there is nowhere to go', () => {
    expect(nextLevel(cfg(1), ended(1, 3))).toBeNull();
    expect(nextLevel(cfg(8), ended(0, 0))).toBe(9);
    expect(nextLevel(cfg(9), ended(0, 0))).toBeNull();
  });
  it('is not made in training, without a winner, or between people', () => {
    expect(nextLevel(cfg(5, { mode: 'training' }), ended(0, 0))).toBeNull();
    expect(nextLevel(cfg(5), ended(-1, 0))).toBeNull();
    const two = cfg(5); two.players[1].device = 'keys2' as never; expect(nextLevel(two, ended(0, 0))).toBeNull();
  });
});

describe('why you lost', () => {
  const base = ended(1, 3).fighters[0].stats;
  it('names the most useful reason first', () => {
    expect(whyLost({ ...base, slips: 2, falls: 3, taken: 300 }, 'gavel')).toContain('fell twice');
    expect(whyLost({ ...base, falls: 3, shields: 0, taken: 200 }, 'gavel')).toContain('never blocked');
    expect(whyLost({ ...base, falls: 3, shields: 4, taken: 200, dealt: 240, kos: 0 }, 'gavel')).toContain('240%');
    expect(whyLost({ ...base, falls: 3, shields: 4, taken: 200, dealt: 100, kos: 1 }, 'gavel')).toMatch(/^Next time: /);
  });
});

it('plays the losing song only when no person at the controls won', () => {
  expect(outbid(cfg(3), 0)).toBe(false); expect(outbid(cfg(3), 1)).toBe(true); expect(outbid(cfg(3), -1)).toBe(true);
  const bots = cfg(3); bots.players[0].device = 'cpu'; expect(outbid(bots, 1)).toBe(false);
});
