import { FIGHTERS, G, STAGES } from '../data';
import { resolveCombat } from './combat';
import { expire, updateEntities } from './entities';
import { interrupt, readInput, updateFighter } from './fighter';
import { separate } from './physics';
import { endTimestop, updateGhosts } from './scripts/tourbillon';
import { NO_INPUT, type Fighter, type FighterId, type InputFrame, type MatchRules, type World } from './types';
import { BUFFERED, CSTICK, emit, setState } from './util';

export interface PlayerSetup { char: FighterId; palette?: number; cpu?: number }
export const COUNT_AT = [1, 60, 120] as const;
const INTRO = 120;
/** Ticks everything holds still on TIME!, and from the reset to the call. */
const TIME_HOLD = 60, SUDDEN_COUNT = 90;
/** From the last blow: when the winner is put on their feet, and when the winner and the losers may strike a pose. */
const STAND_AT = 12, WIN_AT = 20, LOSE_AT = 40;

export function createFighter(w: World, id: number, p: PlayerSetup): Fighter {
  const def = FIGHTERS[p.char], s = w.stage.spawns[id % w.stage.spawns.length];
  const buf: Fighter['buf'] = {};
  for (const b of [...BUFFERED, CSTICK]) buf[b] = { age: 99, x: 0, y: 0 };
  return {
    id, char: p.char, def, palette: p.palette ?? 0, cpu: p.cpu ?? 0,
    x: s.x, y: s.y, px: s.x, py: s.y, vx: 0, vy: 0, kx: 0, ky: 0, facing: s.x < 0 ? 1 : -1, grounded: true, platform: -1,
    state: 'idle', sf: 0, dur: 0, move: null, damage: 0, stocks: w.rules.stocks, meter: 0, shield: G.shield.max,
    hitstop: 0, stopVictim: false, invuln: 0, launched: 0, pending: null,
    jumps: def.stats.airJumps, fastfall: false, usedUp: false, usedAirDodge: false, usedWallJump: false, ledgeGrabs: 0, ledgeLock: 0, ledgeSide: 0,
    coyote: 0, dropThrough: 0, wallTouch: 0, grabId: -1, grabTimer: 0,
    buf, input: { ...NO_INPUT }, prevInput: { ...NO_INPUT }, flickX: 0, flickY: 0,
    stale: [], lastSpecial: null, sold: {}, owned: null, cooldown: {}, history: [], v: {},
    lastHitBy: -1, combo: 0, comboTimer: 0, comboDamage: 0,
    stats: { dealt: 0, taken: 0, kos: 0, falls: 0, maxCombo: 0, ults: 0, buys: 0, slips: 0, shields: 0 },
  };
}

export function createWorld(players: PlayerSetup[], rules: MatchRules, seed = 1, stage = 'cornice'): World {
  const w: World = {
    frame: 0, sudden: false, tied: [], phase: rules.training ? 'fight' : 'intro', phaseFrame: 0, clock: rules.time > 0 ? rules.time * 60 : -1, rules, stage: STAGES[stage],
    fighters: [], entities: [], events: [], timestop: null, cinematic: null, rng: seed | 0, nextId: 1, winner: -1,
  };
  w.fighters = players.map((p, i) => createFighter(w, i, p));
  return w;
}

/** Advance the match by exactly one tick (1/60 s). */
export function step(w: World, inputs: InputFrame[]): void {
  w.events = [];
  w.frame++; w.phaseFrame++;
  const live = w.phase === 'fight';
  for (const f of w.fighters) readInput(f, live ? inputs[f.id] ?? NO_INPUT : NO_INPUT);

  if (w.phase === 'intro') {
    COUNT_AT.forEach((at, i) => { if (w.phaseFrame === at) emit(w, { t: 'count', n: (i + 1) as 1 | 2 | 3 }); });
    if (w.phaseFrame >= INTRO) { w.phase = 'fight'; w.phaseFrame = 0; }
  }
  if (w.phase === 'time') { hold(w); if (w.phaseFrame >= TIME_HOLD) suddenDeath(w); return; }
  if (w.cinematic) {
    hold(w);
    if (--w.cinematic.ticks <= 0) w.cinematic = null;
    return;
  }

  const stop = w.timestop;
  for (const f of w.fighters) {
    f.v.slow = f.v.slowNext || 1; f.v.slowNext = 1;
    if (stop && stop.owner !== f.id) { f.px = f.x; f.py = f.y; if (f.hitstop > 0 && !f.pending) f.hitstop--; if (f.invuln > 0 && !f.v.safe) f.invuln--; continue; } // a dodge must not outlast the frozen second
    if (f.state !== 'dead' && f.state !== 'respawn') {
      f.history.push({ x: f.x, y: f.y, facing: f.facing, jumps: f.jumps, usedUp: f.usedUp ? 1 : 0 });
      while (f.history.length > 90) f.history.shift();
    }
    timers(w, f);
    updateFighter(w, f);
  }
  separate(w);
  updateEntities(w);
  for (const f of w.fighters) if (f.v.slow < 1) f.v.slowNext = f.v.slow; // floods set `slow` during the entity step; it applies next tick
  updateGhosts(w);
  resolveCombat(w);
  if (w.timestop && --w.timestop.ticks <= 0) endTimestop(w);
  blastZones(w);
  if (w.entities.some((e) => e.dead)) w.entities = w.entities.filter((e) => !e.dead);
  if (live) rules(w);
  else if (w.phase === 'end') pose(w);
}

