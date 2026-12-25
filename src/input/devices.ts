/**
 * Keyboards, gamepads and the on-screen controls → InputFrame (sim) and MenuEvent (menus).
 *
 * Two rules drive the design:
 *  - No press is ever lost. A key tapped and released between two reads still shows up for exactly one read.
 *  - No press is ever delayed unless it is ambiguous. Only two things are: up that might be an up-attack
 *    (tap-jump, 3 ticks) and LB/RB that might be the ultimate chord (2 ticks, and only while the ultimate is ready).
 */
import { Btn, NO_INPUT, type BtnName, type InputFrame } from '../sim/types';
import type { DeviceId, Devices, KeyAction, KeyMap, MenuEvent } from '../app-types';
import { DEFAULT_KEYS, KEY_ACTIONS } from './keys';

type KbId = 'kb1' | 'kb2';
type PadId = 'pad0' | 'pad1' | 'pad2' | 'pad3';
type Dir = 'left' | 'right' | 'up' | 'down';
export type PadKind = 'xbox' | 'playstation' | 'nintendo' | 'generic';

/** What createDevices() really returns. The extras are optional niceties for the UI. */
export interface DevicesPlus extends Devices {
  /** Ignore every button held right now until it is let go, and forget queued menu actions. Call when crossing between menus and a match. */
  flush(): void;
  /** Set per device when its fighter's meter is full. While false, LB and RB have no chord delay. */
  ultReady: Record<string, boolean>;
  padKind(id: DeviceId): PadKind;
  /** False on a phone or tablet until a key is pressed. kb1 and kb2 are always readable, this only says whether to offer them. */
  hasKeyboard(): boolean;
  /** Last device that produced a menu action. */
  lastUsed: DeviceId;
}

/** Everything the module touches outside itself, so tests can run without a browser. */
export interface DeviceEnv {
  target: EventTarget;
  getGamepads(): (Gamepad | null)[];
  now(): number;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  /** 'only': fingers are the main pointer. 'also': there is a touch screen besides a mouse. */
  touch?: 'only' | 'also' | null;
}

const STORE = 'skyline-brawl.keys.v1';
const DEADZONE = 0.24;
/** Full tilt is reached a little before the physical edge: worn sticks rarely report 1.0. */
const OUTER = 0.95;
const TRIGGER = 0.35;
const TAP_JUMP_WAIT = 3;
const CHORD_WAIT = 2;
/** Stick flick + Attack = heavy. The stick must get from below LOW to HIGH within READS, and Attack must land in that window or up to AFTER reads early. */
const FLICK_LOW = 0.35, FLICK_HIGH = 0.8, FLICK_READS = 4, FLICK_AFTER = 2;
/** A press older than this when it is finally read (tab was frozen, game was paused) is dropped. */
const LATCH_MS = 160;
const REPEAT_DELAY = 360;
const REPEAT_EVERY = 95;
const BTN_NAMES = Object.keys(Btn) as BtnName[];
const DIRS: Dir[] = ['left', 'right', 'up', 'down'];
const PAD_IDS: PadId[] = ['pad0', 'pad1', 'pad2', 'pad3'];

/** One digital input with press latching. */
class Digital {
  down = false;
  /** Order of the latest press, so the newest of two opposite directions wins. */
  seq = 0;
  private latch = -1;
  private out = false;
  private muted = false;

  press(now: number, seq: number): void { this.latch = now; this.seq = seq; }
  set(down: boolean, now: number, seq: number): void {
    if (down && !this.down) this.press(now, seq);
    this.down = down;
    if (!down) this.muted = false;
  }
  sample(now: number): boolean {
    if (this.muted) { this.latch = -1; return (this.out = false); }
    if (this.latch >= 0 && now - this.latch < LATCH_MS) {
      // Released and pressed again since the last read: show the gap first, then the new press.
      if (this.out) return (this.out = false);
      this.latch = -1;
      return (this.out = true);
    }
    this.latch = -1;
    return (this.out = this.down);
  }
  mute(): void { this.latch = -1; this.out = false; if (this.down) this.muted = true; }
  clear(): void { this.down = false; this.latch = -1; this.out = false; this.muted = false; }
}

