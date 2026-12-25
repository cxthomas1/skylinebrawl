/**
 * The pieces of Skyline Brawl, as data. All original.
 *
 * They share one idea, the "skyline motif": 1 - 5 - 4 - b7, a zig-zag of rooftops in a 3+3+2 rhythm.
 *   battle   C minor, 156 bpm: the motif as a brass-rock hook.
 *   sudden   the battle track with the tune taken away: bass, drums, a clock, and the motif on one bell. 174 bpm.
 *   menu     C minor, 104 bpm, swung: the same notes stretched out for a muted horn at 2 a.m.
 *   results  Eb major (the relative major): the motif as a fanfare, then a lazy victory lap.
 *   outbid   C minor, 98 bpm: the motif falling instead of rising, one knock, then a walk home. For whoever lost to a CPU.
 *
 * Notation: see score.ts. Voicings are written so that each chord moves to the next by step, and comping parts drop a
 * voice when it would sit a semitone (or minor ninth) from a held melody note: see `makeRoom` in score.ts.
 */
import type { MusicId } from '../app-types';
import type { Song } from './score';

// ───────────────────────────── shared harmony ─────────────────────────────

const CHORDS: Song['chords'] = {
  'Cm9':     { root: 'c',  v: 'eb3 g3 bb3 d4',  scale: 'c d eb f gb g a bb' },
  'Cm9^':    { root: 'c',  v: 'eb3 bb3 d4 g4',  scale: 'c d eb f g a bb' },
  'Cm69':    { root: 'c',  v: 'eb3 a3 d4 g4',   scale: 'c d eb f g a bb' },
  'F13':     { root: 'f',  v: 'eb3 g3 a3 d4',   scale: 'f g a bb c d eb' },
  'Fm9':     { root: 'f',  v: 'eb3 g3 ab3 c4',  scale: 'f g ab bb c d eb' },
  'Fm9^':    { root: 'f',  v: 'ab3 c4 eb4 g4',  scale: 'f g ab bb c d eb' },
  'Ab13#11': { root: 'ab', v: 'eb3 gb3 c4 d4',  scale: 'ab bb c d eb f gb' },
  'Abmaj9':  { root: 'ab', v: 'g3 bb3 c4 eb4',  scale: 'ab bb c d eb f g' },
  'Abmaj9v': { root: 'ab', v: 'c3 g3 bb3 eb4',  scale: 'ab bb c d eb f g' },
  'Ab/G':    { root: 'g',  v: 'g3 bb3 c4 eb4',  scale: 'ab bb c d eb f g' },
  'Bb13':    { root: 'bb', v: 'ab3 c4 d4 g4',   scale: 'bb c d eb f g ab' },
  'Bb9sus':  { root: 'bb', v: 'ab3 c4 eb4 f4',  scale: 'bb c d eb f g ab' },
  'Bbm9':    { root: 'bb', v: 'db3 ab3 c4 f4',  scale: 'bb c db eb f g ab' },
  'Eb13':    { root: 'eb', v: 'db3 g3 c4 f4',   scale: 'eb f g ab bb c db' },
  'Ebmaj9':  { root: 'eb', v: 'g3 bb3 d4 f4',   scale: 'eb f g ab bb c d' },
  'Eb':      { root: 'eb', v: 'g3 bb3 eb4 g4',  scale: 'eb f g ab bb c d' },
  'Ab':      { root: 'ab', v: 'ab3 c4 eb4 ab4', scale: 'ab bb c d eb f g' },
  'Bb':      { root: 'bb', v: 'bb3 d4 f4 bb4',  scale: 'bb c d eb f g ab' },
  'Cb':      { root: 'b',  v: 'gb3 b3 eb4 gb4', scale: 'b db eb f gb ab bb' },
  'Dbadd9':  { root: 'db', v: 'ab3 db4 eb4 f4', scale: 'db eb f g ab bb c' },
  'Db9#11':  { root: 'db', v: 'f3 g3 b3 eb4',   scale: 'db eb f g ab bb b' },
  'Db9#11^': { root: 'db', v: 'g3 b3 eb4 f4',   scale: 'db eb f g ab bb b' },
  'Dm7b5':   { root: 'd',  v: 'f3 ab3 c4 d4',   scale: 'd eb f g ab bb c' },
  'Gm7':     { root: 'g',  v: 'g3 bb3 d4 f4',   scale: 'g a bb c d eb f' },
  'C7b9':    { root: 'c',  v: 'g3 bb3 db4 e4',  scale: 'c db e f g ab bb' },
  'G7sus':   { root: 'g',  v: 'f3 g3 c4 d4',    scale: 'g a bb c d eb f' },
  'G7b9':    { root: 'g',  v: 'f3 ab3 b3 d4',   scale: 'g ab b c d eb f' },
  'G7alt':   { root: 'g',  v: 'f3 ab3 b3 eb4',  scale: 'g ab bb b db eb f d' },
};

/** n copies of a bar. */
const rep = (n: number, bar: string): string => Array(n).fill(bar).join(' | ');
const REST = 'r/16';

// ───────────────────────────── battle ─────────────────────────────

const HOOK = `
  c5!/3 g5/3 f5/2 bb5!/6 g5/2 | a5!/3 g5/3 eb5/2 d5/6 r/2 |
  eb5!/3 bb5/3 ab5/2 d6!/6 bb5/2 | b5!/3 ab5/3 f5/2 g5/6 r/2 |
  c6!^/3 g5/3 bb5/2 r/2 bb5/2 c6/2 d6/2 | eb6!/3 c6/3 ab5/2 g5/4 ab5/2 bb5/2 |`;

const HOOK_BASS = `
  c2!/2 r/1 c2'/1 c3!/2 bb2/2 g2/2 eb2/2 d2/2 e2/2 | f2!/2 r/1 f2'/1 f3!/2 eb3/2 c3/2 a2/2 c3/2 bb2/2 |
  ab2!/2 r/1 ab1'/1 ab2!/2 gb2/2 eb2/2 c2/2 bb1/2 ab1/2 | g1!/2 r/1 g1'/1 g2!/2 f2/2 eb2/2 b1/2 g1/2 b1/2 |
  c2!/2 r/1 c2'/1 c3!/2 d3/2 eb3/2 d3/2 c3/2 g2/2 | f2!/2 r/1 f2'/1 f3!/2 eb3/2 c3/2 ab2/2 g2/2 eb2/2 |`;

// Chopped sixteenths on the voicing: `CLAV_A` under the hook, `CLAV_B` in the B section, `CLAV_C` for the build.
const CLAV_A = '1/1 r/1 3/1 4/1 r/1 2/1 3/1 r/1 4/1 r/1 3/1 2/1 r/1 3/1 4/1 r/1';
const CLAV_B = '4/1 r/1 3/1 r/1 4/1 r/1 3/1 2/1 4/1 r/1 3/1 r/1 4/1 r/1 3/1 2/1';
const CLAV_C = '1/1 1/1 3/1 1/1 4/1 1/1 3/1 1/1 1/1 1/1 3/1 1/1 4/1 1/1 3/1 1/1';

const HOOK_CHORDS = 'Cm9/16 F13/16 Ab13#11/16 G7alt/16 Cm9/16 Fm9/16';

