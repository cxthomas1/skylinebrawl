/** Default bindings and human-readable names for keyboard codes. */
import type { KeyAction, KeyMap } from '../app-types';

export const KEY_ACTIONS: KeyAction[] = [
  'left', 'right', 'up', 'down', 'JUMP', 'ATTACK', 'SPECIAL', 'HEAVY', 'SHIELD', 'GRAB', 'ULT', 'WALK', 'TAUNT',
];

export const DEFAULT_KEYS: Record<'kb1' | 'kb2', KeyMap> = {
  kb1: {
    left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
    JUMP: ['Space'],
    ATTACK: ['KeyJ', 'KeyF'],
    SPECIAL: ['KeyK', 'KeyG'],
    HEAVY: ['KeyL', 'KeyH'],
    // E is a spare: five quick taps of Shift open the Sticky Keys prompt on Windows.
    SHIELD: ['ShiftLeft', 'KeyE'],
    GRAB: ['KeyU', 'KeyR'],
    ULT: ['KeyI', 'KeyT'],
    WALK: ['KeyQ'],
    TAUNT: ['KeyC'],
  },
  kb2: {
    left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
    JUMP: ['ShiftRight', 'Numpad0'],
    ATTACK: ['Comma', 'Numpad1'],
    SPECIAL: ['Period', 'Numpad2'],
    HEAVY: ['Slash', 'Numpad3'],
    SHIELD: ['KeyM', 'Numpad4'],
    GRAB: ['KeyN', 'Numpad5'],
    ULT: ['KeyB', 'Numpad6'],
    WALK: ['NumpadAdd'],
    TAUNT: ['KeyV', 'NumpadSubtract'],
  },
};

/** Keys that must stay with the browser or the menus. */
export function reservedKey(code: string): string | null {
  if (code === 'Escape') return 'Esc always pauses the game.';
  if (/^(Control|Alt|Meta|OS)/.test(code)) return 'Ctrl, Alt and Cmd belong to the browser.';
  if (/^F\d+$/.test(code) || code === 'Tab' || code === 'ContextMenu' || code === 'PrintScreen') return 'That key belongs to the browser.';
  return null;
}

const NAMES: Record<string, string> = {
  Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', Enter: 'Enter', Backspace: 'Bksp', CapsLock: 'Caps',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Minus: '-', Equal: '=', Backquote: '`', IntlBackslash: '<',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
  Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
};

/** On AZERTY, QWERTZ and so on the letter printed on the key differs from its code. Filled in when the browser can tell us. */
let layout: { get(code: string): string | undefined } | null = null;
export function loadKeyboardLayout(): Promise<void> {
  const kb = typeof navigator !== 'undefined' ? (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<typeof layout> } }).keyboard : undefined;
  if (!kb?.getLayoutMap) return Promise.resolve();
  try {
    return kb.getLayoutMap().then((m) => { layout = m; }, () => {});
  } catch {
    return Promise.resolve();
  }
}

export function keyLabel(code: string | undefined): string {
  if (!code) return 'none';
  if (NAMES[code] && !/^(Comma|Period|Slash|Semicolon|Quote|Bracket|Backslash|Minus|Equal|Backquote|Intl)/.test(code)) return NAMES[code];
  const printed = layout?.get(code);
  if (printed && printed.trim()) return printed.toUpperCase();
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

export const ACTION_NAMES: Record<KeyAction, string> = {
  left: 'Left', right: 'Right', up: 'Up', down: 'Down',
  JUMP: 'Jump', ATTACK: 'Attack', SPECIAL: 'Special', HEAVY: 'Heavy', SHIELD: 'Shield', GRAB: 'Grab', ULT: 'Ultimate', WALK: 'Walk', TAUNT: 'Taunt',
};
