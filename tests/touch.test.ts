import { describe, expect, it } from 'vitest';
import { hudCard, layoutSpots, ORDER, scaleFor, snapStick, swipeDir, TouchCore, type TouchBtn } from '../src/input/touch';
import { Btn, FIGHTER_IDS, type InputFrame } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { coachFor, type Progress } from '../src/ui/coach';

function rig() {
  const clock = { t: 1000 };
  const c = new TouchCore(() => clock.t);
  c.spots = layoutSpots(844, 390, 1);
  const at = (b: TouchBtn) => { const s = c.spots.find((p) => p.id === b)!; return [s.x, s.y] as const; };
  const tick = (n = 1) => { let f = c.read(); for (let i = 1; i < n; i++) { clock.t += 1000 / 60; f = c.read(); } clock.t += 1000 / 60; return f; };
  return { c, clock, at, tick };
}

describe('buttons', () => {
  it('shows a tap shorter than a tick for exactly one read, on every button', () => {
    for (const b of ORDER) {
      const r = rig(); r.c.spots.find((p) => p.id === 'ULT')!.on = true;
      r.c.down(1, ...r.at(b)); r.c.up(1);
      expect(r.tick().buttons).toBe(Btn[b]);
      expect(r.tick().buttons).toBe(0);
    }
  });
  it('holds jump while touched', () => {
    const r = rig();
    r.c.down(1, ...r.at('JUMP'));
    expect(r.tick().buttons).toBe(Btn.JUMP); expect(r.tick(20).buttons).toBe(Btn.JUMP);
    r.c.up(1); expect(r.tick().buttons).toBe(0);
  });
  it('fires a still attack after 70 ms, once, and never adds a heavy', () => {
    const r = rig(), [x, y] = r.at('ATTACK');
    r.c.down(1, x, y);
    let presses = 0, prev = 0, first = -1;
    for (let i = 0; i < 30; i++) {
      if (i === 12) r.c.move(1, x + 60, y);
      const f = r.tick();
      if (f.buttons & Btn.ATTACK && !prev) { presses++; first = i; }
      prev = f.buttons & Btn.ATTACK;
      expect(f.cx).toBe(0);
    }
    expect(presses).toBe(1); expect(first).toBeLessThanOrEqual(5);
  });
  it('turns a swipe from attack into a held aimed heavy without an attack', () => {
    const r = rig(), [x, y] = r.at('ATTACK');
    r.c.down(1, x, y); expect(r.tick().buttons).toBe(0);
    r.c.move(1, x - 20, y + 4);
    for (let i = 0; i < 20; i++) expect(r.tick()).toMatchObject({ cx: -1, cy: 0, buttons: 0 });
    r.c.up(1); expect(r.tick()).toMatchObject({ cx: 0, buttons: 0 });
  });
  it('keeps a whole swipe that happens between two reads', () => {
    const r = rig(), [x, y] = r.at('ATTACK');
    r.c.down(1, x, y); r.c.move(1, x, y - 30); r.c.up(1);
    expect(r.tick()).toMatchObject({ cx: 0, cy: -1 }); expect(r.tick().cy).toBe(0);
  });
  it('aims a special by swipe on the press tick, then gives the stick back', () => {
    const r = rig(), [x, y] = r.at('SPECIAL');
    r.c.down(9, 100, 300); r.c.move(9, 160, 300);
    r.c.down(1, x, y); r.c.move(1, x + 2, y - 20);
    expect(r.tick()).toMatchObject({ x: 0, y: -1, buttons: Btn.SPECIAL });
    expect(r.tick()).toMatchObject({ x: 1, y: 0, buttons: Btn.SPECIAL });
  });
  it('does not let an opposing stick turn a sideways special around', () => {
    const r = rig(), [x, y] = r.at('SPECIAL');
    r.c.down(9, 200, 300); r.c.move(9, 140, 300);
    r.c.down(1, x, y); r.c.move(1, x + 20, y);
    expect(r.tick().x).toBe(1); expect(r.tick(4).x).toBe(0); r.tick(3); expect(r.tick().x).toBe(-1);
  });
  it('uses the stick for a plain special, even if the stick was let go while waiting', () => {
    const r = rig();
    r.c.down(9, 100, 300); r.c.down(1, ...r.at('SPECIAL')); r.c.move(9, 100, 240); r.tick(2); r.clock.t += 200;
    r.c.up(9); r.c.up(1);
    expect(r.tick()).toMatchObject({ y: -1, buttons: Btn.SPECIAL });
  });
  it('slides from one button to another', () => {
    const r = rig();
    r.c.down(1, ...r.at('SHIELD')); expect(r.tick().buttons).toBe(Btn.SHIELD);
    r.c.move(1, ...r.at('GRAB')); expect(r.tick().buttons).toBe(Btn.GRAB);
    r.c.move(1, ...r.at('ATTACK')); expect(r.tick().buttons).toBe(Btn.ATTACK);
    r.c.up(1); expect(r.tick().buttons).toBe(0);
  });
  it('settles a waiting attack at once when another button goes down', () => {
    const r = rig();
    r.c.down(1, ...r.at('ATTACK')); r.c.down(2, ...r.at('JUMP'));
    expect(r.tick().buttons).toBe(Btn.ATTACK | Btn.JUMP);
  });
  it('shows a gap between two fast taps, and drops stale presses', () => {
    const r = rig();
    r.c.down(1, ...r.at('JUMP')); r.tick(); r.c.up(1); r.c.down(1, ...r.at('JUMP'));
    expect(r.tick().buttons).toBe(0); expect(r.tick().buttons).toBe(Btn.JUMP);
    r.c.up(1); r.tick(2); r.c.down(1, ...r.at('JUMP')); r.c.up(1); r.clock.t += 500;
    expect(r.tick().buttons).toBe(0);
  });
  it('clears everything, and a finger still on the glass gets the stick back', () => {
    const r = rig();
    r.c.down(1, ...r.at('SHIELD')); r.c.down(9, 100, 300); r.c.move(9, 160, 300); r.tick();
    r.c.clear(); expect(r.tick()).toEqual({ x: 0, y: 0, cx: 0, cy: 0, buttons: 0 });
    r.c.move(9, 161, 300); r.c.move(9, 230, 300); expect(r.tick().x).toBe(1);
  });
  it('ignores the ultimate while it is hidden', () => {
    const r = rig(); r.c.down(1, ...r.at('ULT')); r.c.up(1); expect(r.tick().buttons & Btn.ULT).toBe(0);
  });
});

