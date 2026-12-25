/**
 * The notation the songs are written in, and the parser that turns it into timed notes.
 * Pure data in, pure data out: no WebAudio here, so tools/audio-notes.ts can check the harmony in Node.
 *
 * One bar = 16 steps (sixteenths). A line is a string of tokens separated by spaces, `|` marks a bar line
 * (checked: every bar must add up). Token = pitch + optional marks + "/" + length in steps:
 *
 *   c5/3        note            c4+eb4+g4/8   several notes together
 *   r/4         rest            -/4           hold the previous note longer
 *   x/2         strike the current chord voicing        n/2   strike the NEXT chord early (anticipation)
 *   1/1 .. 8/1  one note of the current voicing, counted from the bottom, wrapping up an octave
 *   marks: !  accent   '  ghost   .  short   ^  scoop up into the note   ~  slide from the previous note
 */

export type InstId =
  | 'bass' | 'walkbass' | 'brass' | 'swell' | 'lead' | 'horn' | 'mute' | 'organ' | 'ep' | 'vibes' | 'bell' | 'clav' | 'hilead' | 'drums';

export interface TrackDef {
  inst: InstId;
  /** Linear mix level. */
  gain: number;
  pan?: number;
  /** High-pass in Hz, to keep a part out of the bass player's way. */
  hp?: number;
  /** Reverb and echo sends, 0..1. */
  verb?: number;
  echo?: number;
  /** Fades in between these two intensity values. Omitted = always on. */
  layer?: [number, number];
  /** Share of the written length that sounds (default 0.92). */
  gate?: number;
}

/** 16 characters per bar. X accent, x normal, o soft, g ghost, . nothing. */
export type DrumPattern = Partial<Record<DrumId, string>>;
export type DrumId =
  | 'kick' | 'snare' | 'hat' | 'open' | 'pedal' | 'ride' | 'crash' | 'rim' | 'snap' | 'shaker' | 'tamb'
  | 'tomH' | 'tomM' | 'tomL' | 'congaH' | 'congaL' | 'clap' | 'brush' | 'knock';

export interface Section {
  bars: number;
  /** 'Cm9/16 F13/16 ...' lengths in steps. */
  chords: string;
  /** Track name → line. Missing track = silent in this section. */
  lines: Record<string, string>;
  /** Track name → drum pattern name per bar (a shorter list repeats). */
  drums?: Record<string, string[]>;
}

export interface Song {
  id: string;
  bpm: number;
  /** unit 2 = swung eighths, 1 = swung sixteenths. ratio 0.5 = straight, 0.667 = triplet. */
  swing: { unit: 1 | 2; ratio: number };
  tracks: Record<string, TrackDef>;
  /** Chord symbol → voicing (low to high), plus root and scale for the checker. */
  chords: Record<string, { v: string; root: string; scale: string }>;
  patterns: Record<string, DrumPattern>;
  sections: Record<string, Section>;
  intro: string[];
  loop: string[];
}

export interface Note {
  /** Start and length in steps from the start of the song (un-swung). */
  at: number;
  len: number;
  midi: number[];
  vel: number;
  track: string;
  drum?: DrumId;
  scoop?: boolean;
  slide?: number;
  accent?: boolean;
  /** Came from the chord symbol (x, n, 1..8), so it may give way to a written line. */
  comp?: boolean;
  chord: string;
  section: string;
}

export interface ChordSpan { at: number; len: number; name: string; section: string }

export interface CompiledSong {
  song: Song;
  notes: Note[];
  chords: ChordSpan[];
  /** Steps. The loop runs loopStart → end. */
  loopStart: number;
  end: number;
  /** Seconds per step. */
  step: number;
}

const PC: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