const battle: Song = {
  id: 'battle',
  bpm: 156,
  swing: { unit: 1, ratio: 0.56 },
  chords: CHORDS,
  tracks: {
    kit:    { inst: 'drums', gain: 1.0,  verb: 0.05 },
    perc:   { inst: 'drums', gain: 1.15, verb: 0.08, layer: [0.15, 0.4] },
    perc2:  { inst: 'drums', gain: 1.4, verb: 0.05, layer: [0.6, 0.85] },
    bass:   { inst: 'bass',  gain: 0.27, gate: 0.86 },
    stabs:  { inst: 'brass', gain: 0.70, pan: -0.12, verb: 0.2 },
    swell:  { inst: 'swell', gain: 0.46, pan: -0.1, verb: 0.3 },
    organ:  { inst: 'organ', gain: 0.24, pan: 0.45, verb: 0.15 },
    lead:   { inst: 'lead',  gain: 0.62, pan: 0.04, verb: 0.16, echo: 0.16, gate: 0.96 },
    horn:   { inst: 'horn',  gain: 0.36, pan: 0.5, verb: 0.24, layer: [0.4, 0.65] },
    clav:   { inst: 'clav',  gain: 0.95, pan: -0.65, verb: 0.05, layer: [0.2, 0.5] },
    hilead: { inst: 'hilead', gain: 0.21, pan: -0.35, verb: 0.26, echo: 0.2, layer: [0.7, 0.95] },
    bell:   { inst: 'bell',  gain: 0.34, pan: 0.2, verb: 0.45, echo: 0.35 },
  },
  patterns: {
    //        1...2...3...4...
    main1: { kick: 'X.....x...X..x..', snare: '....X..g.g..X..g', hat: 'X.x.X.x.X.x.X.x.' },
    main2: { kick: 'X..x..x...X.....', snare: '....X..g.g..X.g.', hat: 'X.x.X.x.X.x.X...', open: '..............x.' },
    crash1: { crash: 'X...............', kick: 'X.....x...X..x..', snare: '....X..g.g..X..g', hat: '..x.X.x.X.x.X.x.' },
    ride1: { kick: 'X..x....X.x.....', snare: '....X..g....X..g', ride: 'X.x.X.x.X.x.X.x.' },
    ride2: { kick: 'X..x....X.x...x.', snare: '....X..g.g..X...', ride: 'X.x.X.x.X.x.X.x.', open: '..............o.' },
    ridec: { crash: 'X...............', kick: 'X..x....X.x.....', snare: '....X..g....X..g', ride: '..x.X.x.X.x.X.x.' },
    // Hits the 3+3+2 of the hook.
    punch: { kick: 'X..X..X...X..x..', snare: '....X...g...X.xx', hat: 'X.x.X.x.X.x.X...' },
    fillA: { kick: 'X.....x...x.....', snare: '....X..gX.xxX...', tomH: '.............x..', tomM: '..............x.', tomL: '...............X', hat: 'X.x.X.x.........' },
    fillB: { kick: 'X..x..x.........', snare: '....X...xxX.....', tomH: '...........Xx...', tomM: '.............xX.', tomL: '...............X' },
    fillC: { kick: 'X...x...x...x...', snare: 'X..X..X.x.xxXxXX', crash: '................' },
    open1: { kick: 'X.....x...x.....', hat: 'x.o.x.o.x.o.x.o.', rim: '....x.......x...' },
    open2: { kick: 'X.....x...x..x..', hat: 'x.o.x.o.x.o.x.o.', rim: '....x..o....x...', tomL: '..........o..o..' },
    open3: { kick: 'X.....x...x.....', snare: '....x...........', tomL: '........x..x..x.', tomM: '..........x..x..', hat: 'x.o.x.o.........' },
    stop1: { crash: 'X...............', kick: 'X..X..X.........', snare: 'X..X..X.....g.g.', hat: '........x.x.x.x.' },
    stop2: { kick: 'X..X..X.....x...', snare: 'X..X..X...g.X...', hat: '........x.x.x...', open: '..............x.' },
    half1: { kick: 'X.........o.....', rim: '........x.......', ride: 'x...o.x.x...o.x.', pedal: '....x.......x...' },
    half2: { kick: 'X.........o..o..', rim: '........x....o..', ride: 'x...o.x.x...o.x.', pedal: '....x.......x...' },
    build1: { kick: 'X...x...x...x...', snare: 'g.g.g.g.g.g.g.g.', shaker: 'x.o.x.o.x.o.x.o.' },
    build2: { kick: 'X...x...x...x...', snare: 'o.g.o.g.o.g.o.g.', shaker: 'x.o.x.o.x.o.x.o.' },
    build3: { kick: 'X...X...X...X...', snare: 'x.o.x.o.x.oox.oo', shaker: 'xoxoxoxoxoxoxoxo' },
    build4: { kick: 'X...X...X.X.X...', snare: 'xoxoxoxoxxxxXXXX', tomL: '............X.X.' },
    conga1: { congaH: '..x...x...x..xx.', congaL: 'x..x....x..x....', shaker: 'x.o.x.o.x.o.x.o.' },
    conga2: { congaH: '..x..xx...x.x.x.', congaL: 'x..x....x..x...x', shaker: 'x.o.x.o.x.o.x.o.' },
    tamb1: { tamb: '..x...x...x...x.', clap: '....x.......x...' },
    tamb2: { tamb: 'o.xoo.xoo.xoo.xo', clap: '....x.......x...' },
    none: {},
  },
  sections: {
    // The countdown plays over this: a bar of riff, FIGHT! on the crash in bar two, then two bars of warning brass.
    intro: {
      bars: 4,
      chords: 'Cm9/16 Cm9/16 Ab13#11/16 G7alt/16',
      lines: {
        bass: `c2!/2 r/1 c2'/1 c3!/2 bb2/2 g2/2 eb2/2 d2/2 b1/2 | c2!/2 r/1 c2'/1 c3!/2 bb2/2 g2/2 bb2/2 g2/2 bb1/2 |
               ab1!/2 r/1 ab1'/1 ab2!/2 gb2/2 eb2/2 c2/2 bb1/2 ab1/2 | g1!/2 r/1 g1'/1 g2!/2 f2/2 g1!/2 g1/2 b1/2 g1/2`,
        stabs: `r/16 | x!/4 r/10 n!/2 | -/3 r/11 n!/2 | -/3 x/3 x!/2 r/8`,
        organ: `x'/16 | x'/16 | x/16 | x/16`,
        lead: `r/16 | r/16 | r/8 eb5'/2 f5'/2 ab5/2 bb5/2 | b5!^/6 r/2 g4/2 b4/2 d5/2 f5/2`,
        clav: `${rep(3, CLAV_A)} | r/16`,
      },
      drums: { kit: ['open1', 'crash1', 'main2', 'fillC'], perc: ['conga1'], perc2: ['none'] },
    },

    // The hook. Sentence form: idea, idea a third higher over the tritone-ish bVI, climb, cadence.
    A1: {
      bars: 8,
      chords: `${HOOK_CHORDS} Dm7b5/16 G7b9/16`,
      lines: {
        lead: `${HOOK} c6!/3 ab5/3 f5/2 d5/2 f5/2 ab5/2 c6/2 | b5!/6 g5/2 r/8`,
        hilead: `${HOOK} c6!/3 ab5/3 f5/2 d5/2 f5/2 ab5/2 c6/2 | b5!/6 g5/2 r/8`,
        bass: `${HOOK_BASS} d2!/2 r/1 d2'/1 d3!/2 c3/2 ab2/2 f2/2 d2/2 ab1/2 | g1!/2 r/1 g1'/1 g2!/2 f2/2 d2/2 b1/2 g1/2 b1/2`,
        stabs: `x!./3 r/13 | r/10 x!/1 r/1 x/2 r/2 | x!./3 r/13 | r/10 x!/1 r/1 x/2 r/2 |
                x!./3 r/7 x/2 r/4 | r/14 n!/2 | -/3 r/7 x/2 r/2 n!/2 | -/3 x/3 x!/2 r/2 x/1 r/1 x!/2 r/2`,
        organ: rep(8, 'x/16'),
        horn: `g4/8 bb4/8 | a4/8 r/2 g4/2 a4/2 c5/2 | bb4/8 c5/8 | b4/8 r/2 ab4/2 g4/2 f4/2 |
               eb4/6 g4/2 bb4/8 | c5/8 ab4/4 g4/4 | f4/6 ab4/2 c5/8 | b4/8 ab4/4 f4/4`,
        clav: `${rep(7, CLAV_A)} | 1/1 r/1 3/1 4/1 r/1 2/1 3/1 r/1 4/1 r/1 5/1 4/1 r/1 5/1 6/1 r/1`,
      },
      drums: { kit: ['crash1', 'main2', 'main1', 'main2', 'main1', 'main2', 'main1', 'fillA'], perc: ['conga1', 'conga2'], perc2: ['tamb1'] },
    },
    // Second time: busier brass, and the ending slips down by half step to land on the minor six-nine.
    A2: {
      bars: 8,
      chords: `${HOOK_CHORDS} Ab13#11/8 Db9#11/8 Cm69/16`,
      lines: {
        lead: `${HOOK} c6!/3 bb5/3 ab5/2 b5!/3 ab5/3 g5/2 | c6!/6 r/4 bb4/2 c5/2 d5/2`,
        hilead: `${HOOK} c6!/3 bb5/3 ab5/2 b5!/3 ab5/3 g5/2 | c6!/6 r/10`,
        bass: `${HOOK_BASS} ab1!/3 ab2/3 eb2/2 db2!/3 db3/3 b2/2 | c2!/2 r/1 c2'/1 c3!/2 g2/2 a2/2 g2/2 c2/2 bb1/2`,
        stabs: `x!/3 x/3 x!/2 r/8 | r/6 x/2 r/2 x!/1 r/1 x/2 r/2 | x!/3 x/3 x!/2 r/8 | r/6 x/2 r/2 x!/1 r/1 x/2 r/2 |
                x!/3 r/3 x/2 r/2 x/2 r/4 | r/10 x/2 r/4 | x!/3 x/3 x/2 x!/3 x/3 x/2 | x!/4 r/6 x/2 r/4`,
        organ: `x/16 | x/16 | x/16 | x/16 | x/16 | x/16 | x/8 x/8 | x/16`,
        horn: `g4/8 bb4/8 | a4/8 r/2 g4/2 a4/2 c5/2 | bb4/8 c5/8 | b4/8 r/2 ab4/2 g4/2 f4/2 |
               eb4/6 g4/2 bb4/8 | c5/8 ab4/4 g4/4 | gb4/8 f4/8 | eb4/6 g4/2 a4/8`,
        clav: `${rep(6, CLAV_A)} | r/16 | 1/1 r/1 3/1 4/1 r/1 2/1 3/1 r/1 4/1 r/1 3/1 2/1 r/4`,
      },
      drums: { kit: ['crash1', 'main2', 'main1', 'main2', 'main1', 'main2', 'punch', 'fillB'], perc: ['conga1', 'conga2'], perc2: ['tamb1'] },
    },

    // B: up to the relative major. Long notes, ride cymbal, the harbour opens out.
    B1: {
      bars: 8,
      chords: 'Abmaj9/16 Bb13/16 Gm7/16 Cm9^/16 Abmaj9/16 Bb13/16 Ebmaj9/16 G7b9/16',
      lines: {
        lead: `eb5!/6 d5/2 eb5/4 g5/4 | f5!/8 r/2 bb4/2 d5/2 f5/2 | bb5!/6 g5/2 f5/4 d5/4 | eb5/3 d5/3 eb5/2 g5/8 |
               eb5!/6 d5/2 eb5/4 c6/4 | bb5!/8 r/2 f5/2 g5/2 ab5/2 | bb5/3 g5/3 f5/2 d6!/8 | b5!/6 ab5/2 g5/4 f5/4`,
        hilead: `r/16 | r/8 d5/2 f5/2 g5/2 bb5/2 | r/16 | r/8 g5/2 bb5/2 d6/2 eb6/2 | r/16 | r/8 d5/2 f5/2 ab5/2 c6/2 | r/16 | r/16`,
        bass: `ab1!/3 ab1/3 ab2/2 g2/2 eb2/2 c2/2 ab1/2 | bb1!/3 bb1/3 bb2/2 ab2/2 f2/2 d2/2 bb1/2 | g1!/3 g1/3 g2/2 f2/2 d2/2 bb1/2 b1/2 | c2!/3 c2/3 c3/2 bb2/2 g2/2 eb2/2 bb1/2 |
               ab1!/3 ab1/3 ab2/2 g2/2 eb2/2 c2/2 ab1/2 | bb1!/3 bb1/3 bb2/2 ab2/2 f2/2 d2/2 bb1/2 | eb2!/3 eb2/3 eb3/2 d3/2 bb2/2 g2/2 f2/2 | g2!/3 g1/3 g2/2 f2/2 d2/2 b1/2 g1/2`,
        swell: rep(8, 'x/14 r/2'),
        stabs: `r/16 | r/10 x!./2 r/2 x./2 | r/16 | r/10 x!./2 r/2 x./2 | r/16 | r/10 x!./2 r/2 x./2 | r/16 | r/6 x!/2 r/2 x/2 r/2 x!/2`,
        organ: rep(8, 'x/16'),
        horn: `c5/8 bb4/8 | ab4/8 bb4/8 | bb4/8 d5/8 | bb4/8 r/8 | c5/8 g4/4 ab4/4 | d5/8 bb4/8 | g4/8 bb4/8 | d5/8 b4/8`,
        clav: `${rep(8, CLAV_B)}`,
      },
      drums: { kit: ['ridec', 'ride2', 'ride1', 'ride2', 'ride1', 'ride2', 'ride1', 'fillA'], perc: ['conga2', 'conga1'], perc2: ['tamb2'] },
    },
    B2: {
      bars: 8,
      chords: 'Abmaj9/16 Bb13/16 Gm7/16 C7b9/16 Fm9^/16 Db9#11^/16 Dm7b5/16 G7alt/16',
      lines: {
        lead: `eb5!/6 d5/2 eb5/4 g5/4 | f5/3 g5/3 ab5/2 d6!/8 | d6!/6 bb5/2 g5/4 f5/4 | e5/3 g5/3 bb5/2 db6!/8 |
               c6!/6 ab5/2 g5/4 ab5/4 | b5!/6 ab5/2 g5/4 f5/4 | f5/3 ab5/3 c6/2 d6!^/8 | eb6!/3 d6/3 b5/2 g5/2 ab5/2 b5/2 d6/2`,
        hilead: `r/16 | r/16 | r/16 | r/8 e5/2 g5/2 bb5/2 db6/2 | r/16 | r/8 g5/2 ab5/2 b5/2 db6/2 | r/16 | r/16`,
        bass: `ab1!/3 ab1/3 ab2/2 g2/2 eb2/2 c2/2 ab1/2 | bb1!/3 bb1/3 bb2/2 ab2/2 f2/2 d2/2 bb1/2 | g1!/3 g1/3 g2/2 f2/2 d2/2 bb1/2 g1/2 | c2!/3 c2/3 c3/2 bb2/2 g2/2 e2/2 c2/2 |
               f2!/3 f2/3 f3/2 eb3/2 c3/2 ab2/2 f2/2 | db2!/3 db2/3 db3/2 b2/2 ab2/2 f2/2 db2/2 | d2!/3 d2/3 d3/2 c3/2 ab2/2 f2/2 ab1/2 | g1!/2 g1/2 g2/2 g1/2 f2/2 g1/2 b1/2 g1/2`,
        swell: rep(8, 'x/14 r/2'),
        stabs: `r/16 | r/10 x!./2 r/2 x./2 | r/16 | r/10 x!./2 r/2 x./2 | r/16 | r/10 x!./2 r/2 x./2 | r/16 | x!/3 x/3 x!/2 r/2 x./2 r/2 x./2`,
        organ: rep(8, 'x/16'),
        horn: `c5/8 bb4/8 | d5/8 bb4/8 | bb4/8 d5/8 | bb4/8 g4/8 | ab4/8 c5/8 | b4/8 g4/8 | ab4/8 f4/8 | g4/8 b4/8`,
        clav: `${rep(7, CLAV_B)} | r/16`,
      },
      drums: { kit: ['ridec', 'ride2', 'ride1', 'ride2', 'ride1', 'ride2', 'ride1', 'fillC'], perc: ['conga2', 'conga1'], perc2: ['tamb2'] },
    },

    // Call and response: low brass unison in the hook's rhythm, the lead talks back.
    C: {
      bars: 8,
      chords: 'Cm9/16 F13/16 Cm9/16 F13/16 Ab13#11/16 G7alt/16 Cm9/16 G7b9/16',
      lines: {
        horn: `c4+c5!/3 eb4+eb5/3 f4+f5/2 gb4+gb5!/3 f4+f5/3 eb4+eb5/2 | c4+c5!/3 bb3+bb4/3 c4+c5/2 r/8 | r/16 | r/16 |
               c4+c5!/3 eb4+eb5/3 f4+f5/2 gb4+gb5!/3 f4+f5/3 eb4+eb5/2 | b3+b4!/3 eb4+eb5/3 f4+f5/2 ab4+ab5!/8 | r/16 | r/16`,
        stabs: `x!/3 x/3 x/2 x!/3 x/3 x/2 | x!/3 x/3 x!/2 r/8 | r/16 | r/14 x/2 | x!/3 x/3 x/2 x!/3 x/3 x/2 | x!/3 x/3 x/2 x!/6 r/2 | r/6 x!./2 r/8 | x!/3 x/3 x/2 x!/3 x/3 x!/2`,
        lead: `r/16 | r/8 g4/2 bb4/2 c5/2 eb5/2 | g5!^/4 bb5/2 c6/2 d6!/3 c6/1 bb5/2 g5/2 | a5!/3 c6/3 eb6/2 d6/8 |
               r/16 | r/16 | g5!/2 eb5/2 d5/2 g5/2 c6!^/2 bb5/2 g5/2 eb5/2 | d5!/3 f5/3 ab5/2 b5!/3 ab5/3 g5/2`,
        hilead: `r/16 | r/16 | r/16 | r/8 d6/2 c6/2 a5/2 f5/2 | r/16 | r/16 | r/16 | r/16`,
        bass: `c2!/3 eb2/3 f2/2 gb2!/3 f2/3 eb2/2 | c2!/3 bb1/3 c2/2 r/2 f2/2 a2/2 bb2/2 | c3!/2 r/1 c2'/1 c3!/2 bb2/2 g2/2 eb2/2 d2/2 e2/2 | f2!/2 r/1 f2'/1 f3!/2 eb3/2 c3/2 a2/2 bb2/2 a2/2 |
               ab2!/3 eb2/3 f2/2 gb2!/3 f2/3 eb2/2 | g2!/3 eb2/3 f2/2 g1!/8 | c2!/2 r/1 c2'/1 c3!/2 bb2/2 g2/2 eb2/2 c2/2 ab1/2 | g1!/3 b1/3 d2/2 f2!/3 d2/3 b1/2`,
        organ: `r/16 | r/16 | x/16 | x/16 | r/16 | r/16 | x/16 | x/16`,
        clav: `${rep(2, REST)} | ${rep(2, CLAV_A)} | ${rep(2, REST)} | ${CLAV_A} | r/16`,
      },
      drums: { kit: ['stop1', 'stop2', 'main1', 'main2', 'stop1', 'stop2', 'main1', 'fillB'], perc: ['none', 'none', 'conga1', 'conga2', 'none', 'none', 'conga1', 'conga2'], perc2: ['tamb1'] },
    },

    // Breakdown: walking bass, rim clicks, the motif on a harbour bell at half speed.
    D: {
      bars: 8,
      chords: 'Cm9/32 Fm9/32 Abmaj9/16 Dm7b5/16 G7sus/16 G7alt/16',
      lines: {
        bell: `c5!/6 g5/6 f5/4 | bb5!/16 | c5!/6 ab5/6 g5/4 | c6!/16 | eb5!/6 bb5/6 ab5/4 | d6!/8 c6/8 | c6!/8 d6/8 | b5!/8 ab5/4 g5/4`,
        bass: `c2/4 eb2/4 g2/4 bb2/4 | c3/4 bb2/4 g2/4 e2/4 | f2/4 ab2/4 c3/4 eb3/4 | f3/4 eb3/4 c3/4 a2/4 |
               ab2/4 g2/4 eb2/4 c2/4 | d2/4 f2/4 ab2/4 ab1/4 | g1/4 g2/4 f2/4 d2/4 | g1/4 b1/4 d2/4 f2/2 b1/2`,
        organ: rep(8, 'x/16'),
        stabs: `r/16 | r/6 x'./2 r/2 x'./2 r/4 | r/16 | r/6 x'./2 r/2 x'./2 r/4 | r/16 | r/6 x'./2 r/2 x'./2 r/4 | r/16 | r/6 x./2 r/2 x./2 r/2 x!./2`,
        horn: `r/16 | g4/8 f4/4 g4/4 | ab4/16 | eb4/8 ab4/8 | eb4/16 | f4/8 ab4/8 | g4/8 f4/8 | eb4/8 f4/8`,
      },
      drums: { kit: ['half1', 'half2', 'half1', 'half2', 'half1', 'half2', 'half1', 'fillA'], perc: ['conga1'], perc2: ['none'] },
    },
    // Build: everything pedals on G while the motif climbs from G to Ab to B, then runs up into the hook.
    E: {
      bars: 4,
      chords: 'G7sus/16 Ab/G/16 G7alt/16 G7b9/16',
      lines: {
        lead: `g4!/3 d5/3 c5/2 f5!/8 | ab4!/3 eb5/3 d5/2 g5!/8 | b4!/3 f5/3 eb5/2 ab5!/8 | d5/2 eb5/2 f5/2 g5/2 ab5/2 b5/2 c6/2 d6!/2`,
        hilead: `r/16 | r/16 | r/8 f5/2 ab5/2 b5/2 eb6/2 | d5/2 eb5/2 f5/2 g5/2 ab5/2 b5/2 c6/2 d6/2`,
        bass: `g1!/2 g1/2 g1/2 g1/2 g1!/2 g1/2 g1/2 g1/2 | g1!/2 g1/2 g1/2 g1/2 g1!/2 g1/2 g1/2 g1/2 | g1!/2 g1/2 g1/2 g1/2 g1!/2 g1/2 g1/2 g1/2 | g1!/2 g1/2 g2/2 g1/2 g1!/2 g1/2 g2/2 b1/2`,
        swell: `x/16 | x/16 | x/16 | x/8 x!/8`,
        stabs: `r/16 | r/8 x./2 r/6 | r/8 x!./2 r/2 x./2 r/2 | x!./2 r/2 x!./2 r/2 x!./2 r/2 x!./2 r/2`,
        horn: `c5/8 d5/8 | c5/8 eb5/8 | b4/8 eb5/8 | d5/8 f5/8`,
        clav: `${rep(3, CLAV_C)} | 1/1 1/1 3/1 1/1 4/1 1/1 3/1 1/1 5/1 1/1 6/1 1/1 7/1 1/1 8/1 r/1`,
      },
      drums: { kit: ['build1', 'build2', 'build3', 'build4'], perc: ['conga2'], perc2: ['tamb1', 'tamb1', 'tamb2', 'tamb2'] },
    },
  },
  intro: ['intro'],
  loop: ['A1', 'A2', 'B1', 'B2', 'A2', 'C', 'D', 'E'],
};

