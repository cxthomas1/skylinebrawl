/**
 * The mixing desk. The same graph is built on a live AudioContext in the game and on an OfflineAudioContext in
 * tools/audio-render, so what is measured there is what plays here.
 *
 *   music → glue compressor → dip (KO, big hits) → low-pass (pause, stopped time) → music volume ┐
 *   sfx (+ short room) ───────────────────────────────────────────────────────────→ sfx volume ──┴→ limiter → clip guard → master → out
 *
 * The clip guard is a fixed curve whose highest output is 0.97, so nothing can ever exceed full scale.
 */
import { BANK_RATE, bankSamples, roomImpulse, whiteNoise, type BankId } from './bank';

export type WaveId = 'organ' | 'pulse' | 'reed' | 'vibes';

export interface Rig {
  ctx: BaseAudioContext;
  /** Phones: shorter rooms, no per-drum panning, fewer simultaneous effects. */
  lite: boolean;
  /** Inputs. */
  music: GainNode;
  musicVerb: GainNode;
  sfx: GainNode;
  sfxVerb: GainNode;
  /** Automation points. */
  dip: GainNode;
  tone: BiquadFilterNode;
  musicVol: GainNode;
  sfxVol: GainNode;
  master: GainNode;
  buffer(id: BankId): AudioBuffer;
  /** The same sound backwards. */
  reversed(id: BankId): AudioBuffer;
  noise(): AudioBuffer;
  wave(id: WaveId): PeriodicWave;
}

/**
 * Move a parameter at control rate (once per 128 samples) instead of every sample. For filter cut-offs and vibrato the
 * ear cannot tell, and filters stop recomputing their coefficients 48000 times a second, which phones notice.
 */
export function coarse(...params: AudioParam[]): void {
  for (const p of params) { try { p.automationRate = 'k-rate'; } catch { /* not supported here: exact is fine too */ } }
}

/** Volume slider (0..1) → gain. Squared so the middle of the slider sounds like the middle. */
export const taper = (v: number): number => { const c = Math.min(1, Math.max(0, v)); return c * c; };

/** Relative weight of the two groups when both sliders are equal. Tuned with tools/audio-render. */
export const MUSIC_TRIM = 0.42;
export const SFX_TRIM = 0.9;

function toBuffer(ctx: BaseAudioContext, channels: Float32Array[]): AudioBuffer {
  const b = ctx.createBuffer(channels.length, channels[0].length, BANK_RATE);
  channels.forEach((c, i) => b.getChannelData(i).set(c));
  return b;
}

/** Convolvers insist on the context's own sample rate (buffer sources do not), so stretch the room to fit. */
function roomBuffer(ctx: BaseAudioContext, sec: number, bright: number, seed: number): AudioBuffer {
  const k = BANK_RATE / ctx.sampleRate;
  const src = roomImpulse(sec, bright, seed);
  const b = ctx.createBuffer(2, Math.floor(src[0].length / k), ctx.sampleRate);
  src.forEach((s, c) => {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const x = i * k, i0 = Math.floor(x);
      d[i] = (s[i0] + ((s[i0 + 1] ?? 0) - s[i0]) * (x - i0)) * k;
    }
  });
  return b;
}

function clipCurve(): Float32Array<ArrayBuffer> {
  const n = 4097;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    // Straight up to 0.7, then bends towards 0.97.
    const y = a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27);
    c[i] = Math.sign(x) * y;
  }
  return c;
}

export function createRig(ctx: BaseAudioContext, lite = false): Rig {
  const gain = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };

  const master = gain(1);
  master.connect(ctx.destination);
  const guard = ctx.createWaveShaper();
  guard.curve = clipCurve();
  guard.connect(master);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -7;
  limiter.knee.value = 5;
  limiter.ratio.value = 16;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  // Browsers add make-up gain to compressors; take most of it back.
  const trim = gain(0.82);
  limiter.connect(trim).connect(guard);

  const musicVol = gain(1);
  const sfxVol = gain(1);
  musicVol.connect(limiter);
  sfxVol.connect(limiter);

  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 20000;
  tone.Q.value = 0.5;
  const dip = gain(1);
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -16;
  glue.knee.value = 10;
  glue.ratio.value = 2.4;
  glue.attack.value = 0.012;
  glue.release.value = 0.18;
  const music = gain(1);
  music.connect(glue);
  glue.connect(dip).connect(tone).connect(musicVol);

  const verb = (sec: number, bright: number, seed: number, level: number, to: AudioNode): GainNode => {
    const input = gain(1);
    const conv = ctx.createConvolver();
    conv.normalize = false;
    conv.buffer = roomBuffer(ctx, sec, bright, seed);
    input.connect(conv).connect(gain(level)).connect(to);
    return input;
  };
  const musicVerb = verb(lite ? 0.8 : 1.5, 5200, 71, 0.8, music);
  const sfx = gain(1);
  sfx.connect(sfxVol);
  const sfxVerb = verb(lite ? 0.6 : 1.1, 6500, 81, 0.75, sfx);

  const buffers = new Map<string, AudioBuffer>();
  const cached = (key: string, make: () => Float32Array[]): AudioBuffer => {
    let b = buffers.get(key);
    if (!b) { b = toBuffer(ctx, make()); buffers.set(key, b); }
    return b;
  };
  const waves = new Map<WaveId, PeriodicWave>();
  const HARM: Record<WaveId, number[]> = {
    organ: [0, 0.9, 0.55, 0.42, 0.3, 0, 0.14, 0, 0.12],
    pulse: [0], // filled below: 18 % duty
    reed: [0, 1, 0.42, 0.62, 0.3, 0.36, 0.2, 0.2, 0.11, 0.1, 0.06, 0.05],
    vibes: [0, 1, 0.05, 0.03, 0.16],
  };
  for (let k = 1; k < 48; k++) HARM.pulse[k] = (2 / (k * Math.PI)) * Math.sin(Math.PI * k * 0.18) * 1.6;

  return {
    ctx, lite, music, musicVerb, sfx, sfxVerb, dip, tone, musicVol, sfxVol, master,
    buffer: (id) => cached(id, () => [bankSamples(id)]),
    reversed: (id) => cached(id + '<', () => [bankSamples(id).slice().reverse()]),
    noise: () => cached('white', () => [whiteNoise()]),
    wave(id) {
      let w = waves.get(id);
      if (!w) {
        const h = HARM[id];
        const imag = new Float32Array(h);
        w = ctx.createPeriodicWave(new Float32Array(h.length), imag, { disableNormalization: false });
        waves.set(id, w);
      }
      return w;
    },
  };
}
