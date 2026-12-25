/** Key caps and pad buttons as DOM, always describing the device the player is actually holding. */
import type { DeviceId, KeyAction, MenuEvent } from '../app-types';
import type { DevicesPlus, PadKind } from '../input/devices';
import type { MoveSlot } from '../sim/types';
import { keyLabel } from '../input/keys';
import { h, svg, type Child } from './dom';

const ARROW: Record<string, number> = { ArrowUp: 0, ArrowRight: 90, ArrowDown: 180, ArrowLeft: 270, up: 0, right: 90, down: 180, left: 270 };
export const arrow = (dir: string) => svg(`<svg viewBox="0 0 20 20" style="transform:rotate(${ARROW[dir] ?? 0}deg)"><path d="M10 2 L18 11 H13 V18 H7 V11 H2 Z" fill="currentColor"/></svg>`, 'arrow');

const FACE: Record<PadKind, Record<'a' | 'b' | 'x' | 'y', string>> = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y' }, generic: { a: 'A', b: 'B', x: 'X', y: 'Y' },
  playstation: { a: 'ps-cross', b: 'ps-circle', x: 'ps-square', y: 'ps-tri' }, nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X' },
};
const PS: Record<string, string> = {
  'ps-cross': '<path d="M5 5 L15 15 M15 5 L5 15"/>', 'ps-circle': '<circle cx="10" cy="10" r="5.6"/>', 'ps-square': '<rect x="5" y="5" width="10" height="10"/>', 'ps-tri': '<path d="M10 4.4 L16 15 H4 Z"/>',
};
const SHOULDER: Record<PadKind, Record<'lb' | 'rb' | 'lt' | 'rt' | 'r3' | 'start' | 'sel', string>> = {
  xbox: { lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', r3: 'R3', start: 'Menu', sel: 'View' }, generic: { lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', r3: 'R3', start: 'Start', sel: 'Select' },
  playstation: { lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', r3: 'R3', start: 'Options', sel: 'Share' }, nintendo: { lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', r3: 'R3', start: '+', sel: '-' },
};

export function keycap(code: string | undefined): HTMLElement {
  if (code && code in ARROW) return h('kbd', null, arrow(code));
  return h('kbd', code ? null : { class: 'empty' }, keyLabel(code));
}
function face(kind: PadKind, b: 'a' | 'b' | 'x' | 'y'): HTMLElement {
  const n = FACE[kind][b];
  return h('kbd.pad.' + b, null, PS[n] ? svg(`<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round">${PS[n]}</svg>`, 'arrow') : n);
}
const shoulder = (kind: PadKind, b: 'lb' | 'rb' | 'lt' | 'rt' | 'r3' | 'start' | 'sel') => h('kbd.pad.sh', null, SHOULDER[kind][b]);

const touchKey = (t: string) => h('kbd.tch', null, t);
/** The button(s) for one game action. `all` also lists the spare bindings. */
export function actionGlyphs(devices: DevicesPlus, id: DeviceId, a: KeyAction, all = false): Child[] {
  if (id === 'kb1' || id === 'kb2') {
    const codes = devices.getKeys(id)[a];
    return (all ? codes : codes.slice(0, 1)).map((c) => keycap(c));
  }
  if (id === 'touch') {
    switch (a) {
      case 'JUMP': return [touchKey('Jump')];
      case 'ATTACK': return [touchKey('Attack')];
      case 'SPECIAL': return [touchKey('Special')];
      case 'HEAVY': return [h('i.or', null, 'swipe from'), touchKey('Attack')];
      case 'SHIELD': return [touchKey('Shield')];
      case 'GRAB': return [touchKey('Grab')];
      case 'ULT': return [touchKey('Ultimate')];
      case 'TAUNT': return [touchKey('Your own %')];
      case 'WALK': return [h('i.or', null, 'tilt the stick gently')];
      default: return [h('kbd.tch.stick', null, arrow(a))];
    }
  }
  const k = devices.padKind(id);
  switch (a) {
    case 'JUMP': return all ? [face(k, 'x'), face(k, 'y')] : [face(k, 'x')];
    case 'ATTACK': return [face(k, 'a')];
    case 'SPECIAL': return [face(k, 'b')];
    case 'HEAVY': return [shoulder(k, 'lb')];
    case 'GRAB': return [shoulder(k, 'rb')];
    case 'SHIELD': return all ? [shoulder(k, 'lt'), shoulder(k, 'rt')] : [shoulder(k, 'rt')];
    case 'ULT': return all ? [shoulder(k, 'r3'), h('i.or', null, 'or'), shoulder(k, 'lb'), '+', shoulder(k, 'rb')] : [shoulder(k, 'r3')];
    case 'TAUNT': return [shoulder(k, 'sel')];
    case 'WALK': return [h('i.or', null, 'tilt the stick gently')];
    default: return [h('kbd.pad.stick', null, arrow(a))];
  }
}

