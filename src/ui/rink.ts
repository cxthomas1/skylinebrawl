/**
 * A small window onto the real game: the same sim, the same fighters and effects, on a bare strip of roof.
 * How to play runs short scripted clips in it, Options runs a preview and a "try your buttons" version.
 * Because the real rules move the fighters, a clip can never show something the game does not do.
 */
import { STAGES } from '../data';
import { Btn, NO_INPUT, type BtnName, type FighterId, type InputFrame, type World } from '../sim/types';
import { createWorld, step } from '../sim/world';
import type { FighterView } from '../render/api';
import { createCamera } from '../render/camera';
import { INK } from '../render/cel';
import { createEntities, type Scene } from '../render/entities';
import { createFighterView } from '../render/fighter-view';
import { colorsOf, createFx, text } from '../render/fx';
import { damageColor } from '../render/hud';
import { h, reducedMotion } from './dom';

/** Hold these from tick `a` up to, not including, tick `b`. */
export type Key = [a: number, b: number, buttons: BtnName | BtnName[] | null, x?: number, y?: number];
export interface Clip {
  cast: { char: FighterId; x: number; palette?: number; facing?: 1 | -1; damage?: number; meter?: number; /** Off the roof at this height. */ y?: number }[];
  /** One list of held buttons per fighter. */
  tape: Key[][];
  /** Ticks until it starts over. */
  loop: number;
  /** World units that must be visible, and the x in the middle. The roof runs from -600 to 600. */
  w: number; h: number; x?: number;
  /** Where the roof line sits, 0 top to 1 bottom. Default 0.8. */
  floor?: number;
  /** Tick to freeze on when motion is reduced. */
  still?: number;
  /** Show these fighters' damage over their heads. */
  percent?: number[];
  /** Red line and hatching past this x: leaving the screen. */
  edge?: number;
  /** Sky colours: main and hard shade. */
  sky?: [string, string];
}

export interface Live {
  char: FighterId; palette?: number;
  /** Input for the player's fighter, once per tick. */
  input(): InputFrame;
}
export interface RinkLook { shake(): number; flash(): boolean }

const TICK = 1000 / 60, WIPE = 9;
const frame = (keys: Key[] | undefined, t: number): InputFrame => {
  const f = { ...NO_INPUT };
  for (const [a, b, btn, x = 0, y = 0] of keys ?? []) if (t >= a && t < b) { f.x += x; f.y += y; for (const n of btn === null ? [] : Array.isArray(btn) ? btn : [btn]) f.buttons |= Btn[n]; }
  return f;
};

/** Sets the scene of a clip. Shared with the test that checks what each clip really shows. */
export function stageClip(c: Clip): World {
  const w = createWorld(c.cast.map((p) => ({ char: p.char, palette: p.palette })), { stocks: 3, time: 0, training: true }, 1, 'bareroof');
  const blast = STAGES.bareroof.blast;
  w.stage = { ...w.stage, blast: { ...blast, right: c.edge ?? blast.right } };
  w.fighters.forEach((f, i) => {
    const p = c.cast[i];
    f.x = f.px = p.x; f.damage = p.damage ?? 0; f.meter = p.meter ?? 0;
    f.facing = p.facing ?? (c.cast.length > 1 && p.x > c.cast[1 - Math.min(i, 1)].x ? -1 : 1);
    if (p.y !== undefined) { f.y = f.py = p.y; f.grounded = false; f.state = 'air'; }
  });
  return w;
}
export function stepClip(c: Clip, w: World, t: number): void { step(w, c.cast.map((_, i) => frame(c.tape[i], t))); w.cinematic = null; }

