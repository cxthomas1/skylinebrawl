/** Settings as stored in the browser. Anything there may be old, half written or edited by hand, so every value is checked. */
import type { Settings } from './app-types';
import { STAGES } from './data';

export const DEFAULTS: Settings = { master: 0.8, music: 0.6, sfx: 0.9, shake: 1, flash: true, stocks: 3, time: 420, timed: false, timedLength: 120, stage: 'cornice', cpu: 1, tapJump: true, outline: 'thick' };

/** Lowest, highest, and whether it has to be a whole number. */
const RANGE: Partial<Record<keyof Settings, [number, number, boolean]>> = {
  master: [0, 1, false], music: [0, 1, false], sfx: [0, 1, false], shake: [0, 1, false],
  stocks: [1, 9, true], time: [0, 3600, true], timedLength: [30, 3600, true], cpu: [1, 9, true],
};

export function readSettings(json: string | null): Settings {
  const out = { ...DEFAULTS };
  let saved: Record<string, unknown> | null = null;
  try { saved = JSON.parse(json ?? 'null'); } catch { /* not JSON: defaults */ }
  if (!saved || typeof saved !== 'object') return out;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v = saved[k], r = RANGE[k];
    if (typeof v !== typeof DEFAULTS[k]) continue;
    if (r && !(Number(v) >= r[0] && Number(v) <= r[1] && (!r[2] || Number.isInteger(v)))) continue;
    if (k === 'stage' && !Object.hasOwn(STAGES, v as string)) continue;
    if (k === 'outline' && !['thick', 'thin', 'off'].includes(v as string)) continue;
    (out as unknown as Record<string, unknown>)[k] = v;
  }
  return out;
}
