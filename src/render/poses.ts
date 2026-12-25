/**
 * Key poses. States that loop are functions of time or distance; attacks are three keys (windup, strike, follow) that the
 * animator times from the move's own frame data. See rig.ts for the authoring conventions.
 *
 * Attack clips: punch hook uppercut lowpoke kick highkick backkick sweep overhead thrust swing swingup swingback stomp spin
 * splitkick shoulder slide airpunch airup airdown castfwd castup castdown throwfwd throwback throwup throwdown brace grab
 * plunge coil whirl stance rewind ult. Unknown names fall back to `punch` or `kick` by limb.
 */
import { apply, K, P, type Pose, type PoseSpec } from './rig';

export type Face = 'neutral' | 'effort' | 'hurt' | 'smug' | 'dizzy' | 'calm' | 'shout';

export interface Clip {
  w: Pose; s: Pose; f: Pose;
  /** Limb the clip was authored for; when the move strikes with the opposite one, sides are swapped. */
  by: 'handF' | 'handB' | 'footF' | 'footB' | 'prop' | 'none';
  /** Turns: 'yaw' spins about the vertical, 'roll' flips in the picture plane. */
  axis: 'yaw' | 'roll';
  /** Smear width multiplier. 0 = no smear. */
  smear: number;
  /** Feet are authored for the air, so do not override them when airborne. */
  air: boolean;
  face: Face;
}

export const clip = (w: PoseSpec, s: PoseSpec, f: PoseSpec, o: Partial<Clip> = {}): Clip => {
  const W = P(w), S = P(s), F = P(s);
  apply(F, f);
  return { w: W, s: S, f: F, by: 'handF', axis: 'yaw', smear: 1, air: false, face: 'effort', ...o };
};

const c = clip;

/** Feet tucked for airborne clips. */
const AIR: PoseSpec = { hy: 1, fF: [-0.3, 0.2], fB: [0.2, 0.34], aF: 40, aB: 20 };

