import { expect, it } from 'vitest';
import { BANK_IDS, BANK_RATE, bankSamples } from '../src/audio/bank';
import { FIGHTER_IDS } from '../src/sim/types';

const LENGTH: Record<string, number> = { effort: 0.16, effort2: 0.19, hurt: 0.24, hurt2: 0.21, cry: 0.95, win: 0.5, once: 0.38, twice: 0.4, final: 0.78, fight: 0.4, sold: 0.4, call: 0.38 };
const VOICES = BANK_IDS.filter((id) => id.includes('/'));

it('every fighter has a full set of voices', () => {
  for (const f of FIGHTER_IDS) for (const v of ['effort', 'effort2', 'hurt', 'hurt2', 'cry', 'win']) expect(VOICES).toContain(`${f}/${v}`);
});
it('voices are clean: finite, loud enough, never clipped, no click at either end', () => {
  for (const id of VOICES) {
    const b = bankSamples(id), peak = b.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(b.every(Number.isFinite), id).toBe(true); expect(peak, id).toBeLessThanOrEqual(0.951); expect(peak, id).toBeGreaterThan(0.9);
    expect(Math.abs(b.length / BANK_RATE / LENGTH[id.split('/')[1]] - 1), id).toBeLessThan(0.1);
    expect(Math.max(Math.abs(b[0]), Math.abs(b[b.length - 1])), id).toBeLessThan(0.02);
  }
});
