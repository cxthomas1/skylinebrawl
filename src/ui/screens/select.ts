/**
 * Fighter select. Rules on top, big fighter tiles, four player panels, and between them one band that says what to do
 * and turns into the BIDDING OPEN ribbon.
 *
 * Every person has a bidding paddle in their own colour. Slamming it down on a tile is the pick; it then stays there while
 * that person walks to a panel or a rule. A person can also carry a CPU's paddle. Several people act at once, so the
 * cursor is kept per seat here and DOM focus is not used.
 */
import type { DeviceId, MatchConfig, MenuEvent, Mode, PlayerConfig } from '../../app-types';
import { STAGES } from '../../data/index';
import { PALETTES } from '../../render/palette';
import { FIGHTER_IDS, type FighterId } from '../../sim/types';
import { CPU_LEVELS, HEAT } from '../copy';
import type { Ctx, Screen } from '../ctx';
import { FIGHTERS } from '../data';
import { h, svg } from '../dom';
import { menuGlyph } from '../glyphs';
import { matchRules, randomFighter, soloDevice, spreadPalettes, untouched } from '../match';
import { ICONS, outlined, paper, refuse, setOutlined } from '../tiles';
import { header, hints, Portrait } from '../widgets';
import { fit, versusScreen } from './versus';

const RANDOM = 4, TILES = 5;
/** Where along a tile's top edge each player's paddle stands, 0 left to 3 right. */
const SLOT = [0, 3, 1, 2];
const mmss = (s: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'No limit');

/** Someone (or something) taking part. Its place in `seats` is its panel and its number. */
interface Seat {
  kind: 'human' | 'cpu' | 'off' | 'dummy';
  dev: DeviceId | null;
  /** Seated by pressing the panel, not by its own button. The next device to press takes it over. */
  ghost: boolean;
  /** Tile its paddle is on or over. */
  tile: number;
  down: boolean;
  /** Colours chosen per tile, so moving away and back keeps them. */
  pals: number[];
  cpu: number;
  /** People only. Where the hand is when it is not on the tiles. */
  spot: HTMLElement | null;
  /** People only. Whose paddle is in the hand; usually their own. */
  carry: Seat;
  /** What the panel was before this person sat down. */
  was: 'cpu' | 'off';
}

/** Who played on what, so "Change fighters" brings the same people back. Forgotten on reload. */
let lastDevices: (DeviceId | null)[] = [];

const thumb = (id: string) => {
  const s = STAGES[id];
  return svg(`<svg viewBox="-720 -560 1440 900" preserveAspectRatio="xMidYMid slice"><path d="M-900 -700 H900 V400 H-900 Z" fill="#ffc233"/><path d="M-900 -120 H-640 V-300 H-420 V-60 H420 V-380 H600 V-180 H900 V400 H-900 Z" fill="#ff9c4a"/>
    <path d="M${s.main.x1} 0 H${s.main.x2} L${s.main.x2 - 90} 400 H${s.main.x1 + 90} Z" fill="#7a3f9c" stroke="#17111f" stroke-width="44" stroke-linejoin="round"/><path d="M${s.main.x1} 30 H${s.main.x2}" stroke="#fff" stroke-width="44"/>
    ${s.platforms.map((p) => `<path d="M${p.x1} ${p.y} V-900 M${p.x2} ${p.y} V-900" stroke="#17111f" stroke-width="26"/><path d="M${p.x1 - 50} ${p.y - 42} H${p.x2 + 50} V${p.y + 48} H${p.x1 - 50} Z" fill="#7a3f9c" stroke="#17111f" stroke-width="40"/><path d="M${p.x1 - 32} ${p.y - 22} H${p.x2 + 32}" stroke="#fff" stroke-width="40"/>`).join('')}</svg>`, 'thumb');
};

