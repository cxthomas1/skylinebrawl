import type { Ctx, Screen } from '../ctx';
import { h, svg } from '../dom';
import { logo } from '../logo';
import { canFullscreen, toggleFullscreen } from '../fullscreen';
import { quickFight } from '../match';
import type { FighterId } from '../../sim/types';
import { ICONS, outlined, paper, tile, type TileShape } from '../tiles';
import type { NavDir } from '../nav';
import { helper, Portrait } from '../widgets';
import { simpleScreen } from './simple';

export function titleScreen(ctx: Ctx): Screen {
  const el = h('section.screen.title', null, logo(),
    h('p.press', null, h('span.notouch', null, outlined('Press anything')), h('span.ontouch', null, outlined('Tap to start'))));
  let gone = false;
  const go = () => { if (gone) return; gone = true; ctx.devices.flush?.(); ctx.sound('start'); ctx.goMain(); };
  const key = (e: KeyboardEvent) => { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(F\d+|Tab|Shift.*|Control.*|Alt.*|Meta.*)$/.test(e.code)) setTimeout(go); };
  window.addEventListener('keydown', key);
  // Not pointerup: the click that follows a tap would land on the menu that has just appeared under the finger.
  el.addEventListener('click', go);
  return {
    el,
    onEvent: (ev) => { if (ev.device.startsWith('pad')) go(); },
    onClose: () => window.removeEventListener('keydown', key),
  };
}

/**
 * The menu is one drawing, 190 x 100 units, cut into five tiles that fit round each other. All paths share its coordinates;
 * --u in title-main.css is the size of one unit.
 */
const CUT = {
  // An art-deco tower block with setbacks, leaning right.
  brawl: { exact: true, box: [0, 2, 84, 98], d: 'M0 100 L6 40 H13 L14.8 22 H24.8 L25.9 11 H34 L34.9 2 H52 L51.1 11 H61 L59.9 22 H72 L70.2 40 H83 L77 100 Z', facet: 'M54 0 H90 V100 H39 Z' },
  // A round lamp with a vent cap.
  quick: { exact: true, box: [84, 1, 62, 69], d: 'M107 8.7 V5 L110 1 H120 L123 5 V8.7 A31 31 0 1 1 107 8.7 Z', facet: 'M140 14 A31 31 0 0 1 90 58 Q126 62 140 14 Z' },
  // A tall ticket. The lamp nests in one notch; the other is the ticket's own.
  howto: { exact: true, box: [138, 17, 52, 53], d: 'M139.8 17 H190 V37 A5.5 5.5 0 0 0 190 48 V70 H138 V63.4 A33.6 33.6 0 0 0 139.8 17 Z', facet: 'M190 26 V70 H146 Z' },
  // A wide slab with one swept end.
  training: { exact: true, box: [79, 72.5, 77, 27.5], d: 'M81.8 72.5 H143 Q147 90 156 100 H79 Z', facet: 'M79 100 V95 L156 82 V100 Z' },
  // A lot tag.
  options: { exact: true, box: [146, 72.5, 44, 27.5], d: 'M146.4 72.5 H183 L190 79 V100 H160 Q150.5 90 146.4 72.5 Z', facet: 'M190 84 V100 H156 Z' },
} satisfies Record<string, TileShape>;

/** Where each direction leads. Bounding boxes overlap, so geometry alone would guess wrong. */
const NEXT: Record<keyof typeof CUT, Partial<Record<NavDir, keyof typeof CUT>>> = {
  brawl: { right: 'quick', left: 'howto', up: 'training', down: 'training' }, quick: { left: 'brawl', right: 'howto', down: 'training', up: 'training' },
  howto: { left: 'quick', right: 'brawl', down: 'options', up: 'options' }, training: { left: 'brawl', right: 'options', up: 'quick', down: 'quick' },
  options: { left: 'training', right: 'brawl', up: 'howto', down: 'howto' },
};

/** Who squares up on the VERSUS tile: a hero and a villain, never your own fighter, who is on QUICK FIGHT. */
const PAIR: Record<FighterId, [FighterId, FighterId]> = { fresnel: ['ballast', 'gavel'], ballast: ['fresnel', 'gavel'], tourbillon: ['fresnel', 'gavel'], gavel: ['fresnel', 'tourbillon'] };

export function mainScreen(ctx: Ctx): Screen {
  // The two ways into a fight show who will fight: your last fighter in the lamp, two of the others on the big tile.
  const last = ctx.prefs.lineup[0], me: FighterId = last.char === 'random' ? 'fresnel' : last.char, palette = last.char === 'random' ? 0 : last.palette;
  const hero = new Portrait(PAIR[me][0], { pose: 'select' }), foe = new Portrait(PAIR[me][1], { pose: 'select', facing: -1 }), lamp = new Portrait(me, { pose: 'select', palette });
  const cut = (k: keyof typeof CUT, label: string | string[], desc: string, onclick: () => void, first = false, more?: Node) => {
    const t = tile({ label, desc, onclick, first, more, color: k, icon: ICONS[k], shape: CUT[k], cls: 't-' + k }), [x, y, w, d] = CUT[k].box;
    t.style.cssText += `;--x:${x};--y:${y};--w:${w};--h:${d}`;
    for (const [dir, to] of Object.entries(NEXT[k])) t.dataset[dir] = '.t-' + to;
    return t;
  };
  const el = h('section.screen.main', null, paper(),
    h('nav.cut', null,
      cut('brawl', 'VERSUS', 'Two to four fighters, people or CPUs.', () => ctx.goSelect('brawl'), true, h('span.duo', null, h('span', null, foe.el), h('span', null, hero.el))),
      cut('quick', ['QUICK', 'FIGHT'], 'One press and you are fighting a random CPU.', () => quickFight(ctx), false, h('span.duo', null, h('span', null, lamp.el))),
      cut('howto', ['HOW TO', 'PLAY'], 'Controls, rules, and how to beat each fighter.', () => ctx.goHowTo()),
      cut('training', 'TRAINING', 'Practise on a dummy that never hits back.', () => ctx.goSelect('training')),
      cut('options', 'OPTIONS', 'Sound, picture and buttons.', () => ctx.goOptions()),
      logo('small')),
    canFullscreen() && h('button.fs', { type: 'button', tabindex: -1, 'aria-label': 'Full screen', onclick: () => void toggleFullscreen() },
      svg('<svg viewBox="0 0 24 24"><path d="M3 9 V3 H9 M15 3 H21 V9 M21 15 V21 H15 M9 21 H3 V15" fill="none" stroke="currentColor" stroke-width="3.6"/></svg>')),
    helper(ctx, [{ a: ['confirm'], t: 'Select' }]));
  const brawl = el.querySelector('.t-brawl'), quick = el.querySelector('.t-quick');
  // Only the selected tile moves, so the menu costs next to nothing.
  return simpleScreen(ctx, el, { tick: (t) => {
    const on = document.activeElement;
    foe.draw(t * 60, on === brawl); hero.draw(t * 60, on === brawl); lamp.draw(t * 60, on === quick);
  } });
}
