import type { DeviceId } from '../../app-types';
import type { FighterDef, FighterId } from '../../sim/types';
import { PALETTES } from '../../render/palette';
import { bookTabs } from '../booktabs';
import { ATTACK_GROUPS, SPECIAL_SLOTS } from '../copy';
import type { Ctx, Screen } from '../ctx';
import { FIGHTERS } from '../data';
import { h } from '../dom';
import { inputFor } from '../glyphs';
import { outlined, paper } from '../tiles';
import { header, helper, Portrait } from '../widgets';
import { simpleScreen } from './simple';

const ALL: FighterId[] = ['fresnel', 'ballast', 'tourbillon', 'gavel'];

/** Every move of every fighter. Opens on the first of `chars`; specials and attacks take turns. */
export function movesScreen(ctx: Ctx, chars: FighterId[], device: DeviceId): Screen {
  let at = Math.max(0, ALL.indexOf(chars[0]));
  let swipe: number | null = null;
  const pic = new Portrait(ALL[at], { pose: 'select' });
  const name = h('div.mname'), specials = h('div.mspecials'), attacks = h('div.mattacks');
  const views = (['specials', 'attacks'] as const).map((v) => h('button.mview', { type: 'button', tabindex: -1, 'data-v': v, onclick: () => { ctx.sound('move'); view(v); } }, v === 'specials' ? 'Specials' : 'Attacks'));
  const how = (s: Parameters<typeof inputFor>[2]) => h('span.in', null, inputFor(ctx.devices, device, s));
  const jabs = (d: FighterDef) => [d.moves.jab, d.moves.jab2, d.moves.jab3].map((m) => m?.name).filter(Boolean).join(', ');

  function show(i: number): void {
    at = (i + ALL.length) % ALL.length;
    const id = ALL[at], d = FIGHTERS[id], p = PALETTES[id][0];
    pic.char = id;
    el.style.setProperty('--main', p.main); el.style.setProperty('--accent', p.accent);
    name.replaceChildren(outlined(d.name));
    specials.replaceChildren(...SPECIAL_SLOTS.map((s) => h('div', { class: 'mcard' + (s === 'ultimate' ? ' ult' : '') }, how(s), h('b', null, s === 'ultimate' ? outlined(d.moves[s].name) : d.moves[s].name), h('p', null, d.moves[s].desc ?? ''))));
    attacks.replaceChildren(...ATTACK_GROUPS.map((g) => h('div.mgrp', null, h('h4', null, g.t), h('div.mgrid', null, g.slots.map((s) => h('div.matk', null, how(s), h('b', null, s === 'jab' ? jabs(d) : d.moves[s]?.name ?? '')))))));
    tabs.mark(id);
  }
  function view(v: string): void { el.dataset.view = v; views.forEach((b) => b.classList.toggle('on', b.dataset.v === v)); }

  const tabs = bookTabs(ALL.map((c) => ({ id: c, t: FIGHTERS[c].name, char: c })), (id) => { const i = ALL.indexOf(id as FighterId); if (i !== at) { ctx.sound('move'); show(i); } }, { nav: false });
  const el = h('section.screen.movelist', null, paper(), header(ctx, 'Move list', () => ctx.pop(), tabs),
    h('div.mbody', null, h('div.mside', null, h('div.mpic', null, pic.el, name), h('div.mviews', null, views)), specials, attacks),
    helper(ctx, [{ a: ['left', 'right'], t: 'Fighter' }, { a: ['up', 'down'], t: 'Specials, attacks' }, { a: ['back'], t: 'Back', onclick: () => { ctx.sound('back'); ctx.pop(); } }]));
  el.addEventListener('pointerdown', (e) => { swipe = e.pointerType === 'touch' ? e.clientX : null; });
  el.addEventListener('pointerup', (e) => { const dx = swipe === null ? 0 : e.clientX - swipe; swipe = null; if (Math.abs(dx) > 50) { ctx.sound('move'); show(at + (dx < 0 ? 1 : -1)); } });
  show(at); view('specials');
  return simpleScreen(ctx, el, {
    onBack: () => ctx.pop(), onStart: () => ctx.pop(),
    tick: (t) => pic.draw(t * 60, true),
    intercept: (ev) => {
      if (ev.action === 'left' || ev.action === 'right') { ctx.sound('move'); show(at + (ev.action === 'left' ? -1 : 1)); return true; }
      if (ev.action === 'up' || ev.action === 'down') { const v = ev.action === 'up' ? 'specials' : 'attacks'; if (v !== el.dataset.view) { ctx.sound('move'); view(v); } return true; }
      return ev.action === 'confirm';
    },
  });
}