export function selectScreen(ctx: Ctx, mode: Exclude<Mode, 'demo'>): Screen {
  const { settings } = ctx.deps, training = mode === 'training', saved = ctx.prefs.lineup;
  const sound = ctx.sound;

  // ── seats ──
  const newcomer = untouched(saved);
  const seats: Seat[] = saved.map((s, i) => {
    const tile = s.char === 'random' ? RANDOM : FIGHTER_IDS.indexOf(s.char), pals = [0, 0, 0, 0, 0];
    pals[tile] = s.palette;
    const seat: Seat = { kind: s.kind, dev: null, ghost: false, tile, down: true, pals, cpu: s.cpu, spot: null, carry: null!, was: 'off' };
    seat.carry = seat;
    // A CPU nobody chose for plays a random fighter.
    if (i && (newcomer || s.kind === 'off')) seat.tile = RANDOM;
    return seat;
  });
  {
    const here = ctx.offered(), group = !training && lastDevices.filter(Boolean).length > 1 && lastDevices.includes(soloDevice(ctx));
    seats[0].kind = 'human';
    seats[0].dev = group && lastDevices[0] && here.includes(lastDevices[0]) ? lastDevices[0] : soloDevice(ctx);
    seats.slice(1).forEach((s, k) => {
      const d = group ? lastDevices[k + 1] : null;
      if (training) { s.kind = k ? 'off' : 'dummy'; if (!k) s.tile = RANDOM; }
      else if (s.kind === 'human') {
        if (d && here.includes(d) && !seats.some((o) => o.dev === d)) { s.dev = d; s.was = 'cpu'; s.down = false; }
        else { s.kind = k ? 'off' : 'cpu'; s.tile = RANDOM; }
      }
    });
    if (seats.some((s, i) => i && s.kind === 'human')) seats[0].down = false;
    pack();
    if (seats[1].kind === 'off') seats[1].kind = 'cpu';
  }
  /** Nobody has picked anything yet: the paddle lies where it was last time and Back leaves at once. */
  let fresh = true;

  /** Empty panels go last: a match numbers its players without gaps, so the panels must too. */
  function pack(): void { const on = seats.filter((s) => s.kind !== 'off'), off = seats.filter((s) => s.kind === 'off'); seats.splice(0, 4, ...on, ...off); }
  const active = () => seats.filter((s) => s.kind !== 'off');
  const people = () => seats.filter((s) => s.kind === 'human');
  const ready = () => active().length > 1 && active().every((s) => s.down);
  const charOf = (s: Seat): FighterId | null => FIGHTER_IDS[s.tile] ?? null;
  const tag = (s: Seat) => (s.kind === 'cpu' ? 'CPU' : s.kind === 'dummy' ? 'DUMMY' : `P${seats.indexOf(s) + 1}`);
  const owner = (s: Seat) => (s.kind === 'human' ? `p${seats.indexOf(s) + 1}` : 'cpu');
  /** Device of the person who acted last; prompts and the move list follow them. */
  let last: Seat = seats[0];

  // ── colours ──
  /** Everybody's colours with clashes solved: whoever has picked keeps theirs, the others are moved along. */
  function palettes(): Map<Seat, number> {
    const out = new Map<Seat, number>(), list = active();
    for (const s of [...list.filter((x) => x.down), ...list.filter((x) => !x.down)]) {
      let p = s.pals[s.tile];
      if (charOf(s)) for (let n = 0; n < 4 && [...out].some(([o, q]) => o.tile === s.tile && q === p); n++) p = (p + 1) % 4;
      out.set(s, p);
    }
    return out;
  }
  function recolour(s: Seat): void {
    const now = palettes(), p = now.get(s);
    if (!charOf(s) || p === undefined) { sound('error'); return; }
    let n = p;
    do n = (n + 1) % 4; while (n !== p && [...now].some(([o, q]) => o !== s && o.tile === s.tile && q === n));
    // Settle everyone first, so changing one person's colours never changes another's.
    for (const [o, q] of now) o.pals[o.tile] = q;
    s.pals[s.tile] = n;
    sound(n === p ? 'error' : 'move');
    punch(views[seats.indexOf(s)].fig, 'swap');
    render();
  }

  // ── things a hand can press ──
  const acts = new Map<HTMLElement, (who: Seat) => void>();
  function press(el: HTMLElement, act: (who: Seat) => void): HTMLElement {
    el.setAttribute('type', 'button'); el.tabIndex = -1;
    acts.set(el, act);
    el.addEventListener('click', () => { const p = pointer(); last = p; act(p); });
    return el;
  }
  /** The person the mouse or finger acts for. */
  let holding: Seat | null = null;
  function pointer(): Seat {
    if (holding && holding.kind === 'human' && holding.carry !== holding) return holding;
    const all = people(), mine = ctx.device === 'touch' ? all.find((s) => s.dev === 'touch') : undefined;
    if (mine && !mine.down) return mine;
    return (ctx.device === 'touch' ? all.find((s) => !s.down && s.ghost) : all.find((s) => !s.down)) ?? mine ?? all[0];
  }

  // ── fighter tiles ──
  const tiles = Array.from({ length: TILES }, (_, i) => {
    const id = FIGHTER_IDS[i] as FighterId | undefined, pic = id ? new Portrait(id, { pose: 'select' }) : null;
    const el = press(h('button', { class: 'card' + (id ? '' : ' random'), 'aria-label': id ? FIGHTERS[id].name : 'Random fighter' },
      h('span.face', null, h('span.fig', null, pic ? pic.el : h('span.q', { 'aria-hidden': 'true' }, outlined('?')))), h('span.name', null, outlined(id ? FIGHTERS[id].name : 'RANDOM'))),
    (who) => { who.carry.tile = i; who.spot = null; place(who); });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return;
      const c = pointer().carry;
      if (!c.down && c.tile !== i) { c.tile = i; pointer().spot = null; sound('move'); render(); }
    });
    return { el, pic };
  });

  // ── panels ──
  const views = seats.map((_, i) => {
    const pic = new Portrait(null, { pose: 'select' }), fig = h('span.fig', null, pic.el), q = h('span.q', { 'aria-hidden': 'true' }, outlined('?'));
    const name = outlined(''), who = outlined(''), dev = h('small'), lvText = outlined('');
    const at = (f: (s: Seat, who: Seat) => void) => (w: Seat) => f(seats[i], w);
    const kind = press(h('button.kind', null, who, dev), at(cycle));
    const lv = press(h('button.lv', null, lvText), at((s, w) => openLevels(s, w, lv)));
    const body = press(h('button.body'), at((s, w) => (s.kind === 'off' ? cycle(s) : take(w, s))));
    const col = press(h('button.dye', { 'aria-label': 'Change colours' }, h('i')), at(recolour));
    const join = h('div.join');
    const el = h('div', { class: 'seat' }, h('div.face', null, fig, q), body, join, h('div.name', null, name), h('div.tophd', null, kind, lv), col);
    return { el, pic, fig, q, name, who, dev, kind, lv, lvText, body, col, join };
  });

  // ── rules ──
  const stockText = outlined(''), timeText = outlined('');
  const rule = (timed: boolean, text: HTMLElement) => press(h('button.rule', null, text), (who) => {
    if (settings.timed !== timed) { settings.timed = timed; sound('confirm'); ctx.deps.saveSettings(); render(); } else openRules(who, timed ? time : stock);
  });
  const stock = rule(false, stockText), time = rule(true, timeText);
  const stageName = outlined(''), stagePic = h('span.pic1');
  const stage = press(h('button.stage', null, stagePic, stageName), () => {
    const all = Object.keys(STAGES);
    settings.stage = all[(all.indexOf(settings.stage) + 1) % all.length];
    ctx.deps.saveSettings(); sound('confirm'); punch(stage, 'pop'); render();
  });
  const moves = press(h('button.movesbtn', null, svg(ICONS.howto), h('b', null, 'Moves')), (who) => {
    sound('confirm');
    const f = charOf(who.carry) ?? charOf(who) ?? FIGHTER_IDS[0];
    ctx.goMoves([f, ...FIGHTER_IDS.filter((x) => x !== f)], who.dev ?? ctx.device);
  });

  // ── the band ──
  const say = outlined('', 'say'), goKey = h('span.gokey');
  const ribbon = h('button.ribbon', { type: 'button', tabindex: -1, onclick: () => go() }, h('span.strap', null, outlined(training ? 'START TRAINING' : 'BIDDING OPEN'), goKey));
  const band = h('div.band', null, say, ribbon);

  const layer = h('div.tokens', { 'aria-hidden': 'true' });
  const paddles = seats.map(() => {
    const text = h('b'), el = h('div.paddle', null, h('div.hit', null, svg('<svg viewBox="0 0 100 100"><path d="M50 2 L58 27 L80 10 L73 36 L99 38 L77 52 L95 74 L67 70 L63 97 L48 75 L27 95 L29 67 L2 68 L22 49 L3 28 L31 31 L32 5 Z" fill="#fff" stroke="#17111f" stroke-width="5" stroke-linejoin="round"/></svg>')), h('div.bob', null, svg(ICONS.paddle), text));
    const ring = h('div.ring');
    layer.append(ring, el);
    return { el, text, ring };
  });

  const foot = h('div');
  const el = h('section', { class: 'screen select' + (training ? ' training' : '') }, paper(),
    header(ctx, training ? 'TRAINING' : h('div.rules', null, stock, time), () => ctx.goMain(), stage, moves),
    h('div.cards', null, tiles.map((t) => t.el)), band, h('div.seats', null, views.map((v) => v.el)), layer, foot);
  const back = el.querySelector<HTMLElement>('.backbtn')!;
  acts.set(back, () => back.click());

  // ── small sheet of choices: CPU level, stocks, time ──
  interface Row { label?: string; cells: { t: string; color?: string; on: () => boolean; set: () => void }[] }
  let sheet: { el: HTMLElement; who: Seat; rows: Row[]; at: number; anchor: HTMLElement; paint(): void } | null = null;
  function closeSheet(): void { sheet?.el.remove(); sheet = null; render(); }
  function openSheet(who: Seat, anchor: HTMLElement, rows: Row[], note: () => string): void {
    if (sheet) { const same = sheet.anchor === anchor; closeSheet(); if (same) { sound('back'); return; } }
    const cells = rows.map((r) => r.cells.map((c) => h('button.cell', { type: 'button', tabindex: -1, style: c.color ? `--c:${c.color}` : '', onclick: () => { c.set(); sound('confirm'); if (rows.length === 1) closeSheet(); else { paint(); render(); } } }, outlined(c.t))));
    const p = h('p');
    const box = h('div', { class: 'box is-' + owner(who) }, rows.map((r, i) => h('div.row', null, r.label && h('span.lab', null, r.label), cells[i])), p);
    const paint = () => { rows.forEach((r, i) => { r.cells.forEach((c, k) => { cells[i][k].classList.toggle('on', c.on()); cells[i][k].classList.toggle('at', c.on() && sheet?.at === i && rows.length > 1); }); }); p.textContent = note(); };
    const cover = h('div.sheet1', { onclick: (e: Event) => { if (e.target === cover) { sound('back'); closeSheet(); } } }, box);
    sheet = { el: cover, who, rows, at: 0, anchor, paint };
    sound('confirm');
    paint(); el.append(cover);
    const a = rect(anchor), w = box.offsetWidth, tall = box.offsetHeight, below = a.y < el.clientHeight / 2;
    box.style.left = Math.max(6, Math.min(el.clientWidth - w - 10, a.x + a.w / 2 - w / 2)) + 'px';
    box.style.top = (below ? a.y + a.h + 8 : Math.max(4, a.y - tall - 10)) + 'px';
    render();
  }
  function sheetKey(ev: MenuEvent): void {
    const s = sheet!;
    if (ev.action === 'left' || ev.action === 'right') {
      const c = s.rows[s.at].cells, i = c.findIndex((x) => x.on()), n = Math.max(0, Math.min(c.length - 1, i + (ev.action === 'left' ? -1 : 1)));
      if (n === i) sound('error'); else { c[n].set(); sound('move'); }
      s.paint(); render();
    } else if (ev.action === 'up' || ev.action === 'down') { if (s.rows.length > 1) { s.at = (s.at + 1) % s.rows.length; sound('move'); s.paint(); } }
    else { sound(ev.action === 'back' ? 'back' : 'confirm'); closeSheet(); }
  }
  function openLevels(s: Seat, who: Seat, anchor: HTMLElement): void {
    openSheet(who, anchor, [{ cells: CPU_LEVELS.map((l) => ({ t: l.t, color: HEAT[l.v - 1], on: () => s.cpu === l.v, set: () => { s.cpu = settings.cpu = l.v; ctx.deps.saveSettings(); } })) }], () => CPU_LEVELS[s.cpu - 1].d);
  }
  function openRules(who: Seat, anchor: HTMLElement): void {
    const save = ctx.deps.saveSettings;
    const clock = (list: number[], key: 'time' | 'timedLength') => list.map((v) => ({ t: v ? mmss(v) : 'NONE', on: () => settings[key] === v, set: () => { settings[key] = v; save(); } }));
    if (anchor === time) openSheet(who, anchor, [{ cells: clock([60, 120, 180, 300, 480], 'timedLength') }], () => 'Most KOs when the clock runs out wins.');
    else openSheet(who, anchor, [{ label: 'Stock', cells: [1, 2, 3, 4, 5].map((v) => ({ t: String(v), on: () => settings.stocks === v, set: () => { settings.stocks = v; save(); } })) }, { label: 'Time limit', cells: clock([180, 300, 420, 0], 'time') }], () => 'Last one with a stock left wins.');
  }

  // ── what people do ──
  function punch(e: HTMLElement, cls: string): void { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }
  function place(who: Seat): void {
    const s = who.carry, p = palettes().get(s)!;
    s.pals[s.tile] = p;
    s.down = true; who.carry = who; fresh = false;
    if (holding === who) holding = null;
    sound('slam', charOf(s) ?? undefined); if (ready()) sound('sweep');
    const i = seats.indexOf(s);
    punch(paddles[i].el, 'slam'); punch(tiles[s.tile].el, 'struck'); punch(views[i].fig, 'arrive');
    render();
  }
  function letGo(who: Seat): void { if (who.carry !== who) { who.carry.down = true; who.carry = who; } if (holding === who) holding = null; }
  /** Pick up a CPU's paddle, or put it back. */
  function take(who: Seat, s: Seat): void {
    if (who.carry === s) { letGo(who); sound('back'); render(); return; }
    if (people().some((p) => p !== who && p.carry === s)) { sound('error'); refuse(views[seats.indexOf(s)].el); return; }
    letGo(who);
    who.carry = s; s.down = false; who.spot = null; fresh = false;
    holding = who;
    sound('confirm'); render();
  }
  function freeDevice(): DeviceId | undefined {
    const free = ctx.offered().filter((d) => d !== 'touch' && !seats.some((s) => s.dev === d));
    return free.find((d) => d.startsWith('pad')) ?? free[0];
  }
  function empty(s: Seat): void { for (const p of people()) if (p.carry === s) letGo(p); if (s.kind === 'human') letGo(s); s.dev = null; s.ghost = false; s.spot = null; s.down = true; }
  function sit(s: Seat, d: DeviceId, ghost: boolean): void {
    empty(s);
    s.was = s.kind === 'cpu' ? 'cpu' : 'off';
    s.kind = 'human'; s.dev = d; s.ghost = ghost; s.down = false;
    if (s.tile === RANDOM) s.tile = seats.indexOf(s);
  }
  /** Panel header: person, CPU, empty, round and round. The first panel always belongs to a person, so there it changes the controls. */
  function cycle(s: Seat): void {
    const free = freeDevice(), i = seats.indexOf(s), count = active().length;
    if (i === 0) {
      const all = ctx.offered().filter((d) => d === s.dev || !seats.some((o) => o.dev === d));
      if (all.length < 2) { sound('error'); refuse(views[0].el); return; }
      s.dev = all[(all.indexOf(s.dev!) + 1) % all.length];
    } else if (s.kind === 'off') { s.kind = 'cpu'; s.tile = RANDOM; s.cpu = settings.cpu; s.down = true; pack(); }
    else if (s.kind === 'cpu' && free) sit(s, free, true);
    else if (count > 2) { empty(s); s.kind = 'off'; pack(); }
    else if (s.kind === 'human') { empty(s); s.kind = 'cpu'; s.tile = RANDOM; }
    else { sound('error'); refuse(views[i].el); return; }
    sound('confirm'); render();
  }
  function leaveSeat(s: Seat): void {
    empty(s); s.kind = s.was === 'cpu' || active().length <= 2 ? 'cpu' : 'off'; s.tile = RANDOM;
    pack(); sound('back'); render();
  }
  function join(d: DeviceId): void {
    const s = seats.find((x, i) => i && x.kind === 'human' && x.ghost) ?? seats.find((x, i) => i && x.kind !== 'human');
    if (!s) { sound('error'); return; }
    if (s.kind === 'human') { s.dev = d; s.ghost = false; } else sit(s, d, false);
    pack(); last = s; fresh = false;
    sound('confirm'); punch(views[seats.indexOf(s)].el, 'pop'); render();
  }

  function go(): void {
    if (!ready()) { sound('error'); refuse(band); return; }
    const list = active(), pal = palettes(), picks = list.map(charOf);
    if (training) { const s = seats[0]; saved[0].char = charOf(s) ?? 'random'; saved[0].palette = pal.get(s)!; }
    else {
      seats.forEach((s, i) => Object.assign(saved[i], { kind: s.kind, char: charOf(s) ?? 'random', palette: charOf(s) ? pal.get(s) ?? s.pals[s.tile] : 0, cpu: s.cpu }));
    }
    ctx.savePrefs();
    const players: PlayerConfig[] = list.map((s, i) => {
      const own = picks[i], char = own ?? (picks[i] = randomFighter(picks.filter((c): c is FighterId => !!c)));
      return { char, palette: own ? pal.get(s)! : 0, device: s.kind === 'human' ? s.dev! : s.kind === 'cpu' ? 'cpu' : 'none', cpu: s.kind === 'cpu' ? s.cpu : 0 };
    });
    // A random fighter gives way to the colours somebody chose.
    list.forEach((s, i) => { if (!charOf(s)) while (players.some((q, k) => k !== i && q.char === players[i].char && q.palette === players[i].palette)) players[i].palette = (players[i].palette + 1) % 4; });
    const cfg: MatchConfig = { mode, players: spreadPalettes(players), ...(training ? { stocks: 3, time: 0, stage: settings.stage } : matchRules(settings)) };
    sound('start');
    if (training) ctx.startMatch(cfg); else ctx.push(versusScreen(ctx, cfg));
  }

  // ── moving about ──
  const shown = (e: HTMLElement) => e.offsetParent !== null;
  function rows(): HTMLElement[][] {
    const on = views.map((v, i) => ({ v, s: seats[i] }));
    return [
      training ? [back, stage, moves] : [back, stock, time, stage, moves],
      tiles.map((t) => t.el),
      on.flatMap(({ v, s }) => (s.kind === 'off' ? (training ? [] : [v.body]) : s.kind === 'dummy' ? [] : s.kind === 'cpu' ? [v.kind, v.lv] : [v.kind])),
      on.flatMap(({ v, s }) => [...(s.kind === 'cpu' || s.kind === 'dummy' ? [v.body] : []), ...(s.kind !== 'off' && charOf(s) ? [v.col] : [])]),
    ].map((r) => r.filter(shown));
  }
  function walk(who: Seat, dir: 'up' | 'down' | 'left' | 'right'): void {
    const all = rows(), from = who.spot ?? tiles[who.carry.tile].el, r = Math.max(0, all.findIndex((x) => x.includes(from)));
    if (dir === 'left' || dir === 'right') {
      const d = dir === 'left' ? -1 : 1, row = all[r], c = who.carry;
      if (who.spot) who.spot = row[(row.indexOf(who.spot) + d + row.length) % row.length];
      else { c.down = false; fresh = false; c.tile = (c.tile + d + TILES) % TILES; }
    } else {
      let n = r + (dir === 'up' ? -1 : 1);
      while (all[n] && !all[n].length) n += dir === 'up' ? -1 : 1;
      if (!all[n]) { sound('error'); return; }
      if (n === 1) who.spot = null;
      else {
        const a = rect(from), mid = a.x + a.w / 2;
        // Straight down from the tiles is your own panel first, or the one you are picking for.
        const mine = dir === 'down' && !who.spot ? all[n].find((e) => views[seats.indexOf(who.carry)].el.contains(e)) : undefined;
        const far = (e: HTMLElement) => { const b = rect(e); return Math.abs(b.x + b.w / 2 - mid); };
        // Back is reached sideways, so that going up for the rules never lands on the way out.
        who.spot = mine ?? all[n].filter((e) => e !== back).reduce((p, e) => (far(e) < far(p) ? e : p));
      }
    }
    sound('move'); render();
  }
  function goBack(who: Seat): void {
    if (who.carry !== who) { letGo(who); sound('back'); render(); }
    else if (who.down && !fresh) { who.down = false; who.spot = null; sound('back'); render(); }
    else if (seats.indexOf(who) > 0) leaveSeat(who);
    else { sound('back'); ctx.goMain(); }
  }
  function drive(who: Seat, ev: MenuEvent): void {
    last = who; who.ghost = false;
    if (sheet && (sheet.who === who || people().length === 1)) { sheetKey(ev); return; }
    switch (ev.action) {
      case 'confirm':
        if (who.spot) acts.get(who.spot)!(who); else if (who.carry === who && who.down) go(); else place(who);
        break;
      case 'start': if (ready()) go(); else if (!who.spot && !who.carry.down) place(who); else sound('error'); break;
      case 'alt': { const v = who.spot ? views.findIndex((x) => x.el.contains(who.spot)) : -1; recolour(v >= 0 && seats[v].kind !== 'human' && seats[v].kind !== 'off' ? seats[v] : who.carry); break; }
      case 'back': goBack(who); break;
      default: walk(who, ev.action);
    }
  }

  /** Enter, Space and Esc are not on either half of the keyboard, so they belong to whichever half is playing. */
  let lastKey = '';
  const noteKey = (e: KeyboardEvent) => { lastKey = e.code; };
  function onEvent(ev: MenuEvent): void {
    const kb = ev.device.startsWith('kb'), solo = people().length === 1, one = seats[0];
    let who = seats.find((s) => s.kind === 'human' && s.dev === ev.device);
    if (!who && kb && /^(Enter|NumpadEnter|Space|Escape|Backspace|KeyP)$/.test(lastKey)) who = people().find((s) => s.dev?.startsWith('kb'));
    if (!who && ev.device === 'touch') who = one;
    if (!who && solo && ev.action !== 'back' && (training || !/confirm|start/.test(ev.action))) {
      // One person trying the other half of the keyboard, or picking up a gamepad.
      if (fresh || training || (kb && one.dev?.startsWith('kb') && !one.down)) { one.dev = ev.device; who = one; }
    }
    // Nothing chosen yet: anybody's Back leaves, whichever device opened the screen.
    if (!who && solo && fresh && ev.action === 'back') who = one;
    if (sheet && ev.action === 'back' && /^(Escape|Backspace)$/.test(lastKey)) who = sheet.who;
    if (who) drive(who, ev);
    else if (ev.action === 'confirm' || ev.action === 'start') join(ev.device);
  }
  /** Fingers and mice have no menu events of their own. */
  el.addEventListener('pointerdown', (e) => {
    const one = seats[0], d: DeviceId = e.pointerType === 'mouse' ? (one.dev === 'touch' ? soloDevice(ctx) : one.dev!) : 'touch';
    if (people().length === 1 && one.dev !== d) { one.dev = d; render(); }
    else if (d === 'touch' && !seats.some((s) => s.dev === 'touch')) { const g = people().find((s) => s.ghost); if (g) { g.dev = d; g.ghost = false; render(); } }
  }, { capture: true });

  // ── drawing ──
  /** Place inside the screen, ignoring transforms. */
  function rect(e: HTMLElement): { x: number; y: number; w: number; h: number } {
    let x = 0, y = 0;
    for (let n: HTMLElement | null = e; n && n !== el; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft + (n === e ? 0 : n.clientLeft); y += n.offsetTop + (n === e ? 0 : n.clientTop); }
    return { x, y, w: e.offsetWidth, h: e.offsetHeight };
  }
  const put = (e: HTMLElement, text: string) => { if (e.dataset.t !== text) setOutlined(e, text); };

  function render(): void {
    const pal = palettes(), r = ready(), touch = ctx.device === 'touch';
    for (const s of seats) if (s.spot && !rows().some((x) => x.includes(s.spot!))) { const v = views.find((x) => x.el.contains(s.spot)); s.spot = v && rows().some((x) => x.includes(v.body)) ? v.body : null; }

    tiles.forEach((t, i) => {
      const here = active().filter((s) => s.tile === i), hands = people().filter((p) => !p.spot && p.carry.tile === i);
      t.el.className = `card${i === RANDOM ? ' random' : ''}${here.some((s) => s.kind === 'human') || hands.length ? ' on' : ''}${t.el.classList.contains('struck') ? ' struck' : ''}`;
      const ringed = hands.length ? hands : here.filter((s) => s.kind === 'human');
      t.el.style.setProperty('--r1', ringed[0] ? `var(--${owner(ringed[0])})` : 'transparent');
      t.el.style.setProperty('--r2', ringed[1] ? `var(--${owner(ringed[1])})` : ringed[0] ? `var(--${owner(ringed[0])})` : 'transparent');
      if (!t.pic) return;
      const mine = here.filter((s) => s.kind === 'human');
      t.pic.opts.palette = mine.length === 1 ? pal.get(mine[0])! : 0;
      const c = PALETTES[FIGHTER_IDS[i]][t.pic.opts.palette!];
      t.el.style.setProperty('--main', c.main); t.el.style.setProperty('--accent', c.accent);
    });

    views.forEach((v, i) => {
      const s = seats[i], id = s.kind === 'off' ? null : charOf(s), c = id ? PALETTES[id][pal.get(s)!] : null;
      const pop = v.el.classList.contains('pop'), carried = people().some((p) => p.carry === s && p !== s);
      v.el.className = `seat is-${owner(s)} k-${s.kind}${s.down ? ' down' : ''}${carried ? ' carried' : ''}${s.kind !== 'off' && !id ? ' rnd' : ''}${pop ? ' pop' : ''}`;
      v.pic.char = id; v.pic.opts.palette = c ? pal.get(s)! : 0;
      v.el.style.setProperty('--main', c?.main ?? '#6b4f96'); v.el.style.setProperty('--accent', c?.accent ?? '#ff8138');
      const name = s.kind === 'off' ? '' : id ? FIGHTERS[id].name : 'RANDOM';
      put(v.name, name); v.name.style.setProperty('--em', String(fit(name)));
      put(v.who, tag(s));
      v.dev.textContent = s.kind === 'human' ? (s.dev === 'touch' ? 'Touch' : ctx.devices.label(s.dev!)) : '';
      put(v.lvText, `Lv.${s.cpu}`); v.lv.style.setProperty('--c', HEAT[s.cpu - 1]);
      v.kind.setAttribute('aria-label', s.kind === 'human' ? `Player ${i + 1}, ${v.dev.textContent}` : 'CPU');
      v.body.setAttribute('aria-label', s.kind === 'off' ? 'Add a CPU' : `Choose the fighter for panel ${i + 1}`);
      if (s.kind === 'off') {
        const d = training ? undefined : freeDevice();
        v.join.replaceChildren(h('span.plus', null, outlined('+')), h('p', null, 'Add CPU'), ...(d && (!touch || d.startsWith('pad')) ? [h('p.how', null, menuGlyph(ctx.devices, d, 'confirm', true), 'to join')]
          : touch && !training ? [h('p.far', null, 'or press a button on a gamepad or keyboard')] : []));
      }
    });

    // Paddles. Each player has a place along the top edge of the tile, so four fit without covering a face.
    seats.forEach((s, i) => {
      const p = paddles[i], on = s.kind !== 'off', hand = people().find((x) => x.carry === s), at = hand?.spot && !s.down ? hand.spot : tiles[s.tile].el, a = rect(at);
      p.el.className = `paddle is-${owner(s)}${on ? '' : ' none'}${s.down ? ' down' : ''}${s.kind !== 'human' ? ' npc' : ''}${hand && hand.spot && !s.down ? ' away' : ''}${s.kind === 'human' && s.carry !== s && !s.down ? ' idle' : ''}${p.el.classList.contains('slam') ? ' slam' : ''}`;
      p.text.textContent = s.kind === 'human' ? `P${i + 1}` : s.kind === 'cpu' ? 'CPU' : '';
      const w = p.el.offsetWidth, x = at === hand?.spot ? a.x + a.w - w * 0.55 : a.x - w * 0.14 + (SLOT[i] * (a.w - w * 0.72)) / 3, y = at === hand?.spot ? a.y - w * 0.5 : a.y - w * 0.2;
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      const spot = s.kind === 'human' ? s.spot : null;
      p.ring.className = `ring is-${owner(s)}${spot ? '' : ' none'}`;
      if (spot) { const b = rect(spot); p.ring.style.cssText = `transform:translate(${b.x}px,${b.y}px);width:${b.w}px;height:${b.h}px`; }
    });

    stock.classList.toggle('on', !settings.timed); time.classList.toggle('on', settings.timed);
    put(stockText, `STOCK ${settings.stocks}`); put(timeText, `TIME ${mmss(settings.timedLength)}`);
    if (stagePic.dataset.id !== settings.stage) { stagePic.dataset.id = settings.stage; stagePic.replaceChildren(thumb(settings.stage)); put(stageName, STAGES[settings.stage].name); stage.setAttribute('aria-label', 'Roof: ' + STAGES[settings.stage].name); }

    // The band: who has to do what, or the ribbon.
    const carry = people().map((p) => p.carry).find((c) => c.kind !== 'human'), slow = active().filter((s) => !s.down);
    put(say, carry ? (carry.kind === 'dummy' ? 'PICK FOR THE DUMMY' : `PICK FOR CPU ${seats.indexOf(carry) + 1}`) : people().length > 1 && slow.length ? `${slow.map(tag).join(', ')}: PICK A FIGHTER` : 'PICK YOUR FIGHTER');
    band.classList.toggle('open', r);
    band.className = band.className.replace(/ ?is-\w+/g, '') + ` is-${owner(slow[0] ?? seats[0])}`;
    ribbon.tabIndex = -1; ribbon.inert = !r;
    goKey.replaceChildren(...(touch ? [] : [menuGlyph(ctx.devices, last.dev ?? ctx.device, 'confirm', people().length > 1)]), ...(touch || !training ? [h('b', null, touch ? (training ? 'Tap' : 'Tap to fight') : 'Fight')] : []));
    footer(r);
  }

  let footKey = '';
  function footer(r: boolean): void {
    const who = last.kind === 'human' ? last : seats[0], s = who.spot, v = s ? views.findIndex((x) => x.el.contains(s)) : -1, id = charOf(who.carry);
    const help = sheet ? '' : s === back ? 'Back to the main menu.' : s === stock ? 'Fight until everyone else is out of stocks.' : s === time ? 'Most KOs before the clock runs out.' : s === stage ? `Roof: ${STAGES[settings.stage].name}.` : s === moves ? 'Every move, and how to do it.'
      : v >= 0 ? (s === views[v].kind ? (v ? 'Person, CPU or empty.' : 'Change your controls.') : s === views[v].lv ? 'How hard this CPU fights.' : s === views[v].col ? 'Change colours.' : seats[v].kind === 'off' ? 'Add a CPU.' : 'Pick this one\'s fighter.')
        : id ? `${FIGHTERS[id].realName}, ${FIGHTERS[id].title}` : 'Anyone but the fighters already picked.';
    const own = people().length > 1, d = who.dev && who.dev !== 'touch' ? who.dev : ctx.device, key = [help, r, own, d, ctx.device, !!sheet, !!s, footSeed].join('|');
    if (key === footKey) return;
    footKey = key;
    const g = (a: MenuEvent['action'], t: string) => h('span.hint', null, menuGlyph(ctx.devices, d, a, own), t);
    const bar = hints(ctx, []);
    bar.append(h('p.help', { 'aria-live': 'polite' }, help), ...(sheet ? [g('left', ''), g('right', 'Change'), g('confirm', 'Done')] : [g('confirm', s ? 'Select' : r ? (training ? 'Start' : 'Fight') : 'Pick'), g('alt', 'Colours'), g('down', 'Panels'), g('back', 'Back')]));
    foot.replaceChildren(bar);
  }
  let footSeed = 0;

  let size = '', gone = '', frame = 0;
  window.addEventListener('keydown', noteKey, { capture: true });
  return {
    el, onEvent,
    onShow() { size = ''; render(); },
    onClose() { if (!training) lastDevices = seats.map((s) => s.dev); window.removeEventListener('keydown', noteKey, { capture: true }); },
    onDevice() { footSeed++; render(); },
    tick(t) {
      const now = `${el.clientWidth}x${el.clientHeight}`, plugged = ctx.devices.connected();
      if (now !== size) {
        const first = !size; size = now; if (sheet) closeSheet();
        // Paddles start in place; from then on they glide.
        if (first) { layer.classList.add('snap'); render(); requestAnimationFrame(() => layer.classList.remove('snap')); } else render();
      }
      if (plugged.join() !== gone) {
        gone = plugged.join();
        for (const s of people()) if (!plugged.includes(s.dev!)) { if (s === seats[0]) s.dev = freeDevice() ?? soloDevice(ctx); else leaveSeat(s); }
        footSeed++; render();
      }
      // Portrait time runs in ticks. By touch, half the frames are enough and keep phones cool.
      if (ctx.device === 'touch' && frame++ % 2) return;
      tiles.forEach((x, i) => x.pic?.draw(t * 60, people().some((p) => p.tile === i && !p.spot)));
      views.forEach((v, i) => v.pic.draw(t * 60, seats[i].kind === 'human'));
    },
  };
}
