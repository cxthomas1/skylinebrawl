/** A row of picture tabs in the header. The open one also shows its name, so a row of nine still fits a phone. Styles: css/howto.css. */
import type { FighterId } from '../sim/types';
import { PALETTES } from '../render/palette';
import { drawPortrait } from './data';
import { h, svg } from './dom';
import { outlined } from './tiles';

const I = '#17111f';
const pic = (b: string) => `<svg viewBox="0 0 40 40"><g fill="#fff" stroke="${I}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${b}</g></svg>`;
export const PICS = {
  win: pic('<path d="M9 6 H31 V16 Q30 26 20 27 Q10 26 9 16 Z" fill="#ffc233"/><path d="M9 9 H3 Q3 18 11 19 M31 9 H37 Q37 18 29 19" fill="none"/><path d="M17 27 H23 V32 H29 V37 H11 V32 H17 Z" fill="#ff8138"/>'),
  move: pic('<path d="M20 3 L28 12 H23.5 V16.5 H28 V12 L37 20 L28 28 V23.5 H23.5 V28 H28 L20 37 L12 28 H16.5 V23.5 H12 V28 L3 20 L12 12 V16.5 H16.5 V12 H12 Z"/>'),
  home: pic('<path d="M2 27 H24 V38 H2 Z" fill="#ffc233"/><path d="M29 38 V17 H36 L26 3 L16 17 H22" fill="#fff"/><path d="M36 17 L26 3 L16 17 H22 V22 H29 V17 Z" fill="#35c08a"/>'),
  attack: pic('<path d="M20 2 L24 12 L34 6 L29 16 L39 20 L29 24 L34 34 L24 28 L20 38 L16 28 L6 34 L11 24 L1 20 L11 16 L6 6 L16 12 Z" fill="#ff5a3c"/><circle cx="20" cy="20" r="5" stroke="none"/>'),
  defend: pic('<path d="M20 3 L35 8 V19 C35 28 28 34 20 38 C12 34 5 28 5 19 V8 Z" fill="#3ecbd6"/><path d="M20 9 V32 C25 29 29.5 25 29.5 19 V12 Z" fill="#1f8a92" stroke="none"/>'),
  special: pic('<path d="M20 1 L25 14 L39 15 L28 24 L32 38 L20 30 L8 38 L12 24 L1 15 L15 14 Z" fill="#ffc233"/>'),
  sound: pic('<path d="M4 14 H12 L22 5 V35 L12 26 H4 Z"/><path d="M27 13 Q31 20 27 27 M32 8 Q39 20 32 32" fill="none" stroke-width="4"/>'),
  picture: pic('<path d="M3 6 H37 V29 H3 Z" fill="#8fd8dd"/><circle cx="28" cy="13" r="4" fill="#ffc233"/><path d="M4 28 V22 H10 V16 H17 V22 H23 V19 H29 V24 H36 V28 Z" fill="#ff8138" stroke-width="2.4"/><path d="M12 36 H28"/>'),
  controls: pic('<path d="M11 10 H29 Q36 11 38 26 Q38 34 32 33 L26 26 H14 L8 33 Q2 34 2 26 Q4 11 11 10 Z"/><path d="M12 14 V22 M8 18 H16" stroke-width="3.6"/><circle cx="29" cy="16" r="2" fill="#ff5a3c"/><circle cx="25" cy="20" r="2" fill="#3d8bff"/>'),
};

export interface Tab { id: string; t: string; pic?: string; char?: FighterId }

/** A fighter's head on their own colours. */
export function head(char: FighterId, px = 128): HTMLElement {
  const c = h('canvas.head', { width: px, height: px }) as HTMLCanvasElement, m = PALETTES[char][0];
  drawPortrait(c.getContext('2d')!, char, px, px, { pose: 'icon' });
  return h('span.headbox', { style: `--main:${m.main};--accent:${m.accent}` }, c);
}

export interface TabRow extends HTMLElement { mark(id: string): void }
/** `wide`: every tab always shows its name. */
export function bookTabs(tabs: Tab[], pick: (id: string) => void, o: { nav?: boolean; wide?: boolean; first?: string } = {}): TabRow {
  const row = h('nav', { class: 'btabs' + (o.wide ? ' wide' : ''), role: 'tablist' }, tabs.map((p) => h('button.btab', {
    type: 'button', role: 'tab', 'data-id': p.id, 'aria-label': p.t, 'data-nav': o.nav ?? true, 'data-first': o.first === p.id, tabindex: o.nav === false ? -1 : undefined, onclick: (e: MouseEvent) => { pick(p.id); if (o.nav !== false) (e.currentTarget as HTMLElement).focus({ preventScroll: true }); },
  }, p.char ? head(p.char) : svg(p.pic ?? '', 'bpic'), h('span.bt', { 'aria-hidden': 'true' }, outlined(p.t))))) as unknown as TabRow;
  row.addEventListener('focusin', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.btab'), was = e.relatedTarget as HTMLElement | null;
    if (!t) return;
    // Coming up from the page always lands on its own tab, wherever on the row that is.
    if (was?.matches('[data-nav]') && !row.contains(was) && !t.classList.contains('on')) { row.querySelector<HTMLElement>('.btab.on')?.focus({ preventScroll: true }); return; }
    pick(t.dataset.id!);
  });
  // A mouse on its way to Back must not leaf through the pages.
  row.addEventListener('pointermove', (e) => e.stopPropagation());
  row.mark = (id) => row.querySelectorAll<HTMLElement>('.btab').forEach((b) => { const on = b.dataset.id === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  return row;
}
