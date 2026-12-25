/**
 * Headless matches. Run: npm run balance -- [matches=20] [levels=6] [--seed=0] [--only=pairs,bots,ko] [--of=ballast]
 *   npm run balance -- 48 3,5,7          several levels, one after the other
 *   npm run balance -- 48 6 --seed=5000  other matches; act on a pairing only when two seeds agree
 * pairs: every pairing with its 95% margin, KO percents, damage and last hits by move.
 *        --of keeps the pairings of one fighter, or only the one between two (--of=fresnel,ballast).
 * bots:  how the beginners and one-idea players in src/ai/sparring.ts do against each level.
 * ko:    lowest KO percents, from the real sim.
 */
import { createCpu, type Level } from '../src/ai/cpu';
import { QUICK, SLOW, TAUGHT, bout, createLamplighter, createLearner, createOneTrick } from '../src/ai/sparring';
import { Btn, FIGHTER_IDS, NO_INPUT, type FighterId, type InputFrame, type MoveSlot } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const args = process.argv.slice(2), flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const [count, list] = args.filter((a) => !a.startsWith('--'));
const N = Number(count ?? 20), LEVELS = (list ?? '6').split(',').map(Number) as Level[], SEED = Number(flag('seed') ?? 0), ONLY = (flag('only') ?? 'pairs,bots,ko').split(',');
const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '-');
/** Half the 95% interval of a win rate, in points. */
const margin = (n: number, d: number) => { const p = (n + 1) / (d + 2); return Math.round(196 * Math.sqrt((p * (1 - p)) / d)); };
const row = (cells: (string | number)[], w = 12) => console.log(cells.map((c, i) => (i ? String(c).padStart(w) : String(c).padEnd(12))).join(''));
const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

// ───────────── CPU against CPU ─────────────

interface Tally { wins: Record<string, number>; games: Record<string, number>; koPct: number[]; falls: number; selfKo: number; kos: Record<string, number>; dmg: Record<string, number>; koMove: Record<string, number> }

