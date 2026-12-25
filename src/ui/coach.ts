/** One prompt at a time, at the moment it matters: how to get home, what the percent means, how to finish. */
import './coach.css';
import type { DeviceId, MatchConfig } from '../app-types';
import { hudCard } from '../input/touch';
import type { World } from '../sim/types';
import type { Ctx } from './ctx';
import { h } from './dom';
import { actionGlyphs, arrow } from './glyphs';

/** 'jump' and 'climb' while falling past the roof, 'recap' after a fall nobody caused, 'percent' and 'heavy' about the opponent. */
export type Tip = 'jump' | 'climb' | 'recap' | 'percent' | 'heavy';
/** What has been learned: ways home found while a prompt was up, the percent explained, heavies landed, heavy prompts given. */
export interface Progress { home: number; percent: number; heavy: number; asked: number }
export interface Coach {
  /** Every frame. null = a menu is up, show nothing. */
  frame(world: World | null, cfg: MatchConfig | null): void;
}

const STORE = 'skyline-brawl.coach.v1';
const HOME = 2, ASK = 6;
/** Ticks without a hit before a fall counts as the player's own to sort out. */
const QUIET = 30;
/** Ticks the percent prompt stays, and that any prompt about the opponent stays at least. */
const READ = 150, LINGER = 50;

/** The one prompt this moment calls for. `quiet`: ticks since fighter `id` was last hit. */
export function coachFor(w: World, id: number, p: Progress, quiet = 999): Tip | null {
  const f = w.fighters[id];
  if (!f || w.phase !== 'fight' || w.cinematic) return null;
  if (p.home < HOME) {
    if ((f.state === 'air' || f.state === 'tumble') && (f.x < w.stage.main.x1 || f.x > w.stage.main.x2) && f.vy > 0 && f.y > -40 && quiet >= QUIET) return f.jumps > 0 ? 'jump' : f.usedUp ? null : 'climb';
    if ((f.state === 'dead' || f.state === 'respawn') && f.stats.slips > 0 && !p.home && f.stocks > 0) return 'recap';
  }
  if (f.state === 'dead' || f.state === 'respawn') return null;
  if (!p.percent && w.fighters.some((o) => o.id !== id && o.damage > 0 && o.lastHitBy === id)) return 'percent';
  if (!p.heavy && p.asked < ASK && f.grounded && w.fighters.some((o) => o.id !== id && o.grounded && !o.invuln && o.damage >= 80 && Math.abs(o.x - f.x) <= 250 && Math.abs(o.y - f.y) < 100)) return 'heavy';
  return null;
}

function load(): Progress {
  const p: Progress = { home: 0, percent: 0, heavy: 0, asked: 0 };
  try { const s = JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {}; for (const k in p) p[k as keyof Progress] = Number(s[k]) || 0; } catch { /* storage blocked */ }
  return p;
}

