import { describe, expect, it } from 'vitest';
import type { DeviceId } from '../src/app-types';
import { createSolo } from '../src/input/solo';
import { readSettings, DEFAULTS } from '../src/settings';
import { Btn, NO_INPUT, type InputFrame } from '../src/sim/types';

function rig(...ids: DeviceId[]) {
  const now: Partial<Record<DeviceId, Partial<InputFrame>>> = {}, reads: Record<string, number> = {};
  const solo = createSolo({ connected: () => ids, read: (d) => { reads[d] = (reads[d] ?? 0) + 1; return { ...NO_INPUT, ...now[d] }; } });
  solo.reset();
  let device = ids[0];
  return { now, reads, tick(n = 1) { let r = solo.read(device); device = r.device; for (let i = 1; i < n; i++) { r = solo.read(device); device = r.device; } return r; } };
}

describe('one person, several devices', () => {
  it('a key takes over from touch at once, and that first press counts', () => {
    const r = rig('touch', 'kb1', 'kb2'); r.tick(5);
    r.now.kb1 = { x: 1 };
    expect(r.tick()).toEqual({ device: 'kb1', input: { ...NO_INPUT, x: 1 } });
  });
  it('both halves of the keyboard play, whichever the menu picked', () => {
    const r = rig('kb2', 'kb1'); r.tick(5);
    r.now.kb2 = { x: -1 }; r.now.kb1 = { buttons: Btn.ATTACK };
    expect(r.tick().input).toEqual({ ...NO_INPUT, x: -1, buttons: Btn.ATTACK });
  });
  it('using both halves together does not make the prompts flicker', () => {
    const r = rig('kb2', 'kb1'); r.tick(5); const seen = new Set<string>();
    for (let i = 0; i < 200; i++) { r.now.kb2 = { x: i % 20 < 12 ? 1 : 0 }; r.now.kb1 = { buttons: i % 14 < 5 ? Btn.ATTACK : 0 }; seen.add(r.tick().device); }
    expect([...seen]).toEqual(['kb2']);
  });
  it('a drifting stick or a button held since before the match takes nothing over', () => {
    const r = rig('kb1', 'pad0'); r.now.pad0 = { x: 0.4, buttons: Btn.JUMP };
    expect(r.tick(50).device).toBe('kb1');
    r.now.pad0 = {}; r.tick(); r.now.pad0 = { buttons: Btn.JUMP };
    expect(r.tick().device).toBe('pad0');
  });
  it('reads every device once a tick, so no press is used up twice', () => {
    const r = rig('kb1', 'kb2', 'pad0'); r.tick(7);
    expect(r.reads).toEqual({ kb1: 7, kb2: 7, pad0: 7 });
  });
});

describe('stored settings', () => {
  it('keeps what is good', () => {
    const good = { ...DEFAULTS, stage: 'bareroof', cpu: 7, time: 0, flash: false, outline: 'off', music: 0 };
    expect(readSettings(JSON.stringify(good))).toEqual(good);
    expect(readSettings('{"cpu":4}')).toEqual({ ...DEFAULTS, cpu: 4 });
  });
  it('falls back for everything else', () => {
    for (const bad of [null, '', 'nonsense', 'null', '[]', '7', '{"stage":"gone"}', '{"stage":"toString"}', '{"stocks":null,"time":null,"cpu":"x","outline":"zz","shake":-1,"flash":1,"master":"loud"}', '{"cpu":12,"stocks":2.5}'])
      expect(readSettings(bad), String(bad)).toEqual(DEFAULTS);
  });
});
