import type { DeviceId, KeyAction } from '../../app-types';
import { FIGHTER_IDS, type BtnName, type FighterId } from '../../sim/types';
import { PALETTES } from '../../render/palette';
import { bookTabs, PICS } from '../booktabs';
import { BEAT, CLIPS, DOES } from '../clips';
import { GIMMICK } from '../copy';
import type { Ctx, Screen } from '../ctx';
import { FIGHTERS } from '../data';
import { h, type Child } from '../dom';
import { actionGlyphs, arrow } from '../glyphs';
import { soloDevice } from '../match';
import { outlined, paper } from '../tiles';
import { header, helper, Portrait } from '../widgets';
import { Rink, type Clip } from '../rink';
import { simpleScreen } from './simple';

type Dir = 'up' | 'down' | 'left' | 'right';
interface Panel {
  clip: Clip;
  text: Child;
  /** Prompts over the picture. Each lights up while the clip is doing it: a button, or a stretch of ticks. */
  keys?: { g: Child; lit?: BtnName | [number, number] | ((r: Rink) => boolean) }[];
  tag?: string; cls?: string;
}
interface Page { id: string; t: string; pic?: string; char?: FighterId; head: string; panels(): Panel[] }

export function howToScreen(ctx: Ctx, open?: string): Screen {
  let mine: DeviceId = soloDevice(ctx);
  const act = (a: KeyAction): Child => actionGlyphs(ctx.devices, mine, a);
  const kb = () => mine === 'kb1' || mine === 'kb2';
  const and = (d: Dir, a: KeyAction): Child => [act(d), h('i.plus', null, '+'), act(a)];
  const word = (t: string) => h('i.word', null, t);
  /** The stick, or the key that does its job. */
  const stick = (d: Dir) => (r: Rink) => { const i = r.world.fighters[0].input; return d === 'left' ? i.x < -0.3 : d === 'right' ? i.x > 0.3 : d === 'up' ? i.y < -0.3 : i.y > 0.3; };
  const swipe = (d: Dir) => h('span.swipe', null, h('kbd.tch', null, 'Attack'), arrow(d));
  const heavy = (): Child => mine === 'touch' ? [word('Swipe'), swipe('right')] : kb() ? act('HEAVY') : [word('Flick'), act('right'), h('i.plus', null, '+'), act('ATTACK')];
  const special = (d: Dir): Child => mine === 'touch' ? h('span.swipe', null, h('kbd.tch', null, 'Special'), arrow(d)) : and(d, 'SPECIAL');
  /** In a row that already starts with the button, the arrow alone is enough. */
  const more = (d: Dir): Child => mine === 'touch' ? h('span.swipe', null, arrow(d)) : and(d, 'SPECIAL');

  const pages: Page[] = [
    { id: 'win', t: 'WIN', pic: PICS.win, head: 'Knock them off the roof', panels: () => [
      { clip: CLIPS.rise, text: 'Every hit raises their %', tag: '1' },
      { clip: CLIPS.far, text: 'High % flies further', tag: '2' },
      { clip: CLIPS.out, text: 'Off the edge: one stock lost', tag: '3' }] },
    { id: 'move', t: 'MOVE', pic: PICS.move, head: 'Two jumps, and two sizes of jump', panels: () => [
      { clip: CLIPS.run, text: 'Run', keys: [{ g: act('left'), lit: stick('left') }, { g: act('right'), lit: stick('right') }] },
      { clip: CLIPS.jump, text: 'Tap: short hop. Hold: full jump', keys: [{ g: [word('Tap'), act('JUMP')], lit: [16, 24] }, { g: [word('Hold'), act('JUMP')], lit: [78, 108] }] },
      { clip: CLIPS.twice, text: 'Jump again in the air', keys: [{ g: act('JUMP'), lit: [16, 40] }, { g: act('JUMP'), lit: [46, 60] }] }] },
    { id: 'home', t: 'GET BACK', pic: PICS.home, head: 'Fell off? Special up brings you home', panels: () => [
      { clip: CLIPS.back, text: 'Jump, then Special up to the ledge', keys: [{ g: act('JUMP'), lit: 'JUMP' }, { g: special('up'), lit: 'SPECIAL' }] },
      { clip: CLIPS.dodgeOff, text: 'An aimed air dodge does not: you cannot act until you land', cls: 'beat', keys: [{ g: and('left', 'SHIELD'), lit: 'SHIELD' }] }] },
    { id: 'attack', t: 'ATTACK', pic: PICS.attack, head: 'Small hits first, heavy to finish', panels: () => [
      { clip: CLIPS.tap, text: 'Quick hits', keys: [{ g: act('ATTACK'), lit: 'ATTACK' }] },
      { clip: CLIPS.tilt, text: 'Aim it: stronger', keys: [{ g: and('right', 'ATTACK'), lit: 'ATTACK' }] },
      { clip: CLIPS.heavy, text: 'Heavy: hold to charge', keys: [{ g: heavy(), lit: 'HEAVY' }] }] },
    { id: 'defend', t: 'DEFEND', pic: PICS.defend, head: 'Shield stops hits. Grab beats shield', panels: () => [
      { clip: CLIPS.shield, text: 'Hold to block. It shrinks', keys: [{ g: act('SHIELD'), lit: 'SHIELD' }] },
      { clip: CLIPS.dodge, text: 'Dodge behind them', keys: [{ g: and('left', 'SHIELD'), lit: 'SHIELD' }] },
      { clip: CLIPS.grab, text: 'Throw down to start a combo', keys: [{ g: act('GRAB'), lit: 'GRAB' }, { g: act('down'), lit: stick('down') }, { g: and('up', 'ATTACK'), lit: 'ATTACK' }] }] },
    { id: 'special', t: 'SPECIAL', pic: PICS.special, head: 'Four specials, one ultimate', panels: () => [
      { clip: CLIPS.special, text: 'Everyone has their own four', cls: 'wide', keys: [{ g: act('SPECIAL'), lit: [30, 62] }, { g: more('right'), lit: [100, 144] }, { g: more('up'), lit: [214, 290] }, { g: more('down'), lit: [330, 372] }] },
      { clip: CLIPS.ultimate, text: 'Fight to fill the meter, then press', cls: 'wide ulti', keys: [{ g: act('ULT'), lit: 'ULT' }] },
      { clip: CLIPS.taunt, text: 'Taunt for a little meter', cls: 'slim', keys: [{ g: act('TAUNT'), lit: [20, 60] }] }] },
    ...FIGHTER_IDS.map((c): Page => ({ id: c, t: FIGHTERS[c].name, char: c, head: GIMMICK[c].head, panels: () => [
      { clip: DOES[c], text: GIMMICK[c].does, tag: 'Does' }, { clip: BEAT[c], text: GIMMICK[c].beat, tag: 'Beat it', cls: 'beat' }] })),
  ];

  const pic = new Portrait(null, { pose: 'select' });
  const title = h('h3.hhead'), panels = h('div.hpanels'), name = h('div.hname');
  const face = h('div.hface.ownbox', null, pic.el, name);
  let meter: HTMLElement | null = null;
  let at = -1, live: { r: Rink; keys: [HTMLElement, NonNullable<Panel['keys']>[number]['lit']][] }[] = [];

  const tabs = bookTabs(pages, (id) => show(pages.findIndex((p) => p.id === id)), { first: pages.some((p) => p.id === open) ? open : 'win' });
  const body = h('div.hbody', null, face, h('div.hright', null, title, panels));
  const el = h('section.screen.howto', null, paper(), header(ctx, 'How to play', () => ctx.pop(), tabs), body,
    helper(ctx, [{ a: ['left', 'right'], t: 'Page' }, { a: ['back'], t: 'Back', onclick: () => { ctx.sound('back'); ctx.pop(); } }]));

  function build(): void {
    const p = pages[at];
    live = []; meter = null;
    panels.replaceChildren(...p.panels().map((q) => {
      const r = new Rink(q.clip), keys = (q.keys ?? []).map((k) => [h('span.gk', null, k.g), k.lit] as [HTMLElement, typeof k.lit]);
      live.push({ r, keys });
      return h('figure', { class: 'hpanel ' + (q.cls ?? '') }, h('div.frame', null, r.el, q.tag && h('b.htag', null, outlined(q.tag)), keys.length > 0 && h('div.hkeys', null, keys.map((k) => k[0]))),
        q.cls?.includes('ulti') && (meter = h('div.hmeter', { 'aria-hidden': 'true' }, h('i'))), h('figcaption', null, q.text));
    }));
  }
  function show(i: number): void {
    i = (i + pages.length) % pages.length;
    if (i === at) return;
    at = i;
    const p = pages[i];
    tabs.mark(p.id);
    pic.char = p.char ?? null;
    el.classList.toggle('one', !!p.char);
    el.style.setProperty('--main', p.char ? PALETTES[p.char][0].main : '');
    el.style.setProperty('--accent', p.char ? PALETTES[p.char][0].accent : '');
    name.replaceChildren(...(p.char ? [outlined(p.t)] : []));
    title.textContent = p.head;
    build();
  }
  const turn = (d: number) => { const n = (at + d + pages.length) % pages.length; screen.nav.focus(tabs.querySelector<HTMLElement>(`[data-id="${pages[n].id}"]`)); show(n); };

  // A thumb turns the page with a swipe.
  let from: { x: number; id: number } | null = null;
  body.addEventListener('pointerdown', (e) => { from = { x: e.clientX, id: e.pointerId }; });
  body.addEventListener('pointerup', (e) => { if (from?.id === e.pointerId && Math.abs(e.clientX - from.x) > 48) { ctx.sound('move'); turn(e.clientX < from.x ? 1 : -1); } from = null; });

  show(Math.max(0, pages.findIndex((p) => p.id === (open ?? 'win'))));
  const screen = simpleScreen(ctx, el, {
    onBack: () => ctx.pop(), onStart: () => ctx.pop(),
    tick: (t) => {
      if (pic.char) pic.draw(t * 60, true);
      for (const { r, keys } of live) {
        r.tick(t);
        // The bar fills while she waits and is spent at once.
        if (meter && r === live[1]?.r) { const k = r.t < 80 ? Math.min(1, r.t / 60) : 0; meter.classList.toggle('full', k === 1); (meter.firstChild as HTMLElement).style.transform = `scaleX(${k})`; }
        for (const [e, lit] of keys) e.classList.toggle('lit', !lit ? false : typeof lit === 'function' ? lit(r) : typeof lit === 'string' ? r.holding(lit) : r.t >= lit[0] && r.t < lit[1]);
      }
    },
    intercept: (ev) => {
      if (ev.action === 'left' || ev.action === 'up') { turn(-1); return true; }
      if (ev.action === 'right' || ev.action === 'down') { turn(1); return true; }
      if (ev.action === 'confirm') { turn(1); return true; }
      return false;
    },
  });
  screen.onDevice = () => { const d = soloDevice(ctx); if (d !== mine) { mine = d; build(); } };
  return screen;
}