export const CLIPS: Record<string, Clip> = {
  punch: c(
    { hx: -0.05, hy: 0.88, lean: -6, tw: -0.9, htw: -0.2, hF: [-0.42, -0.3], hB: [0.62, -0.12], pa: 100, head: 4 },
    { hx: 0.12, hy: 0.86, lean: 15, tw: 1, htw: 0.35, hF: [1, 0], hB: [-0.1, -0.45], fF: [-0.38, 0], aF: 30, fB: [0.42, 0], pa: 104 },
    { hF: [0.62, -0.2], lean: 9, tw: 0.6 }),
  hook: c(
    { hx: -0.06, hy: 0.84, lean: -8, bend: -4, tw: -1, hF: [-0.72, 0.02], hB: [0.55, 0], pa: 140, head: 6 },
    { hx: 0.14, hy: 0.84, lean: 14, bend: 6, tw: 1, htw: 0.5, hF: [0.85, 0.12], hB: [-0.35, -0.5], fF: [-0.4, 0], aF: 35, fB: [0.4, 0], pa: 88 },
    { hF: [0.35, -0.12], lean: 18, tw: 1.1, pa: 60 }, { smear: 1.2 }),
  uppercut: c(
    { hx: -0.04, hy: 0.62, lean: 20, bend: 8, tw: -0.7, hF: [-0.15, -0.95], hB: [0.45, 0.1], fF: [-0.34, 0], aF: 20, fB: [0.3, 0], pa: -60, head: -6 },
    { hx: 0.1, hy: 1.06, lean: -8, bend: -8, tw: 0.9, htw: 0.4, hF: [0.45, 0.9], hB: [-0.2, -0.75], fF: [-0.28, 0.02], aF: 50, fB: [0.2, 0], aB: 20, pa: 95, head: -14 },
    { hF: [0.12, 1], lean: -12 }, { smear: 1.25 }),
  lowpoke: c(
    { hx: -0.06, hy: 0.56, lean: 22, tw: -0.8, hF: [-0.4, -0.25], hB: [0.5, -0.2], fF: [-0.4, 0], aF: 25, fB: [0.32, 0], pa: 10 },
    { hx: 0.06, hy: 0.5, lean: 38, tw: 0.9, hF: [0.85, -0.5], hB: [-0.35, -0.3], fF: [-0.55, 0], aF: 40, fB: [0.38, 0], pa: -12, head: -18 },
    { hF: [0.5, -0.55], lean: 28 }),
  kick: c(
    { hx: -0.02, hy: 0.93, lean: -6, tw: -0.4, htw: -0.2, hF: [-0.15, -0.35], hB: [0.55, -0.1], fF: [0.12, 0.42], aF: 20, fB: [0.06, 0], pa: 95 },
    { hx: 0.06, hy: 0.95, lean: -26, bend: 12, tw: -0.5, htw: 0.9, hF: [-0.55, -0.45], hB: [0.35, 0.05], fF: [1, 0.72], aF: -62, fB: [-0.04, 0], aB: 12, pa: 120, head: 14 },
    { fF: [0.6, 0.35], aF: -15, lean: -12 }, { by: 'footF' }),
  highkick: c(
    { hx: -0.04, hy: 0.86, lean: 6, tw: 0.3, htw: -0.3, hF: [0.1, -0.4], hB: [0.45, -0.1], fF: [-0.4, 0.12], aF: 45, fB: [0.1, 0], pa: 80 },
    { hx: 0.04, hy: 1, lean: -40, bend: 14, tw: -0.7, htw: 0.9, hF: [-0.7, -0.4], hB: [0.1, -0.2], fF: [0.7, 1.3], aF: -100, fB: [-0.02, 0], aB: 25, pa: 150, head: 22 },
    { fF: [0.75, 0.55], aF: -30, lean: -16 }, { by: 'footF', smear: 1.3 }),
  backkick: c(
    { hx: 0.04, hy: 0.84, lean: 18, tw: 0.4, hF: [0.3, -0.3], hB: [0.4, -0.3], fF: [0.16, 0.4], aF: 10, fB: [0.06, 0], pa: 60, head: -10 },
    { hx: -0.02, hy: 0.93, lean: 52, bend: -12, tw: 0.4, htw: -0.6, hF: [0.55, -0.45], hB: [0.5, -0.2], fF: [-1, 0.75], aF: 80, fB: [0.06, 0], aB: 8, pa: 20, head: -42 },
    { fF: [-0.5, 0.3], aF: 50, lean: 26 }, { by: 'footF' }),
  sweep: c(
    { hx: -0.04, hy: 0.5, lean: 16, tw: 0.4, hF: [-0.4, -0.5], hB: [0.3, -0.6], fF: [-0.45, 0.04], aF: 30, fB: [0.12, 0], pa: 120 },
    { hx: -0.06, hy: 0.36, lean: -24, bend: 10, tw: -0.6, htw: 0.8, hF: [-0.75, -0.62], hB: [0.3, -0.2], fF: [1.02, 0.04], aF: -38, fB: [0.1, 0], aB: 18, pa: 160, head: 18 },
    { fF: [0.6, 0.03], aF: -10 }, { by: 'footF', smear: 1.2 }),
  overhead: c(
    { hx: -0.08, hy: 0.96, lean: -20, bend: -8, tw: -0.5, hF: [-0.3, 0.85], hB: [0.1, 0.9], fF: [-0.34, 0], fB: [0.22, 0.06], aB: -14, pa: 145, two: 1, head: 6 },
    { hx: 0.16, hy: 0.74, lean: 34, bend: 12, tw: 0.8, htw: 0.3, hF: [0.8, -0.25], hB: [0.7, -0.2], fF: [-0.44, 0], aF: 35, fB: [0.42, 0], pa: -22, two: 1, head: -16 },
    { hy: 0.7, hF: [0.62, -0.62], pa: -36 }, { by: 'prop', smear: 1.4 }),
  thrust: c(
    { hx: -0.14, hy: 0.84, lean: -8, tw: -0.95, hF: [-0.55, -0.22], hB: [0.62, 0], fF: [-0.34, 0], fB: [0.26, 0], pa: 4, head: 6 },
    { hx: 0.24, hy: 0.7, lean: 22, tw: 1, htw: 0.4, hF: [1, 0], hB: [-0.62, 0.15], fF: [-0.56, 0], aF: 38, fB: [0.6, 0], aB: -4, pa: 0, head: -8 },
    { hF: [0.7, -0.1], lean: 14, hx: 0.16 }, { by: 'prop', smear: 1.05 }),
  swing: c(
    { hx: -0.1, hy: 0.84, lean: -8, bend: -8, tw: -1, htw: -0.3, hF: [-0.65, -0.1], hB: [0.3, -0.35], pa: 178, two: 0.7, head: 8 },
    { hx: 0.14, hy: 0.82, lean: 16, bend: 8, tw: 1, htw: 0.5, hF: [0.85, -0.08], hB: [0.5, -0.35], fF: [-0.42, 0], aF: 35, fB: [0.42, 0], pa: -2, two: 0.7, head: -4 },
    { hF: [0.35, -0.5], pa: -70, lean: 20, tw: 1.1 }, { by: 'prop', smear: 1.35 }),
  swingup: c(
    { hx: -0.08, hy: 0.62, lean: 20, tw: -0.9, hF: [-0.5, -0.75], hB: [0.2, -0.7], fF: [-0.36, 0], fB: [0.34, 0], pa: -145, two: 0.6, head: -8 },
    { hx: 0.06, hy: 1.02, lean: -10, bend: -8, tw: 0.8, htw: 0.3, hF: [0.35, 0.85], hB: [0.1, 0.4], fF: [-0.3, 0], aF: 40, fB: [0.24, 0], pa: 70, two: 0.6, head: -18 },
    { hF: [-0.1, 0.98], pa: 125, lean: -14 }, { by: 'prop', smear: 1.4 }),
  swingback: c(
    { hx: 0.06, hy: 0.86, lean: 10, tw: 0.8, hF: [0.55, 0.1], hB: [0.45, -0.2], pa: 50, head: -4 },
    { hx: -0.1, hy: 0.86, lean: -16, bend: -6, tw: -1, hF: [-0.95, 0.02], hB: [0.5, -0.1], fF: [-0.42, 0], fB: [0.36, 0], aB: -10, pa: 180, head: -12 },
    { hF: [-0.6, -0.5], pa: 230 }, { by: 'prop', smear: 1.3 }),
  stomp: c(
    { hx: 0, hy: 1.02, lean: -8, tw: -0.2, htw: 0.4, hF: [-0.55, 0.2], hB: [0.5, 0.3], fF: [0.2, 0.75], aF: -18, fB: [-0.06, 0], aB: 14, pa: 120, head: 10 },
    { hx: 0.08, hy: 0.72, lean: 26, bend: 8, tw: 0.4, htw: 0.6, hF: [-0.62, -0.25], hB: [0.35, -0.75], fF: [0.42, 0], aF: 0, fB: [-0.34, 0], aB: 30, pa: 150, head: -4 },
    { hy: 0.78 }, { by: 'footF', smear: 1.2 }),
  spin: c(
    { hx: 0, hy: 0.74, lean: 8, tw: -1, hF: [-0.6, -0.15], hB: [-0.1, -0.35], pa: 170, head: -4 },
    { hx: 0, hy: 0.86, lean: 6, tw: 0.5, hF: [0.95, 0], hB: [-0.9, 0.05], fF: [-0.26, 0], aF: 20, fB: [0.26, 0], pa: 2 },
    { hF: [0.5, -0.4], hB: [-0.4, -0.5], pa: -30 }, { by: 'prop', smear: 1.1 }),
  splitkick: c(
    { hx: 0, hy: 0.7, lean: 8, hF: [-0.2, -0.3], hB: [0.3, -0.3], fF: [-0.12, 0.16], fB: [0.14, 0.16], aF: 20, aB: 10, pa: 90 },
    { hx: 0, hy: 0.7, lean: 0, tw: -0.2, hF: [-0.6, 0.55], hB: [0.6, 0.55], fF: [-0.95, 0.42], fB: [0.95, 0.42], aF: 45, aB: -45, pa: 120, head: -4 },
    { fF: [-0.5, 0.1], fB: [0.5, 0.1] }, { by: 'footB', air: true }),
  shoulder: c(
    { hx: -0.12, hy: 0.78, lean: 2, tw: -0.5, hF: [-0.3, -0.5], hB: [0.4, -0.25], pa: 160, head: -4 },
    { hx: 0.26, hy: 0.72, lean: 40, tw: 1.1, htw: 0.6, hF: [-0.12, -0.62], hB: [-0.5, -0.2], fF: [-0.62, 0], aF: 45, fB: [0.42, 0], pa: 165, head: -22 },
    { lean: 28, hx: 0.16 }, { by: 'none', smear: 0 }),
  slide: c(
    { hx: -0.06, hy: 0.56, lean: -4, hF: [-0.3, -0.4], hB: [0.4, -0.2], fF: [0.3, 0.12], fB: [-0.2, 0], pa: 150 },
    { hx: -0.1, hy: 0.24, lean: -48, bend: 16, tw: -0.5, htw: 0.7, hF: [-0.7, -0.35], hB: [0.3, 0.2], fF: [0.98, 0.05], aF: -55, fB: [0.42, 0.02], aB: 0, pa: 170, head: 38 },
    { hy: 0.3 }, { by: 'footF', smear: 0.8 }),
  airpunch: c(
    { ...AIR, lean: -8, tw: -0.9, hF: [-0.45, 0.05], hB: [0.6, 0], pa: 110, head: 6 },
    { ...AIR, lean: 24, tw: 1, hF: [1, -0.1], hB: [-0.3, -0.45], fF: [-0.5, 0.3], fB: [0.05, 0.42], aF: 60, aB: 45, pa: 30, head: -10 },
    { hF: [0.55, -0.4], lean: 14 }, { air: true, smear: 1.15 }),
  airup: c(
    { ...AIR, hy: 0.94, lean: 14, bend: 6, tw: -0.7, hF: [-0.3, -0.8], hB: [0.3, -0.5], pa: -80, two: 0.4, head: -14 },
    { ...AIR, lean: -8, bend: -10, tw: 0.7, hF: [0.15, 1], hB: [-0.35, -0.55], fF: [-0.2, 0.05], fB: [0.16, 0.36], aF: 60, aB: 45, pa: 88, two: 0.2, head: -26 },
    { hF: [-0.3, 0.8], pa: 130 }, { by: 'prop', air: true, axis: 'roll', smear: 1.3 }),
  airdown: c(
    { ...AIR, lean: 6, tw: -0.3, hF: [-0.1, 0.95], hB: [0.35, 0.6], fF: [-0.1, 0.5], fB: [0.22, 0.6], pa: 110, two: 0.6, head: 14 },
    { ...AIR, lean: 24, bend: 10, tw: 0.4, hF: [0.25, -1], hB: [0.3, -0.7], fF: [-0.5, 0.55], fB: [-0.1, 0.62], aF: 65, aB: 60, pa: -88, two: 0.6, head: 14 },
    { hF: [0.05, -0.9] }, { by: 'prop', air: true, axis: 'roll', smear: 1.2 }),
  castfwd: c(
    { hx: -0.08, hy: 0.88, lean: -8, tw: -0.7, hF: [-0.35, 0.2], hB: [0.35, 0.05], pa: 100, head: 4 },
    { hx: 0.1, hy: 0.84, lean: 12, tw: 0.9, htw: 0.2, hF: [0.95, 0.12], hB: [-0.5, -0.3], fF: [-0.38, 0], aF: 25, fB: [0.38, 0], pa: 8, head: -4 },
    { hF: [0.72, 0.02] }, { by: 'prop', smear: 0 }),
  castup: c(
    { hx: 0, hy: 0.7, lean: 14, tw: -0.4, hF: [0.1, -0.8], hB: [0.35, -0.5], pa: -40, head: -6 },
    { hx: 0.02, hy: 1.05, lean: -6, bend: -6, tw: 0.4, hF: [0.18, 1], hB: [-0.45, -0.55], fF: [-0.2, 0], aF: 35, fB: [0.2, 0], aB: 10, pa: 88, head: -24 },
    { hF: [0.2, 0.85] }, { by: 'prop', smear: 0 }),
  castdown: c(
    { hx: -0.02, hy: 0.98, lean: -8, tw: -0.3, hF: [0.1, 0.85], hB: [0.3, 0.7], pa: 95, two: 0.8, head: 8 },
    { hx: 0.04, hy: 0.6, lean: 22, bend: 8, tw: 0.4, hF: [0.4, -0.5], hB: [0.45, -0.3], fF: [-0.46, 0], aF: 40, fB: [0.32, 0], pa: -88, two: 0.8, head: -4 },
    { hy: 0.66 }, { by: 'prop', smear: 0 }),
  throwfwd: c(
    { hx: -0.12, hy: 0.84, lean: -10, tw: -0.5, hF: [0.2, -0.2], hB: [0.4, -0.1], pa: 150 },
    { hx: 0.18, hy: 0.8, lean: 24, tw: 0.8, htw: 0.3, hF: [0.95, 0.05], hB: [0.9, 0.05], fF: [-0.5, 0], aF: 40, fB: [0.46, 0], pa: 128 },
    { hF: [0.7, -0.15], hB: [0.6, -0.15] }, { smear: 1 }),
  throwback: c(
    { hx: 0.08, hy: 0.7, lean: 18, tw: 0.6, hF: [0.65, -0.35], hB: [0.7, -0.3], pa: 60 },
    { hx: -0.08, hy: 0.84, lean: -44, bend: -14, tw: -0.6, hF: [-0.55, 0.75], hB: [-0.3, 0.9], fF: [-0.4, 0], fB: [0.42, 0.04], aB: -22, pa: 150, head: 10 },
    { hF: [-0.85, 0.1], hB: [-0.6, 0.35], lean: -28 }, { smear: 1.2 }),
  throwup: c(
    { hx: 0, hy: 0.6, lean: 18, tw: 0.2, hF: [0.5, -0.6], hB: [0.55, -0.55], pa: 40, head: -8 },
    { hx: 0.02, hy: 1.06, lean: -10, bend: -6, hF: [0.25, 1], hB: [0.35, 0.98], fF: [-0.24, 0], aF: 40, fB: [0.22, 0], aB: 20, pa: 100, head: -26 },
    { hF: [0.3, 0.8], hB: [0.4, 0.75] }, { smear: 1.1 }),
  throwdown: c(
    { hx: 0, hy: 1.02, lean: -10, tw: -0.2, hF: [0.3, 0.75], hB: [0.45, 0.75], fB: [0.24, 0.08], pa: 120 },
    { hx: 0.1, hy: 0.58, lean: 46, bend: 10, tw: 0.4, hF: [0.42, -0.85], hB: [0.5, -0.8], fF: [-0.44, 0], aF: 35, fB: [0.4, 0], pa: 30, head: -14 },
    { hy: 0.64 }, { smear: 1.1 }),
  brace: c( // lamp thrown up overhead, feet wide
    { hx: -0.02, hy: 0.7, lean: 14, tw: -0.2, hF: [0.3, -0.5], hB: [0.45, -0.3], pa: 70, two: 1 },
    { hx: 0, hy: 0.82, lean: -6, tw: 0.1, hF: [0.78, 0.3], hB: [0.8, 0.1], fF: [-0.42, 0], fB: [0.4, 0], pa: 90, two: 1, head: -12 },
    {}, { by: 'none', smear: 0, face: 'shout' }),
  grab: c(
    { hx: -0.06, hy: 0.86, lean: -2, tw: -0.3, hF: [-0.3, -0.3], hB: [-0.05, -0.2], pa: 140, head: 4 },
    { hx: 0.16, hy: 0.8, lean: 26, tw: -0.2, hF: [-0.4, -0.35], hB: [1, 0.02], fF: [-0.46, 0], aF: 35, fB: [0.42, 0], pa: 150, head: -12 },
    { hB: [0.62, -0.05], lean: 14 }, { by: 'handB', smear: 0.7 }),
  plunge: c(
    { ...AIR, hy: 0.9, lean: 8, tw: -0.2, hF: [0.1, 0.9], hB: [0.3, 0.8], fF: [-0.12, 0.5], fB: [0.14, 0.55], pa: 95, two: 1, head: 8 },
    { ...AIR, hy: 1.02, lean: 12, bend: 10, tw: 0.2, hF: [0.35, -0.8], hB: [0.4, -0.5], fF: [-0.38, 0.62], fB: [-0.12, 0.72], aF: 70, aB: 60, pa: -90, two: 1, head: 10 },
    { hy: 0.8 }, { by: 'prop', air: true, smear: 1 }),
  coil: c(
    { hx: 0, hy: 0.42, lean: 26, bend: 16, tw: -0.4, hF: [-0.1, -0.6], hB: [0.35, -0.6], fF: [-0.24, 0], aF: 20, fB: [0.2, 0], pa: 30, head: -6 },
    { hx: 0, hy: 1.08, lean: 2, bend: -4, tw: 0.5, hF: [0.12, 1], hB: [-0.2, -0.9], fF: [-0.12, 0], aF: 65, fB: [0.06, 0.2], aB: 60, pa: 88, head: -26 },
    { hF: [0.3, 0.8], fF: [-0.3, 0.12], fB: [0.12, 0.3] }, { by: 'prop', axis: 'yaw', air: true, smear: 1 }),
  whirl: c(
    { hx: -0.04, hy: 0.84, lean: -4, tw: -0.4, hF: [-0.1, 0.8], hB: [0.5, 0.05], pa: 100, head: -4 },
    { hx: 0.02, hy: 0.86, lean: 4, tw: 0.2, hF: [0.12, 0.92], hB: [0.5, -0.1], fF: [-0.36, 0], fB: [0.36, 0], pa: 20, head: -4 },
    {}, { by: 'prop', smear: 1.2 }),
  stance: c(
    { hx: -0.02, hy: 0.94, lean: -2, tw: -0.2, hF: [0.2, -0.4], hB: [0.4, 0], pa: 100, head: 2 },
    { hx: 0, hy: 0.96, lean: -5, tw: -0.1, hF: [0.92, -0.2], hB: [-0.15, -0.5], fF: [-0.2, 0], fB: [0.2, 0], pa: 92, head: -4 },
    {}, { by: 'none', smear: 0, face: 'smug' }),
  rewind: c(
    { hx: 0, hy: 0.88, lean: 6, bend: 6, tw: 0.2, hF: [0.32, 0.5], hB: [0.25, -0.35], pa: 120, head: 8 },
    { hx: 0, hy: 1, lean: -10, bend: -10, tw: -0.4, hF: [-0.5, 0.75], hB: [0.6, 0.6], fF: [-0.12, 0.12], aF: 55, fB: [0.1, 0.24], aB: 45, pa: 150, head: -16 },
    { hy: 0.9 }, { by: 'none', smear: 0, face: 'smug' }),
  ult: c(
    { hx: 0, hy: 0.72, lean: 16, bend: 8, tw: -0.3, hF: [0.15, -0.5], hB: [0.3, -0.5], pa: -30, head: 6 },
    { hx: 0.02, hy: 1.04, lean: -10, bend: -10, tw: -0.1, hF: [-0.05, 1], hB: [0.7, 0.5], fF: [-0.34, 0], fB: [0.34, 0], pa: 86, head: -20 },
    {}, { by: 'none', smear: 0, face: 'shout' }),
};

