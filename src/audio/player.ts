/**
 * Plays a compiled song. The clock is the audio clock: `pump(until)` schedules every note that starts before `until`,
 * so the live game calls it with "now + a bit" from a timer and the offline renderer calls it once with the full length.
 */
import { INSTRUMENTS } from './instruments';
import type { Rig } from './rig';
import { compile, swung, type CompiledSong, type Note, type Song } from './score';

export interface Player {
  readonly song: CompiledSong;
  pump(until: number): void;
  /** 0..1, brings layered tracks in. `now` true = no glide. */
  intensity(v: number, now?: boolean): void;
  /** Fade out over `sec` and release everything. */
  stop(at: number, sec: number): void;
  solo(tracks: string[] | null): void;
}

const compiled = new Map<string, CompiledSong>();
export function getSong(song: Song): CompiledSong {
  let c = compiled.get(song.id);
  if (!c) { c = compile(song); compiled.set(song.id, c); }
  return c;
}

export function createPlayer(rig: Rig, song: Song, start: number, fadeIn = 0.02): Player {
  const { ctx } = rig;
  const c = getSong(song);
  const gain = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };

  const bus = gain(0);
  bus.gain.setValueAtTime(0, start);
  bus.gain.linearRampToValueAtTime(1, start + fadeIn);
  bus.connect(rig.music);
  const verb = gain(1);
  verb.connect(bus);
  // The room itself lives on the rig; this song only owns its send, faded together with the bus.
  const verbSend = gain(0);
  verbSend.gain.setValueAtTime(0, start);
  verbSend.gain.linearRampToValueAtTime(1, start + fadeIn);
  verbSend.connect(rig.musicVerb);

  // Tempo echo, dotted eighth, darker on each repeat.
  const echo = gain(1);
  const delay = ctx.createDelay(2);
  delay.delayTime.value = c.step * 3;
  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2600;
  const back = gain(0.34);
  const echoOut = gain(0.9);
  echo.connect(delay).connect(damp).connect(back).connect(delay);
  damp.connect(echoOut).connect(bus);

  interface Strip { input: GainNode; layer: GainNode; range?: [number, number]; level: number }
  const strips = new Map<string, Strip>();
  for (const [name, def] of Object.entries(song.tracks)) {
    const input = gain(def.gain);
    const layer = gain(def.layer ? 0 : 1);
    if (def.hp) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = def.hp;
      input.connect(hp).connect(layer);
    } else input.connect(layer);
    let tail: AudioNode = layer;
    if (def.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = def.pan;
      layer.connect(p);
      tail = p;
    }
    tail.connect(bus);
    if (def.verb) tail.connect(gain(def.verb)).connect(verbSend);
    if (def.echo) tail.connect(gain(def.echo)).connect(echo);
    strips.set(name, { input, layer, range: def.layer, level: def.layer ? 0 : 1 });
  }

  let next = 0;
  let lap = 0; // completed passes, in steps
  let dead = false;
  let seed = 1234567;
  const rnd = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
  const loopFrom = c.notes.findIndex((n) => n.at >= c.loopStart);
  const time = (n: Note): number => start + (swung(n.at, song.swing) + lap) * c.step;

  const play = (n: Note): void => {
    const s = strips.get(n.track)!;
    if (s.level <= 0.001) return;
    const def = song.tracks[n.track];
    // People, not machines: a few milliseconds and a little weight either way. The kick and bass stay on the grid.
    const tight = n.drum === 'kick' || n.track === 'bass';
    const t = time(n) + (tight ? 0 : (rnd() - 0.35) * 0.006);
    const end = start + (swung(n.at + n.len, song.swing) + lap) * c.step;
    INSTRUMENTS[def.inst](rig, s.input, {
      t: Math.max(t, start), dur: Math.max(0.03, (end - time(n)) * (def.gate ?? 0.92)),
      midi: n.midi, vel: Math.min(1, n.vel * (0.94 + rnd() * 0.12)), accent: n.accent, scoop: n.scoop, slide: n.slide, drum: n.drum, rnd: rnd(),
    });
  };

  return {
    song: c,
    pump(until) {
      if (dead) return;
      // If the timer was starved (background tab), skip what can no longer sound on time.
      const now = ctx.currentTime;
      for (let guard = 0; guard < 20000; guard++) {
        if (next >= c.notes.length) { next = loopFrom; lap += c.end - c.loopStart; }
        const n = c.notes[next];
        const t = time(n);
        if (t >= until) return;
        if (t > now - 0.03) play(n);
        next++;
      }
    },
    intensity(v, now = false) {
      for (const s of strips.values()) {
        if (!s.range) continue;
        const [lo, hi] = s.range;
        const x = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
        const level = x * x * (3 - 2 * x);
        if (Math.abs(level - s.level) < 0.001) continue;
        s.level = level;
        if (now) s.layer.gain.value = level;
        else {
          s.layer.gain.cancelScheduledValues(ctx.currentTime);
          s.layer.gain.setTargetAtTime(level, ctx.currentTime, 0.5);
        }
      }
    },
    stop(at, sec) {
      if (dead) return;
      dead = true;
      for (const g of [bus.gain, verbSend.gain]) {
        g.cancelScheduledValues(at);
        g.setValueAtTime(g.value || 1, at);
        g.linearRampToValueAtTime(0, at + sec);
      }
      if (typeof window !== 'undefined') setTimeout(() => { bus.disconnect(); verbSend.disconnect(); back.disconnect(); }, (at - ctx.currentTime + sec) * 1000 + 300);
    },
    solo(tracks) {
      for (const [name, s] of strips) s.input.gain.value = !tracks || tracks.includes(name) ? song.tracks[name].gain : 0;
    },
  };
}
