/** Versus card: one tall colour panel per fighter slides in, then the match starts. Any press skips it. */
import type { MatchConfig } from '../../app-types';
import { STAGES } from '../../data/index';
import { PALETTES } from '../../render/palette';
import type { Ctx, Screen } from '../ctx';
import { FIGHTERS } from '../data';
import { h } from '../dom';
import { outlined } from '../tiles';
import { Portrait } from '../widgets';

/** Seconds on screen, and seconds before a press may skip it (so the press that opened it cannot). */
const STAY = 1.4, DEAF = 0.2;

/** Rough width of a word in Bungee, in em. Set as --em, it lets CSS fit a name to its box. */
export const fit = (word: string) => Math.max(3.4, word.length * 0.73);

export function versusScreen(ctx: Ctx, cfg: MatchConfig): Screen {
  const n = cfg.players.length;
  // One size for every name: the longest one sets it.
  const em = String(Math.max(...cfg.players.map((p) => fit(FIGHTERS[p.char].name))));
  const cards = cfg.players.map((p, i) => {
    const def = FIGHTERS[p.char], c = PALETTES[p.char][p.palette], person = p.device !== 'cpu' && p.device !== 'none';
    const pic = new Portrait(p.char, { palette: p.palette, pose: 'select', facing: n === 2 && i === 1 ? -1 : 1 });
    const name = outlined(def.name);
    name.style.setProperty('--em', em);
    return { pic, el: h('div', { class: `vcard is-${person ? 'p' + (i + 1) : 'cpu'}`, style: `--i:${i};--main:${c.main};--accent:${c.accent}` }, h('div.lean', null, h('div.fig', null, pic.el)), h('div.vtag', null, outlined(person ? `P${i + 1}` : `CPU Lv.${p.cpu}`)), h('div.vname', null, name)) };
  });
  const stage = STAGES[cfg.stage ?? 'cornice'];
  const rule = cfg.timed ? `TIME ${Math.floor(cfg.time / 60)}:${String(cfg.time % 60).padStart(2, '0')}` : `STOCK ${cfg.stocks}`;
  const el = h('section', { class: `screen versus n${n}` }, h('div.vcards', null, cards.map((c) => c.el)), h('div.ticket', null, outlined(stage.name), h('b', null, rule)));
  let from = -1, now = 0, gone = false;
  const start = () => { if (gone) return; gone = true; ctx.startMatch(cfg); };
  const skip = () => { if (from >= 0 && now - from >= DEAF) start(); };
  el.addEventListener('pointerdown', () => { now = performance.now() / 1000; });
  // On click, not on the press: the rest of a tap must not land on the touch controls of the match.
  el.addEventListener('click', skip);
  const key = (e: KeyboardEvent) => { if (!e.repeat && !/^(F\d+|Tab|Shift.*|Control.*|Alt.*|Meta.*)$/.test(e.code)) { now = performance.now() / 1000; setTimeout(skip); } };
  window.addEventListener('keydown', key);
  return {
    el,
    onEvent: () => skip(),
    onClose: () => window.removeEventListener('keydown', key),
    tick(t) {
      now = t;
      if (from < 0) from = t;
      for (const c of cards) c.pic.draw(t * 60, true);
      if (t - from >= STAY) start();
    },
  };
}
