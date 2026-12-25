import { describe, expect, it } from 'vitest';
import { Btn } from '../src/sim/types';
import { applyDeadzone, createDevices, type DevicesPlus } from '../src/input/devices';

function rig(touch: 'only' | 'also' | null = null) {
  const target = new EventTarget();
  const clock = { t: 1000 };
  const store = new Map<string, string>();
  const pads: (Gamepad | null)[] = [];
  const env = {
    touch, target, now: () => clock.t, getGamepads: () => pads,
    storage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  };
  const d: DevicesPlus = createDevices(env);
  const key = (type: string, code: string, extra: object = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { code, repeat: false, ctrlKey: false, metaKey: false, ...extra });
    target.dispatchEvent(e);
    return e;
  };
  const tick = (id: Parameters<DevicesPlus['read']>[0] = 'kb1') => { clock.t += 1000 / 60; d.poll(); return d.read(id); };
  const pad = (over: { axes?: number[]; down?: number[]; mapping?: string; id?: string } = {}) => {
    pads[0] = {
      id: over.id ?? 'Xbox', index: 0, connected: true, mapping: over.mapping ?? 'standard', axes: over.axes ?? [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: !!over.down?.includes(i), touched: false, value: over.down?.includes(i) ? 1 : 0 })),
    } as unknown as Gamepad;
  };
  return { d, clock, env, pads, pad, tick, down: (c: string, x?: object) => key('keydown', c, x), up: (c: string) => key('keyup', c), finger: () => target.dispatchEvent(new Event('touchstart')), blur: () => target.dispatchEvent(new Event('blur')) };
}