describe('stick', () => {
  it('has a dead zone and reaches full tilt in every direction', () => {
    expect(snapStick(24, 0)).toEqual({ x: 0, y: 0 });
    expect(snapStick(35, 0).x).toBeCloseTo(0.5);
    for (const [x, y] of [[46, 0], [-46, 0], [0, 46], [0, -46]]) expect(snapStick(x, y)).toEqual({ x: Math.sign(x), y: Math.sign(y) });
    const d = snapStick(40, -40); expect(d.x).toBeGreaterThan(0.75); expect(d.y).toBeLessThan(-0.75);
    expect(snapStick(45, 10).y).toBe(0);
  });
  it('follows the thumb past the rim, so turning back is short', () => {
    const r = rig();
    r.c.down(9, 100, 300); r.c.move(9, 300, 300); expect(r.tick().x).toBe(1);
    r.c.move(9, 200, 300); expect(r.tick().x).toBe(-1);
  });
  it('stretches a quick flick down long enough to drop through a platform', () => {
    const r = rig();
    r.c.down(9, 100, 300); r.c.move(9, 104, 340); r.c.up(9);
    for (let i = 0; i < 7; i++) expect(r.tick().y).toBeGreaterThan(0.9);
    expect(r.tick().y).toBe(0);
  });
});