function pairings(level: Level): void {
  const T = Object.fromEntries(FIGHTER_IDS.map((c) => [c, { wins: {}, games: {}, koPct: [], falls: 0, selfKo: 0, kos: {}, dmg: {}, koMove: {} } as Tally])) as Record<FighterId, Tally>;
  const lengths: number[] = [];
  let stuck = 0, timeouts = 0, draws = 0, p1wins = 0, decided = 0, ticks = 0, taunts = 0;
  const t0 = performance.now();

  const match = (a: FighterId, b: FighterId, seed: number) => {
    const chars = [a, b], last: string[] = ['', ''], prev = [0, 0], knocked = [false, false];
    const w = bout([a, b], [createCpu(level, seed * 2 + 1, a), createCpu(level, seed * 2 + 2, b)], seed, undefined, (w) => {
      ticks++;
      for (const e of w.events) {
        if (e.t === 'hit') { const d = T[chars[e.by] as FighterId].dmg; d[e.slot] = (d[e.slot] ?? 0) + e.dmg; last[e.to] = e.slot; knocked[e.to] = true; }
        if (e.t === 'taunt') taunts++;
        if (e.t === 'end' && e.reason === 'time') timeouts++;
        if (e.t !== 'ko') continue;
        const v = T[chars[e.f] as FighterId];
        v.falls++; v.kos[e.side] = (v.kos[e.side] ?? 0) + 1;
        // Died without being hit since last standing on something: their own doing, whoever the sim credits.
        if (!knocked[e.f]) v.selfKo++;
        else { v.koPct.push(prev[e.f]); const m = T[chars[e.by] as FighterId].koMove; m[last[e.f]] = (m[last[e.f]] ?? 0) + 1; }
      }
      w.fighters.forEach((f, i) => { if (f.state !== 'dead') prev[i] = f.damage; if (f.state === 'dead' || f.state === 'ledge' || (f.grounded && f.state !== 'hitstun')) knocked[i] = false; });
    });
    if (w.phase !== 'end') { stuck++; return; }
    lengths.push(w.frame / 60);
    if (w.winner < 0) draws++;
    else { decided++; if (w.winner === 0) p1wins++; }
    [a, b].forEach((c, i) => { const o = i ? a : b, me = T[c]; me.games[o] = (me.games[o] ?? 0) + 1; if (w.winner === i) me.wins[o] = (me.wins[o] ?? 0) + 1; });
  };

  const of = flag('of')?.split(',');
  FIGHTER_IDS.forEach((a, i) => FIGHTER_IDS.slice(i + 1).forEach((b, j) => {
    if (of && [a, b].filter((c) => of.includes(c)).length < Math.min(2, of.length)) return;
    for (let n = 0; n < N; n++) { const s = SEED + 1000 * (i * 4 + j + 1) + n * 7 + 3; if (n % 2) match(b, a, s); else match(a, b, s); }
  }));

  console.log(`\n══ Level ${level}, ${N} matches per pairing, seed ${SEED}. Row beats column:`);
  row(['', ...FIGHTER_IDS, 'overall']);
  for (const a of FIGHTER_IDS) {
    const sum = (k: 'wins' | 'games') => FIGHTER_IDS.reduce((s, b) => s + (T[a][k][b] ?? 0), 0), cell = (n: number, d: number) => (d ? `${pct(n, d)} ±${margin(n, d)}` : '-');
    row([a, ...FIGHTER_IDS.map((b) => (a === b ? '·' : cell(T[a].wins[b] ?? 0, T[a].games[b] ?? 0))), cell(sum('wins'), sum('games'))]);
  }
  const off = FIGHTER_IDS.flatMap((a, i) => FIGHTER_IDS.slice(i + 1).map((b) => ({ a, b, n: T[a].games[b] ?? 0, r: (T[a].wins[b] ?? 0) / (T[a].games[b] || 1) }))).filter((o) => o.n > 0 && ( o.r < 0.4 || o.r > 0.6));
  console.log(off.length ? `Outside 40/60: ${off.map((o) => `${o.a} over ${o.b} ${Math.round(o.r * 100)}%`).join(', ')}` : 'Every pairing is inside 40/60.');
  console.log(`\nMatch length ${avg(lengths).toFixed(0)}s avg (${Math.min(...lengths).toFixed(0)}-${Math.max(...lengths).toFixed(0)}), timeouts ${timeouts}, draws ${draws}, unfinished ${stuck}, player 1 wins ${pct(p1wins, decided)}, taunts ${(taunts / lengths.length).toFixed(1)} per match, ${((performance.now() - t0) / ticks).toFixed(3)} ms per tick`);
  console.log('\nKO percents (percent when lost a stock to the opponent) and self-destructs:');
  row(['', 'avg', 'median', '80-150%', 'stocks lost', 'self-KO', 'left/right', 'top', 'bottom']);
  for (const c of FIGHTER_IDS) {
    const t = T[c], s = [...t.koPct].sort((a, b) => a - b);
    row([c, avg(s).toFixed(0), (s[s.length >> 1] ?? 0).toFixed(0), pct(s.filter((v) => v >= 80 && v <= 150).length, s.length), t.falls, pct(t.selfKo, t.falls), pct((t.kos.left ?? 0) + (t.kos.right ?? 0), t.falls), pct(t.kos.top ?? 0, t.falls), pct(t.kos.bottom ?? 0, t.falls)]);
  }
  const all = (f: (t: Tally) => number) => FIGHTER_IDS.reduce((s, c) => s + f(T[c]), 0), kos = all((t) => t.koPct.length);
  console.log(`Self-destructs ${pct(all((t) => t.selfKo), all((t) => t.falls))}, ultimates land ${pct(all((t) => t.koMove.ultimate ?? 0), kos)} of KOs, KOs at 80-150% ${pct(all((t) => t.koPct.filter((v) => v >= 80 && v <= 150).length), kos)}`);
  for (const [title, key] of [['Damage share by move', 'dmg'], ['Last hit before a KO', 'koMove']] as const) {
    console.log(`\n${title}:`);
    for (const c of FIGHTER_IDS) {
      const d = Object.entries(T[c][key]).sort((a, b) => b[1] - a[1]), sum = d.reduce((s, e) => s + e[1], 0);
      console.log(`  ${c.padEnd(11)} ${d.map(([k, v]) => `${k} ${((100 * v) / sum).toFixed(0)}`).join(', ')}`);
    }
  }
  console.log('\nMoves under 1% of the damage:');
  for (const c of FIGHTER_IDS) {
    const d = T[c].dmg, sum = Object.values(d).reduce((a, b) => a + b, 0), own = (Object.keys(createWorld([{ char: c }, { char: c }], { stocks: 1, time: 0, training: true }).fighters[0].def.moves) as MoveSlot[]);
    console.log(`  ${c.padEnd(11)} ${own.filter((k) => k !== 'grab' && (d[k] ?? 0) < sum * 0.01).join(', ') || 'none'}`);
  }
}

// ───────────── people we worry about ─────────────

function bots(level: Level): void {
  console.log(`\n══ Level ${level} against scripted players, ${N} matches each. How often the script wins:`);
  const rate = (name: string, chars: readonly FighterId[], make: (seed: number) => ReturnType<typeof createLearner>, stage?: string) => {
    let won = 0;
    for (let n = 0; n < N; n++) {
      const a = chars[n % chars.length], b = FIGHTER_IDS[(n + Math.floor(n / 4)) % 4], s = SEED + n + 1, seat = (n >> 1) % 2, bot = make(s), cpu = createCpu(level, s + 500, b);
      if (bout(seat ? [b, a] : [a, b], seat ? [cpu, bot] : [bot, cpu], s, stage).winner === seat) won++;
    }
    console.log(`  ${name.padEnd(34)} ${pct(won, N).padStart(4)} ±${margin(won, N)}`);
  };
  rate('beginner, slow', FIGHTER_IDS, (s) => createLearner(SLOW, s));
  rate('beginner, quick', FIGHTER_IDS, (s) => createLearner(QUICK, s));
  rate('beginner who shields and recovers', FIGHTER_IDS, (s) => createLearner(TAUGHT, s));
  rate('pane and beam, The Bare Roof', ['fresnel'], (s) => createLamplighter(s), 'bareroof');
  rate('pane and beam, The Cornice', ['fresnel'], (s) => createLamplighter(s), 'cornice');
  for (const slot of ['ftilt', 'dtilt', 'dash', 'fheavy', 'grab', 'nspecial', 'sspecial', 'dspecial'] as const) rate(`only ${slot}`, FIGHTER_IDS, (s) => createOneTrick(slot, s));
}

