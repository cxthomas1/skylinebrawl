/**
 * Proof-reads the songs without playing them: `npx vite-node tools/audio-notes.ts [song] [--table]`
 * Checks that bars add up, that every note belongs to its chord's scale, that nothing sustains a semitone against
 * something else, that the bass states the chord, and that the voicings move by step.
 */
import { compile, pitchClass, type CompiledSong, type Note } from '../src/audio/score';
import { SONGS, SUDDEN } from '../src/audio/songs';

const args = process.argv.slice(2).filter((a) => a !== '--');
const table = args.includes('--table');
const only = args.find((a) => !a.startsWith('-'));
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const nm = (m: number): string => NAMES[m % 12] + (Math.floor(m / 12) - 1);
const DEG = ['1', 'b9', '9', 'b3', '3', '11', '#11', '5', 'b13', '13', 'b7', '7'];

let bad = 0;
for (const [id, song] of Object.entries({ ...SONGS, sudden: SUDDEN })) {
  if (only && only !== id) continue;
  const c: CompiledSong = compile(song);
  const sec = (s: number): string => (s * c.step).toFixed(1);
  console.log(`\n═══ ${id}: ${song.bpm} bpm, ${c.end / 16} bars, intro ${sec(c.loopStart)} s + loop ${sec(c.end - c.loopStart)} s, ${c.notes.length} notes`);
  const where = (n: Note): string => {
    const start = c.chords.find((x) => x.section === n.section && x.at <= n.at && !c.chords.some((y) => y.section === n.section && y.at < x.at))!.at;
    return `${n.section} bar ${Math.floor((n.at - start) / 16) + 1} step ${(n.at - start) % 16}`;
  };

  // 1. Scale membership.
  for (const n of c.notes) {
    if (!n.midi.length) continue;
    const ch = song.chords[n.chord];
    const scale = new Set(ch.scale.split(' ').map(pitchClass));
    for (const m of n.midi) if (!scale.has(m % 12)) {
      const passing = (n.track === 'bass' && n.len <= 4) || n.len <= 2;
      if (!passing) bad++;
      console.log(`  ${passing ? 'passing ' : 'OUTSIDE '} ${n.track} ${nm(m)} (${DEG[(m - pitchClass(ch.root) + 120) % 12]}) len ${n.len} on ${n.chord}, ${where(n)}`);
    }
  }

  // 2. Sustained semitone / minor-ninth rubs between different tracks.
  const pitched = c.notes.filter((n) => n.midi.length && n.track !== 'hilead');
  const seen = new Set<string>();
  for (let i = 0; i < pitched.length; i++) {
    const a = pitched[i];
    for (let j = i + 1; j < pitched.length && pitched[j].at < a.at + a.len; j++) {
      const b = pitched[j];
      if (a.track === b.track) continue;
      const over = Math.min(a.at + a.len, b.at + b.len) - b.at;
      if (over < 3) continue;
      for (const x of a.midi) for (const y of b.midi) {
        const d = Math.abs(x - y);
        if (d === 1 || (d === 13 && Math.min(x, y) >= 48)) {
          const key = [a.track, b.track, nm(x), nm(y), a.chord, a.section].sort().join();
          if (seen.has(key)) continue;
          seen.add(key);
          console.log(`  rub ${d === 1 ? 'm2' : 'm9'} ${a.track} ${nm(x)} / ${b.track} ${nm(y)} for ${over} steps on ${a.chord}, ${where(b)}`);
        }
      }
    }
  }

  // 3. Bass on the first beat of each chord.
  for (const ch of c.chords) {
    const n = c.notes.find((k) => k.track === 'bass' && k.at === ch.at);
    if (n && n.midi[0] % 12 !== pitchClass(song.chords[ch.name].root)) console.log(`  bass ${nm(n.midi[0])} under ${ch.name} (${ch.section} step ${ch.at})`);
    if (!n) console.log(`  no bass on the first beat of ${ch.name} (${ch.section})`);
  }

  // 4. Voice leading.
  const moves: number[] = [];
  let worst = '';
  let worstMove = 0;
  for (let i = 1; i < c.chords.length; i++) {
    const v = (k: number): number[] => song.chords[c.chords[k].name].v.split(' ').map((p) => pitchClass(p.slice(0, -1)) + 12 * Number(p.slice(-1)));
    const p = v(i - 1), q = v(i);
    if (c.chords[i - 1].name === c.chords[i].name) continue;
    const biggest = Math.max(...p.map((x, k) => Math.abs(x - q[k])));
    moves.push(p.reduce((a, x, k) => a + Math.abs(x - q[k]), 0) / p.length);
    if (biggest > worstMove) { worstMove = biggest; worst = `${c.chords[i - 1].name}→${c.chords[i].name}`; }
  }
  console.log(`  voice leading: ${(moves.reduce((a, b) => a + b, 0) / moves.length).toFixed(2)} semitones per voice on average, biggest ${worstMove} (${worst})`);

  // 5. Melody range per track.
  for (const t of Object.keys(song.tracks)) {
    const ms = c.notes.filter((n) => n.track === t).flatMap((n) => n.midi);
    if (ms.length) console.log(`  ${t.padEnd(7)} ${String(ms.length).padStart(4)} notes  ${nm(Math.min(...ms))}..${nm(Math.max(...ms))}`);
  }

  if (table) {
    const leads = ['lead', 'mute', 'vibes', 'bell'].filter((t) => song.tracks[t]);
    for (const ch of c.chords) {
      const root = pitchClass(song.chords[ch.name].root);
      const row = leads.map((t) => c.notes.filter((n) => n.track === t && n.at >= ch.at && n.at < ch.at + ch.len)
        .map((n) => `${nm(n.midi[0])}(${DEG[(n.midi[0] - root + 120) % 12]})/${n.len}`).join(' ')).filter(Boolean).join('  ||  ');
      console.log(`  ${ch.section.padEnd(8)} ${ch.name.padEnd(8)} ${row}`);
    }
  }
}
console.log(bad ? `\n${bad} notes outside their chord scale` : '\nAll sustained notes belong to their chord.');
process.exitCode = bad ? 1 : 0;
