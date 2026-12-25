import { createCpu, type Level } from '../src/ai/cpu';
import { bout, type createLearner } from '../src/ai/sparring';
import { FIGHTER_IDS, type FighterId } from '../src/sim/types';

/** Share of matches a scripted player wins against CPUs of this level, every fighter meeting every other. */
export function scriptWins(level: Level, n: number, make: (seed: number) => ReturnType<typeof createLearner>, only?: FighterId, stage?: string): number {
  let won = 0;
  for (let i = 0; i < n; i++) {
    const a = only ?? FIGHTER_IDS[i % 4], b = FIGHTER_IDS[(only ? i : i >> 2) % 4], seat = (i >> 2) % 2, s = i + 1, bot = make(s), cpu = createCpu(level, s + 500, b);
    if (bout(seat ? [b, a] : [a, b], seat ? [cpu, bot] : [bot, cpu], s, stage).winner === seat) won++;
  }
  return won / n;
}