// ───────────────────────────── sudden death ─────────────────────────────

/** Sixteen bars, 22 seconds: the length of a FINAL BID. Starts on "FIGHT!", so there is no intro. */
export const SUDDEN: Song = {
  id: 'sudden',
  bpm: 174,
  swing: { unit: 1, ratio: 0.53 },
  chords: CHORDS,
  tracks: {
    kit:   { inst: 'drums', gain: 1.05, verb: 0.05 },
    clock: { inst: 'drums', gain: 1.0,  verb: 0.1 },
    bass:  { inst: 'bass',  gain: 0.32, gate: 0.7 },
    clav:  { inst: 'clav',  gain: 0.8,  pan: -0.5, verb: 0.05 },
    stabs: { inst: 'brass', gain: 0.62, verb: 0.3 },
    bell:  { inst: 'bell',  gain: 0.30, pan: 0.2, verb: 0.4, echo: 0.3 },
  },
  patterns: {
    //        1...2...3...4...
    pulse1: { kick: 'X..x..X...x.X...', snare: '....x.......X...' },
    pulse2: { kick: 'X..x..X...x.X..x', snare: '....x..g....X.g.', tomL: '..............x.' },
    crash: { crash: 'X...............', kick: 'X..x..X...x.X...', snare: '....x.......X...' },
    roll: { kick: 'X..X..X.X.X.X.X.', snare: 'g.g.o.o.x.x.xxXX', tomL: '........x...x...' },
    clock: { rim: 'x...o...x...o...', hat: 'o.x.o.x.o.x.o.x.' },
    clockb: { rim: 'x.o.x.o.x.o.xoxo', hat: 'oxoxoxoxoxoxoxox' },
  },
  sections: {
    S1: {
      bars: 8,
      chords: 'Cm9/32 Ab13#11/16 G7alt/16 Cm9/32 Db9#11/16 G7alt/16',
      lines: {
        bass: `c2!/2 c2'/1 c2/1 c2!/2 c2/2 eb2/2 c2/2 bb1/2 c2/2 | c2!/2 c2'/1 c2/1 c2!/2 c2/2 gb2/2 f2/2 eb2/2 bb1/2 |
               ab1!/2 ab1'/1 ab1/1 ab1!/2 ab1/2 c2/2 ab1/2 gb2/2 ab1/2 | g1!/2 g1'/1 g1/1 g1!/2 g1/2 b1/2 g1/2 f2/2 b1/2 |
               c2!/2 c2'/1 c2/1 c2!/2 c2/2 eb2/2 c2/2 bb1/2 c2/2 | c2!/2 c2'/1 c2/1 c2!/2 c2/2 gb2/2 f2/2 eb2/2 c2/2 |
               db2!/2 db2'/1 db2/1 db2!/2 db2/2 f2/2 db2/2 b1/2 db2/2 | g1!/2 g1'/1 g1/1 g1!/2 g1/2 g1!/2 g1/2 g1!/2 b1/2`,
        stabs: `x!/3 r/13 | r/14 n!/2 | -/3 r/13 | x!/3 x/3 x!/2 r/8 | x!/3 r/13 | r/16 | x!/3 r/13 | x!/3 x/3 x!/2 r/2 x!./2 r/2 x!./2`,
        clav: `${REST} | ${REST} | ${REST} | ${REST} | ${rep(4, CLAV_A)}`,
        bell: `${rep(4, REST)} | c5!/6 g5/6 f5/4 | bb5!/16 | b5/16 | r/16`,
      },
      drums: { kit: ['crash', 'pulse2', 'pulse1', 'pulse2', 'pulse1', 'pulse2', 'pulse1', 'roll'], clock: ['clock'] },
    },
    S2: {
      bars: 8,
      chords: 'Cm9/32 Fm9/32 Ab13#11/16 Db9#11/16 G7sus/16 G7alt/16',
      lines: {
        bass: `c2!/2 c2'/1 c2/1 c3!/2 c2/2 eb2/2 c2/2 bb1/2 c2/2 | c2!/2 c2'/1 c2/1 c3!/2 c2/2 bb2/2 g2/2 eb2/2 e2/2 |
               f2!/2 f2'/1 f2/1 f3!/2 f2/2 ab2/2 f2/2 eb2/2 f2/2 | f2!/2 f2'/1 f2/1 f3!/2 f2/2 c3/2 ab2/2 f2/2 g2/2 |
               ab2!/2 ab1'/1 ab1/1 ab2!/2 ab1/2 gb2/2 eb2/2 c2/2 ab1/2 | db2!/2 db2'/1 db2/1 db3!/2 db2/2 b2/2 ab2/2 f2/2 db2/2 |
               g1!/2 g1/2 g1/2 g1/2 g1!/2 g1/2 g1/2 g1/2 | g1!/2 g1/2 g2/2 g1/2 g1!/2 g1/2 g2/2 b1/2`,
        stabs: `x!/3 r/13 | r/16 | x!/3 r/13 | r/14 n!/2 | -/3 r/13 | x!/3 r/13 | r/8 x!./2 r/6 | x!./2 r/2 x!./2 r/2 x!./2 r/2 x!./2 r/2`,
        clav: `${rep(6, CLAV_A)} | ${rep(2, CLAV_C)}`,
        bell: `c5!/6 g5/6 f5/4 | bb5!/16 | c5!/6 ab5/6 g5/4 | c6!/16 | r/16 | r/16 | c6!/8 d6/8 | b5!/16`,
      },
      drums: { kit: ['crash', 'pulse2', 'pulse1', 'pulse2', 'crash', 'pulse2', 'pulse1', 'roll'], clock: ['clock', 'clock', 'clock', 'clock', 'clock', 'clock', 'clockb', 'clockb'] },
    },
  },
  intro: [],
  loop: ['S1', 'S2'],
};