export function pitch(name: string): number {
  const m = /^([a-g])(b|#)?(\d)$/.exec(name);
  if (!m) throw new Error(`bad note "${name}"`);
  return PC[m[1]] + (m[2] === 'b' ? -1 : m[2] === '#' ? 1 : 0) + 12 * (Number(m[3]) + 1);
}
export function pitchClass(name: string): number {
  return ((pitch(name + '4') % 12) + 12) % 12;
}
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

const TOKEN = /^(x|n|r|-|[1-8]|[a-g][b#]?\d(?:\+[a-g][b#]?\d)*)([!'.^~]*)\/(\d+(?:\.\d+)?)$/;
const DRUM_VEL: Record<string, number> = { X: 1, x: 0.76, o: 0.5, g: 0.26 };

function parseChords(text: string, at: number, section: string): ChordSpan[] {
  const out: ChordSpan[] = [];
  for (const tok of text.trim().split(/\s+/)) {
    if (tok === '|') continue;
    const i = tok.lastIndexOf('/');
    const len = Number(tok.slice(i + 1));
    out.push({ at, len, name: tok.slice(0, i), section });
    at += len;
  }
  return out;
}

/** Turn a song into a flat, time-sorted note list. Throws with a readable message if anything does not add up. */
export function compile(song: Song): CompiledSong {
  const notes: Note[] = [];
  const chords: ChordSpan[] = [];
  const voicing = new Map<string, number[]>();
  for (const [k, c] of Object.entries(song.chords)) voicing.set(k, c.v.split(' ').map(pitch));

  const order = [...song.intro, ...song.loop];
  // Chords first, so an anticipation can look across a section border.
  let pos = 0;
  let loopStart = 0;
  const starts: number[] = [];
  order.forEach((name, i) => {
    if (i === song.intro.length) loopStart = pos;
    const s = song.sections[name];
    if (!s) throw new Error(`${song.id}: no section "${name}"`);
    starts.push(pos);
    const spans = parseChords(s.chords, pos, name);
    const total = spans.reduce((a, c) => a + c.len, 0);
    if (total !== s.bars * 16) throw new Error(`${song.id}/${name}: chords last ${total} steps, expected ${s.bars * 16}`);
    for (const c of spans) if (!voicing.has(c.name)) throw new Error(`${song.id}/${name}: no voicing for "${c.name}"`);
    chords.push(...spans);
    pos += s.bars * 16;
  });
  const end = pos;
  const chordAt = (t: number): ChordSpan => {
    const w = t >= end ? loopStart + (t - end) : t;
    for (const c of chords) if (w >= c.at && w < c.at + c.len) return c;
    return chords[chords.length - 1];
  };
  const nextChord = (t: number): ChordSpan => {
    const c = chordAt(t);
    return chordAt(c.at + c.len);
  };

  order.forEach((name, i) => {
    const s = song.sections[name];
    const start = starts[i];
    for (const [track, text] of Object.entries(s.lines)) {
      if (!song.tracks[track]) throw new Error(`${song.id}/${name}: unknown track "${track}"`);
      let t = 0;
      let last: Note | null = null;
      for (const tok of text.trim().split(/\s+/)) {
        if (tok === '|') {
          if (t % 16 !== 0) throw new Error(`${song.id}/${name}/${track}: bar line at step ${t} (bar ${Math.floor(t / 16) + 1})`);
          continue;
        }
        const m = TOKEN.exec(tok);
        if (!m) throw new Error(`${song.id}/${name}/${track}: cannot read "${tok}"`);
        const [, head, marks, lenText] = m;
        const len = Number(lenText);
        const at = start + t;
        t += len;
        if (head === 'r') { last = null; continue; }
        if (head === '-') { if (last) last.len += len; continue; }
        const span = head === 'n' ? nextChord(at) : chordAt(at);
        let midi: number[];
        const comp = /^[xn1-8]$/.test(head);
        if (head === 'x' || head === 'n') midi = voicing.get(span.name)!.slice();
        else if (/^[1-8]$/.test(head)) {
          const v = voicing.get(span.name)!;
          const k = Number(head) - 1;
          midi = [v[k % v.length] + 12 * Math.floor(k / v.length)];
        } else midi = head.split('+').map(pitch);
        const note: Note = {
          at, midi, track, chord: span.name, section: name,
          len: marks.includes('.') ? len * 0.5 : len,
          vel: marks.includes('!') ? 1 : marks.includes("'") ? 0.42 : 0.78,
        };
        if (comp) note.comp = true;
        if (marks.includes('!')) note.accent = true;
        if (marks.includes('^')) note.scoop = true;
        if (marks.includes('~') && last) note.slide = last.midi[0];
        notes.push(note);
        last = note;
      }
      if (t !== s.bars * 16) throw new Error(`${song.id}/${name}/${track}: ${t} steps, expected ${s.bars * 16}`);
    }
    for (const [track, list] of Object.entries(s.drums ?? {})) {
      if (!song.tracks[track]) throw new Error(`${song.id}/${name}: unknown track "${track}"`);
      for (let bar = 0; bar < s.bars; bar++) {
        const pat = song.patterns[list[bar % list.length]];
        if (!pat) throw new Error(`${song.id}/${name}: unknown drum pattern "${list[bar % list.length]}"`);
        for (const [drum, row] of Object.entries(pat) as [DrumId, string][]) {
          if (row.length !== 16) throw new Error(`${song.id}: drum row "${row}" is ${row.length} long`);
          for (let k = 0; k < 16; k++) {
            const vel = DRUM_VEL[row[k]];
            if (vel) notes.push({ at: start + bar * 16 + k, len: 1, midi: [], vel, track, drum, chord: '', section: name });
          }
        }
      }
    }
  });

  notes.sort((a, b) => a.at - b.at);
  makeRoom(notes, voicing);
  return { song, notes, chords, loopStart, end, step: 60 / song.bpm / 4 };
}

/**
 * Arranger's rule: a comping voice never holds a semitone or a minor ninth against a written line.
 * Chords drop the offending voice; single notes switch to the chord tone below.
 */
function makeRoom(notes: Note[], voicing: Map<string, number[]>): void {
  const lines = notes.filter((n) => n.midi.length && !n.comp && n.len >= 3 && !n.track.startsWith('bass'));
  for (const c of notes) {
    if (!c.comp) continue;
    const near = lines.filter((l) => Math.min(l.at + l.len, c.at + c.len) - Math.max(l.at, c.at) >= Math.min(3, c.len));
    const rubs = (m: number): boolean => near.some((l) => l.midi.some((x) => x - m === 1 || m - x === 1 || x - m === 13));
    const kept = c.midi.filter((m) => !rubs(m));
    if (kept.length === c.midi.length) continue;
    if (c.midi.length > 1) { if (kept.length) c.midi = kept; continue; }
    const v = voicing.get(c.chord)!;
    const alt = [...v, ...v.map((m) => m + 12)].filter((m) => !rubs(m)).sort((a, b) => Math.abs(a - c.midi[0]) - Math.abs(b - c.midi[0]))[0];
    if (alt !== undefined) c.midi = [alt];
  }
}

/** Straight step position → swung step position. */
export function swung(at: number, swing: Song['swing']): number {
  const cell = swing.unit * 2;
  const base = Math.floor(at / cell) * cell;
  const p = (at - base) / cell;
  const r = swing.ratio;
  return base + cell * (p < 0.5 ? p * 2 * r : r + (p - 0.5) * 2 * (1 - r));
}
