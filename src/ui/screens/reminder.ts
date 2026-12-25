import type { KeyAction, MatchConfig } from '../../app-types';
import type { Ctx } from '../ctx';
import { h } from '../dom';
import { actionGlyphs, moveGlyphs } from '../glyphs';

const SHOW: [KeyAction, string][] = [['JUMP', 'Jump'], ['ATTACK', 'Attack'], ['SPECIAL', 'Special'], ['HEAVY', 'Heavy'], ['SHIELD', 'Shield'], ['GRAB', 'Grab']];
/** Longest stay in ms, for someone who never attacks. */
const STAY = 15000;

/**
 * Which button is what, along the top, until everybody listed has attacked once. Touch needs none: its buttons carry their names.
 * Returns a function that removes it at once.
 */
export function reminder(ctx: Ctx, root: HTMLElement, cfg: MatchConfig): () => void {
  const humans = cfg.players.map((p, i) => ({ d: p.device, i })).filter((x) => x.d !== 'cpu' && x.d !== 'none' && x.d !== 'touch');
  if (!humans.length) return () => {};
  const el = h('aside.remind', { 'aria-label': 'Controls' }, humans.map(({ d, i }) => h('div', { class: `rstrip is-p${i + 1}` }, humans.length > 1 && h('strong', null, 'P' + (i + 1)),
    h('span', null, moveGlyphs(ctx.devices, d), 'Move'), SHOW.map(([a, t]) => h('span', null, actionGlyphs(ctx.devices, d, a), t)))));
  root.append(el);
  const waiting = new Set(humans.map((x) => x.i)), born = performance.now();
  const timer = setInterval(() => {
    const w = ctx.deps.game.world;
    for (const i of waiting) if (w?.fighters[i]?.move) waiting.delete(i);
    if (!waiting.size || performance.now() - born > STAY) hide();
  }, 60);
  let done = false;
  const hide = () => { if (done) return; done = true; clearInterval(timer); el.classList.add('out'); setTimeout(() => el.remove(), 200); };
  return hide;
}