// ───────────────────────────── menu ─────────────────────────────

const menu: Song = {
  id: 'menu',
  bpm: 104,
  swing: { unit: 2, ratio: 0.635 },
  chords: CHORDS,
  tracks: {
    kit:   { inst: 'drums', gain: 1.5, verb: 0.14 },
    bass:  { inst: 'walkbass', gain: 0.4, gate: 0.94 },
    ep:    { inst: 'ep',    gain: 0.70, pan: -0.3, verb: 0.22, hp: 110 },
    organ: { inst: 'organ', gain: 0.17, pan: 0.45, verb: 0.3 },
    mute:  { inst: 'mute',  gain: 0.46, pan: 0.08, verb: 0.34, echo: 0.14, gate: 0.95 },
    vibes: { inst: 'vibes', gain: 0.36, pan: 0.3, verb: 0.4, echo: 0.22 },
    horn:  { inst: 'horn',  gain: 0.24, pan: -0.45, verb: 0.4 },
  },
  patterns: {
    //        1...2...3...4...
    walk1: { ride: 'x...X.o.x...X.o.', pedal: '....x.......x...', brush: 'o...x...o...x...', kick: 'o.......o.......' },
    walk2: { ride: 'x...X.o.x...X.o.', pedal: '....x.......x...', brush: 'o...x...o.o.x...', kick: 'o.....o.........', rim: '..............o.' },
    snap1: { snap: '....X.......X...', pedal: '....o.......o...', kick: 'x.........o.....' },
    snap2: { snap: '....X.......X...', pedal: '....o.......o...', kick: 'x.........o...o.', shaker: 'o.g.o.g.o.g.o.g.' },
    walkf: { ride: 'x...X.o.x.......', pedal: '....x...........', brush: 'o...x...x.x.x.x.', kick: 'o.......o...o...', tomH: '............x...', tomL: '..............x.' },
    walkc: { crash: 'o...............', ride: '....X.o.x...X.o.', pedal: '....x.......x...', brush: 'o...x...o...x...', kick: 'x.......o.......', snap: '....x.......x...' },
    walks: { ride: 'x...X.o.x...X.o.', pedal: '....x.......x...', brush: 'o...x...o...x...', kick: 'o.......o.......', snap: '....x.......x...' },
  },
  sections: {
    intro: {
      bars: 4,
      chords: 'Cm9/16 F13/16 Cm9/16 F13/16',
      lines: {
        bass: `c2/4 g2/4 bb2/4 g2/4 | f2/4 c3/4 a2/4 b2/4 | c3/4 bb2/4 g2/4 eb2/4 | f2/4 a2/4 c3/4 b2/2 bb2'/2`,
        ep: `r/16 | r/16 | x/6 x'./10 | r/6 x/6 r/4`,
        vibes: `r/16 | r/16 | r/16 | r/8 g4/2 a4/2 c5/2 d5/2`,
      },
      drums: { kit: ['snap1', 'snap1', 'snap2', 'snap2'] },
    },
    A1: {
      bars: 8,
      chords: 'Cm9/32 F13/32 Abmaj9/16 G7alt/16 Cm9/16 Dm7b5/8 G7b9/8',
      lines: {
        mute: `c5^/6 g5/6 f5/4 | bb5!/10 g5/2 f5/2 d5/2 | a5!/6 g5/2 eb5/4 d5/4 | c5/10 r/2 d5/2 eb5/2 |
               eb5/6 bb5/6 ab5/4 | b5!/6 ab5/2 g5/4 f5/4 | g5/6 eb5/2 d5/4 bb4/4 | c5/8 b4/4 r/4`,
        ep: `x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | x/6 n/6 r/4`,
        bass: `c2/4 eb2/4 g2/4 bb2/4 | c3/4 bb2/4 g2/4 e2/4 | f2/4 a2/4 c3/4 eb3/4 | f3/4 eb3/4 c3/4 a2/4 |
               ab2/4 g2/4 eb2/4 c2/4 | g2/4 f2/4 eb2/4 b1/4 | c2/4 d2/4 eb2/4 g2/4 | d2/4 ab2/4 g2/4 b1/2 d2'/2`,
      },
      drums: { kit: ['walk1', 'walk2', 'walk1', 'walk2', 'walk1', 'walk2', 'walk1', 'walkf'] },
    },
    A2: {
      bars: 8,
      chords: 'Cm9/32 F13/32 Abmaj9/16 G7alt/16 Cm9/16 Bbm9/8 Eb13/8',
      lines: {
        mute: `c5^/6 g5/6 f5/2 g5/2 | bb5!/6 c6/2 bb5/4 g5/4 | a5!/6 f5/2 eb5/4 c5/4 | d5/12 r/4 |
               eb5/6 bb5/6 c6/4 | b5!/4 d6/4 ab5/4 f5/4 | g5/6 f5/2 eb5/4 d5/4 | c5/12 r/4`,
        vibes: `r/16 | r/16 | r/16 | r/6 a4/2 c5/2 d5/2 g5/4 | r/16 | r/16 | r/16 | r/8 f5/2 db5/2 c5/2 g4/2`,
        ep: `x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | x/6 n/6 r/4`,
        organ: `x/16 | -/16 | x/16 | -/16 | x/16 | x/16 | x/16 | x/8 x/8`,
        bass: `c2/4 g2/4 bb2/4 g2/4 | c3/4 g2/4 eb2/4 e2/4 | f2/4 c3/4 a2/4 c3/4 | eb3/4 c3/4 a2/4 bb2/4 |
               ab2/4 eb2/4 c2/4 ab1/4 | g1/4 b1/4 eb2/4 f2/4 | c2/4 eb2/4 d2/4 b1/4 | bb1/4 f2/4 eb2/4 bb1/2 g1'/2`,
      },
      drums: { kit: ['walks', 'walk2', 'walks', 'walk2', 'walks', 'walk2', 'walks', 'walkf'] },
    },
    B: {
      bars: 8,
      chords: 'Abmaj9v/16 Db9#11/16 Cm9/32 Fm9^/16 Bb13/16 Ebmaj9/16 Dm7b5/8 G7alt/8',
      lines: {
        vibes: `r/4 c5/4 eb5/4 g5/4 | f5!/6 eb5/2 b4/8 | r/4 eb5/4 g5/4 bb5/4 | g5!/6 f5/2 d5/8 |
                r/4 ab5/4 c6/4 eb6/4 | d6!/6 c6/2 ab5/4 g5/4 | f5/6 g5/2 bb5/4 d6/4 | c6!/6 ab5/2 b5/4 g5/4`,
        horn: `c4+g4/16 | b3+f4/16 | bb3+eb4/16 | bb3+d4/16 | c4+eb4/16 | c4+d4/16 | bb3+d4/16 | ab3+c4/8 ab3+b3/8`,
        mute: `r/16 | r/8 g4/2 ab4/2 b4/2 db5/2 | c5/4 r/12 | r/8 r/2 g4/2 bb4/2 d5/2 | c5/4 r/12 | r/16 | r/16 | r/16`,
        ep: `x/10 x./6 | r/6 x/10 | x/10 x./6 | r/6 x/10 | x/10 x./6 | r/6 x/10 | x/10 x./6 | x/6 n/6 r/4`,
        organ: `x/16 | x/16 | x/16 | -/16 | x/16 | x/16 | x/16 | x/8 x/8`,
        bass: `ab1/4 c2/4 eb2/4 g2/4 | db2/4 ab2/4 f2/4 db2/4 | c2/4 eb2/4 g2/4 bb2/4 | c3/4 bb2/4 g2/4 gb2/4 |
               f2/4 ab2/4 c3/4 b2/4 | bb2/4 ab2/4 f2/4 d2/4 | eb2/4 g2/4 bb2/4 eb2/4 | d2/4 f2/4 g2/4 b1/2 d2'/2`,
      },
      drums: { kit: ['walkc', 'walk2', 'walk1', 'walk2', 'walk1', 'walk2', 'walk1', 'walkf'] },
    },
    A3: {
      bars: 8,
      chords: 'Cm9/32 F13/32 Ab13#11/16 G7alt/16 Cm69/32',
      lines: {
        mute: `c5^/6 g5/6 f5/4 | bb5!/6 c6/2 d6/4 bb5/4 | a5!/6 g5/2 eb5/4 d5/4 | c5/6 d5/2 eb5/4 f5/4 |
               gb5!/6 eb5/2 d5/4 c5/4 | b4/6 eb5/2 f5/4 ab5/4 | g5!/16 | -/8 r/8`,
        vibes: `r/16 | r/16 | r/16 | r/16 | r/16 | r/16 | r/4 c5/6 g5/6 | f5/4 bb5!/12`,
        ep: `x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4`,
        organ: `x/16 | -/16 | x/16 | -/16 | x/16 | x/16 | x/16 | -/16`,
        horn: `r/16 | r/16 | r/16 | r/16 | c4+gb4/16 | b3+f4/16 | a3+eb4/16 | -/8 r/8`,
        bass: `c2/4 eb2/4 g2/4 bb2/4 | c3/4 bb2/4 g2/4 e2/4 | f2/4 a2/4 c3/4 eb3/4 | f3/4 c3/4 bb2/4 a2/4 |
               ab2/4 gb2/4 eb2/4 c2/4 | g2/4 f2/4 eb2/4 b1/4 | c2/4 g2/4 a2/4 g2/4 | c3/4 g2/4 eb2/4 b1/2 bb1'/2`,
      },
      drums: { kit: ['walks', 'walk2', 'walks', 'walk2', 'walks', 'walk2', 'walk1', 'walkf'] },
    },
  },
  intro: ['intro'],
  loop: ['A1', 'A2', 'B', 'A3'],
};

