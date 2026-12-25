/** Drawings of what the player is holding. Each lights up the parts that are pressed right now. Styles: css/options.css. */
import type { DeviceId, KeyAction } from '../app-types';
import { ACTION_NAMES, KEY_ACTIONS, keyLabel } from '../input/keys';
import { layoutSpots, TouchCore, type TouchBtn } from '../input/touch';
import type { PadKind } from '../input/devices';
import { Btn, NO_INPUT, type BtnName, type InputFrame } from '../sim/types';
import type { Ctx } from './ctx';
import { h, svg, type Child } from './dom';
import { actionGlyphs, arrow } from './glyphs';

const I = '#17111f';
export interface DevicePic {
  el: HTMLElement;
  /** What the device says this frame. */
  read(): InputFrame;
  /** Once per animation frame. */
  tick(f: InputFrame): void;
  /** After a key changed. */
  redraw(): void;
  close(): void;
}
const dirs = (f: InputFrame): Record<'left' | 'right' | 'up' | 'down', boolean> => ({ left: f.x < -0.3, right: f.x > 0.3, up: f.y < -0.3, down: f.y > 0.3 });
export const pressed = (f: InputFrame, a: KeyAction): boolean => (a in Btn ? !!(f.buttons & Btn[a as BtnName]) || (a === 'HEAVY' && !!(f.cx || f.cy)) : dirs(f)[a as 'left']);

// ── keyboard ──
const row = (s: string, pre = 'Key') => s.split('').map((c): [string, number] => [pre + c, 1]);
const ROWS: [string, number][][] = [
  [['Tab', 1.5], ...row('QWERTYUIOP'), ['BracketLeft', 1], ['BracketRight', 1], ['Backslash', 1.5]],
  [['CapsLock', 1.75], ...row('ASDFGHJKL'), ['Semicolon', 1], ['Quote', 1], ['Enter', 2.25]],
  [['ShiftLeft', 2.25], ...row('ZXCVBNM'), ['Comma', 1], ['Period', 1], ['Slash', 1], ['ShiftRight', 1.75], ['ArrowUp', 1]],
  [['', 3.75], ['Space', 6.25], ['', 2], ['ArrowLeft', 1], ['ArrowDown', 1], ['ArrowRight', 1]],
];
const ON_BOARD = new Set(ROWS.flat().map((k) => k[0]));
const cap = (code: string): Child => (code.startsWith('Arrow') ? arrow(code) : keyLabel(code));