/** The same clip name struck with a different part of the body needs its own keys. */
const VARIANTS: Record<string, Clip> = {
  'poke:prop': c(
    { hx: -0.08, hy: 0.9, lean: -4, tw: -0.8, hF: [-0.35, -0.35], hB: [0.45, -0.25], pa: 10, head: 2 },
    { hx: 0.12, hy: 0.86, lean: 12, tw: 0.8, htw: 0.2, hF: [0.55, -0.15], hB: [-0.15, -0.5], fF: [-0.36, 0], aF: 28, fB: [0.4, 0], pa: 0, head: -4 },
    { hF: [0.3, -0.2] }, { by: 'prop', smear: 0.8 }),
  'sweep:prop': c(
    { hx: -0.08, hy: 0.6, lean: 20, tw: -0.9, htw: -0.2, hF: [-0.55, -0.55], hB: [0.45, -0.35], fF: [-0.38, 0], aF: 18, fB: [0.34, 0], pa: -166, head: -8 },
    { hx: 0.08, hy: 0.5, lean: 26, tw: 0.9, htw: 0.4, hF: [0.75, -0.7], hB: [0.1, -0.35], fF: [-0.56, 0], aF: 38, fB: [0.44, 0], pa: -5, head: -14 },
    { hF: [0.3, -0.55], pa: 24, tw: 1.1 }, { by: 'prop', smear: 1.15 }),
  'stomp:prop': c(
    { hx: -0.04, hy: 1.02, lean: -14, bend: -6, tw: -0.4, hF: [-0.1, 0.95], hB: [0.2, 0.9], fF: [-0.24, 0], fB: [0.3, 0.3], aB: -12, pa: 120, two: 1, head: 8 },
    { hx: 0.12, hy: 0.6, lean: 36, bend: 10, tw: 0.6, hF: [0.6, -0.5], hB: [0.6, -0.4], fF: [-0.5, 0], aF: 35, fB: [0.46, 0], pa: -42, two: 1, head: -16 },
    { hy: 0.64 }, { by: 'prop', smear: 1.4 }),
  'highkick:hand': c(
    { hx: -0.02, hy: 0.76, lean: 14, tw: 0.5, hF: [-0.45, -0.35], hB: [0.35, -0.7], fF: [-0.32, 0], fB: [0.28, 0], pa: 142, head: -6 },
    { hx: 0.04, hy: 1.04, lean: -8, bend: -8, tw: -0.4, hF: [-0.5, -0.5], hB: [0.3, 1], fF: [-0.26, 0], aF: 35, fB: [0.22, 0], aB: 12, pa: 160, head: -22 },
    { hB: [-0.1, 0.9] }, { by: 'handB', smear: 1.2 }),
  'airup:foot': c(
    { ...AIR, hy: 0.92, lean: 18, bend: 10, htw: -0.2, hF: [0.1, -0.7], hB: [0.4, -0.6], fF: [-0.3, 0.4], fB: [0.1, 0.4], pa: 200, head: -8 },
    { ...AIR, hy: 1.1, hx: -0.1, lean: -72, bend: 10, tw: -0.4, htw: 0.7, hF: [-0.6, -0.55], hB: [-0.1, -0.8], fF: [0.4, 1.8], aF: -70, fB: [0.3, 0.75], aB: 10, pa: 212, head: 44 },
    { fF: [0.7, 1.0], aF: -30, lean: -36 }, { by: 'footF', air: true, smear: 1.3 }),
  /** Swept along the floor rather than round the shoulders. */
  'spinlow:prop': c(
    { hx: -0.04, hy: 0.56, lean: 16, tw: -0.9, hF: [-0.75, -0.55], hB: [0.4, -0.3], fF: [-0.34, 0], aF: 15, fB: [0.34, 0], pa: -168, head: -8 },
    { hx: 0.02, hy: 0.52, lean: 22, tw: 0.7, hF: [0.8, -0.62], hB: [-0.7, 0.2], fF: [-0.44, 0], aF: 30, fB: [0.4, 0], pa: -10, head: -14 },
    { hF: [0.45, -0.6], hB: [-0.4, -0.2], pa: -20 }, { by: 'prop', smear: 1.1 }),
  'spin:foot': c(
    { ...AIR, hy: 0.86, lean: 14, tw: -0.8, hF: [0.1, -0.5], hB: [-0.1, -0.5], fF: [0, 0.35], fB: [0.12, 0.4], pa: 150, head: -4 },
    { ...AIR, hy: 1.02, lean: -10, tw: -0.4, htw: 0.7, hF: [-0.85, 0.25], hB: [0.55, 0.5], fF: [1.02, 0.86], aF: -58, fB: [-0.04, 0.14], aB: 70, pa: 168, head: 4 },
    { fF: [0.6, 0.5] }, { by: 'footF', air: true, smear: 1.1 }),
  'lowpoke:foot': c(
    { hx: -0.04, hy: 0.74, lean: 6, hF: [-0.3, -0.3], hB: [0.4, -0.2], fF: [-0.1, 0.3], aF: 10, fB: [0.1, 0], pa: 150 },
    { hx: -0.04, hy: 0.74, lean: -20, bend: 8, tw: -0.4, htw: 0.7, hF: [-0.5, -0.1], hB: [0.35, 0], fF: [1.15, 0.06], aF: -30, fB: [-0.1, 0], aB: 10, pa: 150, head: 10 },
    { fF: [0.6, 0.05], aF: -8 }, { by: 'footF' }),
  /** After Haul Swing lets go: the empty hand follows the anchor out. */
  'whirl:gone': c(
    { hx: 0.04, hy: 0.84, lean: 4, tw: 0.2, hF: [0.12, 0.92], hB: [0.5, -0.1], pa: 20 },
    { hx: 0.18, hy: 0.76, lean: 28, tw: 1, htw: 0.4, hF: [1, 0.12], hB: [-0.6, -0.1], fF: [-0.5, 0], aF: 38, fB: [0.48, 0], pa: 0, head: -14 },
    { hF: [0.7, 0] }, { by: 'none', smear: 0 }),
};

