/** Turning menu choices into a match: who sits where, by which rules. */
import type { DeviceId, MatchConfig, PlayerConfig, Settings } from '../app-types';
import { FIGHTER_IDS, type FighterId, type World } from '../sim/types';
import type { Ctx } from './ctx';

/** One of the four seats on the select screen, remembered between visits. Devices are not remembered: they come and go. */
export interface Seat { kind: 'human' | 'cpu' | 'off'; char: FighterId | 'random'; palette: number; /** 1 to 9 */ cpu: number }

export const DEFAULT_LINEUP: Seat[] = [
  { kind: 'human', char: 'fresnel', palette: 0, cpu: 1 }, { kind: 'cpu', char: 'ballast', palette: 0, cpu: 1 },
  { kind: 'off', char: 'tourbillon', palette: 0, cpu: 1 }, { kind: 'off', char: 'gavel', palette: 0, cpu: 1 },
];

/** Nobody has chosen a fighter or a seat yet. The level does not count: the results screen can change it. */
export const untouched = (l: Seat[]) => l.every((s, i) => { const d = DEFAULT_LINEUP[i]; return s.kind === d.kind && s.char === d.char && s.palette === d.palette; });

/** Whatever was stored, always four usable seats. */
export function readLineup(raw: unknown): Seat[] {
  const list = Array.isArray(raw) ? (raw as Partial<Seat>[]) : [];
  return DEFAULT_LINEUP.map((d, i) => {
    const s = list[i] ?? {};
    return {
      kind: s.kind === 'human' || s.kind === 'cpu' || s.kind === 'off' ? s.kind : d.kind,
      char: s.char === 'random' || FIGHTER_IDS.includes(s.char as FighterId) ? s.char! : d.char,
      palette: Number.isInteger(s.palette) ? Math.min(3, Math.max(0, s.palette!)) : d.palette,
      cpu: Number.isInteger(s.cpu) ? Math.min(9, Math.max(1, s.cpu!)) : d.cpu,
    };
  });
}

/** The rules the player chose last, ready to spread into a MatchConfig. */
export function matchRules(s: Settings): Pick<MatchConfig, 'stocks' | 'time' | 'timed' | 'stage'> {
  return { stocks: s.stocks, time: s.timed ? s.timedLength : s.time, timed: s.timed, stage: s.stage };
}

export function randomFighter(avoid: FighterId[] = []): FighterId {
  const pool = FIGHTER_IDS.filter((c) => !avoid.includes(c)), from = pool.length ? pool : FIGHTER_IDS;
  return from[Math.floor(Math.random() * from.length)];
}

/** Moves later players along until nobody shares both fighter and colours. */
export function spreadPalettes(players: PlayerConfig[]): PlayerConfig[] {
  players.forEach((p, i) => { while (players.slice(0, i).some((q) => q.char === p.char && q.palette === p.palette)) p.palette = (p.palette + 1) % 4; });
  return players;
}

/** Which physical device a single player gets when the last input was a mouse. */
export function soloDevice(ctx: Ctx): DeviceId {
  const list = ctx.offered();
  return list.includes(ctx.device) ? ctx.device : list[0] ?? 'kb1';
}

/** One press: this device, last fighter, a random CPU at the last level, the last rules. */
export function quickFight(ctx: Ctx): void {
  const me = ctx.prefs.lineup[0], char = me.char === 'random' ? randomFighter() : me.char, { settings } = ctx.deps;
  ctx.startMatch({
    mode: 'brawl', ...matchRules(settings),
    players: [{ char, palette: me.char === 'random' ? 0 : me.palette, device: soloDevice(ctx), cpu: 0 }, { char: randomFighter([char]), palette: 0, device: 'cpu', cpu: settings.cpu }],
  });
}

/** The CPU level to offer after one person fought one CPU: one down after a loss, one up after a win, two after a win without a fall. */
export function nextLevel(cfg: MatchConfig, w: World): number | null {
  if (cfg.mode !== 'brawl' || cfg.players.length !== 2 || w.winner < 0) return null;
  const c = cfg.players.findIndex((p) => p.device === 'cpu'), me = 1 - c;
  if (c < 0 || cfg.players[me].device === 'cpu') return null;
  const lv = cfg.players[c].cpu, n = Math.min(9, Math.max(1, lv + (w.winner === c ? -1 : w.fighters[me].stats.falls ? 1 : 2)));
  return n === lv ? null : n;
}
/** Nobody at the controls won: the results screen plays the other song. */
export const outbid = (cfg: MatchConfig, winner: number): boolean => winner < 0 || (cfg.players[winner].device === 'cpu' && cfg.players.some((p) => p.device !== 'cpu'));
/** The same match at another level, remembered for Quick Fight and fighter select. */
export function rematchAt(ctx: Ctx, cfg: MatchConfig, level: number): void {
  const i = cfg.players.findIndex((p) => p.device === 'cpu');
  ctx.deps.settings.cpu = ctx.prefs.lineup[i].cpu = level;
  ctx.deps.saveSettings(); ctx.savePrefs();
  ctx.startMatch({ ...cfg, players: cfg.players.map((p, k) => (k === i ? { ...p, cpu: level } : p)) });
}