for (const level of LEVELS) { if (ONLY.includes('pairs')) pairings(level); if (ONLY.includes('bots')) bots(level); }

// ───────────── KO table ─────────────

/** Does this move kill a still weight-100 dummy at this percent? Tries several distances, so sweetspots count. */
function koAt(char: FighterId, slot: string, x: number, percent: number): boolean | null {
  let touched = false;
  for (const late of slot === 'bair' ? [5, 12, 18, 22, 26, 30] : [0]) for (const gap of [70, 90, 110, 50, 130, 30, 0]) {
    const w = createWorld([{ char }, { char: 'gavel' }], { stocks: 3, time: 0, training: true });
    const [a, d] = w.fighters;
    d.def = { ...d.def, stats: { ...d.def.stats, weight: 100 } };
    d.damage = percent; d.x = x; d.facing = -1;
    const behind = slot === 'bair';
    a.x = x - gap; a.facing = behind ? -1 : 1;
    if (slot === 'sspecial' && char === 'fresnel') a.x = x - 200;
    if (slot === 'sspecial' && char === 'gavel') { a.v.lotNext = 2; a.x = x - 60 - gap; } // the safe
    let hit = false, stunned = false;
    if (slot === 'uair') { a.x = x; a.y = a.py = -120; a.grounded = false; a.state = 'air'; } // the dummy hangs just above
    const press = (t: number): InputFrame => {
      if (behind) {
        if (t < 2) return { ...NO_INPUT, buttons: Btn.JUMP };
        return t >= late && t < late + 3 ? { ...NO_INPUT, x: 1, buttons: Btn.ATTACK } : NO_INPUT;
      }
      if (t > 2) return NO_INPUT;
      if (slot === 'uair') return { ...NO_INPUT, y: -1, buttons: Btn.ATTACK };
      if (slot === 'fheavy') return { ...NO_INPUT, x: 1, buttons: Btn.HEAVY };
      if (slot === 'uheavy') return { ...NO_INPUT, y: -1, buttons: Btn.HEAVY };
      return { ...NO_INPUT, x: 1, buttons: Btn.SPECIAL };
    };
    if (slot === 'focus') {
      // Set the pane first, then fire through it.
      a.x = x - 260;
      for (let t = 0; t < 60; t++) step(w, [t < 2 ? { ...NO_INPUT, buttons: Btn.SPECIAL } : NO_INPUT, NO_INPUT]);
      d.damage = percent;
    }
    for (let t = 0; t < 260; t++) {
      if (slot === 'uair' && !hit) Object.assign(d, { x: a.x, px: a.x, y: a.y - 110, py: a.y - 110, vx: 0, vy: 0, grounded: false, state: 'air' });
      step(w, [press(t), NO_INPUT]);
      if (w.events.some((e) => e.t === 'ko' && e.f === 1)) { if (stunned) return true; break; } // drifting down into the drop is not a kill
      stunned = d.state === 'hitstun' || d.hitstop > 0;
      if (w.events.some((e) => e.t === 'hit' && e.to === 1)) hit = true;
      if (hit && (d.state === 'tumble' || d.state === 'knockdown' || d.state === 'idle') && d.hitstop === 0) break;
      if (hit && d.state === 'air' && slot !== 'sspecial') break;
    }
    touched ||= hit;
  }
  return touched ? false : null;
}
function lowest(char: FighterId, slot: string, x: number): string {
  if (koAt(char, slot, x, 0) === null) return 'no hit';
  for (let p = 0; p <= 400; p += 2) if (koAt(char, slot, x, p)) return `${p}%`;
  return '400+';
}
if (ONLY.includes('ko')) {
  console.log('\nKO table: lowest percent that kills a weight-100 dummy, uncharged, no DI (centre / right ledge):');
  row(['', 'fheavy', 'uheavy', 'bair', 'uair', 'sspecial', 'focused beam'], 15);
  for (const c of FIGHTER_IDS) {
    row([c, ...['fheavy', 'uheavy', 'bair', 'uair', 'sspecial', ...(c === 'fresnel' ? ['focus'] : [])].map((s) => `${lowest(c, s, 0)} / ${lowest(c, s, 560)}`)], 15);
  }
}