/** `y` = height of the first hitbox, so one name can be a standing or a crouching jab. */
export function clipFor(name: string, limb: string, y = 0): Clip {
  const kind = limb.startsWith('foot') ? 'foot' : limb.startsWith('hand') ? 'hand' : limb;
  if (name === 'lowpoke' && kind === 'prop' && y < -50) name = 'poke';
  if (name === 'spin' && kind === 'prop' && y > -40) name = 'spinlow';
  const v = VARIANTS[`${name}:${kind}`]; if (v) return v;
  return CLIPS[name] ?? (limb.startsWith('foot') ? CLIPS.kick : limb === 'prop' ? CLIPS.swing : limb === 'none' ? CLIPS.stance : CLIPS.punch);
}

// ───────────────────────────── states ─────────────────────────────

/** Per-fighter personality. Anything missing falls back to the shared pose. */
export interface Style {
  idle: PoseSpec;
  /** Breathing depth (hip dip) and period in ticks. */
  breath: number; breathT: number;
  /** Extra idle life, called with the time in ticks after breathing is applied. */
  idleFn?: (p: Pose, t: number) => void;
  walk?: PoseSpec; run?: PoseSpec;
  stride: number;     // walk stride length in hip heights
  runStride: number;
  bounce: number;
  crouch?: PoseSpec;
  rise?: PoseSpec; fall?: PoseSpec; helpless?: PoseSpec;
  shield?: PoseSpec; dizzy?: PoseSpec;
  hold?: PoseSpec;
  /** Clips this body needs its own keys for, by clip name. */
  clips?: Record<string, Clip>;
  /** t = 0 to 60 ticks, n = how many times this match. */
  taunt: (p: Pose, t: number, n: number) => void;
  win: (p: Pose, t: number) => void;
  lose: (p: Pose, t: number) => void;
  respawn?: PoseSpec;
  /** Air jump flourish: 'flip' somersault, 'twirl' about the vertical, 'cannon' tuck. */
  airJump: 'flip' | 'twirl' | 'cannon';
  /** Prop angle while running and in the air. */
  carry: number; carryAir: number;
}