/** Both halves on one keyboard, each in its player's colour. */
export function keyboardPic(ctx: Ctx): DevicePic {
  const el = h('div.kbpic'), keys = new Map<string, HTMLElement>(), held = new Set<string>();
  function redraw(): void {
    keys.clear();
    const job = new Map<string, { a: KeyAction; id: 'kb1' | 'kb2' }>();
    for (const id of ['kb1', 'kb2'] as const) for (const a of KEY_ACTIONS) for (const c of ctx.devices.getKeys(id)[a]) job.set(c, { a, id });
    const own = (id: 'kb1' | 'kb2') => (id === 'kb1' ? 'is-p1' : 'is-p2');
    const make = (code: string, w: number): HTMLElement => {
      const j = job.get(code), move = j && /^(left|right|up|down)$/.test(j.a);
      const k = h('span', { class: `kk ${j ? own(j.id) + ' use' : ''}${code ? '' : ' none'}`, style: `--w:${w}` }, code && h('b', null, cap(code)), j && h('i', null, move && code.startsWith('Arrow') ? '' : move ? arrow(j.a) : ACTION_NAMES[j.a]));
      if (code) keys.set(code, k);
      return k;
    };
    const extra = [...job].filter(([c]) => !ON_BOARD.has(c));
    el.replaceChildren(...ROWS.map((r) => h('div.kr', null, r.map(([c, w]) => make(c, w)))),
      ...(extra.length ? [h('div.kx', null, extra.map(([c, j]) => { const k = h('span', { class: 'kk use ' + own(j.id) }, h('b', null, cap(c)), h('i', null, ACTION_NAMES[j.a])); keys.set(c, k); return k; }))] : []));
  }
  const down = (e: KeyboardEvent) => { held.add(e.code); }, up = (e: KeyboardEvent) => { held.delete(e.code); }, clear = () => held.clear();
  window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', clear);
  redraw();
  return {
    el, redraw,
    read() {
      const a = ctx.devices.read('kb1'), b = ctx.devices.read('kb2');
      return { x: a.x || b.x, y: a.y || b.y, cx: 0, cy: 0, buttons: a.buttons | b.buttons };
    },
    tick() { for (const [c, k] of keys) k.classList.toggle('lit', held.has(c)); },
    close() { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', clear); },
  };
}

// ── gamepad ──
/** Call-outs: action, words, side of the picture, height in %, and the spot on the drawing it points to. */
const CALLS: { a: KeyAction | 'move'; t: string; side: 'l' | 'r'; y: number; to: [number, number] }[] = [
  { a: 'SHIELD', t: 'Shield', side: 'l', y: 9, to: [232, 38] },
  { a: 'HEAVY', t: 'Heavy', side: 'l', y: 33, to: [226, 66] },
  { a: 'move', t: 'Move', side: 'l', y: 58, to: [190, 134] },
  { a: 'TAUNT', t: 'Taunt', side: 'l', y: 89, to: [274, 108] },
  { a: 'GRAB', t: 'Grab', side: 'r', y: 9, to: [374, 66] },
  { a: 'JUMP', t: 'Jump', side: 'r', y: 29, to: [376, 110] },
  { a: 'SPECIAL', t: 'Special', side: 'r', y: 49, to: [402, 134] },
  { a: 'ATTACK', t: 'Attack', side: 'r', y: 69, to: [378, 158] },
  { a: 'ULT', t: 'Ultimate', side: 'r', y: 89, to: [340, 186] },
];
/** What the small button left of the middle is called. */
const SELECT: Record<PadKind, string> = { xbox: 'View', playstation: 'Create', nintendo: '-', generic: 'Select' };
export function padPic(ctx: Ctx): DevicePic {
  const el = h('div.padpic');
  let stick: SVGElement | null = null, calls: [KeyAction | 'move', Element[]][] = [], kind = '';
  const pads = () => ctx.devices.connected().filter((d) => d.startsWith('pad'));
  const spot = (a: string, x: number, y: number, r: number, c: string) => `<circle data-a="${a}" cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  function redraw(): void {
    const id: DeviceId = pads()[0] ?? 'pad0';
    kind = pads().join() + ctx.devices.padKind(id);
    const art = svg(`<svg viewBox="0 0 600 270"><g fill="none" stroke="${I}" stroke-width="3">${CALLS.map((c) => `<path d="M${c.side === 'l' ? 128 : 472} ${c.y * 2.7} H${c.side === 'l' ? 160 : 440} L${c.to[0]} ${c.to[1]}"/>`).join('')}</g>
      <g stroke="${I}" stroke-width="6" stroke-linejoin="round"><path data-a="SHIELD" d="M206 46 Q212 26 240 26 H256 V50 H206 Z M394 46 Q388 26 360 26 H344 V50 H394 Z" fill="#cfc8dc"/><path data-a="HEAVY" d="M196 74 Q204 54 262 54 V76 Z" fill="#fff"/><path data-a="GRAB" d="M404 74 Q396 54 338 54 V76 Z" fill="#fff"/>
      <path d="M206 72 H394 Q440 74 456 160 Q470 246 430 250 Q404 250 372 214 H228 Q196 250 170 250 Q130 246 144 160 Q160 74 206 72 Z" fill="#54307a"/><path d="M394 72 Q440 74 456 160 Q470 246 430 250 Q404 250 372 214 H300 Q400 190 394 72 Z" fill="#3b2156" stroke="none"/><path d="M206 72 H394 Q440 74 456 160 Q470 246 430 250 Q404 250 372 214 H228 Q196 250 170 250 Q130 246 144 160 Q160 74 206 72 Z" fill="none"/>
      <circle cx="208" cy="130" r="29" fill="#17111f"/><circle class="stk" cx="208" cy="130" r="20" fill="#fff"/><circle cx="340" cy="190" r="26" fill="#17111f"/>${spot('ULT', 340, 190, 18, '#fff')}
      <path d="M252 172 H264 V184 H276 V196 H264 V208 H252 V196 H240 V184 H252 Z" fill="#fff" stroke-width="4"/>
      <path data-a="TAUNT" d="M262 100 H286 V114 H262 Z" fill="#fff" stroke-width="4"/><path d="M314 100 H338 V114 H314 Z" fill="#cfc8dc" stroke-width="4"/>
      ${spot('ATTACK', 380, 160, 13, '#8be28b')}${spot('SPECIAL', 404, 136, 13, '#ff8a80')}${spot('JUMP', 356, 136, 13, '#86b6ff')}${spot('JUMP', 380, 112, 13, '#ffe27a')}</g></svg>`, 'padart');
    stick = art.querySelector('.stk');
    calls = [];
    const labels = CALLS.map((c) => {
      const g = c.a === 'move' ? [h('kbd.pad.stick', null, 'Stick')] : c.a === 'TAUNT' ? [h('kbd.pad.sh', null, SELECT[ctx.devices.padKind(id)])] : actionGlyphs(ctx.devices, id, c.a, c.a !== 'ULT');
      const e = h('span', { class: 'padcall ' + c.side, style: `top:${c.y}%` }, h('span.g', null, g), h('b', null, c.t));
      calls.push([c.a, [e, ...art.querySelectorAll(`[data-a="${c.a}"]`)]]);
      return e;
    });
    el.replaceChildren(art, ...labels);
  }
  redraw();
  return {
    el, redraw, close() {},
    read() {
      const out = { ...NO_INPUT };
      for (const id of pads()) { const f = ctx.devices.read(id); out.x ||= f.x; out.y ||= f.y; out.cx ||= f.cx; out.cy ||= f.cy; out.buttons |= f.buttons; }
      return out;
    },
    tick(f) {
      if (pads().join() + ctx.devices.padKind(pads()[0] ?? 'pad0') !== kind) redraw();
      for (const [a, es] of calls) { const on = a === 'move' ? !!(f.x || f.y) : pressed(f, a); for (const e of es) e.classList.toggle('lit', on); }
      stick?.setAttribute('transform', `translate(${(f.x * 10).toFixed(1)} ${(f.y * 10).toFixed(1)})`);
    },
  };
}

// ── touch ──
const PAD_W = 844, PAD_H = 390;
const FACE: Record<TouchBtn, [string, string]> = { ATTACK: ['Attack', '#ffc847'], SPECIAL: ['Special', '#5b8cf0'], JUMP: ['Jump', '#fff3d6'], SHIELD: ['Shield', '#fff3d6'], GRAB: ['Grab', '#fff3d6'], ULT: ['Ultimate', '#ffb0a0'] };
/** The real on-screen controls in small, with the real rules behind them. */
export function touchPic(): DevicePic {
  const core = new TouchCore(), rest = { x: 118, y: 286 };
  core.spots = layoutSpots(PAD_W - 14, PAD_H - 10, 1.08); core.scale = 1; core.split = PAD_W * 0.47;
  for (const s of core.spots) s.on = true;
  const arrows = (x: number, y: number, r: number, c: string) => [0, 90, 180, 270].map((a) => `<path d="M${r + 5} -9 L${r + 19} 0 L${r + 5} 9 Z" transform="translate(${x} ${y}) rotate(${a})" fill="${c}" stroke-width="3.5"/>`).join('');
  const art = svg(`<svg viewBox="0 72 ${PAD_W} ${PAD_H - 72}"><rect x="3" y="75" width="${PAD_W - 6}" height="${PAD_H - 78}" rx="34" fill="#ffc873" stroke="${I}" stroke-width="6"/><path d="M${PAD_W - 6} 90 V350 Q${PAD_W - 6} 384 804 384 H40 Q6 384 6 350 V290 Z" fill="#ff9d5c"/>
    <path d="M210 250 H560 V384 H210 Z" fill="${I}"/><path d="M216 256 H554 V268 H216 Z" fill="#fff0cf"/>
    <g stroke="${I}" stroke-width="5"><circle cx="${rest.x}" cy="${rest.y}" r="66" fill="#fff3d6" fill-opacity=".5"/><circle class="knob" cx="${rest.x}" cy="${rest.y}" r="33" fill="#fff"/>
    ${core.spots.map((s) => `<g class="tb" data-b="${s.id}"><circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${FACE[s.id][1]}"/>${s.id === 'ATTACK' || s.id === 'SPECIAL' ? arrows(s.x, s.y, s.r, '#e8412f') : ''}</g>`).join('')}</g>
    <g font-family="'Barlow Condensed'" font-weight="700" fill="${I}" text-anchor="middle" font-size="25"><text x="${rest.x}" y="${rest.y - 82}" font-size="30">Move</text>${core.spots.map((s) => `<text x="${s.x}" y="${s.y + 8}">${FACE[s.id][0]}</text>`).join('')}</g></svg>`, 'phonepic');
  const el = h('div.touchpic', null, art), knob = art.querySelector('.knob')!;
  const at = (e: PointerEvent): [number, number] => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(art.querySelector('svg')!.getScreenCTM()!.inverse()); return [p.x, p.y]; };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch { /* gone already */ } core.down(e.pointerId, ...at(e)); });
  el.addEventListener('pointermove', (e) => { if (e.buttons) core.move(e.pointerId, ...at(e)); });
  for (const t of ['pointerup', 'pointercancel'] as const) el.addEventListener(t, (e) => core.up(e.pointerId));
  return {
    el, redraw() {}, close() { core.clear(); }, read: () => core.read(),
    tick(f) {
      art.querySelectorAll<SVGElement>('.tb').forEach((b) => b.classList.toggle('lit', core.isDown(b.dataset.b as TouchBtn) || pressed(f, b.dataset.b as BtnName)));
      knob.setAttribute('transform', `translate(${(f.x * 34).toFixed(0)} ${(f.y * 34).toFixed(0)})`);
    },
  };
}