it('keeps buttons 8 px apart, on screen and thumb sized at every size', () => {
  for (const [w, h] of [[667, 375], [844, 390], [932, 430], [1180, 820]]) {
    const s = layoutSpots(w, h, scaleFor(h));
    for (const a of s) {
      const d = a.r * 2; expect(d).toBeGreaterThanOrEqual(56);
      if (a.id === 'ATTACK' || a.id === 'SPECIAL' || a.id === 'JUMP') expect(d).toBeGreaterThanOrEqual(72);
      expect(a.x + a.r).toBeLessThan(w - 6); expect(a.y + a.r).toBeLessThan(h - 6); expect(a.x - a.r).toBeGreaterThan(w * 0.5);
      for (const b of s) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r, `${a.id}-${b.id}`).toBeGreaterThanOrEqual(8);
    }
  }
});

const lift = (deg: number, side: number) => { const a = (deg * Math.PI) / 180; return [Math.cos(a) * 24 * side, -Math.sin(a) * 24] as const; };

describe('a sloppy swipe off the roof', () => {
  it('means up from 12 degrees toward the roof, and only there', () => {
    for (const side of [1, -1]) {
      for (const deg of [15, 20, 30]) expect(swipeDir(...lift(deg, side), true, side)).toEqual({ x: 0.6 * side, y: -1 });
      expect(swipeDir(...lift(5, side), true, side)).toEqual({ x: side, y: 0 });
      expect(swipeDir(...lift(30, side), true, 0)).toEqual({ x: side, y: 0 });
      expect(swipeDir(...lift(30, -side), true, side)).toEqual({ x: -side, y: 0 });
      expect(swipeDir(24 * side, 8, true, side)).toEqual({ x: side, y: 0 });
    }
  });
  it('waits for a slow swipe there, unless the stick already says up', () => {
    const slow = (rescue: 0 | 1, up = false) => {
      const r = rig(), [x, y] = r.at('SPECIAL'); r.c.rescue = rescue;
      r.c.down(9, 100, 300); r.c.move(9, up ? 100 : 160, up ? 240 : 300); r.c.down(1, x, y);
      for (let i = 0; i < 20; i++) { if (i === 6) r.c.move(1, x + 24, y - 10); const f = r.tick(); if (f.buttons & Btn.SPECIAL) return { y: f.y, i }; }
      return null;
    };
    expect(slow(1)).toMatchObject({ y: -1, i: 6 }); expect(slow(0)).toMatchObject({ y: 0 }); expect(slow(1, true)!.i).toBeLessThan(6);
  });
  it('gets every fighter home from 200 units out on either side with no jumps left', () => {
    for (const char of FIGHTER_IDS) for (const side of [-1, 1]) {
      const w = createWorld([{ char, palette: 0, cpu: 0 }, { char: 'ballast', palette: 1, cpu: 0 }], { stocks: 3, time: 180, training: false }, 1);
      const none: InputFrame = { x: 0, y: 0, cx: 0, cy: 0, buttons: 0 }, f = w.fighters[0], m = w.stage.main;
      while (w.phase !== 'fight') step(w, [none, none]);
      f.x = f.px = side < 0 ? m.x1 - 200 : m.x2 + 200; f.y = f.py = 0; f.vx = f.vy = 0; f.state = 'air'; f.grounded = false; f.jumps = 0;
      const r = rig(), [x, y] = r.at('SPECIAL'), [dx, dy] = lift(20, -side);
      r.c.rescue = -side as 1 | -1;
      r.c.down(9, 200, 300); r.c.move(9, 200 - 60 * side, 300); r.c.down(1, x, y); r.c.move(1, x + dx, y + dy);
      let home = false; const now = () => f.state as string;
      for (let i = 0; i < 240 && !home && now() !== 'dead'; i++) { if (i === 10) r.c.up(1); step(w, [r.tick(), none]); home = f.grounded || now() === 'ledge'; }
      expect(home, `${char} from ${side < 0 ? 'left' : 'right'}`).toBe(true);
    }
  });
});