export const S = {
  crouch: P({ hx: -0.04, hy: 0.48, lean: 24, bend: 10, tw: -0.2, hF: [-0.05, -0.62], hB: [0.45, -0.35], fF: [-0.32, 0], aF: 22, fB: [0.28, 0], head: -8 }),
  jumpsquat: P({ hx: -0.02, hy: 0.56, lean: 24, bend: 8, tw: -0.2, hF: [-0.7, -0.4], hB: [-0.5, -0.55], fF: [-0.24, 0], aF: 16, fB: [0.22, 0], head: -12 }),
  rise: P({ hy: 1.06, lean: 5, bend: -5, tw: -0.2, hF: [-0.4, -0.5], hB: [0.42, 0.82], fF: [-0.3, -0.08], aF: 70, fB: [0.2, 0.4], aB: 28, head: -14 }),
  peak: P({ hy: 0.99, lean: 13, bend: 6, tw: -0.1, hF: [-0.55, -0.15], hB: [0.78, -0.05], fF: [-0.22, 0.4], aF: 55, fB: [0.3, 0.56], aB: 12, head: 0 }),
  fall: P({ hy: 1.0, lean: 7, bend: 2, tw: 0, hF: [-0.6, 0.42], hB: [0.7, 0.62], fF: [-0.36, 0.16], aF: 34, fB: [0.3, 0], aB: -4, head: 8 }),
  fastfall: P({ hy: 1, lean: 14, bend: 4, hF: [-0.4, 0.7], hB: [0.4, 0.75], fF: [-0.16, 0.06], aF: 45, fB: [0.12, 0.14], aB: 30, head: 12 }),
  /** Flat on the back in mid-air, arms and legs trailing up: nothing else in the game makes this shape. */
  helpless: P({ hy: 0.8, rot: -58, lean: -14, bend: 6, hF: [0.5, 0.78], hB: [0.86, 0.5], fF: [0.34, 0.24], aF: -10, fB: [0.6, 0.42], aB: -24, head: -16, pa: 74 }),
  brake: P({ hx: -0.18, hy: 0.76, lean: -18, bend: 6, tw: 0.3, hF: [-0.3, -0.5], hB: [0.55, 0], fF: [0.12, 0], aF: -8, fB: [0.5, 0], aB: -16, head: 10 }),
  shield: P({ hx: -0.06, hy: 0.76, lean: 8, bend: 4, tw: 0.2, hF: [0.42, -0.12], hB: [0.5, 0.18], fF: [-0.36, 0], aF: 10, fB: [0.34, 0], pa: 95, two: 0, head: 2 }),
  spotdodge: P({ hx: -0.24, hy: 0.8, lean: -20, bend: -6, tw: -0.7, hF: [-0.45, -0.3], hB: [0.2, -0.3], fF: [-0.4, 0], fB: [0.16, 0], aB: -8, head: 8 }),
  tuck: P({ hy: 0.52, py: 4, lean: 40, bend: 36, hF: [0.12, -0.5], hB: [0.2, -0.5], fF: [0.02, 0.18], fB: [0.12, 0.2], aF: 20, aB: 20, head: 34 }),
  airdodge: P({ hy: 0.92, lean: -8, bend: 14, tw: -0.8, hF: [0.15, -0.3], hB: [-0.2, -0.3], fF: [-0.12, 0.34], fB: [0.16, 0.4], aF: 45, aB: 35, head: 8 }),
  hold: P({ hx: 0.02, hy: 0.86, lean: 8, tw: 0, hF: [-0.35, -0.55], hB: [0.86, 0.12], fF: [-0.4, 0], aF: 10, fB: [0.36, 0], pa: 130, head: -2 }),
  held: P({ hx: -0.08, hy: 1.08, lean: -14, bend: -8, tw: -0.2, hF: [0.4, 0.05], hB: [0.5, 0.12], fF: [-0.2, 0.02], aF: 50, fB: [0.1, 0.1], aB: 45, head: -20, pa: -40 }),
  reelBack: P({ hx: -0.14, hy: 0.88, lean: -24, bend: -12, tw: -0.4, hF: [0.5, -0.05], hB: [0.7, -0.1], fF: [-0.3, 0], fB: [0.36, 0.06], aB: -22, head: -26, pa: 20 }),
  reelFwd: P({ hx: 0.12, hy: 0.86, lean: 34, bend: 14, tw: 0.4, hF: [-0.6, 0.1], hB: [-0.4, 0], fF: [-0.4, 0.06], aF: 40, fB: [0.2, 0], head: 26, pa: 160 }),
  reelUp: P({ hx: -0.04, hy: 1.06, lean: -34, bend: -26, tw: -0.2, hF: [-0.2, -0.85], hB: [0.2, -0.85], fF: [0.12, 0.05], aF: 50, fB: [0.36, 0.16], aB: 40, head: -38, pa: -70 }),
  reelGut: P({ hx: -0.2, hy: 0.84, lean: 40, bend: 22, tw: 0, hF: [0.55, -0.35], hB: [0.6, -0.4], fF: [0.16, 0], aF: -8, fB: [0.42, 0.04], aB: -20, head: 30, pa: 10 }),
  tumble: P({ hy: 0.86, lean: -10, bend: -14, tw: -0.3, hF: [-0.6, 0.6], hB: [0.7, 0.5], fF: [-0.3, 0.24], aF: 60, fB: [0.4, 0.44], aB: 10, head: -24, pa: 120 }),
  lying: P({ hx: 0, hy: 0.2, py: 5, lean: -86, bend: -2, tw: -0.3, hF: [-0.62, -0.1], hB: [0.3, 0.5], fF: [0.98, -0.06], aF: -50, fB: [0.8, 0.2], aB: -30, kB: 1, head: -58, pa: 178 }),
  getupA: P({ hx: 0, hy: 0.36, lean: -26, bend: 12, tw: -0.5, hF: [-0.62, -0.72], hB: [0.5, -0.4], fF: [0.3, 0], fB: [0.42, 0], head: 14, pa: 150 }),
  getupB: P({ hx: -0.02, hy: 0.56, lean: 34, bend: 8, tw: 0, hF: [0, -0.7], hB: [0.4, -0.6], fF: [-0.36, 0], aF: 30, fB: [0.24, 0], head: -10 }),
  tech: P({ hx: 0, hy: 0.42, lean: 34, bend: 8, tw: 0.3, hF: [-0.6, 0.2], hB: [0.35, -0.95], fF: [-0.44, 0], aF: 35, fB: [0.3, 0], head: -18, pa: 160 }),
  climbA: P({ hx: 0.1, hy: 0.6, lean: 44, bend: 8, hF: [0.55, 0.1], hB: [0.7, 0.05], fF: [-0.3, 0.1], aF: 60, fB: [0.25, 0.4], aB: 20, head: -20, pa: 160 }),
  reel: P({ hy: 0.95, lean: 50, bend: 12, tw: -0.3, hF: [0.5, 0.75], hB: [0.5, 0.6], fF: [-0.75, 0.42], aF: 80, fB: [-0.45, 0.3], aB: 75, head: -34, pa: 130 }),
  respawn: P({ hy: 0.97, lean: -4, hF: [0.1, -0.5], hB: [0.35, -0.5], fF: [-0.18, 0], fB: [0.16, 0], head: -4 }),
};

