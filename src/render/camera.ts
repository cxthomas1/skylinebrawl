/**
 * Match camera: frames everyone alive, never lags, never shows past the blast zone.
 * Position and zoom are critically damped springs. Shake is trauma-based (Eiserloh): offset = trauma², so small hits
 * barely register and big ones slam.
 */
import { COUNT_AT } from '../sim/world';
import type { Fighter, StageDef, World } from '../sim/types';
import { clamp, lerp } from './fx';

/** World units across at 16:9, closest and widest. */
const VIEW_MIN = 1150;
const VIEW_W = 2420, VIEW_H = 1420;
/** Room around the outermost fighters. */
const PAD_X = 250;
const PAD_TOP = 265;
const PAD_BOTTOM = 80;

export interface Camera {
  x: number; y: number;
  /** Device pixels per world unit. */
  zoom: number;
  /** Zoom at the reference framing (1700 units wide). Backdrop layers scale against this. */
  ref: number;
  W: number; H: number;
  /** Current shake, device px and radians. */
  sx: number; sy: number; rot: number;
  /** Visible world rect without shake. */
  l: number; r: number; t: number; b: number;
  resize(W: number, H: number, px?: number, compact?: boolean, thumbs?: boolean): void;
  reset(world: World): void;
  update(world: World, pos: Float32Array, dt: number): void;
  /** Add trauma, with a directional kick in world units. */
  hit(trauma: number, dx?: number, dy?: number): void;
  ko(x: number, y: number, last: boolean): void;
  apply(ctx: CanvasRenderingContext2D): void;
  toX(x: number): number;
  toY(y: number): number;
  shake: number;
  /** Phone layout: HUD on top, thumbs on the bottom corners. Set through resize(). */
  compact: boolean;
  /** Thumb controls are on screen: keep fighters out of the bottom corners. */
  thumbs: boolean;
  /** Notch and rounded corners: device px at the left and right edge that nothing important may sit under. */
  insetL: number; insetR: number;
  /** Device pixels per CSS pixel. */
  px: number;
}

/** Critically damped step toward target. v is [velocity], kept by the caller. */
function damp(cur: number, target: number, v: Float64Array, i: number, time: number, dt: number): number {
  const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const d = cur - target, tmp = (v[i] + w * d) * dt;
  v[i] = (v[i] - w * tmp) * e;
  return target + (d + tmp) * e;
}

export const inPlay = (f: Fighter) => f.state !== 'dead' && f.stocks > 0;

