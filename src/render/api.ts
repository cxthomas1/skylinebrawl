/** Interfaces between presentation modules. Each has exactly one implementation; see CLAUDE.md. */
import type { Fighter, FighterId, World } from '../sim/types';

export type JointName = 'handF' | 'handB' | 'footF' | 'footB' | 'head' | 'chest' | 'hip' | 'prop';

export interface FighterDrawOpts {
  alpha?: number;
  /** Draw as one flat colour (hit flash, ghosts, off-screen bubbles). */
  flat?: string;
  /** Skip props (weapon). */
  bare?: boolean;
}

/**
 * Entrances: while the auctioneer counts, each fighter arrives in their own way. Drawing only: the sim has them on their
 * spot from the start. Ticks below count from each fighter's own cue; `land` is when they reach that spot.
 */
export const ENTER = { first: 6, gap: 12, len: 60, /** Phase frame at which everyone drops the pose, ready to fight. */ ready: 112, land: { fresnel: 34, ballast: 26, tourbillon: 18, gavel: 16 }, /** Gavel's rap. */ rap: 22, /** His podium goes back down. */ sink: 48 };
/** Ticks since this fighter's cue (negative: not on yet), or null when nobody is making an entrance. */
export const entering = (w: World, id: number): number | null => (w.phase === 'intro' && !w.sudden ? w.phaseFrame - ENTER.first - id * ENTER.gap : null);

/** render/fighter-view.ts → createFighterView(char, palette) */
export interface FighterView {
  /** Advance pose blending and cloth. dt in ticks (1 = 1/60 s). Call once per rendered frame, before draw. x,y = interpolated feet position. */
  update(f: Fighter, world: World, x: number, y: number, dt: number): void;
  draw(ctx: CanvasRenderingContext2D, opts?: FighterDrawOpts): void;
  /** World position of a joint as last updated. 'prop' = business end of the weapon. */
  joint(name: JointName): { x: number; y: number };
}

/** render/portrait.ts */
export interface PortraitOpts { palette?: number; pose?: 'select' | 'win' | 'lose' | 'icon' | 'splash'; time?: number; facing?: 1 | -1 }
export type DrawPortrait = (ctx: CanvasRenderingContext2D, char: FighterId, w: number, h: number, opts?: PortraitOpts) => void;

export interface RenderSettings {
  shake: number; flash: boolean; hitboxes: boolean;
  /** Damage cards, clock, name tags and announcer. Off for the demo fight behind the title. */
  hud: boolean;
  /** 0.5..1 render scale. Below 0.8 the backdrop also drops its costlier moving parts. Takes effect on the next frame. */
  quality: number;
  /**
   * Someone is playing with the on-screen controls: HUD goes to the top at every screen size, about 60×60 px stays free at the top
   * right for the pause button, and the camera keeps fighters out from under the right thumb. Starts true on touch-first devices.
   */
  touch: boolean;
}

/** render/renderer.ts → createRenderer(canvas) */
export interface Renderer {
  settings: RenderSettings;
  /** New match: build views, reset camera and particles. */
  reset(world: World): void;
  /** After every sim tick: consume world.events. */
  tick(world: World): void;
  /** Once per animation frame. alpha 0..1 interpolates px→x. dt in ticks (already slowed during slow-mo). */
  draw(world: World, alpha: number, dt: number): void;
  resize(): void;
}
