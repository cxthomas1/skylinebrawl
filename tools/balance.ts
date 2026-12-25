/**
 * Headless CPU against CPU. Run: npx vite-node tools/balance.ts [matchesPerPairing=20] [level=6]
 * Prints win rates, KO percents, match length, self-destructs, damage by move, and a KO table from the real sim.
 */
import { createCpu, type Level } from '../src/ai/cpu';
import { Btn, FIGHTER_IDS, NO_INPUT, type FighterId, type InputFrame, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const N = Number(process.argv[2] ?? 20), LEVEL = Number(process.argv[3] ?? 6) as Level;
const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '-');
const row = (cells: (string | number)[], w = 12) => console.log(cells.map((c, i) => (i ? String(c).padStart(w) : String(c).padEnd(12))).join(''));

interface Tally { wins: Record<string, number>; games: Record<string, number>; koPct: number[]; falls: number; selfKo: number; kos: Record<string, number>; dmg: Record<string, number>; koMove: Record<string, number> }
const T = Object.fromEntries(FIGHTER_IDS.map((c) => [c, { wins: {}, games: {}, koPct: [], falls: 0, selfKo: 0, kos: {}, dmg: {}, koMove: {} } as Tally])) as Record<FighterId, Tally>;
const lengths: number[] = [];
let stuck = 0, timeouts = 0, draws = 0, p1wins = 0, decided = 0, ticks = 0;
const t0 = performance.now();

function match(a: FighterId, b: FighterId, seed: number): void {
  const chars = [a, b], w: World = createWorld([{ char: a, cpu: LEVEL }, { char: b, cpu: LEVEL }], { stocks: 3, time: 420, training: false }, seed);
  const cpus = [createCpu(LEVEL, seed * 2 + 1), createCpu(LEVEL, seed * 2 + 2)];
  const last: string[] = ['', ''], prev = [0, 0], knocked = [false, false];
  for (let t = 0; t < 60 * 440 && w.phase !== 'end'; t++) {
    step(w, cpus.map((c, i) => c.think(w, i)));
    ticks++;
    for (const e of w.events) {
      if (e.t === 'hit') { const d = T[chars[e.by]].dmg; d[e.slot] = (d[e.slot] ?? 0) + e.dmg; last[e.to] = e.slot; knocked[e.to] = true; }
      if (e.t === 'end' && e.reason === 'time') timeouts++;
      if (e.t !== 'ko') continue;
      const v = T[chars[e.f]];
      v.falls++; v.kos[e.side] = (v.kos[e.side] ?? 0) + 1;
      // Died without being hit since last standing on something: their own doing, whoever the sim credits.
      if (!knocked[e.f]) v.selfKo++;
      else { v.koPct.push(prev[e.f]); const m = T[chars[e.by]].koMove; m[last[e.f]] = (m[last[e.f]] ?? 0) + 1; }
    }
    w.fighters.forEach((f, i) => { if (f.state !== 'dead') prev[i] = f.damage; if (f.state === 'dead' || f.state === 'ledge' || (f.grounded && f.state !== 'hitstun')) knocked[i] = false; });
  }
  if (w.phase !== 'end') { stuck++; return; }
  lengths.push(w.frame / 60);
  if (w.winner < 0) draws++;
  else { decided++; if (w.winner === 0) p1wins++; }
  for (const i of [0, 1]) { const o = chars[1 - i], me = T[chars[i]]; me.games[o] = (me.games[o] ?? 0) + 1; if (w.winner === i) me.wins[o] = (me.wins[o] ?? 0) + 1; }
}

FIGHTER_IDS.forEach((a, i) => FIGHTER_IDS.slice(i).forEach((b, j) => {
  for (let n = 0; n < N; n++) { const s = 1000 * (i * 4 + j) + n * 7 + 3; if (n % 2) match(b, a, s); else match(a, b, s); }
}));

console.log(`\nLevel ${LEVEL}, ${N} matches per pairing. Row beats column:`);
row(['', ...FIGHTER_IDS, 'overall']);
for (const a of FIGHTER_IDS) {
  const others = FIGHTER_IDS.filter((b) => b !== a), sum = (k: 'wins' | 'games') => others.reduce((s, b) => s + (T[a][k][b] ?? 0), 0);
  row([a, ...FIGHTER_IDS.map((b) => (a === b ? 'mirror' : pct(T[a].wins[b] ?? 0, T[a].games[b] ?? 0))), pct(sum('wins'), sum('games'))]);
}
const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
console.log(`\nMatch length ${avg(lengths).toFixed(0)}s avg (${Math.min(...lengths).toFixed(0)}-${Math.max(...lengths).toFixed(0)}), timeouts ${timeouts}, draws ${draws}, unfinished ${stuck}, player 1 wins ${pct(p1wins, decided)}, ${((performance.now() - t0) / ticks).toFixed(3)} ms per tick`);
console.log('\nKO percents (percent when lost a stock to the opponent) and self-destructs:');
row(['', 'avg', 'median', 'stocks lost', 'self-KO', 'left/right', 'top', 'bottom']);
for (const c of FIGHTER_IDS) {
  const t = T[c], s = [...t.koPct].sort((a, b) => a - b);
  row([c, avg(s).toFixed(0), (s[s.length >> 1] ?? 0).toFixed(0), t.falls, pct(t.selfKo, t.falls), pct((t.kos.left ?? 0) + (t.kos.right ?? 0), t.falls), pct(t.kos.top ?? 0, t.falls), pct(t.kos.bottom ?? 0, t.falls)]);
}
const total = FIGHTER_IDS.reduce((s, c) => s + T[c].falls, 0);
console.log(`Self-destructs overall: ${((100 * FIGHTER_IDS.reduce((s, c) => s + T[c].selfKo, 0)) / total).toFixed(1)}% of ${total} stocks`);
for (const [title, key] of [['Damage share by move', 'dmg'], ['Last hit before a KO', 'koMove']] as const) {
  console.log(`\n${title}:`);
  for (const c of FIGHTER_IDS) {
    const d = Object.entries(T[c][key]).sort((a, b) => b[1] - a[1]), sum = d.reduce((s, e) => s + e[1], 0);
    console.log(`  ${c.padEnd(11)} ${d.map(([k, v]) => `${k} ${((100 * v) / sum).toFixed(0)}`).join(', ')}`);
  }
}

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
    const press = (t: number): InputFrame => {
      if (behind) {
        if (t < 2) return { ...NO_INPUT, buttons: Btn.JUMP };
        return t >= late && t < late + 3 ? { ...NO_INPUT, x: 1, buttons: Btn.ATTACK } : NO_INPUT;
      }
      if (t > 2) return NO_INPUT;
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
console.log('\nKO table: lowest percent that kills a weight-100 dummy, uncharged, no DI (centre / right ledge):');
row(['', 'fheavy', 'uheavy', 'bair', 'sspecial', 'focused beam'], 15);
for (const c of FIGHTER_IDS) {
  row([c, ...['fheavy', 'uheavy', 'bair', 'sspecial', ...(c === 'fresnel' ? ['focus'] : [])].map((s) => `${lowest(c, s, 0)} / ${lowest(c, s, 560)}`)], 15);
}
