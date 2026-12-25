/** Words that belong to the menus and not to the fighter data. */
import type { Fighter, FighterId, MoveSlot } from '../sim/types';

export const CPU_LEVELS = [
  { v: 1, t: '1', d: 'Your first fight. Slow, and leaves you room.' },
  { v: 2, t: '2', d: 'Still learning, like you.' },
  { v: 3, t: '3', d: 'You know the buttons. So does it.' },
  { v: 4, t: '4', d: 'You need to shield and get back to the roof.' },
  { v: 5, t: '5', d: 'Punishes big mistakes.' },
  { v: 6, t: '6', d: 'Punishes most mistakes.' },
  { v: 7, t: '7', d: 'Shields, edge-guards and follows up.' },
  { v: 8, t: '8', d: 'All of that, and faster.' },
  { v: 9, t: '9', d: 'Gives nothing away.' },
];
/** Cool to hot, level 1 to 9. */
export const HEAT = ['#4f9dff', '#2fb6dc', '#2fc0a0', '#5cc45a', '#b4cc3c', '#ffc233', '#ff9a35', '#ff6a3d', '#e02a4c'];

/** WIN[winner][loser]: what the winner says. */
export const WIN: Record<FighterId, Record<FighterId, string>> = {
  fresnel: {
    fresnel: 'One lamp, one keeper. I shall note in the log that the other one was brighter for a while.',
    ballast: 'You can hold your breath for six minutes, Mr Okonjo. I have held a lamp for forty years.',
    tourbillon: 'You went back three times. The wall was there all three times.',
    gavel: 'Skerry Nine was never yours to sell. Kindly take the sign down on your way out.',
  },
  ballast: {
    fresnel: 'Lovely glass, that. I will help you sweep it up.',
    ballast: 'Two divers, one ladder. Somebody was always going back down.',
    tourbillon: 'Take it back as often as you like. It weighs the same every time.',
    gavel: 'You bought my best swing and never asked what it weighed.',
  },
  tourbillon: {
    fresnel: 'Your lamp goes round once every nine seconds. I only needed four.',
    ballast: 'You were slow. I checked twice.',
    tourbillon: 'One of us was the rehearsal.',
    gavel: 'You bid on a minute I had already spent.',
  },
  gavel: {
    fresnel: 'Lot nine! One lighthouse, sea views, keeper recently vacated. Who will start me off?',
    ballast: 'Sold by the ton! Collection is, I regret, the buyer\'s own affair.',
    tourbillon: 'They say time is money, madam. I am simply the first to charge commission.',
    gavel: 'A forgery! Quite a good one. I would have paid full price.',
  },
};

export const DRAW_LINE = 'Nobody met the reserve. The skyline stays on the books until somebody does.';

export const SPECIAL_SLOTS: MoveSlot[] = ['nspecial', 'sspecial', 'uspecial', 'dspecial', 'ultimate'];
export const ATTACK_GROUPS: { t: string; slots: MoveSlot[] }[] = [
  { t: 'Standing', slots: ['jab', 'ftilt', 'utilt', 'dtilt', 'dash'] },
  { t: 'Heavy, hold to charge', slots: ['fheavy', 'uheavy', 'dheavy'] },
  { t: 'In the air', slots: ['nair', 'fair', 'bair', 'uair', 'dair'] },
  { t: 'Grab, then throw. Down starts combos', slots: ['grab', 'pummel', 'fthrow', 'bthrow', 'uthrow', 'dthrow'] },
  { t: 'Getting up', slots: ['ledgeattack', 'getupattack'] },
];

/** How to play: one line on what a fighter does, one on how to beat them. Each is shown under a clip of exactly that (clips.ts). */
export const GIMMICK: Record<FighterId, { head: string; does: string; beat: string }> = {
  fresnel: { head: 'She builds walls out of light', does: 'Her beam is weak, until it goes through her wall. Three shots use the wall up.', beat: 'Break the wall, or jump over it.' },
  ballast: { head: 'He swings an anchor on a chain', does: 'Whirls the anchor, then throws it across the roof.', beat: 'He is slow. Let him swing, then step in.' },
  tourbillon: { head: 'She rewinds to where she was', does: 'Hits, then snaps back out of reach.', beat: 'Her ghost shows where she will land. Wait one step away, then swing.' },
  gavel: { head: 'He buys your moves', does: 'Buys your last special and hits harder with it. You get paid in meter.', beat: 'His raised paddle stops hits, not grabs.' },
};

/**
 * One line for somebody who lost to a CPU: the first thing that really went wrong, else how to beat that fighter.
 * {home}, {SHIELD} and {HEAVY} become the buttons of whoever reads it.
 */
export function whyLost(s: Fighter['stats'], winner: FighterId): string {
  if (s.slips >= 2 || (s.slips && s.slips === s.falls)) return `You fell ${s.slips === 1 ? 'once' : s.slips === 2 ? 'twice' : s.slips + ' times'} with nobody pushing. {home} brings you home.`;
  if (!s.shields && s.taken > 150) return 'You never blocked. Hold {SHIELD} when they swing.';
  if (s.dealt >= 200 && !s.kos) return `You did ${Math.round(s.dealt)}% but no KO. Past 100%, finish with a heavy: {HEAVY}.`;
  const tip = GIMMICK[winner].beat;
  return `Next time: ${tip[0].toLowerCase()}${tip.slice(1)}`;
}