export function createCamera(): Camera {
  const v = new Float64Array(3);
  let trauma = 0, time = 0, kx = 0, ky = 0;
  let punch = 0, punchX = 0, punchY = 0;
  let zMin = 0.4, zMax = 1;
  /** World units the view may slide past the left blast line, to bring someone out from under the left thumb. */
  let over = 0;

  const c: Camera = {
    x: 0, y: -190, zoom: 0.8, ref: 0.75, W: 1280, H: 720, sx: 0, sy: 0, rot: 0, l: 0, r: 0, t: 0, b: 0, shake: 1, compact: false, thumbs: false, px: 1, insetL: 0, insetR: 0,
    resize(W, H, px = 1, compact = false, thumbs = false) {
      const keep = c.zoom / (c.ref || 1), near = compact && Math.min(W, H) / px < 540 ? 1010 : VIEW_MIN;
      c.W = W; c.H = H; c.px = px; c.compact = compact; c.thumbs = thumbs;
      zMax = Math.min(W / near, H / ((near * 9) / 16));
      // The widest shot never reaches the blast lines, whatever the shape of the screen. Past that, off-screen bubbles take over.
      zMin = Math.max(W / VIEW_W, H / VIEW_H); zMax = Math.max(zMax, zMin * 1.05);
      c.ref = Math.min(W / 1700, H / 956);
      c.zoom = clamp(c.ref * keep, zMin, zMax);
      bounds();
    },
    reset(world) {
      v.fill(0); trauma = 0; punch = 0; kx = ky = 0; over = 0;
      // Open wide on the skyline, then the springs settle onto the fighters.
      c.x = 0; c.y = -330; c.zoom = lerp(zMin, zMax, world.phase === 'intro' && world.phaseFrame < 5 ? 0.05 : 0.5);
      // FINAL BID cuts straight to its finalists, with a last small step in: on a phone a wide start would put them under the thumbs.
      if (world.sudden) {
        const pos = new Float32Array(16); for (const f of world.fighters) { pos[f.id * 2] = f.x; pos[f.id * 2 + 1] = f.y; }
        for (let i = 0; i < 120; i++) update(world, pos, 1);
        v.fill(0); c.zoom = Math.max(zMin, c.zoom * 0.94);
      }
      bounds();
    },
    update, hit, ko,
    apply(ctx) {
      const cs = Math.cos(c.rot) * c.zoom, sn = Math.sin(c.rot) * c.zoom;
      ctx.setTransform(cs, sn, -sn, cs, c.W / 2 + c.sx - c.x * cs + c.y * sn, c.H / 2 + c.sy - c.x * sn - c.y * cs);
    },
    toX: (x) => (x - c.x) * c.zoom + c.W / 2 + c.sx,
    toY: (y) => (y - c.y) * c.zoom + c.H / 2 + c.sy,
  };

  function bounds() {
    const hw = c.W / 2 / c.zoom, hh = c.H / 2 / c.zoom;
    c.l = c.x - hw; c.r = c.x + hw; c.t = c.y - hh; c.b = c.y + hh;
  }

  function hit(t: number, dx = 0, dy = 0) {
    trauma = Math.min(1, trauma + t);
    kx += dx; ky += dy;
  }
  function ko(x: number, y: number, last: boolean) {
    hit(last ? 1 : 0.85);
    punch = 1; punchX = x; punchY = y;
  }

  function limit(st: StageDef, z: number, x: number, y: number): [number, number] {
    // 45 units of margin so shake never uncovers the line either.
    const b = st.blast, m = 45, hw = c.W / 2 / z + m, hh = c.H / 2 / z + m;
    const x0 = b.left + hw - over, x1 = b.right - hw, y0 = b.top + hh, y1 = b.bottom - hh;
    return [x0 > x1 && over <= 0 ? (b.left + b.right) / 2 : clamp(x, x0, Math.max(x0, x1)), y0 > y1 ? Math.min(y0, (b.top + b.bottom) / 2 + 60) : clamp(y, y0, y1)];
  }

  function update(world: World, pos: Float32Array, dt: number) {
    if (dt <= 0) { bounds(); return; }
    const cdt = Math.max(dt, 0.45); // stays alive during slow motion
    time += cdt;
    const st = world.stage, b = st.blast;
    // The middle of the stage always counts as something to look at.
    let x0 = -300, x1 = 300, y0 = c.compact ? -385 : -330, y1 = 40;
    for (const f of world.fighters) {
      if (!inPlay(f)) continue;
      const x = clamp(pos[f.id * 2], b.left + 330, b.right - 330), y = clamp(pos[f.id * 2 + 1], b.top + 340, b.bottom - 210);
      const flying = f.state === 'hitstun' || f.state === 'tumble';
      const lead = flying ? 7 : f.state === 'run' || f.state === 'dash' ? 8 : f.grounded ? 0 : 5;
      const lx = clamp((f.vx + f.kx) * lead, -190, 190), ly = f.grounded ? 0 : clamp((f.vy + f.ky) * lead, -130, 90);
      x0 = Math.min(x0, x + Math.min(lx, 0) - PAD_X); x1 = Math.max(x1, x + Math.max(lx, 0) + PAD_X);
      y0 = Math.min(y0, y + Math.min(ly, 0) - PAD_TOP);
      // The lower a fighter hangs, the more room they need above the HUD.
      y1 = Math.max(y1, y + Math.max(ly, 0) + PAD_BOTTOM + clamp(y, 0, 420) * 0.32);
    }
    // Ultimates get the room they need, with the roof kept clear of the cards below.
    let tall = false;
    for (const e of world.entities) {
      if (e.kind === 'landfall') { tall = true; y0 = Math.min(y0, e.y - 130); x0 = Math.min(x0, -480); x1 = Math.max(x1, 480); }
      else if (e.kind === 'greatanchor' || (e.kind === 'greatgavel' && e.data.show)) { tall = true; y0 = Math.min(y0, (e.data.ty ?? 0) - 500); }
      else if (e.kind === 'flood') { tall = true; y0 = Math.min(y0, -450); }
    }
    // On phones the top strip belongs to the HUD and the bottom corners to thumbs: frame the fight in what is left.
    const it = c.compact ? 0.19 : 0, ib = c.compact ? 0.17 : tall ? 0.14 : 0.07;
    let z = clamp(Math.min(c.W / (x1 - x0), (c.H * (1 - it - ib)) / (y1 - y0)), zMin, zMax);
    let tx = (x0 + x1) / 2, ty = (y0 + y1) / 2 + ((ib - it) / 2) * (c.H / z);
    if (c.thumbs) {
      over += clamp(leftThumb(), -24 * cdt, 24 * cdt);
      // Whoever would stand under the right thumb is slid left, as far as the leftmost fighter allows, then lifted.
      const cx = c.W - 280 * c.px, cy = c.H - 200 * c.px; let need = 0, lift = 0, slack = c.W;
      for (const f of world.fighters) {
        if (!inPlay(f)) continue;
        const sx = (pos[f.id * 2] - tx) * z + c.W / 2, sy = (pos[f.id * 2 + 1] - ty) * z + c.H / 2, r = 40 * z;
        slack = Math.min(slack, sx - 90 * c.px);
        if (sy > cy && sx + r > cx && sx < c.W * 1.2) { need = Math.max(need, sx + r - cx); lift = Math.max(lift, sy - cy); }
      }
      const slide = Math.min(need, Math.max(0, slack), 230 * c.px);
      tx += slide / z;
      if (need > slide + 1) ty += Math.min(lift, 70 * c.px, need - slide) / z;
    }
    /** Slides the view so that a person hanging on the left is drawn right of the stick. Returns how far `over` still has to go. */
    function leftThumb(): number {
      const edge = 200 * c.px, most = 230 * c.px, cy = c.H - 200 * c.px; let need = 0, lift = 0, slack = c.W;
      for (const f of world.fighters) {
        if (!inPlay(f)) continue;
        const sx = (pos[f.id * 2] - tx) * z + c.W / 2, sy = (pos[f.id * 2 + 1] - ty) * z + c.H / 2, l = sx - 40 * z;
        slack = Math.min(slack, c.W - 90 * c.px - sx);
        if (f.cpu === 0 && sy > cy && l < edge) { need = Math.max(need, edge - l); lift = Math.max(lift, sy - cy); }
      }
      const slid = Math.min(need, Math.max(0, slack), most);
      tx -= slid / z;
      if (need > slid + 1) ty += Math.min(lift, 70 * c.px, need - slid) / z; // no room to the side: lift them clear instead
      return (need > 0 ? clamp(b.left + 45 + c.W / 2 / z - tx, 0, most / z) : 0) - over;
    }
    let tp = 10, tz = z < c.zoom ? 10 : 30;

    if (world.phase === 'intro' && world.phaseFrame < COUNT_AT[2] - 6) { tp = 34; tz = 38; }
    // A step closer to whoever is showing off.
    if (world.phase === 'fight' && world.fighters.some((f) => f.state === 'taunt')) { z *= 1.07; tz = Math.max(tz, 22); }
    const cin = world.cinematic;
    if (cin) {
      const o = world.fighters[cin.owner];
      if (o) { tx = lerp(tx, pos[o.id * 2], 0.6); ty = lerp(ty, pos[o.id * 2 + 1] - 90, 0.6); z = Math.min(z * 1.16, zMax * 1.1); tp = 12; tz = 14; }
    }
    if (world.phase === 'end') {
      // Hold on the blast (or on TIME!), then go in on whoever won.
      const w = world.winner >= 0 ? world.fighters[world.winner] : null;
      const q = clamp((world.phaseFrame - (world.clock === 0 ? 62 : 18)) / 24, 0, 1);
      if (w && q > 0) { tx = lerp(tx, pos[w.id * 2], q); ty = lerp(ty, pos[w.id * 2 + 1] - (c.compact ? 150 : 105), q); z = lerp(z, zMax * 1.32, q); tp = 16; tz = 22; }
    }
    if (punch > 0) {
      punch -= cdt / 26;
      const p = Math.max(0, punch);
      z *= 1 + 0.12 * p;
      tx += clamp(punchX - tx, -260, 260) * 0.35 * p; ty += clamp(punchY - ty, -200, 200) * 0.35 * p;
      tp = Math.min(tp, 9); tz = Math.min(tz, 9);
    }
    c.zoom = Math.exp(damp(Math.log(c.zoom), Math.log(z), v, 2, tz, cdt));
    const [lx, ly] = limit(st, Math.max(z, c.zoom), tx, ty);
    c.x = damp(c.x, lx, v, 0, tp, cdt);
    c.y = damp(c.y, ly, v, 1, tp, cdt);
    const [hx, hy] = limit(st, c.zoom, c.x, c.y);
    c.x = hx; c.y = hy;
    bounds();

    trauma = Math.max(0, trauma - 0.021 * cdt);
    const d = Math.pow(0.74, cdt);
    kx *= d; ky *= d;
    const s = trauma * trauma * c.shake, u = c.H / 720;
    c.sx = (s * 21 * noise(time * 0.62, 1) + kx * c.shake) * u;
    c.sy = (s * 21 * noise(time * 0.62, 7) + ky * c.shake) * u;
    c.rot = s * 0.016 * noise(time * 0.55, 13);
  }
  c.resize(1280, 720);
  return c;
}

/** Smooth -1..1 wobble. */
function noise(t: number, s: number): number {
  return Math.sin(t * 1.9 + s * 3.1) * 0.55 + Math.sin(t * 3.7 + s * 1.7) * 0.3 + Math.sin(t * 6.1 + s) * 0.15;
}