export function moveGlyphs(devices: DevicesPlus, id: DeviceId): HTMLElement {
  if (id === 'kb1' || id === 'kb2') {
    const k = devices.getKeys(id);
    return h('span.cross', null, h('b.u', null, keycap(k.up[0])), h('b.l', null, keycap(k.left[0])), h('b.d', null, keycap(k.down[0])), h('b.r', null, keycap(k.right[0])));
  }
  return id === 'touch' ? touchKey('Left thumb') : h('kbd.pad.stick', null, 'Stick');
}

/** How to perform a move, as glyphs. Situations such as "in the air" are left to the group heading above the list. */
export function inputFor(devices: DevicesPlus, id: DeviceId, slot: MoveSlot): Child[] {
  const act = (a: KeyAction) => actionGlyphs(devices, id, a);
  const dir = (d: 'up' | 'down' | 'left' | 'right') => act(d);
  const side = [dir('left'), '/', dir('right')];
  const word = (t: string) => h('i.or', null, t);
  if (id === 'touch') {
    // Heavies and specials are aimed by swiping from their button, so the arrow belongs after it.
    const swipe = (b: string, d: 'up' | 'down' | 'right') => [touchKey(b), arrow(d)];
    switch (slot) {
      case 'fheavy': return swipe('Attack', 'right');
      case 'uheavy': return swipe('Attack', 'up');
      case 'dheavy': return swipe('Attack', 'down');
      case 'sspecial': return swipe('Special', 'right');
      case 'uspecial': return swipe('Special', 'up');
      case 'dspecial': return swipe('Special', 'down');
      case 'ftilt': return [dir('right'), '+', act('ATTACK')];
    }
  }
  switch (slot) {
    case 'jab': case 'jab2': case 'jab3': return [act('ATTACK')];
    case 'ftilt': return [side, '+', act('ATTACK')];
    case 'utilt': return [dir('up'), '+', act('ATTACK')];
    case 'dtilt': return [dir('down'), '+', act('ATTACK')];
    case 'dash': return [word('run,'), act('ATTACK')];
    case 'fheavy': return [side, '+', act('HEAVY')];
    case 'uheavy': return [dir('up'), '+', act('HEAVY')];
    case 'dheavy': return [dir('down'), '+', act('HEAVY')];
    case 'nair': return [act('ATTACK')];
    case 'fair': return [word('forward'), '+', act('ATTACK')];
    case 'bair': return [word('back'), '+', act('ATTACK')];
    case 'uair': return [dir('up'), '+', act('ATTACK')];
    case 'dair': return [dir('down'), '+', act('ATTACK')];
    case 'grab': return [act('GRAB')];
    case 'pummel': return [word('then'), act('ATTACK')];
    case 'fthrow': return [word('then forward')];
    case 'bthrow': return [word('then back')];
    case 'uthrow': return [word('then'), dir('up')];
    case 'dthrow': return [word('then'), dir('down')];
    case 'ledgeattack': return [word('ledge,'), act('ATTACK')];
    case 'getupattack': return [word('floor,'), act('ATTACK')];
    case 'nspecial': return [act('SPECIAL')];
    case 'sspecial': return [side, '+', act('SPECIAL')];
    case 'uspecial': return [dir('up'), '+', act('SPECIAL')];
    case 'dspecial': return [dir('down'), '+', act('SPECIAL')];
    case 'ultimate': return [act('ULT')];
  }
}

/** Prompt for a menu action on a given device. */
export function menuGlyph(devices: DevicesPlus, id: DeviceId, a: MenuEvent['action'], own = false): HTMLElement {
  if (id === 'touch') return h('i.none');
  if (id.startsWith('pad')) {
    const k = devices.padKind(id);
    return a === 'confirm' ? face(k, 'a') : a === 'back' ? face(k, 'b') : a === 'alt' ? face(k, 'x') : a === 'start' ? shoulder(k, 'start') : h('kbd.pad.stick', null, arrow(a));
  }
  const kb = id === 'kb2' ? 'kb2' : 'kb1';
  const keys = devices.getKeys(kb);
  switch (a) {
    // `own`: the key only this half of the keyboard can press. Needed when two people share it.
    case 'confirm': return own ? keycap(keys.ATTACK[0]) : keycap('Enter');
    case 'back': return own ? keycap(keys.SPECIAL[0]) : h('kbd', null, 'Esc');
    case 'alt': return keycap(keys.HEAVY[0]);
    case 'start': return h('kbd', null, 'Esc');
    default: return keycap(keys[a][0]);
  }
}
