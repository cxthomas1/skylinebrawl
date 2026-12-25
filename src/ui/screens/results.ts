import type { MatchConfig } from '../../app-types';
import type { Fighter, World } from '../../sim/types';
import { PALETTES } from '../../render/palette';
import { CPU_LEVELS, DRAW_LINE, HEAT, WIN, whyLost } from '../copy';
import type { Ctx, Screen } from '../ctx';
import { FIGHTERS } from '../data';
import { h, reducedMotion, svg } from '../dom';
import { actionGlyphs, inputFor } from '../glyphs';
import { skylineStrip } from '../logo';
import { nextLevel, rematchAt } from '../match';
import { outlined, paper, SHAPES, tile } from '../tiles';
import { helper, Portrait } from '../widgets';
import { simpleScreen } from './simple';

export interface Place { id: number; /** 1 = first. Fighters who cannot be told apart share a rank. */ rank: number }

/**
 * Final order. The winner is first whatever the numbers say. Stock: whoever lasted longer, then fewer falls, then more damage dealt.
 * Timed: KOs minus falls. After a FINAL BID its order counts first, because its KOs also move the score.
 */
export function standings(w: World): Place[] {
  const timed = !!w.rules.timed, final = !!w.sudden;
  const key = (f: Fighter): number[] => {
    // `sf` counts ticks since the fighter went out, so a smaller number means they lasted longer.
    const lasted = !timed || final ? [f.stocks ?? 0, f.stocks > 0 ? 0 : -(f.sf ?? 0)] : [];
    return [...lasted, ...(timed ? [f.stats.kos - f.stats.falls] : [-f.stats.falls, f.stats.dealt])];
  };
  const cmp = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; };
  const list = w.fighters.map((f) => ({ id: f.id, k: key(f) })).sort((a, b) => Number(b.id === w.winner) - Number(a.id === w.winner) || cmp(a.k, b.k));
  // In a draw everyone who went out together shares first place, whatever damage they dealt.
  const level = (a: number[], b: number[], n: number) => cmp(a.slice(0, n), b.slice(0, n)) === 0;
  const out: Place[] = [];
  list.forEach((p, i) => {
    const prev = list[i - 1];
    const drawn = w.winner < 0 && (!timed || final) && level(p.k, list[0].k, 2);
    const same = prev && prev.id !== w.winner && (drawn || cmp(prev.k, p.k) === 0);
    out.push({ id: p.id, rank: drawn ? 1 : same ? out[i - 1].rank : i + 1 });
  });
  return out;
}

const NTH = ['', '1st', '2nd', '3rd', '4th'];
/** Milliseconds. Presses are ignored until SAFE so that mashing at the final blow skips nothing; after it any press ends the show. */
const SAFE = 700, STRIKE = 820, COUNT_WIN = 330, COUNT = 1000, COUNT_FOR = 350, END = 1450;

let pen: CanvasRenderingContext2D | null = null;
/** Width of a Bungee word in em, so names can be fitted to any box by CSS alone. */
function ems(t: string): string {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = '400 100px Bungee, Impact, "Arial Black", sans-serif';
  return (pen.measureText(t).width / 100 + 0.25).toFixed(2);
}

/** The torn edge down the screen, as clip-path points. `d` shifts it sideways, in rem. */
function edge(d: number): string[] {
  const n = 18, pts: string[] = [];
  for (let i = 0; i <= n; i++) pts.push(`calc(var(--sl) + var(--cut) + ${(d + 1.7 - (i / n) * 3.4 + (i % 2 ? -0.42 : 0.42)).toFixed(2)}rem) ${((i / n) * 100).toFixed(2)}%`);
  return pts;
}
const leftOf = (d: number) => `clip-path:polygon(0 0,${edge(d).join()},0 100%)`;
const rightOf = (d: number) => `clip-path:polygon(100% 0,${edge(d).join()},100% 100%)`;

/** The hard shade of a level colour: a third of the way to violet. */
const shade = (hex: string) => '#' + [1, 3, 5].map((i, k) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.68 + [59, 33, 86][k] * 0.32).toString(16).padStart(2, '0')).join('');

const MALLET = `<svg viewBox="0 0 200 130"><g stroke="#17111f" stroke-width="7" stroke-linejoin="round"><path d="M66 58 H190 Q198 65 190 74 H66 Z" fill="#c98148"/><path d="M12 14 H72 V116 H12 Z" fill="#a65a3a"/><path d="M50 14 H72 V116 H50 Z" fill="#74343f" stroke="none"/><path d="M12 14 H72 V116 H12 Z" fill="none"/><path d="M4 4 H80 V30 H4 Z M4 100 H80 V126 H4 Z" fill="#ffc233"/></g></svg>`;