class DeviceState {
  acts: Record<KeyAction, Digital>;
  // Analog, gamepads only.
  lx = 0; ly = 0; cx = 0; cy = 0;
  // Tap-jump: pending countdown, whether up is currently acting as a held jump, ticks since the last attack press.
  prevUp = false; pend = 0; jumpHeld = false; sinceAttack = 99; prevAttack = false;
  // Ultimate chord.
  chord = false; heldL = 0; heldR = 0;
  // Flick heavy. mag: raw stick tilt. age: reads since the flick left the middle. wait: reads an undecided Attack has been held back, -1 when none.
  mag = 0; flick = { prev: 0, sinceLow: 99, age: 99, x: 0, y: 0, wait: -1, heavy: false, attack: false };
  // Menu key-repeat.
  repeat: { dir: Dir; at: number } | null = null;
  resetFlick(): void { this.flick = { prev: this.mag, sinceLow: 99, age: 99, x: 0, y: 0, wait: -1, heavy: false, attack: false }; }
  constructor() { this.acts = Object.fromEntries(KEY_ACTIONS.map((a) => [a, new Digital()])) as Record<KeyAction, Digital>; }
  clear(): void {
    for (const a of KEY_ACTIONS) this.acts[a].clear();
    this.lx = this.ly = this.cx = this.cy = this.mag = 0;
    this.resetFlick();
    this.prevUp = false; this.pend = 0; this.jumpHeld = false; this.chord = false; this.heldL = this.heldR = 0; this.repeat = null;
  }
}

function browserEnv(): DeviceEnv {
  let storage: Storage | null = null;
  try { storage = window.localStorage; } catch { /* sandboxed frame */ }
  const mq = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches;
  return {
    touch: mq('(pointer: coarse)') ? 'only' : mq('(any-pointer: coarse)') ? 'also' : null,
    target: window,
    getGamepads: () => { try { return navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch { return []; } },
    now: () => performance.now(),
    storage,
  };
}

const cloneKeys = (k: Record<KbId, KeyMap>): Record<KbId, KeyMap> => JSON.parse(JSON.stringify(k));

function loadKeys(storage: DeviceEnv['storage']): Record<KbId, KeyMap> {
  const keys = cloneKeys(DEFAULT_KEYS);
  try {
    const saved = JSON.parse(storage?.getItem(STORE) ?? 'null');
    for (const kb of ['kb1', 'kb2'] as const) {
      for (const a of KEY_ACTIONS) {
        const v = saved?.[kb]?.[a];
        if (Array.isArray(v) && v.every((c) => typeof c === 'string')) keys[kb][a] = v;
      }
    }
    // Saved before an action existed: its default key may have been given another job since, and that job keeps it.
    const own = new Set<string>();
    for (const kb of ['kb1', 'kb2'] as const) for (const a of KEY_ACTIONS) if (saved?.[kb]?.[a]) for (const c of keys[kb][a]) own.add(c);
    for (const kb of ['kb1', 'kb2'] as const) for (const a of KEY_ACTIONS) if (saved?.[kb] && !saved[kb][a]) keys[kb][a] = keys[kb][a].filter((c) => !own.has(c));
  } catch { /* corrupt or blocked storage: defaults */ }
  return keys;
}

export function padKindOf(id: string): PadKind {
  if (/054c|sony|dualshock|dualsense|playstation|^wireless controller/i.test(id)) return 'playstation';
  if (/057e|nintendo|joy-?con|pro controller/i.test(id)) return 'nintendo';
  if (/045e|xbox|xinput|x-box/i.test(id)) return 'xbox';
  return 'generic';
}

/** Raw pad → logical buttons. Handles the standard mapping and the common layouts browsers fail to map. */
function decodePad(p: Gamepad): { b: Record<'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'start' | 'sel' | 'r3' | Dir, boolean>; lx: number; ly: number; rx: number; ry: number } {
  const on = (i: number) => { const b = p.buttons[i]; return !!b && (b.pressed || b.value > 0.5); };
  const analog = (i: number) => { const b = p.buttons[i]; return !!b && (b.value > TRIGGER || b.pressed); };
  const ax = (i: number) => (Number.isFinite(p.axes[i]) ? p.axes[i] : 0);
  if (p.mapping === 'standard') {
    return {
      b: { a: on(0), b: on(1), x: on(2), y: on(3), lb: on(4), rb: on(5), lt: analog(6), rt: analog(7), start: on(9), sel: on(8), r3: on(11), up: on(12), down: on(13), left: on(14), right: on(15) },
      lx: ax(0), ly: ax(1), rx: ax(2), ry: ax(3),
    };
  }
  // Hat switch reported as one axis: -1 up, then clockwise in steps of 2/7. Neutral is outside [-1, 1].
  let hat = -1;
  if (p.axes.length >= 10 && Math.abs(ax(9)) <= 1.01) hat = Math.round((ax(9) + 1) * 3.5) % 8;
  const hatUp = hat === 7 || hat === 0 || hat === 1, hatRight = hat >= 1 && hat <= 3, hatDown = hat >= 3 && hat <= 5, hatLeft = hat >= 5 && hat <= 7;
  const kind = padKindOf(p.id);
  if (kind === 'xbox' && p.buttons.length <= 12) {
    // Linux xpad: triggers are axes 2 and 5 (-1 at rest), d-pad on axes 6 and 7.
    return {
      b: { a: on(0), b: on(1), x: on(2), y: on(3), lb: on(4), rb: on(5), lt: ax(2) > -0.3 && ax(2) !== 0, rt: ax(5) > -0.3 && ax(5) !== 0, start: on(7), sel: on(6), r3: on(10), up: ax(7) < -0.5, down: ax(7) > 0.5, left: ax(6) < -0.5, right: ax(6) > 0.5 },
      lx: ax(0), ly: ax(1), rx: ax(3), ry: ax(4),
    };
  }
  const west = kind === 'playstation'; // buttons run square, cross, circle, triangle
  return {
    b: {
      a: on(west ? 1 : 0), b: on(west ? 2 : 1), x: on(west ? 0 : 2), y: on(3), lb: on(4), rb: on(5), lt: analog(6), rt: analog(7), start: on(9), sel: on(8), r3: on(11),
      up: on(12) || hatUp, down: on(13) || hatDown, left: on(14) || hatLeft, right: on(15) || hatRight,
    },
    lx: ax(0), ly: ax(1), rx: ax(2), ry: p.axes.length >= 6 ? ax(5) : ax(3),
  };
}

/** Radial deadzone, rescaled so movement starts at 0 and reaches 1. */
export function applyDeadzone(x: number, y: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m <= DEADZONE) return [0, 0];
  const k = Math.min(1, (m - DEADZONE) / (OUTER - DEADZONE)) / m;
  return [x * k, y * k];
}