// ───────────────────────────── results ─────────────────────────────

const results: Song = {
  id: 'results',
  bpm: 116,
  swing: { unit: 2, ratio: 0.61 },
  chords: CHORDS,
  tracks: {
    kit:   { inst: 'drums', gain: 1.15, verb: 0.12 },
    bass:  { inst: 'walkbass', gain: 0.4, gate: 0.94 },
    brass: { inst: 'brass', gain: 0.62, pan: -0.12, verb: 0.28 },
    lead:  { inst: 'lead',  gain: 0.62, pan: 0.05, verb: 0.24, echo: 0.12, gate: 0.96 },
    ep:    { inst: 'ep',    gain: 0.72, pan: -0.35, verb: 0.2, hp: 110 },
    organ: { inst: 'organ', gain: 0.2, pan: 0.45, verb: 0.25 },
    horn:  { inst: 'horn',  gain: 0.32, pan: 0.45, verb: 0.3 },
    bell:  { inst: 'bell',  gain: 0.26, pan: 0.25, verb: 0.5, echo: 0.2 },
  },
  patterns: {
    //        1...2...3...4...
    fan1: { crash: 'X...............', kick: 'X..X..X.X...X...', snare: 'X..X..X.X...X...' },
    fan2: { crash: 'X...............', kick: 'X.......X.......', snare: 'X.......X...ooxX', tomL: '................' },
    fan3: { crash: 'X...............', kick: 'X..x..x.........', snare: 'X.........x.x...', hat: '....x...x...x...' },
    fan4: { kick: 'x.......x.......', snare: '....x.....x.xxxX', hat: 'x...x.x.x.......', tomH: '..........x.....', tomL: '............x.x.' },
    lap1: { kick: 'x.....o...x.....', snare: '....x..g....x...', ride: 'x...X.o.x...X.o.', pedal: '....x.......x...' },
    lap2: { kick: 'x.....o...x...o.', snare: '....x....g..x.g.', ride: 'x...X.o.x...X.o.', pedal: '....x.......x...', tamb: '..o...o...o...o.' },
    lapf: { kick: 'x.....o...x.....', snare: '....x...x.x.xxx.', ride: 'x...X.o.........', tomL: '..............x.' },
  },
  sections: {
    fanfare: {
      bars: 4,
      chords: 'Eb/8 Ab/4 Bb/4 Cb/8 Dbadd9/8 Eb/16 Bb9sus/16',
      lines: {
        lead: `eb5!/3 bb5/3 ab5/2 c6!/4 d6!/4 | eb6!/16 | r/4 g5/2 bb5/2 eb6!/6 d6/2 | c6/4 bb5/2 ab5/2 g5/2 f5/2 r/4`,
        brass: `x!/3 x/3 x/2 x!/4 x!/4 | x!/8 x!/8 | x!/6 r/2 x./2 r/2 x!./2 r/2 | x/6 x./2 r/4 x./2 n!./2`,
        horn: `bb4/6 g4/2 eb4/4 f4/4 | gb4/8 ab4/8 | bb4/8 g4/8 | ab4/8 eb4/8`,
        bell: `r/16 | r/16 | eb5/4 r/12 | r/16`,
        bass: `eb2!/3 eb2/3 eb2/2 ab1!/4 bb1!/4 | b1!/6 gb2/2 db2!/6 ab2/2 | eb2!/6 bb2/2 g2/4 eb2/4 | bb1/4 f2/4 ab2/4 bb1/2 d2/2`,
        organ: `x/8 x/4 x/4 | x/8 x/8 | x/16 | x/16`,
      },
      drums: { kit: ['fan1', 'fan2', 'fan3', 'fan4'] },
    },
    L1: {
      bars: 8,
      chords: 'Ebmaj9/16 Cm9^/16 Fm9^/16 Bb13/16 Gm7/16 C7b9/16 Fm9^/16 Bb13/16',
      lines: {
        lead: `eb5/6 bb5/6 ab5/4 | g5/10 f5/2 eb5/4 | ab5/6 g5/2 f5/4 c5/4 | d5/12 r/4 |
               f5/6 g5/2 bb5/8 | e5/6 g5/2 bb5/4 db6/4 | c6!/6 ab5/2 g5/4 ab5/4 | g5/8 r/8`,
        ep: `x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4`,
        organ: rep(8, 'x/16'),
        brass: `r/16 | r/16 | r/16 | r/8 x./2 r/2 x./4 | r/16 | r/16 | r/16 | r/6 x./2 r/2 x./2 r/2 n./2`,
        bell: `r/16 | r/16 | r/16 | r/8 g5/2 f5/2 d5/4 | r/16 | r/16 | r/16 | r/16`,
        bass: `eb2/4 g2/4 bb2/4 d2/4 | c2/4 eb2/4 g2/4 gb2/4 | f2/4 ab2/4 c3/4 b2/4 | bb2/4 ab2/4 f2/4 ab2/4 |
               g2/4 bb2/4 d3/4 b2/4 | c3/4 bb2/4 g2/4 e2/4 | f2/4 ab2/4 c3/4 b2/4 | bb2/4 f2/4 d2/4 bb1/2 g1'/2`,
      },
      drums: { kit: ['lap1', 'lap2', 'lap1', 'lap2', 'lap1', 'lap2', 'lap1', 'lapf'] },
    },
    L2: {
      bars: 8,
      chords: 'Abmaj9/16 Db9#11/16 Gm7/16 C7b9/16 Fm9^/16 Bb13/16 Ebmaj9/16 Bb9sus/16',
      lines: {
        lead: `c6!/6 bb5/2 g5/8 | b5!/6 ab5/2 g5/4 f5/4 | bb5/6 g5/2 d5/8 | db5/4 e5/4 g5/4 bb5/4 |
               ab5/8 g5/4 eb5/4 | d5/4 f5/4 g5/4 ab5/4 | bb5!/6 g5/2 f5/8 | r/16`,
        horn: `eb4+c5/16 | eb4+b4/16 | d4+bb4/16 | e4+bb4/16 | eb4+ab4/16 | d4+ab4/16 | d4+g4/16 | eb4+ab4/16`,
        ep: `x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4`,
        organ: rep(8, 'x/16'),
        brass: `r/16 | r/16 | r/16 | r/16 | r/16 | r/16 | r/8 x./2 r/2 x./4 | r/6 x./2 r/2 x./2 r/2 n./2`,
        bell: `r/16 | r/16 | r/16 | r/16 | r/16 | r/16 | r/16 | r/4 f5/2 g5/2 bb5/8`,
        bass: `ab2/4 g2/4 eb2/4 c2/4 | db2/4 f2/4 ab2/4 b2/4 | g2/4 d2/4 bb1/4 b1/4 | c2/4 e2/4 g2/4 e2/4 |
               f2/4 ab2/4 c3/4 b2/4 | bb2/4 ab2/4 f2/4 d2/4 | eb2/4 bb2/4 g2/4 eb2/4 | bb1/4 f2/4 ab2/4 bb1/2 d2'/2`,
      },
      drums: { kit: ['lap1', 'lap2', 'lap1', 'lap2', 'lap1', 'lap2', 'lap1', 'lapf'] },
    },
  },
  intro: ['fanfare'],
  loop: ['L1', 'L2'],
};