describe('keyboard', () => {
  it('keeps a tap that starts and ends between two reads, for exactly one read', () => {
    const r = rig();
    r.down('KeyJ'); r.up('KeyJ');
    expect(r.tick().buttons & Btn.ATTACK).toBeTruthy();
    expect(r.tick().buttons & Btn.ATTACK).toBeFalsy();
  });
  it('shows a gap when a held key is released and pressed again between reads', () => {
    const r = rig();
    r.down('Space'); r.tick(); r.tick();
    r.up('Space'); r.down('Space');
    expect(r.tick().buttons & Btn.JUMP).toBeFalsy();
    expect(r.tick().buttons & Btn.JUMP).toBeTruthy();
    expect(r.tick().buttons & Btn.JUMP).toBeTruthy();
  });
  it('lets the newest of two opposite directions win and falls back on release', () => {
    const r = rig();
    r.down('KeyA'); expect(r.tick().x).toBe(-1);
    r.down('KeyD'); r.tick(); expect(r.tick().x).toBe(1);
    r.up('KeyD'); expect(r.tick().x).toBe(-1);
  });
  it('keeps the two halves apart', () => {
    const r = rig();
    r.down('ArrowLeft'); r.down('KeyD');
    expect(r.tick('kb1').x).toBe(1);
    expect(r.d.read('kb2').x).toBe(-1);
  });
  it('blocks scrolling keys but leaves browser shortcuts alone', () => {
    const r = rig();
    expect(r.down('Slash').defaultPrevented).toBe(true);
    expect(r.down('KeyR', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(r.tick().buttons & Btn.GRAB).toBeFalsy();
  });
  it('forgets held keys on blur and drops stale taps', () => {
    const r = rig();
    r.down('KeyD'); r.tick(); r.blur();
    expect(r.tick().x).toBe(0);
    r.down('KeyJ'); r.up('KeyJ'); r.clock.t += 5000;
    expect(r.tick().buttons).toBe(0);
  });
  it('flush ignores a button until it is released, but keeps directions', () => {
    const r = rig();
    r.down('KeyJ'); r.down('KeyD'); r.d.flush();
    const f = r.tick();
    expect(f.buttons).toBe(0); expect(f.x).toBe(1);
    r.up('KeyJ'); r.down('KeyJ');
    expect(r.tick().buttons & Btn.ATTACK).toBeTruthy();
  });
});

describe('tap-jump', () => {
  const run = (r: ReturnType<typeof rig>, n: number) => Array.from({ length: n }, () => r.tick());
  it('turns a held up into a held jump after a short wait', () => {
    const r = rig();
    r.down('KeyW');
    const f = run(r, 6);
    expect(f[0].y).toBe(-1);
    expect(f.map((i) => !!(i.buttons & Btn.JUMP))).toEqual([false, false, false, true, true, true]);
    r.up('KeyW');
    expect(r.tick().buttons & Btn.JUMP).toBeFalsy();
  });
  it('turns a tapped up into a one-tick jump (short hop)', () => {
    const r = rig();
    r.down('KeyW'); r.tick(); r.up('KeyW');
    expect(run(r, 6).filter((i) => i.buttons & Btn.JUMP)).toHaveLength(1);
  });
  it.each(['KeyJ', 'KeyK', 'KeyL'])('does not jump when %s joins up within three ticks', (k) => {
    for (const gap of [0, 1, 2]) {
      const r = rig();
      r.down('KeyW'); const a = run(r, gap); r.down(k); const b = run(r, 12);
      expect([...a, ...b].some((i) => i.buttons & Btn.JUMP)).toBe(false);
    }
  });
  it('can be turned off', () => {
    const r = rig();
    r.d.tapJump.kb1 = false; r.down('KeyW');
    expect(run(r, 8).some((i) => i.buttons & Btn.JUMP)).toBe(false);
  });
});

describe('gamepad', () => {
  it('applies a radial deadzone and reaches full tilt', () => {
    expect(applyDeadzone(0.2, 0.1)).toEqual([0, 0]);
    expect(applyDeadzone(0.97, 0)[0]).toBeCloseTo(1);
    const [x, y] = applyDeadzone(0.5, 0.5); expect(x).toBeCloseTo(y);
  });
  it('maps buttons, sticks and hot-plugging', () => {
    const r = rig();
    expect(r.d.connected()).not.toContain('pad0');
    r.pad({ axes: [1, 0, 0, -1], down: [0, 7] });
    const f = r.tick('pad0');
    expect(r.d.connected()).toContain('pad0');
    expect(f.x).toBeCloseTo(1); expect(f.cy).toBeCloseTo(-1);
    expect(f.buttons).toBe(Btn.ATTACK | Btn.SHIELD);
    r.pads[0] = null;
    expect(r.tick('pad0').buttons).toBe(0);
  });
  it('LB is an instant heavy until the ultimate is ready, then waits two ticks for RB', () => {
    const r = rig();
    r.pad({ down: [4] });
    expect(r.tick('pad0').buttons).toBe(Btn.HEAVY);
    r.pad(); r.tick('pad0');
    r.d.ultReady.pad0 = true;
    r.pad({ down: [4] }); expect(r.tick('pad0').buttons).toBe(0);
    r.pad({ down: [4, 5] }); expect(r.tick('pad0').buttons).toBe(Btn.ULT);
    r.pad({ down: [5] }); expect(r.tick('pad0').buttons).toBe(Btn.ULT);
    r.pad(); r.tick('pad0');
    r.pad({ down: [4] }); r.tick('pad0'); r.pad();
    expect(r.tick('pad0').buttons).toBe(Btn.HEAVY);
  });
  it('R3 is the ultimate', () => { const r = rig(); r.pad({ down: [11] }); expect(r.tick('pad0').buttons).toBe(Btn.ULT); });
});

describe('menus', () => {
  it('fires once per press and repeats held directions', () => {
    const r = rig();
    r.down('KeyS');
    expect(r.d.menu()).toEqual([{ device: 'kb1', action: 'down' }]);
    r.clock.t += 100; expect(r.d.menu()).toEqual([]);
    r.clock.t += 300; expect(r.d.menu()).toHaveLength(1);
    r.up('KeyS'); r.clock.t += 500; expect(r.d.menu()).toEqual([]);
  });
  it('gives Enter to the half of the keyboard that moved last', () => {
    const r = rig();
    r.down('ArrowDown'); r.down('Enter');
    expect(r.d.menu().at(-1)).toEqual({ device: 'kb2', action: 'confirm' });
    r.down('Space'); expect(r.d.menu()).toEqual([{ device: 'kb1', action: 'confirm' }]);
  });
  it('sends pad edges once', () => {
    const r = rig();
    r.pad({ down: [0] }); r.d.poll(); r.d.poll();
    expect(r.d.menu()).toEqual([{ device: 'pad0', action: 'confirm' }]);
  });
});

describe('rebinding', () => {
  it('moves a key from its old job, swaps when that would leave the job empty, and survives a reload', () => {
    const r = rig();
    r.d.setKey('kb1', 'ATTACK', 'KeyK');
    expect(r.d.getKeys('kb1').ATTACK).toEqual(['KeyK']);
    expect(r.d.getKeys('kb1').SPECIAL).toEqual(['KeyG']);
    r.d.setKey('kb1', 'WALK', 'Space');
    expect(r.d.getKeys('kb1').JUMP).toEqual(['KeyQ']);
    expect(createDevices(r.env).getKeys('kb1').JUMP).toEqual(['KeyQ']);
    r.d.resetKeys();
    expect(r.d.getKeys('kb1').JUMP).toEqual(['Space']);
  });
});

describe('flick + Attack on a gamepad', () => {
  /** One entry per read: stick x (or [x, y]) and the buttons held. Returns the button names seen, and the last frame. */
  const play = (steps: [number | [number, number], ...number[]][], setup?: (r: ReturnType<typeof rig>) => void) => {
    const r = rig(); setup?.(r);
    r.pad(); for (let i = 0; i < 6; i++) r.tick('pad0');
    const frames = steps.map(([s, ...down]) => { const [x, y] = typeof s === 'number' ? [s, 0] : s; r.pad({ axes: [x, y, 0, 0], down }); return r.tick('pad0'); });
    const seen = frames.map((f) => (f.buttons & Btn.HEAVY ? 'H' : f.buttons & Btn.ATTACK ? 'A' : '-')).join('');
    return { frames, seen, first: frames.find((f) => f.buttons & (Btn.HEAVY | Btn.ATTACK)) };
  };
  it('gives a heavy that lasts as long as Attack is held', () => {
    expect(play([[1, 0], [1, 0], [1, 0], [0, 0], [0, 0], [0]]).seen).toBe('HHHHH-');
  });
  it.each([[[1, 0], 1, 0], [[-1, 0], -1, 0], [[0, -1], 0, -1], [[0, 1], 0, 1]] as [[number, number], number, number][])('aims where the stick went: %j', (s, x, y) => {
    const f = play([[s, 0]]).first!;
    expect(f.buttons).toBe(Btn.HEAVY); expect(f.x).toBeCloseTo(x); expect(f.y).toBeCloseTo(y);
  });
  it('allows Attack to come up to four reads after the stick left the middle, then it is a dash attack', () => {
    expect(play([[1], [1], [1], [1, 0]]).seen).toBe('---H');
    expect(play([[1], [1], [1], [1], [1, 0]]).seen).toBe('----A');
  });
  it('allows the stick to arrive up to two reads after Attack', () => {
    expect(play([[0, 0], [1, 0], [1, 0]]).seen).toBe('-HH');
    expect(play([[0, 0], [0.5, 0], [1, 0]]).seen).toBe('--H');
    expect(play([[0, 0], [0, 0], [0, 0], [1, 0]]).seen).toBe('--AA');
  });
  it('keeps the aim when the stick has already sprung back', () => {
    const { seen, first } = play([[-1], [0, 0]]);
    expect(seen).toBe('-H'); expect(first!.x).toBeCloseTo(-1);
  });
  it('never loses a quick tap', () => {
    expect(play([[0, 0], [0], [0], [0]]).seen).toBe('--A-');
    expect(play([[0, 0], [1], [1]]).seen).toBe('-H-');
  });
  it('leaves a slow tilt, a held stick and the d-pad alone, without delay', () => {
    expect(play([[0.4], [0.5], [0.5], [0.6], [0.6], [0.6, 0], [0.9, 0]]).seen).toBe('-----AA');
    expect(play([[0.4], [0.5], [0.6], [0.7], [0.75], [0.9], [0.9, 0]]).seen).toBe('------A');
    expect(play([[0, 15, 0]]).seen).toBe('A');
  });
  it('stays out of the way of Shield and the ultimate chord', () => {
    expect(play([[1, 7, 0]]).frames[0].buttons).toBe(Btn.SHIELD | Btn.ATTACK);
    expect(play([[1, 4, 5, 0]]).frames[0].buttons & (Btn.ULT | Btn.HEAVY)).toBe(Btn.ULT);
  });
  it('does not tap-jump on an upward heavy', () => {
    const up: [[number, number], ...number[]][] = Array.from({ length: 8 }, () => [[0, -1], 0]);
    const { seen, frames } = play([[0, 0], ...up], (r) => { r.d.tapJump.pad0 = true; });
    expect(seen).toBe('-HHHHHHHH'); expect(frames.some((f) => f.buttons & Btn.JUMP)).toBe(false);
  });
});

describe('touch', () => {
  it('is offered on a phone from the start, elsewhere after the first finger', () => {
    expect(rig('only').d.connected()).toContain('touch');
    const r = rig();
    expect(r.d.connected()).not.toContain('touch');
    r.finger();
    expect(r.d.connected()).toContain('touch');
    expect(r.d.label('touch')).toBe('Touch');
  });
  it('forwards read() to the on-screen controls, and reads as nothing without them', () => {
    const r = rig('only');
    expect(r.tick('touch')).toMatchObject({ x: 0, y: 0, buttons: 0 });
    r.d.touch = { mount() {}, setVisible() {}, sync() {}, highlight() {}, onPause: null, read: () => ({ ...r.d.read('none'), x: 0.5, buttons: Btn.SPECIAL }) };
    expect(r.tick('touch')).toMatchObject({ x: 0.5, buttons: Btn.SPECIAL });
  });
  it('knows a phone has no keyboard until a key is pressed', () => {
    const r = rig('only');
    expect(r.d.hasKeyboard()).toBe(false);
    r.down('KeyD');
    expect(r.d.hasKeyboard()).toBe(true);
    expect(rig('also').d.hasKeyboard()).toBe(true);
  });
});