export class Rink {
  el = h('canvas.rink', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
  /** Current tick of the clip. */
  t = 0;
  private w!: World;
  private views: FighterView[] = [];
  private pos = new Float32Array(8);
  private cam = createCamera();
  private ents = createEntities();
  private fx = createFx();
  private last = 0; private acc = 0; private time = 0; private trauma = 0;
  private frozen: string | null = null;
  constructor(private clip: Clip, private look: RinkLook = { shake: () => 0.4, flash: () => false }, private live?: Live) { this.restart(); }

  get world(): World { return this.w; }
  restart(): void {
    this.w = stageClip(this.clip); this.t = 0; this.trauma = 0;
    this.views = this.w.fighters.map((f) => createFighterView(f.char, f.palette));
    this.ents.reset(this.w, (f) => createFighterView(f.char, f.palette));
    this.fx.reset(this.w);
    this.pose(1);
  }
  /** Is a scripted button of fighter i down right now? For lighting up prompts. */
  holding(b: BtnName, i = 0): boolean { return !!(this.w.fighters[i].input.buttons & Btn[b]); }

  private pose(dt: number): void {
    for (const f of this.w.fighters) { this.pos[f.id * 2] = f.x; this.pos[f.id * 2 + 1] = f.y; }
    for (const f of this.w.fighters) this.views[f.id].update(f, this.w, f.x, f.y, dt);
  }

  private step(): void {
    const { w, clip, live } = this;
    if (live) {
      const f = frame(clip.tape[1], w.fighters[1]?.state === 'idle' ? 0 : -1);
      step(w, [live.input(), f]); w.cinematic = null;
      // The practice dummy never stays hurt, and nobody stays gone.
      const [p, d] = w.fighters;
      p.meter = 100; if (d?.state === 'idle') d.damage = Math.max(0, d.damage - 1);
    } else {
      if (this.t >= clip.loop) this.restart();
      stepClip(clip, w, this.t);
    }
    this.t++; this.time++;
    this.fx.allowFlash = this.look.flash();
    this.fx.tick(w);
    for (const e of w.events) {
      if (e.t === 'hit') this.trauma = Math.min(1, this.trauma + 0.1 + Math.min(1, e.launch / 30) * 0.6);
      else if (e.t === 'ko') this.trauma = 1;
    }
    this.pose(1);
    this.fx.update(w, this.pos, 1);
    this.trauma = Math.max(0, this.trauma - 0.03);
  }

  /** Call every animation frame with the time in seconds. */
  tick(now: number): void {
    const c = this.el, cw = c.clientWidth, ch = c.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(cw * dpr), H = Math.round(ch * dpr), key = `${W}x${H}`;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    if (!this.live && reducedMotion()) {
      if (this.frozen === key) return;
      if (this.frozen === null) for (let i = this.clip.still ?? Math.floor(this.clip.loop * 0.4); i > 0; i--) this.step();
      this.frozen = key; this.draw(W, H);
      return;
    }
    const ms = Math.min(100, now * 1000 - (this.last || now * 1000 - TICK));
    this.last = now * 1000;
    if (Math.abs(ms - TICK) < 2.2) { this.acc = 0; this.step(); }
    else for (this.acc += ms; this.acc >= TICK; this.acc -= TICK) this.step();
    this.draw(W, H);
  }

  private draw(W: number, H: number): void {
    const g = this.el.getContext('2d')!, { clip, cam, w, fx, views, pos } = this;
    const z = Math.min(W / clip.w, H / clip.h), floor = clip.floor ?? 0.77;
    cam.W = W; cam.H = H; cam.zoom = z; cam.ref = z; cam.x = clip.x ?? 0; cam.y = -((floor - 0.5) * H) / z;
    if (this.live) { const half = Math.max(0, 760 - W / z / 2); cam.x = Math.max(-half, Math.min(half, pos[0])); }
    cam.l = cam.x - W / 2 / z; cam.r = cam.x + W / 2 / z; cam.t = cam.y - H / 2 / z; cam.b = cam.y + H / 2 / z;
    const s2 = this.trauma * this.trauma * this.look.shake() * H * 0.045;
    cam.sx = Math.sin(this.time * 1.9) * s2; cam.sy = Math.cos(this.time * 2.7) * s2;
    const scene: Scene = { world: w, views, pos, alpha: 1, dt: 1, time: this.time, cam, floor: (x) => (Math.abs(x) < 600 ? 0 : null) };
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    const [sky, shade] = clip.sky ?? ['#ffc873', '#ff9d5c'];

    if (fx.print.ticks > 0 && this.look.flash()) {
      g.fillStyle = fx.print.paper; g.fillRect(0, 0, W, H);
      cam.apply(g); roof(g, true);
      for (const f of w.fighters) if (f.state !== 'dead') views[f.id].draw(g, { flat: INK });
      return;
    }
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = shade; g.beginPath(); g.moveTo(W, H * 0.18); g.lineTo(W, H); g.lineTo(0, H); g.lineTo(0, H * 0.72); g.fill();
    cam.apply(g);
    this.ents.backstage(g, scene);
    if (clip.edge) {
      g.fillStyle = '#c4163a'; g.fillRect(clip.edge, cam.t - 60, cam.r - clip.edge + 60, cam.b - cam.t + 120);
      g.fillStyle = '#8e0d3a'; for (let y = Math.floor(cam.t / 90) * 90 - 90; y < cam.b + 90; y += 90) { g.beginPath(); g.moveTo(clip.edge, y + 45); g.lineTo(clip.edge + 400, y - 355); g.lineTo(clip.edge + 400, y - 310); g.lineTo(clip.edge, y + 90); g.fill(); }
      g.fillStyle = INK; g.fillRect(clip.edge - 6, cam.t - 60, 12, cam.b - cam.t + 120);
    }
    roof(g, false);
    g.fillStyle = INK; g.globalAlpha = 0.3;
    for (const f of w.fighters) if (f.state !== 'dead' && Math.abs(f.x) < 600 && f.y <= 2) { g.beginPath(); g.ellipse(f.x, 5, f.def.stats.width * 0.6 * Math.max(0.3, 1 + f.y / 620), 4.6, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    this.ents.back(g, scene);
    fx.drawBehind(g);
    for (const f of [...w.fighters].sort((a, b) => +(a.state === 'attack' || a.state === 'hold') - +(b.state === 'attack' || b.state === 'hold'))) {
      if (f.state === 'dead') continue;
      views[f.id].draw(g);
      if (f.state === 'shield' || f.state === 'shieldstun') this.shield(g, f.id);
    }
    this.ents.front(g, scene);
    fx.drawFront(g, w, pos);
    this.ents.veil(g, scene);
    fx.drawWords(g, this.cam.l, this.cam.r, this.cam.t);
    for (const i of clip.percent ?? []) {
      const f = w.fighters[i];
      if (f.state === 'dead') continue;
      const size = 74, word = `${Math.floor(f.damage)}%`, edge = 34 * word.length, x = Math.max(cam.l + edge, Math.min(cam.r - edge, f.x)), y = Math.max(cam.t + 90, f.y - f.def.stats.height - 34);
      const big = size * (f.hitstop > 0 ? 1.2 : 1);
      // High damage is dark red, which needs a white rim to stand out here.
      text(g, word, x, y, big, '#fff', { align: 'center', stroke: '#fff', strokeW: 32 });
      text(g, word, x, y, big, damageColor(f.damage), { align: 'center', stroke: INK, strokeW: 18 });
    }
    // A slanted card wipes one round into the next.
    if (!this.live && !reducedMotion()) {
      const k = this.t < WIPE ? 1 + this.t / WIPE : this.t > clip.loop - WIPE ? 1 - (clip.loop - this.t) / WIPE : 0;
      if (k > 0) {
        g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff8ea';
        const sl = H * 0.3, a = (k <= 1 ? 0 : k - 1) * (W + sl), b = Math.min(1, k) * (W + sl);
        g.beginPath(); g.moveTo(a, 0); g.lineTo(b, 0); g.lineTo(b - sl, H); g.lineTo(a - sl, H); g.fill();
      }
    }
  }

  /** Same six-sided glass as in the fight, without its facets. */
  private shield(g: CanvasRenderingContext2D, i: number): void {
    const f = this.w.fighters[i], c = colorsOf(f), H = f.def.stats.height, R = H * (0.36 + (0.36 * Math.max(0, f.shield)) / 100), y = f.y - H / 2;
    const hex = (q: number) => { g.beginPath(); for (let s = 0; s < 6; s++) { const a = (s / 6) * Math.PI * 2 - Math.PI / 2; g.lineTo(f.x + Math.cos(a) * R * q * 0.94, y + Math.sin(a) * R * q * 1.06); } g.closePath(); };
    hex(1); g.globalAlpha = f.state === 'shieldstun' ? 0.75 : 0.42; g.fillStyle = c.pale; g.fill(); g.globalAlpha = 1;
    g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); g.lineWidth = 3.4; g.strokeStyle = c.accent; g.stroke();
    hex(0.62); g.lineWidth = 2; g.strokeStyle = c.pale; g.stroke();
  }
}

/** The roof, cut down to three flat bands. */
function roof(g: CanvasRenderingContext2D, flat: boolean): void {
  g.fillStyle = INK; g.fillRect(-606, -3, 1212, 90); g.fillRect(-560, 60, 1120, 1400);
  if (flat) return;
  g.fillStyle = '#fff0cf'; g.fillRect(-598, 6, 1196, 16);
  g.fillStyle = '#e8b98a'; g.fillRect(-598, 22, 1196, 34);
  g.fillStyle = '#ffc233'; for (let x = -580; x < 580; x += 58) { g.beginPath(); g.arc(x + 29, 52, 17, Math.PI, 0); g.fill(); }
  g.fillStyle = '#d79a80'; g.fillRect(-552, 64, 1104, 1390);
  g.fillStyle = '#b8748a'; for (let x = -520; x < 520; x += 130) g.fillRect(x, 92, 66, 1360);
}