export function resultsScreen(ctx: Ctx, world: World, cfg: MatchConfig): Screen {
  const fs = world.fighters, w = world.winner, draw = w < 0, timed = !!world.rules.timed;
  const places = standings(world), cpu = (i: number) => cfg.players[i].device === 'cpu';
  const own = (i: number) => (cpu(i) ? 'is-cpu' : `is-p${i + 1}`), tag = (i: number) => (cpu(i) ? `CPU Lv.${cfg.players[i].cpu || 3}` : `P${i + 1}`);
  const beaten = !draw && cpu(w) && cfg.players.some((p) => p.device !== 'cpu');
  const shout = draw ? 'NO SALE!' : beaten ? 'OUTBID!' : 'SOLD!';
  const timeUp = world.rules.time > 0 && world.clock === 0;
  const how = world.sudden ? (draw ? 'Level even after FINAL BID' : 'Settled by FINAL BID') : timeUp ? 'Time ran out' : '';

  // ── numbers ──
  const counts: { el: HTMLElement; n: number; unit: string; sign: boolean; from: number }[] = [];
  let from = COUNT_WIN;
  const row = (label: string, n: number, unit = '', cls = '', sign = false) => {
    const el = h('b', null, '');
    counts.push({ el, n, unit, sign, from });
    return h('div', { class: 'r-st ' + cls }, h('span', null, label), el);
  };
  /** The simulation keeps only damage dealt. In a duel the other fighter's is what you took. */
  const taken = (i: number): number | null => (fs[i].stats as { taken?: number }).taken ?? (fs.length === 2 ? fs[1 - i].stats.dealt : null);
  const numbers = (i: number) => {
    const s = fs[i].stats, t = taken(i);
    return h('div.r-sts', null, timed && row('Score', s.kos - s.falls, '', 'score', true), row('KOs', s.kos), row('Falls', s.falls), row('Damage', Math.round(s.dealt), '%'),
      t !== null && row('Taken', Math.round(t), '%', 'more'), row('Best combo', s.maxCombo, '', 'more'), row('Ultimates', s.ults, '', 'more'));
  };
  const put = (ms: number) => { for (const c of counts) { const v = Math.round(c.n * Math.max(0, Math.min(1, (ms - c.from) / COUNT_FOR))); c.el.textContent = (c.sign && v > 0 ? '+' : '') + v + c.unit; } };

  // ── the ticket ──
  const pic = (i: number, pose: 'win' | 'lose', facing: 1 | -1) => new Portrait(cfg.players[i].char, { pose, palette: cfg.players[i].palette, facing });
  const heroes = draw ? places.filter((p) => p.rank === 1).map((p, k) => pic(p.id, 'lose', k % 2 ? -1 : 1)) : [pic(w, 'win', 1)];
  const name = (i: number) => { const n = FIGHTERS[cfg.players[i].char].name, el = outlined(n, 'r-nm'); el.style.setProperty('--em', ems(n)); return el; };
  const ticket = h('div.r-ticket', null,
    h('div', { class: 'r-heroes n' + heroes.length }, heroes.map((p) => h('div', null, p.el))),
    !draw && h('span.r-tag', null, tag(w)),
    draw && h('div.r-verdict', null, shout),
    !draw && h('div.r-plate', null, h('div.r-verdict', null, shout), h('h2', null, name(w)), numbers(w)));

  // ── everyone else ──
  from = COUNT; // the winner's numbers run first
  const rest = draw ? places : places.slice(1);
  const pics = rest.map((p) => pic(p.id, 'lose', -1));
  const cols = rest.map((p, k) => {
    const pl = cfg.players[p.id], pal = PALETTES[pl.char][pl.palette] ?? PALETTES[pl.char][0];
    return h('div', { class: 'r-col ' + own(p.id), style: `--k:${k};--main:${pal.main};--accent:${pal.accent}` },
      h('div.ownbox', null, pics[k].el, outlined(draw && p.rank === 1 ? 'Tie' : NTH[p.rank], 'r-nth'), h('span.r-tag', null, tag(p.id))),
      h('div.r-info', null, name(p.id), numbers(p.id)));
  });
  const more = h('span.r-moretab', null, 'More');
  const ranks = h('button', { class: 'r-ranks n' + rest.length, type: 'button', 'data-nav': true, 'data-desc': 'Damage taken, best combo and ultimates.', 'aria-label': 'More numbers', 'aria-expanded': 'false', onclick: () => details() }, cols, more);
  function details(): void { const on = el.classList.toggle('details'); ranks.setAttribute('aria-expanded', String(on)); more.textContent = on ? 'Less' : 'More'; }

  const line = draw ? DRAW_LINE : WIN[cfg.players[w].char][cfg.players[rest[0].id].char];
  // One person who lost to one CPU: why, with their own buttons in the sentence.
  const next = nextLevel(cfg, world), me = cfg.players.findIndex((p) => p.device !== 'cpu');
  const button = (t: string) => { const d = cfg.players[me].device; return h('span.in', null, t === 'home' ? inputFor(ctx.devices, d, 'uspecial') : actionGlyphs(ctx.devices, d, t as 'SHIELD')); };
  const cite = how && h('cite', null, how);
  const why = beaten && fs.length === 2 && h('p.r-why', null, whyLost(fs[me].stats, cfg.players[w].char).split(/\{(\w+)\}/).map((t, i) => (i % 2 ? button(t) : t)), cite);
  const change = () => ctx.goSelect(cfg.mode === 'training' ? 'training' : 'brawl');
  const el = h('section', { class: 'screen results ' + (draw ? 'draw' : own(w)) }, paper(417),
    h('div.r-right', null,
      h('blockquote', null, h('p', null, line), !why && cite),
      why,
      ranks,
      h('nav.r-acts', null,
        tile({ label: 'REMATCH', color: 'quick', shape: SHAPES.slab, cls: 'a-re', first: true, desc: 'Same fighters, same rules.', onclick: () => ctx.startMatch(cfg) }),
        next && tile({ label: ['TRY', `LV.${next}`], color: [HEAT[next - 1], shade(HEAT[next - 1])], shape: SHAPES.slab, cls: 'a-lv', desc: `${CPU_LEVELS[next - 1].d} Quick Fight remembers it.`, onclick: () => rematchAt(ctx, cfg, next) }),
        tile({ label: ['CHANGE', 'FIGHTERS'], color: 'brawl', shape: SHAPES.slab, cls: 'a-ch', desc: 'Back to fighter select.', onclick: change }),
        tile({ label: ['MAIN', 'MENU'], color: 'options', shape: SHAPES.tag, cls: 'a-mm', desc: 'Leave the auction house.', onclick: () => ctx.goMain() }))),
    h('div.r-bleed.r-stub', { style: rightOf(0), 'aria-hidden': 'true' }),
    h('div.r-bleed.r-tear', { style: leftOf(0.5), 'aria-hidden': 'true' }),
    h('div.r-bleed.r-tk', { style: leftOf(0), 'aria-hidden': 'true' }, skylineStrip('rgba(23,17,31,.2)', 417)),
    ticket, svg(MALLET, 'r-mallet'),
    helper(ctx, [{ a: ['confirm'], t: 'Select' }, { a: ['alt'], t: 'Numbers', onclick: () => details() }, { a: ['back'], t: 'Change fighters', onclick: change }]));

  ranks.dataset.up = ranks.dataset.down = '.a-re';
  el.querySelectorAll<HTMLElement>('.r-acts .tile').forEach((t) => { t.dataset.up = t.dataset.down = '.r-ranks'; });

  // ── the show ──
  const opened = performance.now(), still = reducedMotion();
  let shown = false, deaf = 0;
  const finish = () => { shown = true; el.classList.add('done'); put(END); };
  put(0);
  if (still) finish();
  /** True when a press belongs to the show and not to the menu. */
  const swallow = (): boolean => {
    const now = performance.now();
    if (now - opened < SAFE || now < deaf) return true;
    if (shown) return false;
    finish(); deaf = now + 250; // a double tap is still one skip
    return true;
  };
  // Runs before simpleScreen's own listener, so a swallowed tap makes no sound either. Clicks made by keys were already checked.
  el.addEventListener('click', (e) => { if (e.isTrusted && swallow()) { e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true });
  let struck = still, stamped = still;
  return simpleScreen(ctx, el, {
    onBack: change,
    intercept: (ev) => { if (swallow()) return true; if (ev.action === 'alt') { ctx.sound('confirm'); details(); return true; } return false; },
    tick: (t) => {
      heroes.forEach((p) => p.draw(t * 60, true));
      pics.forEach((p) => p.draw(0, false));
      if (shown) return;
      const ms = performance.now() - opened;
      if (!stamped && ms > 400) { stamped = true; ctx.sound('slam'); }
      if (!struck && ms > STRIKE) { struck = true; ctx.sound('slam'); }
      if (ms >= END) finish(); else put(ms);
    },
  });
}