describe('taunt', () => {
  const card = hudCard(0, 2, 844, 390, true), mid = [card.x + card.w / 2, card.y + card.h / 2] as const;
  it('is one tap on your own damage card', () => {
    const r = rig(); r.c.card = card;
    r.c.down(1, ...mid); expect(r.tick(3).buttons).toBe(0); r.c.up(1);
    expect(r.tick().buttons).toBe(Btn.TAUNT); expect(r.tick().buttons).toBe(0);
  });
  it('leaves a drag that starts there to the stick, and forgets a long press', () => {
    const r = rig(); r.c.card = card;
    r.c.down(1, ...mid); r.c.move(1, mid[0] + 60, mid[1]);
    expect(r.tick()).toMatchObject({ x: 1, buttons: 0 }); r.c.up(1); r.tick(8);
    r.c.down(1, ...mid); r.tick(40); r.c.up(1); expect(r.tick().buttons).toBe(0);
  });
  it('has a card of 44 px or more for every seat, clear of the pause button', () => {
    for (const [w, h] of [[667, 375], [844, 390], [1180, 820]]) for (const n of [2, 3, 4]) for (let i = 0; i < n; i++) {
      const c = hudCard(i, n, w, h, true); expect(Math.min(c.w, c.h), `${w} ${i}/${n}`).toBeGreaterThanOrEqual(44); expect(c.x + c.w).toBeLessThan(w - 54);
    }
  });
});

describe('thumbs coming back after a pause', () => {
  it('is ready with one on each side, and laying a finger on Attack does not press it', () => {
    const r = rig(), [x, y] = r.at('ATTACK');
    r.c.rest(true); r.c.down(9, 100, 300); expect(r.c.ready).toBe(false);
    r.c.down(1, x, y); expect(r.c.ready).toBe(true);
    r.c.rest(false); r.c.move(9, 160, 300);
    expect(r.tick()).toMatchObject({ x: 1, buttons: 0 }); expect(r.tick(12).buttons).toBe(0);
    r.c.up(1); r.c.down(1, x, y); r.c.up(1); expect(r.tick().buttons).toBe(Btn.ATTACK);
  });
});

describe('coach', () => {
  const none: InputFrame = { x: 0, y: 0, cx: 0, cy: 0, buttons: 0 };
  const scene = () => {
    const w = createWorld([{ char: 'fresnel', palette: 0, cpu: 0 }, { char: 'ballast', palette: 1, cpu: 1 }], { stocks: 3, time: 180, training: false }, 1);
    while (w.phase !== 'fight') step(w, [none, none]);
    const f = w.fighters[0], p: Progress = { home: 0, percent: 0, heavy: 0, asked: 0 };
    return { w, f, foe: w.fighters[1], p, fall: () => Object.assign(f, { x: w.stage.main.x1 - 80, y: 40, vy: 6, state: 'air', grounded: false }) };
  };
  it('says jump, then climb, then nothing', () => {
    const s = scene(); expect(coachFor(s.w, 0, s.p)).toBe(null);
    s.fall(); expect(coachFor(s.w, 0, s.p)).toBe('jump');
    s.f.jumps = 0; expect(coachFor(s.w, 0, s.p)).toBe('climb');
    s.f.usedUp = true; expect(coachFor(s.w, 0, s.p)).toBe(null);
  });
  it('keeps quiet in hitstun, right after a hit, on the way up and once learned', () => {
    const s = scene(); s.fall();
    expect(coachFor(s.w, 0, s.p, 10)).toBe(null);
    s.f.vy = -4; expect(coachFor(s.w, 0, s.p)).toBe(null); s.f.vy = 6;
    expect(coachFor(s.w, 0, { ...s.p, home: 2 })).toBe(null);
    s.f.state = 'hitstun'; expect(coachFor(s.w, 0, s.p)).toBe(null);
  });
  it('explains the percent once and a heavy when it finishes', () => {
    const s = scene(); Object.assign(s.foe, { damage: 12, lastHitBy: 0 });
    expect(coachFor(s.w, 0, s.p)).toBe('percent');
    s.p.percent = 1; expect(coachFor(s.w, 0, s.p)).toBe(null);
    Object.assign(s.foe, { damage: 85, x: s.f.x + 200, y: s.f.y, invuln: 0 }); expect(coachFor(s.w, 0, s.p)).toBe('heavy');
    expect(coachFor(s.w, 0, { ...s.p, heavy: 1 })).toBe(null);
  });
});