export function createDevices(env: DeviceEnv = browserEnv()): DevicesPlus {
  const { target, now, storage } = env;
  let keys = loadKeys(storage);
  const held = new Set<string>();
  const state: Record<string, DeviceState> = {};
  for (const id of ['kb1', 'kb2', ...PAD_IDS]) state[id] = new DeviceState();
  const pads: Record<string, { kind: PadKind; raw: Gamepad } | null> = { pad0: null, pad1: null, pad2: null, pad3: null };
  let queue: { ev: MenuEvent; at: number }[] = [];
  let seq = 0;
  let lastPoll = -1;
  let touchSeen = !!env.touch, keySeen = env.touch !== 'only';
  /** Enter, Esc and Backspace belong to whichever half of the keyboard moved a cursor last. */
  let lastKb: KbId = 'kb1';

  const emit = (device: DeviceId, action: MenuEvent['action']) => { devices.lastUsed = device; queue.push({ ev: { device, action }, at: now() }); };
  const startRepeat = (id: string, dir: Dir) => { state[id].repeat = { dir, at: now() + REPEAT_DELAY }; };
  const boundTo = (code: string, act: KeyAction): KbId | null => (keys.kb1[act].includes(code) ? 'kb1' : keys.kb2[act].includes(code) ? 'kb2' : null);
  const isBound = (code: string) => KEY_ACTIONS.some((a) => boundTo(code, a));

  function menuKey(code: string): void {
    switch (code) {
      case 'Space': return emit('kb1', 'confirm');
      case 'Enter': case 'NumpadEnter': return emit(lastKb, 'confirm');
      // In menus Esc means back, in a match it means pause. Both are sent; menus ignore a start that arrives with a back.
      case 'Escape': emit(lastKb, 'back'); return emit(lastKb, 'start');
      case 'Backspace': return emit(lastKb, 'back');
    }
    for (const d of DIRS) {
      const kb = boundTo(code, d);
      if (kb) { lastKb = kb; emit(kb, d); startRepeat(kb, d); return; }
    }
    const a = boundTo(code, 'ATTACK'), s = boundTo(code, 'SPECIAL'), h = boundTo(code, 'HEAVY');
    if (a) emit(a, 'confirm');
    else if (s) emit(s, 'back');
    else if (h) emit(h, 'alt');
    else if (code === 'KeyP' && !isBound(code)) emit(lastKb, 'start');
  }

  function onKeyDown(e: KeyboardEvent): void {
    // Keyup never arrives for keys held together with Cmd on a Mac, so forget them rather than let them stick.
    if (e.code.startsWith('Meta') || e.code.startsWith('OS')) { clearKeyboards(); return; }
    if (e.ctrlKey || e.metaKey) return;
    const code = e.code;
    if (!code) return;
    keySeen = true;
    if (devices.capture) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) devices.capture(code);
      return;
    }
    if (isBound(code) || /^(Space|Enter|NumpadEnter|Backspace|Slash|Quote|Arrow.*)$/.test(code)) e.preventDefault();
    if (e.repeat || held.has(code)) return;
    held.add(code);
    const t = now();
    for (const kb of ['kb1', 'kb2'] as const) for (const a of KEY_ACTIONS) if (keys[kb][a].includes(code)) { const d = state[kb].acts[a]; d.press(t, ++seq); d.down = true; }
    menuKey(code);
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (e.code.startsWith('Meta') || e.code.startsWith('OS')) { clearKeyboards(); return; }
    const code = e.code;
    if (!held.delete(code)) return;
    for (const kb of ['kb1', 'kb2'] as const) {
      const st = state[kb];
      for (const a of KEY_ACTIONS) if (keys[kb][a].includes(code)) st.acts[a].set(keys[kb][a].some((c) => held.has(c)), now(), seq);
      if (st.repeat && !keys[kb][st.repeat.dir].some((c) => held.has(c))) st.repeat = null;
    }
  }

  function clearKeyboards(): void { held.clear(); state.kb1.clear(); state.kb2.clear(); }

  target.addEventListener('keydown', onKeyDown as EventListener, { capture: true });
  target.addEventListener('keyup', onKeyUp as EventListener, { capture: true });
  target.addEventListener('blur', (e) => { if (e.target === target) { clearKeyboards(); queue = []; } });

  target.addEventListener('touchstart', () => { touchSeen = true; }, { capture: true, passive: true });

  function poll(): void {
    const t = now();
    lastPoll = t;
    const raw = env.getGamepads();
    for (let i = 0; i < 4; i++) {
      const id = PAD_IDS[i];
      const p = raw[i];
      const st = state[id];
      if (!p || !p.connected) { if (pads[id]) { pads[id] = null; st.clear(); } continue; }
      pads[id] = { kind: padKindOf(p.id), raw: p };
      const { b, lx, ly, rx, ry } = decodePad(p);
      const was = { confirm: st.acts.ATTACK.down, back: st.acts.SPECIAL.down, alt: st.acts.JUMP.down, start: padStart[i] };
      const set = (a: KeyAction, v: boolean) => { const d = st.acts[a]; d.set(v, t, v && !d.down ? ++seq : d.seq); };
      set('ATTACK', b.a); set('SPECIAL', b.b); set('JUMP', b.x || b.y); set('SHIELD', b.lt || b.rt); set('GRAB', b.rb); set('HEAVY', b.lb); set('ULT', b.r3); set('TAUNT', b.sel);
      for (const d of DIRS) set(d, b[d]);
      [st.lx, st.ly] = applyDeadzone(lx, ly);
      st.mag = Math.hypot(lx, ly);
      [st.cx, st.cy] = applyDeadzone(rx, ry);
      padStart[i] = b.start;
      if (b.a && !was.confirm) emit(id, 'confirm');
      if (b.b && !was.back) emit(id, 'back');
      if ((b.x || b.y) && !was.alt) emit(id, 'alt');
      if (b.start && !was.start) emit(id, 'start');
      // One menu direction at a time, from d-pad or stick.
      let dir: Dir | null = null;
      if (b.left || b.right || b.up || b.down) dir = b.up ? 'up' : b.down ? 'down' : b.left ? 'left' : 'right';
      else if (Math.hypot(lx, ly) > (st.repeat ? 0.4 : 0.6)) dir = Math.abs(lx) > Math.abs(ly) ? (lx < 0 ? 'left' : 'right') : ly < 0 ? 'up' : 'down';
      if (!dir) st.repeat = null;
      else if (st.repeat?.dir !== dir) { emit(id, dir); startRepeat(id, dir); }
    }
  }
  const padStart = [false, false, false, false];

  function axis(st: DeviceState, neg: Dir, pos: Dir, t: number): number {
    const n = st.acts[neg].sample(t), p = st.acts[pos].sample(t);
    if (n && p) return st.acts[neg].seq > st.acts[pos].seq ? -1 : 1;
    return n ? -1 : p ? 1 : 0;
  }

  /**
   * Turns Attack into a held Heavy when it lands together with a stick flick. The sim cannot change its mind once a jab has started,
   * so an Attack from a resting stick is held back up to FLICK_AFTER reads. A stick that is already tilted or running is never delayed.
   */
  function flickHeavy(st: DeviceState, b: Record<BtnName, boolean>, f: InputFrame, dpad: boolean): void {
    const k = st.flick;
    k.sinceLow = st.mag < FLICK_LOW ? 0 : Math.min(99, k.sinceLow + 1);
    k.age = Math.min(99, k.age + 1);
    if (st.mag >= FLICK_HIGH && k.prev < FLICK_HIGH && k.sinceLow <= FLICK_READS) { k.age = k.sinceLow; k.x = st.lx; k.y = st.ly; }
    k.prev = st.mag;
    const press = b.ATTACK && !k.attack;
    k.attack = b.ATTACK;
    if (k.heavy) {
      if (b.ATTACK) { b.HEAVY = true; b.ATTACK = false; return; }
      k.heavy = false;
    }
    if (press) k.wait = 0; else if (k.wait >= 0) k.wait++;
    if (k.wait < 0) return;
    const free = !dpad && !b.SHIELD && !b.ULT && !st.chord && !st.acts.HEAVY.down;
    if (free && k.age <= FLICK_READS) {
      k.heavy = b.ATTACK; k.wait = -1; k.age = 99;
      b.HEAVY = true; b.ATTACK = false;
      f.x = k.x; f.y = k.y;
    } else if (free && k.wait < FLICK_AFTER && k.sinceLow < FLICK_READS) b.ATTACK = false;
    else { b.ATTACK = true; k.wait = -1; }
  }

  function read(id: DeviceId): InputFrame {
    if (id === 'touch') return devices.touch?.read() ?? { ...NO_INPUT };
    const st = state[id];
    const f: InputFrame = { x: 0, y: 0, cx: 0, cy: 0, buttons: 0 };
    if (!st) return f;
    const t = now();
    f.x = axis(st, 'left', 'right', t);
    f.y = axis(st, 'up', 'down', t);
    const isPad = id.startsWith('pad');
    const dpad = !!(f.x || f.y);
    if (isPad) {
      if (!f.x && !f.y) { f.x = st.lx; f.y = st.ly; }
      f.cx = st.cx; f.cy = st.cy;
    }
    const b = {} as Record<BtnName, boolean>;
    for (const n of BTN_NAMES) b[n] = st.acts[n].sample(t);

    if (isPad) {
      if (b.HEAVY && b.GRAB) st.chord = true;
      else if (!b.HEAVY && !b.GRAB) st.chord = false;
      if (st.chord) {
        b.ULT = true; b.HEAVY = b.GRAB = false; st.heldL = st.heldR = 0;
      } else {
        const wait = devices.ultReady[id] ? CHORD_WAIT : 0;
        const hold = (down: boolean, n: number): [boolean, number] => (down ? [n >= wait, n + 1] : [n > 0 && n <= wait, 0]);
        [b.HEAVY, st.heldL] = hold(b.HEAVY, st.heldL);
        [b.GRAB, st.heldR] = hold(b.GRAB, st.heldR);
      }
    }

    // Taken before Attack may be held back, so tap-jump still sees the real press.
    const attacking = b.ATTACK || b.SPECIAL || b.HEAVY;
    if (isPad) flickHeavy(st, b, f, dpad);
    st.sinceAttack = attacking && !st.prevAttack ? 0 : Math.min(99, st.sinceAttack + 1);
    st.prevAttack = attacking;
    const up = f.y < -0.55;
    if (devices.tapJump[id]) {
      if (up && !st.prevUp) st.pend = st.sinceAttack <= TAP_JUMP_WAIT ? 0 : TAP_JUMP_WAIT + 1;
      if (st.pend > 0) {
        if (st.sinceAttack === 0) st.pend = 0;
        else if (--st.pend === 0) { b.JUMP = true; st.jumpHeld = up; }
      } else if (st.jumpHeld) {
        if (up) b.JUMP = true; else st.jumpHeld = false;
      }
    } else { st.pend = 0; st.jumpHeld = false; }
    st.prevUp = up;

    for (const n of BTN_NAMES) if (b[n]) f.buttons |= Btn[n];
    return f;
  }

  function menu(): MenuEvent[] {
    const t = now();
    if (t - lastPoll > 24) poll();
    for (const id of Object.keys(state)) {
      const r = state[id].repeat;
      if (r && t >= r.at) { r.at = t + REPEAT_EVERY; queue.push({ ev: { device: id as DeviceId, action: r.dir }, at: t }); }
    }
    // Generous, because a slow phone can take a while between frames. Screen changes call flush() anyway.
    const out = queue.filter((q) => t - q.at < 1000).map((q) => q.ev);
    queue = [];
    return out;
  }

  function flush(): void {
    queue = [];
    for (const st of Object.values(state)) {
      for (const n of BTN_NAMES) st.acts[n].mute();
      for (const d of DIRS) if (!st.acts[d].down) st.acts[d].clear();
      st.repeat = null; st.pend = 0; st.jumpHeld = false; st.prevUp = st.acts.up.down || st.ly < -0.55;
      st.resetFlick();
    }
  }

  const save = () => { try { storage?.setItem(STORE, JSON.stringify(keys)); } catch { /* storage blocked */ } };

  const devices: DevicesPlus = {
    poll, read, menu, flush,
    connected: () => ['kb1', 'kb2', ...(touchSeen ? ['touch' as const] : []), ...PAD_IDS.filter((p) => pads[p])],
    hasKeyboard: () => keySeen,
    touch: null,
    label(id) {
      if (id === 'kb1' || id === 'kb2') {
        const same = DIRS.every((d) => keys[id][d][0] === DEFAULT_KEYS[id][d][0]);
        return !same ? (id === 'kb1' ? 'Keyboard 1' : 'Keyboard 2') : id === 'kb1' ? 'WASD keys' : 'Arrow keys';
      }
      if (id === 'cpu') return 'CPU';
      if (id === 'none') return 'Nobody';
      if (id === 'touch') return 'Touch';
      return `Gamepad ${+id.slice(3) + 1}`;
    },
    getKeys: (id) => keys[id],
    setKey(id, action, code) {
      const before = keys[id][action];
      // A key does one job. Whoever had it either keeps its other keys or takes over the ones given up here.
      for (const kb of ['kb1', 'kb2'] as const) for (const a of KEY_ACTIONS) {
        if (kb === id && a === action) continue;
        if (!keys[kb][a].includes(code)) continue;
        const rest = keys[kb][a].filter((c) => c !== code);
        keys[kb][a] = rest.length ? rest : before.filter((c) => c !== code);
      }
      keys[id][action] = [code];
      clearKeyboards();
      save();
    },
    resetKeys() {
      keys = cloneKeys(DEFAULT_KEYS);
      clearKeyboards();
      try { storage?.removeItem(STORE); } catch { /* storage blocked */ }
    },
    tapJump: { kb1: true, kb2: true, pad0: false, pad1: false, pad2: false, pad3: false },
    ultReady: {},
    padKind: (id) => pads[id]?.kind ?? 'generic',
    lastUsed: 'kb1',
    rumble(id, strength, ms) {
      const act = (pads[id]?.raw as unknown as { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } } | undefined)?.vibrationActuator;
      if (!act?.playEffect) return;
      const s = Math.max(0, Math.min(1, strength));
      try { void act.playEffect('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: Math.min(1, s * 1.2) }).catch(() => {}); } catch { /* unsupported */ }
    },
    capture: null,
  };
  return devices;
}