const TAU = Math.PI * 2;

/** Walk and run legs. `ph` in turns. Feet stay planted while on the ground, so there is no moonwalking. */
export function gait(p: Pose, ph: number, half: number, lift: number, kick: number, duty: number): void {
  const leg = (t: number, ix: K, iy: K, ia: K) => {
    t -= Math.floor(t);
    let x: number, y: number, a: number;
    if (t < duty) { const q = t / duty; x = half * (1 - 2 * q); y = 0; a = q < 0.25 ? -14 * (1 - q * 4) : q > 0.65 ? 40 * ((q - 0.65) / 0.35) : 0; }
    else {
      const q = (t - duty) / (1 - duty), e = q * q * (3 - 2 * q);
      x = -half + 2 * half * e;
      y = Math.sin(Math.min(1, q * 1.08) * Math.PI) * lift + Math.max(0, Math.sin(Math.min(1, q * 1.9) * Math.PI)) * kick;
      a = 50 * (1 - q) + kick * 60 * Math.sin(q * Math.PI) - 14 * q;
    }
    p[ix] = x; p[iy] = y; p[ia] = a;
  };
  leg(ph, K.fFx, K.fFy, K.aF); leg(ph + 0.5, K.fBx, K.fBy, K.aB);
  p[K.htw] = Math.cos(ph * TAU) * 0.3;
}

export { K };