function hold(w: World): void {
  for (const f of w.fighters) { f.px = f.x; f.py = f.y; }
  for (const e of w.entities) { e.px = e.x; e.py = e.y; }
}

const FREE = new Set(['idle', 'walk', 'dash', 'run', 'brake', 'crouch', 'attack', 'shield', 'taunt']);
function timers(w: World, f: Fighter): void {
  for (const s of ['nspecial', 'sspecial', 'dspecial'] as const) {
    if (f.sold[s] !== undefined && f.sold[s]! <= w.frame) { delete f.sold[s]; emit(w, { t: 'returned', f: f.id, slot: s }); }
  }
  if (f.owned && f.owned.until <= w.frame) f.owned = null;
  // Back on your feet for a while: a fall after that is your own doing, not the last attacker's.
  f.v.steady = f.grounded && FREE.has(f.state) ? (f.v.steady || 0) + 1 : f.grounded || f.state === 'air' ? f.v.steady || 0 : 0;
  if (f.v.steady > G.input.creditTicks) f.lastHitBy = -1;
}

function blastZones(w: World): void {
  const b = w.stage.blast;
  for (const f of w.fighters) {
    if (f.state === 'dead' || f.state === 'respawn' || f.hitstop > 0) continue;
    if (w.timestop && w.timestop.owner !== f.id) continue;
    if (w.phase === 'end' && f.id === w.winner) continue; // nobody loses the victory shot
    const mid = f.y - f.def.stats.height / 2;
    const flying = f.state === 'hitstun' || f.state === 'tumble' || f.state === 'dizzy';
    const side = f.x < b.left ? 'left' : f.x > b.right ? 'right' : mid > b.bottom ? 'bottom' : mid < b.top && flying ? 'top' : null;
    if (side) ko(w, f, side);
  }
}

function ko(w: World, f: Fighter, side: 'left' | 'right' | 'top' | 'bottom'): void {
  interrupt(w, f);
  if (f.grabId >= 0) { w.fighters[f.grabId].grabId = -1; f.grabId = -1; }
  const by = f.lastHitBy;
  // After the bell nothing counts, or the numbers could contradict the winner.
  if (w.phase !== 'end') { f.stats.falls++; if (by >= 0 && by !== f.id) w.fighters[by].stats.kos++; else f.stats.slips++; }
  if (!w.rules.training && w.phase === 'fight' && (!w.rules.timed || w.sudden)) f.stocks--;
  const alive = w.fighters.filter((o) => o.stocks > 0).length;
  emit(w, { t: 'ko', f: f.id, by, x: f.x, y: f.y, side, last: f.stocks === 0 && alive <= 1 });
  setState(f, 'dead');
  f.vx = f.vy = f.kx = f.ky = 0; f.pending = null; f.hitstop = 0; f.move = null; f.lastHitBy = -1; f.grounded = false; f.invuln = 0;
  f.sold = {}; f.owned = null; f.history = []; f.lastSpecial = null; f.v.slow = 1; f.v.slowNext = 1; f.v.regrab = 0; f.combo = 0; f.comboTimer = 0;
  for (const e of w.entities) if (e.owner === f.id && (e.kind === 'anchor' || e.kind === 'ghost' || e.kind === 'pane' || e.kind === 'echo')) expire(w, e);
  if (w.timestop?.owner === f.id) endTimestop(w);
}

/** KOs minus falls: the score of a timed match. */
export const score = (f: Fighter) => f.stats.kos - f.stats.falls;
const SUDDEN_PERCENT = 300, SUDDEN_TIME = 25 * 60;