/** The results of a match a person lost, or nobody won. The motif upside down, then the lap in a minor mood with the horn muted. */
const outbid: Song = {
  id: 'outbid',
  bpm: 98,
  swing: { unit: 2, ratio: 0.62 },
  chords: CHORDS,
  tracks: {
    kit:   { inst: 'drums', gain: 1.4, verb: 0.14 },
    bass:  { inst: 'walkbass', gain: 0.4, gate: 0.94 },
    ep:    { inst: 'ep',    gain: 0.70, pan: -0.32, verb: 0.22, hp: 110 },
    organ: { inst: 'organ', gain: 0.17, pan: 0.45, verb: 0.3 },
    mute:  { inst: 'mute',  gain: 0.5, pan: 0.06, verb: 0.32, echo: 0.12, gate: 0.95 },
    vibes: { inst: 'vibes', gain: 0.36, pan: 0.3, verb: 0.4, echo: 0.2 },
    horn:  { inst: 'horn',  gain: 0.26, pan: -0.45, verb: 0.38 },
  },
  patterns: {
    //        1...2...3...4...
    fall1: { crash: 'o...............', kick: 'x..x..x.x.......' },
    // The hammer comes down on somebody else's bid.
    fall2: { kick: 'x..x....o.......', knock: '............X...' },
    walk1: menu.patterns.walk1,
    walk2: menu.patterns.walk2,
    walkf: menu.patterns.walkf,
  },
  sections: {
    fall: {
      bars: 2,
      chords: 'Cm9/8 Fm9/8 G7alt/8 Cm69/8',
      lines: {
        mute: `c6!/3 f5/3 g5/2 d5!/4 eb5/2 c5/2 | b4!/3 g4/3 b4~/2 c5/3 r/5`,
        horn: `eb4+g4/8 c4+eb4/8 | b3+eb4/8 g3+eb4/3 r/5`,
        ep: `x!/3 r/5 x/6 r/2 | x!/3 r/5 x/3 r/5`,
        bass: `c3!/3 g2/3 eb2/2 f2!/4 c2/4 | g2!/3 f2/3 b1/2 c2!/3 r/5`,
      },
      drums: { kit: ['fall1', 'fall2'] },
    },
    M1: {
      bars: 8,
      chords: 'Cm9/16 Abmaj9/16 Fm9/16 G7alt/16 Cm9/16 Bbm9/8 C7b9/8 Fm9^/16 Dm7b5/8 G7alt/8',
      lines: {
        mute: `g5^/6 c5/6 d5/4 | g4/10 ab4/2 bb4/4 | c5/6 ab4/2 g4/4 f4/4 | b4/8 r/8 |
               g5^/6 c5/6 d5/4 | f5/6 db5/2 bb4/4 e5/4 | ab5!/6 g5/2 eb5/4 c5/4 | d5/6 c5/2 b4/4 r/4`,
        vibes: `r/16 | r/8 eb5/2 g5/2 c5/4 | r/16 | r/8 eb5/2 db5/2 b4/4 | r/16 | r/16 | r/16 | r/12 g4/2 f4/2`,
        ep: `x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | r/6 x/6 r/4 | x/6 x./10 | x/6 r/2 x/6 r/2 | x/6 x./10 | x/6 n/6 r/4`,
        organ: `x/16 | x/16 | x/16 | x/16 | x/16 | x/8 x/8 | x/16 | x/8 x/8`,
        bass: `c2/4 eb2/4 g2/4 bb2/4 | ab2/4 g2/4 eb2/4 c2/4 | f2/4 ab2/4 c3/4 ab2/4 | g2/4 f2/4 eb2/4 b1/4 |
               c2/4 g2/4 eb2/4 c2/4 | bb1/4 f2/4 c2/4 e2/4 | f2/4 c3/4 ab2/4 f2/4 | d2/4 ab2/4 g2/4 b1/4`,
      },
      drums: { kit: ['walk1', 'walk2', 'walk1', 'walk2', 'walk1', 'walk2', 'walk1', 'walkf'] },
    },
    L2: {
      ...results.sections.L2,
      lines: { mute: results.sections.L2.lines.lead, vibes: results.sections.L2.lines.bell, horn: results.sections.L2.lines.horn, ep: results.sections.L2.lines.ep, organ: results.sections.L2.lines.organ, bass: results.sections.L2.lines.bass },
      drums: { kit: ['walk1', 'walk2', 'walk1', 'walk2', 'walk1', 'walk2', 'walk1', 'walkf'] },
    },
  },
  intro: ['fall'],
  loop: ['M1', 'L2'],
};

export const SONGS: Record<MusicId, Song> = { menu, battle, results, outbid };