export function createCoach(ctx: Ctx, root: HTMLElement): Coach {
  const p = load();
  const chip = h('div.callout'), el = h('aside.coach', { 'aria-live': 'polite' }, chip);
  root.append(el);
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* storage blocked */ } };

  let seen: World | null = null, hitAt = -999, damage: number[] = [];
  /** A way home was asked for on this fall. */
  let out = false;
  let tip: Tip | null = null, key = '', since = 0, last = 0, read = 0, foe = -1;

  function words(t: Tip, d: DeviceId, home: 'left' | 'right'): void {
    const g = (a: Parameters<typeof actionGlyphs>[2]) => actionGlyphs(ctx.devices, d, a), touch = d === 'touch', b = (s: string) => h('b', null, s);
    // By touch the arrow comes after its button: that is the order of a swipe.
    const climb = touch ? [g('SPECIAL'), arrow('up')] : [g('up'), h('i', null, '+'), g('SPECIAL')];
    chip.replaceChildren(...(h('div', null, ...(t === 'jump' ? [g('JUMP'), b('JUMP BACK'), arrow(home)]
      : t === 'climb' ? [climb, b(touch ? 'SWIPE UP TO CLIMB' : 'CLIMB'), arrow(home)]
      : t === 'recap' ? [b('FALLING?'), g('JUMP'), h('i', null, 'then'), climb]
      : t === 'percent' ? [b('HIGHER % FLIES FURTHER')]
      : touch ? [g('ATTACK'), arrow(home), b('SWIPE FOR A HEAVY')] : [g('HEAVY'), b('HEAVY TO FINISH')])).childNodes));
  }

  function show(t: Tip | null, w: World | null, me = 0, d: DeviceId = 'kb1'): void {
    tip = t;
    const f = w?.fighters[me], o = t === 'heavy' && f ? w!.fighters.filter((x) => x.id !== me).sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0] : null;
    const home = o && f ? (o.x < f.x ? 'left' : 'right') : f && f.x > 0 ? 'left' : 'right';
    const k = t ? `${t}/${d}/${home}` : '';
    if (k === key) return;
    key = k;
    ctx.deps.devices.touch?.highlight(t && d === 'touch' ? (t === 'jump' ? 'JUMP' : t === 'climb' ? 'SPECIAL' : t === 'heavy' ? 'ATTACK' : null) : null, t === 'climb');
    if (!t || !w || !f) { el.className = 'coach'; return; }
    words(t, d, home);
    // On the side where the eyes are; the percent one hangs on the opponent's own card.
    el.className = `coach on ${t} ${t === 'recap' || t === 'heavy' ? 'centre' : f.x < 0 ? 'left' : 'right'}`;
    chip.style.left = chip.style.top = '';
    if (t !== 'percent') return;
    const r = el.getBoundingClientRect(), c = hudCard(foe, w.fighters.length, innerWidth, innerHeight, d === 'touch', r.left, innerWidth - r.right), half = chip.offsetWidth / 2;
    chip.style.left = `${Math.min(Math.max(c.x + c.w / 2 - r.left, half + 4), r.width - half - 4)}px`;
    chip.style.top = d === 'touch' ? `${c.y + c.h + 10 - r.top}px` : `${c.y - chip.offsetHeight - 22 - r.top}px`;
  }

  return {
    frame(w, cfg) {
      const people = cfg ? cfg.players.map((x, i) => ({ d: x.device, i })).filter((x) => x.d !== 'cpu' && x.d !== 'none') : [];
      if (!w || cfg?.mode === 'demo' || people.length !== 1) { if (tip) show(null, null); return; }
      const { d, i } = people[0], f = w.fighters[i];
      if (seen !== w) { seen = w; hitAt = -999; damage = w.fighters.map((o) => o.damage); out = false; last = -999; foe = -1; }
      // Read off the state, not off world.events: one frame can cover several ticks.
      w.fighters.forEach((o, n) => {
        if (o.damage > damage[n]) {
          if (n === i) hitAt = w.frame;
          else if (o.lastHitBy === i) { foe = n; if (!p.heavy && f.move?.connected && f.move.slot.endsWith('heavy')) { p.heavy = 1; save(); } }
        }
        damage[n] = o.damage;
      });
      let t = coachFor(w, i, p, w.frame - hitAt);
      // Once started it is read to the end, even if the credit for that hit has lapsed.
      if (t === 'percent' || (!t && !p.percent && w.phase === 'fight' && !w.cinematic && f.state !== 'dead' && f.state !== 'respawn')) t = foe < 0 ? null : 'percent';
      if (t === 'jump' || t === 'climb') out = true;
      else if (f.state === 'dead' || f.state === 'respawn') out = false;
      else if (out && (f.grounded || f.state === 'ledge')) { out = false; p.home++; save(); }
      if (t) last = w.frame;
      // A prompt about the opponent does not blink when somebody hops.
      else if (tip === 'heavy' && !p.heavy && w.phase === 'fight' && !w.cinematic && w.frame - last < LINGER) t = tip;
      if (t !== tip) { since = w.frame; if (t === 'heavy') { p.asked++; save(); } }
      if (t === 'percent') { read += w.frame - since; since = w.frame; if (read > READ) { p.percent = 1; save(); } }
      show(t, w, i, d);
    },
  };
}