function rules(w: World): void {
  if (w.rules.training) return;
  const alive = w.fighters.filter((f) => f.stocks > 0);
  // Everybody left fell on the same tick: nobody won that, so they settle it. A second time, in FINAL BID itself, is a tie.
  if (!alive.length && !w.sudden) { level(w, w.events.flatMap((e) => (e.t === 'ko' ? [e.f] : [])), true); return; }
  if (alive.length <= 1) { finish(w, alive[0]?.id ?? -2, w.sudden ? 'time' : 'stocks'); return; }
  if (w.clock < 0) return;
  if (w.clock > 0) w.clock--;
  if (w.clock > 0) { if (w.clock <= 300 && w.clock % 60 === 0) emit(w, { t: 'last', n: w.clock / 60 }); return; }
  if (w.sudden) {
    // Still level after the tie-break: least hurt wins, then whoever dealt more over the whole match.
    const rank = [...alive].sort((a, b) => a.damage - b.damage || b.stats.dealt - a.stats.dealt);
    finish(w, rank[0].damage === rank[1].damage && rank[0].stats.dealt === rank[1].stats.dealt ? -2 : rank[0].id, 'time');
    return;
  }
  const tied = leaders(w);
  if (tied.length === 1) finish(w, tied[0], 'time');
  else level(w, tied, false);
}
function level(w: World, tied: number[], double: boolean): void {
  w.tied = tied; w.phase = 'time'; w.phaseFrame = 0;
  emit(w, double ? { t: 'timeup', double } : { t: 'timeup' });
}
function leaders(w: World): number[] {
  const alive = w.fighters.filter((f) => f.stocks > 0), value = w.rules.timed ? score : (f: Fighter) => f.stocks;
  const best = Math.max(...alive.map(value));
  return alive.filter((f) => value(f) === best).map((f) => f.id);
}
/** A level match is settled by a fight, not by arithmetic. */
function suddenDeath(w: World): void {
  const ids = w.tied;
  w.sudden = true; w.entities = []; w.timestop = null; w.cinematic = null; w.clock = SUDDEN_TIME;
  w.fighters = w.fighters.map((old) => {
    const f = createFighter(w, old.id, { char: old.char, palette: old.palette, cpu: old.cpu });
    f.stats = old.stats;
    const seat = ids.indexOf(old.id), at = w.stage.spawns[seat];
    if (seat >= 0) { f.stocks = 1; f.damage = SUDDEN_PERCENT; f.x = f.px = at.x; f.y = f.py = at.y; f.facing = at.x < 0 ? 1 : -1; } else { f.stocks = 0; setState(f, 'dead'); f.grounded = false; if (old.stocks <= 0) f.sf = old.sf; } // how long they have been out decides third and fourth
    return f;
  });
  w.phase = 'intro'; w.phaseFrame = INTRO - SUDDEN_COUNT;
  emit(w, { t: 'sudden', ids });
}
function finish(w: World, winner: number, reason: 'stocks' | 'time'): void {
  w.winner = winner; w.phase = 'end'; w.phaseFrame = 0;
  emit(w, { t: 'end', winner, reason });
}
const STANDING = new Set(['idle', 'walk', 'run', 'dash', 'brake', 'crouch', 'shield', 'land', 'taunt']);
function pose(w: World): void {
  const won = w.fighters[w.winner];
  if (won && w.phaseFrame === STAND_AT) stand(w, won);
  for (const f of w.fighters) {
    if (!f.grounded || w.phaseFrame < (f === won ? WIN_AT : LOSE_AT)) continue;
    if (STANDING.has(f.state)) setState(f, f === won ? 'win' : 'lose');
  }
}
/** Whatever the winner was in the middle of is over: they get to the roof and take the applause. */
function stand(w: World, f: Fighter): void {
  for (const e of w.entities) if (e.owner !== f.id && e.hits.length) expire(w, e);
  f.invuln = Math.max(f.invuln, 600); // a late swing must not take the picture away
  if (f.grounded && STANDING.has(f.state)) return;
  if (f.grabId >= 0) { const o = w.fighters[f.grabId]; o.grabId = f.grabId = -1; if (o.state === 'hold' || o.state === 'held') setState(o, o.grounded ? 'idle' : 'air'); }
  interrupt(w, f);
  const main = w.stage.main, edge = 60;
  f.vx = f.vy = f.kx = f.ky = 0; f.pending = null; f.hitstop = 0; f.fastfall = false; f.usedUp = false; f.v.safe = 0;
  if (f.state === 'dead' || f.y > main.y || f.x < main.x1 + edge || f.x > main.x2 - edge) {
    f.x = f.px = Math.max(main.x1 + 90, Math.min(main.x2 - 90, f.x)); f.y = f.py = main.y; f.grounded = true; f.platform = -1;
  }
  setState(f, f.grounded ? 'idle' : 'air');
}
export { FIGHTERS };
