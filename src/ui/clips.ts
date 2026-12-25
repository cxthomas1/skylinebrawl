/** The scripted scenes of How to play. Times are ticks (60 a second). Retiming one? Watch it on the page: it must still do what its caption says. */
import type { FighterId } from '../sim/types';
import type { Clip } from './rink';

const DAY: [string, string] = ['#ffd27f', '#ffab6b'], SEA: [string, string] = ['#8fd8dd', '#5fb3cf'], DUSK: [string, string] = ['#f3a0a0', '#c86a94'], MINT: [string, string] = ['#a9e6c4', '#6cc7b4'], LILAC: [string, string] = ['#c9b6ec', '#9a86cf'];

export const CLIPS = {
  // ── win ──
  rise: { cast: [{ char: 'fresnel', x: -50 }, { char: 'gavel', x: 25, damage: 12 }], tape: [[[30, 34, 'ATTACK'], [42, 46, 'ATTACK'], [54, 58, 'ATTACK'], [100, 110, null, 1], [116, 119, 'ATTACK', 0.5]]], loop: 190, w: 350, h: 400, x: 50, percent: [1], sky: DAY },
  far: { cast: [{ char: 'ballast', x: -330 }, { char: 'fresnel', x: -240, damage: 110 }], tape: [[[24, 30, 'HEAVY', 0.5]]], loop: 130, w: 700, h: 560, x: -70, percent: [1], sky: DUSK, still: 60 },
  out: { cast: [{ char: 'gavel', x: 330 }, { char: 'tourbillon', x: 420, damage: 150 }], tape: [[[24, 30, 'HEAVY', 0.5]]], loop: 110, w: 690, h: 560, x: 590, edge: 840, percent: [1], sky: DUSK, still: 52 },
  // ── move ──
  run: { cast: [{ char: 'tourbillon', x: -230 }], tape: [[[16, 42, null, 1], [62, 88, null, -1]]], loop: 112, w: 620, h: 420, x: -10, still: 34, sky: DAY },
  jump: { cast: [{ char: 'fresnel', x: 0 }], tape: [[[16, 19, 'JUMP'], [78, 108, 'JUMP']]], loop: 164, w: 330, h: 480, floor: 0.88, still: 108, sky: SEA },
  twice: { cast: [{ char: 'fresnel', x: 0 }], tape: [[[16, 40, 'JUMP'], [46, 60, 'JUMP']]], loop: 164, w: 330, h: 860, floor: 0.88, still: 62, sky: DUSK },
  back: { cast: [{ char: 'gavel', x: 790, y: 560, facing: -1 }], tape: [[[0, 40, null, -0.1], [8, 14, 'JUMP'], [40, 46, 'SPECIAL', -0.2, -1], [60, 110, null, -0.6], [140, 144, null, 0, -1]]], loop: 190, w: 620, h: 820, x: 690, floor: 0.36, still: 60, sky: SEA },
  /** The mistake that costs most first stocks: a dodge aimed at the roof leaves her helpless. */
  dodgeOff: { cast: [{ char: 'fresnel', x: 760, y: 130, facing: -1 }], tape: [[[20, 30, 'SHIELD', -0.7, -0.7]]], loop: 112, w: 620, h: 820, x: 690, floor: 0.36, still: 60, sky: DUSK },
  // ── attack ──
  tap: { cast: [{ char: 'fresnel', x: -50 }, { char: 'ballast', x: 22 }], tape: [[[20, 24, 'ATTACK'], [32, 36, 'ATTACK'], [44, 48, 'ATTACK']]], loop: 120, w: 290, h: 360, x: -10, sky: DAY },
  tilt: { cast: [{ char: 'fresnel', x: -70 }, { char: 'ballast', x: 40, damage: 30 }], tape: [[[26, 32, 'ATTACK', 0.5]]], loop: 110, w: 310, h: 360, x: 25, sky: DAY },
  heavy: { cast: [{ char: 'fresnel', x: -90 }, { char: 'ballast', x: 20, damage: 90 }], tape: [[[20, 66, 'HEAVY', 0.5]]], loop: 140, w: 320, h: 360, x: -35, still: 60, sky: DUSK },
  // ── defend ──
  shield: { cast: [{ char: 'ballast', x: 40, facing: -1 }, { char: 'tourbillon', x: -45 }], tape: [[[14, 100, 'SHIELD']], [[30, 34, 'ATTACK'], [40, 44, 'ATTACK'], [50, 54, 'ATTACK'], [76, 80, 'ATTACK', 0.5]]], loop: 126, w: 280, h: 360, x: 0, still: 44, sky: MINT },
  dodge: { cast: [{ char: 'tourbillon', x: 60, facing: -1 }, { char: 'gavel', x: -50 }], tape: [[[30, 50, 'SHIELD'], [33, 38, null, -1], [82, 86, 'ATTACK', 0.5]], [[18, 40, 'HEAVY', 0.5]]], loop: 126, w: 340, h: 360, x: -40, still: 40, sky: MINT },
  grab: { cast: [{ char: 'tourbillon', x: -40 }, { char: 'gavel', x: 40 }], tape: [[[34, 38, 'GRAB'], [62, 68, null, 0, 1], [98, 102, 'ATTACK', 0, -1]], [[8, 40, 'SHIELD']]], loop: 150, w: 330, h: 380, x: 20, still: 56, sky: MINT },
  // ── specials ──
  special: { cast: [{ char: 'fresnel', x: -190, facing: 1 }, { char: 'ballast', x: 150, damage: 20 }], tape: [[[30, 34, 'SPECIAL'], [100, 104, 'SPECIAL', 1], [214, 218, 'SPECIAL', 0, -1], [226, 250, null, 0.5], [330, 334, 'SPECIAL', 0, 1]], [[262, 300, null, -1]]], loop: 420, w: 540, h: 460, x: -10, still: 124, sky: LILAC },
  taunt: { cast: [{ char: 'gavel', x: 0 }], tape: [[[20, 24, 'TAUNT']]], loop: 120, w: 260, h: 300, still: 50, sky: LILAC },
  ultimate: { cast: [{ char: 'fresnel', x: -300, meter: 100 }, { char: 'gavel', x: 150, damage: 60 }], tape: [[[80, 84, 'ULT']]], loop: 370, w: 1300, h: 900, floor: 0.86, still: 190, sky: LILAC },
  // ── the four ──
  fresnelDoes: { cast: [{ char: 'fresnel', x: -210 }, { char: 'ballast', x: 210, damage: 10 }], tape: [[[24, 28, 'SPECIAL'], [82, 86, 'SPECIAL', 1], [152, 156, 'SPECIAL', 1], [222, 226, 'SPECIAL', 1]], [[136, 152, null, -1], [204, 220, null, -1]]], loop: 290, w: 640, h: 270, floor: 0.82, x: 20, still: 104, sky: ['#8fb4f0', '#5f83d0'] },
  fresnelBeat: { cast: [{ char: 'ballast', x: 70, facing: -1 }, { char: 'fresnel', x: -160 }], tape: [[[44, 48, 'HEAVY', -0.5], [102, 106, 'HEAVY', -0.5]], [[14, 18, 'SPECIAL']]], loop: 180, w: 480, h: 270, floor: 0.82, x: -40, still: 72, sky: DAY },
  ballastDoes: { cast: [{ char: 'ballast', x: -110 }, { char: 'fresnel', x: 180, damage: 30 }], tape: [[[24, 62, 'SPECIAL']]], loop: 160, w: 640, h: 270, floor: 0.82, x: 60, still: 50, sky: ['#ffb27a', '#ee7f4d'] },
  ballastBeat: { cast: [{ char: 'tourbillon', x: 150, facing: -1 }, { char: 'ballast', x: -70 }], tape: [[[44, 50, null, -1], [55, 59, 'ATTACK'], [63, 67, 'ATTACK'], [71, 75, 'ATTACK']], [[20, 24, 'HEAVY', 0.5]]], loop: 140, w: 480, h: 270, floor: 0.82, x: -30, still: 58, sky: DAY },
  tourbillonDoes: { cast: [{ char: 'tourbillon', x: -230 }, { char: 'ballast', x: 200 }], tape: [[[74, 92, null, 1], [100, 104, 'ATTACK'], [109, 113, 'ATTACK'], [134, 138, 'SPECIAL', 0, 1]]], loop: 205, w: 620, h: 270, floor: 0.82, x: 0, still: 118, sky: ['#d3a5dc', '#9a62b5'] },
  tourbillonBeat: { cast: [{ char: 'gavel', x: -150 }, { char: 'tourbillon', x: -30, facing: 1, damage: 90 }], tape: [[[62, 100, 'HEAVY', 0.5]], [[60, 76, null, 1], [96, 100, 'SPECIAL', 0, 1]]], loop: 170, w: 600, h: 270, floor: 0.82, x: 80, still: 90, sky: DAY },
  gavelDoes: { cast: [{ char: 'gavel', x: -10, facing: -1 }, { char: 'fresnel', x: -330 }], tape: [[[70, 88, null, -1], [96, 100, 'SPECIAL'], [170, 174, 'SPECIAL']], [[20, 24, 'SPECIAL', 1]]], loop: 250, w: 560, h: 270, floor: 0.82, x: -190, still: 108, sky: ['#93d6a8', '#58a884'] },
  gavelBeat: { cast: [{ char: 'ballast', x: 45, facing: -1 }, { char: 'gavel', x: -45 }], tape: [[[24, 28, 'GRAB', -0.5], [56, 60, null, -1]], [[20, 24, 'SPECIAL', 0, 1]]], loop: 150, w: 480, h: 270, floor: 0.82, x: -20, still: 44, sky: DAY },
  // ── options ──
  /** Shows ink, shake and flash: a light trade, then a hit that would take the stock. */
  spar: { cast: [{ char: 'ballast', x: -80 }, { char: 'tourbillon', x: 20, damage: 118 }], tape: [[[56, 60, 'ATTACK'], [66, 70, 'ATTACK'], [118, 128, 'HEAVY', 0.5]]], loop: 220, w: 330, h: 330, x: -20, floor: 0.8, still: 20, sky: DUSK },
} satisfies Record<string, Clip>;

export const DOES: Record<FighterId, Clip> = { fresnel: CLIPS.fresnelDoes, ballast: CLIPS.ballastDoes, tourbillon: CLIPS.tourbillonDoes, gavel: CLIPS.gavelDoes };
export const BEAT: Record<FighterId, Clip> = { fresnel: CLIPS.fresnelBeat, ballast: CLIPS.ballastBeat, tourbillon: CLIPS.tourbillonBeat, gavel: CLIPS.gavelBeat };
