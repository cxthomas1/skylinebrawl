/**
 * Checks the voices without ears: `npx vite-node tools/audio-voices.ts`
 * Renders every one, then measures length, peak, broken samples, pitch along the way and where the formants sit.
 */
import { BANK_IDS, BANK_RATE as SR, bankSamples } from '../src/audio/bank';

/** Pitch by autocorrelation over 40 ms around `t`, looking between lo and hi. */
function pitchAt(b: Float32Array, t: number, lo: number, hi: number): number {
  const n = Math.floor(0.04 * SR), from = Math.max(0, Math.min(b.length - n * 2, Math.floor(t * SR) - n));
  const score: number[] = [];
  const first = Math.floor(SR / hi), last = Math.ceil(SR / lo);
  for (let lag = first; lag <= last; lag++) {
    let xy = 0, xx = 0, yy = 0;
    for (let i = from; i < from + n && i + lag < b.length; i++) { xy += b[i] * b[i + lag]; xx += b[i] * b[i]; yy += b[i + lag] * b[i + lag]; }
    score.push(xy / Math.sqrt(xx * yy + 1e-12));
  }
  // The shortest period that is nearly as good as the best one, or octaves below would win.
  const best = Math.max(...score);
  let k = score.findIndex((s, i) => s > best * 0.9 && s >= (score[i - 1] ?? -1) && s >= (score[i + 1] ?? -1));
  if (k < 0) k = score.indexOf(best);
  return SR / (first + k);
}
/** Strongest frequency between lo and hi in the average spectrum, smoothed so that single harmonics do not win. */
function formant(b: Float32Array, lo: number, hi: number): number {
  let best = 0, at = 0;
  for (let f = lo; f <= hi; f += 20) {
    let e = 0;
    for (let g = f - 80; g <= f + 80; g += 20) {
      let re = 0, im = 0;
      const w = (2 * Math.PI * g) / SR;
      for (let i = 0; i < b.length; i += 2) { re += b[i] * Math.cos(w * i); im += b[i] * Math.sin(w * i); }
      e += re * re + im * im;
    }
    if (e > best) { best = e; at = f; }
  }
  return at;
}

/** Speaking pitch: the search stays within reach of it, or a strong formant would be mistaken for the note. */
const NOTE: Record<string, number> = { ballast: 95, gavel: 130, fresnel: 190, tourbillon: 255, bid: 150 };
const LENGTH: Record<string, number> = { effort: 0.16, effort2: 0.19, hurt: 0.24, hurt2: 0.21, cry: 0.95, win: 0.5, once: 0.38, twice: 0.4, final: 0.78, fight: 0.4, sold: 0.4, call: 0.38 };
let bad = 0, total = 0, sec = 0;
console.log('voice'.padEnd(22) + ' sec   peak  rms dB  pitch at 20/40/60/80 %      formants      ms');
for (const id of BANK_IDS.filter((i) => i.includes('/'))) {
  const t0 = performance.now();
  const b = bankSamples(id);
  const ms = performance.now() - t0;
  total += ms;
  const s = b.length / SR, peak = b.reduce((m, x) => Math.max(m, Math.abs(x)), 0), nan = b.some((x) => !Number.isFinite(x));
  sec += s;
  const rms = 10 * Math.log10(b.reduce((q, x) => q + x * x, 0) / b.length);
  const F = NOTE[id.split('/')[0]], p = [0.2, 0.4, 0.6, 0.8].map((u) => pitchAt(b, u * s, F * 0.62, F * 2.3));
  const want = LENGTH[id.split('/')[1]];
  const wrong = [nan && 'NaN', (peak > 0.951 || peak < 0.9) && 'peak', Math.abs(s / want - 1) > 0.1 && 'length', Math.abs(b[0]) > 0.02 && 'click', Math.abs(b[b.length - 1]) > 0.02 && 'click'].filter(Boolean);
  if (wrong.length) bad++;
  console.log(id.padEnd(22) + s.toFixed(2) + '  ' + peak.toFixed(3) + rms.toFixed(1).padStart(7) + '   ' + p.map((x) => x.toFixed(0).padStart(4)).join(' ') + '    ' + [formant(b, 280, 950), formant(b, 960, 2300), formant(b, 2300, 3300)].join(' ').padEnd(16) + ms.toFixed(0).padStart(4) + (wrong.length ? '  WRONG: ' + wrong.join(', ') : ''));
}
console.log(`\n${sec.toFixed(1)} s of voices in ${total.toFixed(0)} ms, ${((sec * SR * 4) / 1e6).toFixed(1)} MB. ${bad ? bad + ' wrong' : 'All sound.'}`);
process.exitCode = bad ? 1 : 0;
