/**
 * Everything the sim spawns that is not a fighter. One draw function per EntityKind, all in the owner's colours.
 * Shapes are drawn at the size of the live hitbox (e.hits[0].r) or solid (e.w, e.h), so what you see is what hits.
 *
 * Draw order: backstage (behind the building) → back (behind fighters) → front (in front) → veil (over everything).
 */
import type { Entity, Fighter, World } from '../sim/types';
import type { FighterView } from './api';
import type { Camera } from './camera';
import { INK, cel, ink, mix, poly, type Mat } from './cel';
import { CREAM, clamp, coin, colorsOf, easeIn, easeOut, glint, hash, lerp, text, type OwnerColors } from './fx';
import { PALETTES } from './palette';

type Ctx = CanvasRenderingContext2D;
type Pt2 = [number, number];

export interface Scene {
  world: World;
  views: FighterView[];
  /** Interpolated feet positions, [x0,y0,x1,y1..]. */
  pos: Float32Array;
  alpha: number;
  dt: number;
  /** Presentation clock in ticks. */
  time: number;
  cam: Camera;
  floor(x: number, y: number): number | null;
}

export interface EntityLayer {
  reset(world: World, makeView: (f: Fighter) => FighterView): void;
  backstage(ctx: Ctx, s: Scene): void;
  back(ctx: Ctx, s: Scene): void;
  front(ctx: Ctx, s: Scene): void;
  veil(ctx: Ctx, s: Scene): void;
}

const TAU = Math.PI * 2;
const ex = (e: Entity, s: Scene) => lerp(e.px, e.x, s.alpha);
const ey = (e: Entity, s: Scene) => lerp(e.py, e.y, s.alpha);
const radius = (e: Entity, d: number) => e.data.r || e.hits[0]?.r || d;
/** Ticks until it expires. Entities with life -1 are ended by their script. */
const left = (e: Entity) => (e.life > 0 ? e.life - e.age : 9999);

/** The one figure drawing of the anchor used for the thrown, cast and giant versions. Ring at the origin, flukes toward +y, `s` tall. */
export function anchorShape(ctx: Ctx, s: number, iron: Mat, band: Mat, line: number): void {
  const u = s / 100;
  const body = new Path2D();
  const pts: Pt2[] = [[-6, 14], [6, 14], [8, 78], [26, 72], [40, 56], [32, 52], [54, 34], [58, 62], [50, 58], [34, 84], [10, 97], [0, 104], [-10, 97], [-34, 84], [-50, 58], [-58, 62], [-54, 34], [-32, 52], [-40, 56], [-26, 72], [-8, 78]];
  pts.forEach(([x, y], i) => (i ? body.lineTo(x * u, y * u) : body.moveTo(x * u, y * u)));
  body.closePath();
  const bar = poly([[-28 * u, 20 * u], [28 * u, 20 * u], [30 * u, 30 * u], [-30 * u, 30 * u]]);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK; ctx.lineWidth = line * 2.2; ctx.stroke(body); ctx.stroke(bar);
  ctx.beginPath(); ctx.arc(0, 4 * u, 10 * u, 0, TAU); ctx.lineWidth = 7 * u + line * 1.6; ctx.stroke(); ctx.lineWidth = 6 * u; ctx.strokeStyle = band.base; ctx.stroke();
  cel(ctx, body, iron, { depth: 7 * u, rim: iron.lit ? 3 * u : 0, line });
  cel(ctx, bar, band, { depth: 4 * u, line });
}

/** Real links from a to b, sagging by `sag`. */
export function chainLinks(ctx: Ctx, ax: number, ay: number, bx: number, by: number, sag: number, m: Mat, size = 11): void {
  const mx = (ax + bx) / 2, my = (ay + by) / 2 + sag * 2;
  const len = Math.hypot(bx - ax, by - ay) + sag * 1.4, n = Math.max(1, Math.min(140, Math.round(len / (size * 1.32))));
  // Edge-on links first, face-on links over them.
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let i = pass; i < n; i += 2) {
      const t = (i + 0.5) / n, u = 1 - t;
      const x = u * u * ax + 2 * u * t * mx + t * t * bx, y = u * u * ay + 2 * u * t * my + t * t * by;
      const a = Math.atan2(2 * u * (my - ay) + 2 * t * (by - my), 2 * u * (mx - ax) + 2 * t * (bx - mx));
      const c = Math.cos(a) * size * 0.72, d = Math.sin(a) * size * 0.72;
      if (pass) { ctx.moveTo(x + c * 1.25, y + d * 1.25); ctx.ellipse(x, y, size * 0.9, size * 0.52, a, 0, TAU); }
      else { ctx.moveTo(x - c, y - d); ctx.lineTo(x + c, y + d); }
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = size * (pass ? 0.66 : 0.74); ctx.stroke();
    ctx.strokeStyle = pass ? m.base : m.shade; ctx.lineWidth = size * (pass ? 0.28 : 0.34); ctx.stroke();
  }
}

function gearPath(r: number, teeth: number, hole = 0.34): Path2D {
  const p = new Path2D(), n = teeth * 4;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU, q = i % 4 < 2 ? r : r * 0.76;
    i ? p.lineTo(Math.cos(a) * q, Math.sin(a) * q) : p.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  p.closePath();
  p.moveTo(r * hole, 0); p.arc(0, 0, r * hole, 0, TAU, true);
  return p;
}

export function createEntities(): EntityLayer {
  /** Spare figures for ghosts and echoes, one per Tourbillon-capable fighter, so they never disturb the live pose. */
  let spare: (FighterView | null)[] = [];
  let make: ((f: Fighter) => FighterView) | null = null;
  let figure: HTMLCanvasElement | null = null, outline: HTMLCanvasElement | null = null;
  const seenTick = new Map<number, { tick: number; at: number }>();

  const layer: EntityLayer = {
    reset(world, makeView) { spare = world.fighters.map(() => null); make = makeView; seenTick.clear(); },
    backstage(ctx, s) {
      for (const e of s.world.entities) if (!e.dead) { if (e.kind === 'landfall') lighthouse(ctx, e, s); else if (e.kind === 'flood') floodBack(ctx, e, s); }
      if (s.world.timestop) clockFace(ctx, s);
    },
    back(ctx, s) {
      if (s.world.timestop) hush(ctx, s, colorsOf(s.world.fighters[s.world.timestop.owner]).accentShade, 0.4);
      for (const e of s.world.entities) {
        if (e.dead) continue;
        switch (e.kind) {
          case 'pane': pane(ctx, e, s); break;
          case 'step': step(ctx, e, s); break;
          case 'podium': podium(ctx, e, s); break;
          case 'ghost': ghost(ctx, e, s); break;
          case 'landfall': sweep(ctx, e, s); break;
          // Giants stay behind the fighters: you must always see who is standing under them.
          case 'greatanchor': greatAnchor(ctx, e, s); break;
          case 'greatgavel': greatGavel(ctx, e, s); break;
          case 'flood': water(ctx, e, s); break;
          default: break;
        }
      }
    },
    front(ctx, s) {
      for (const e of s.world.entities) {
        if (e.dead) continue;
        switch (e.kind) {
          case 'shard': shard(ctx, e, s); break;
          case 'beam': beam(ctx, e, s); break;
          case 'anchor': anchor(ctx, e, s); break;
          case 'gear': gear(ctx, e, s); break;
          case 'echo': echo(ctx, e, s); break;
          case 'lot': lot(ctx, e, s); break;
          case 'shock': shock(ctx, e, s); break;
          default: break;
        }
      }
    },
    veil(ctx, s) { for (const e of s.world.entities) if (!e.dead && e.kind === 'flood') surface(ctx, e, s); },
  };

  /** Pull the building back a step so a set piece owns the frame. */
  function hush(ctx: Ctx, s: Scene, col: string, a: number) {
    const c = s.cam; ctx.globalAlpha = a; ctx.fillStyle = col; ctx.fillRect(c.l - 200, c.t - 200, c.r - c.l + 400, c.b - c.t + 400); ctx.globalAlpha = 1;
  }

  function owner(e: Entity, s: Scene): OwnerColors { return colorsOf(s.world.fighters[e.owner]); }
  function mats(e: Entity, s: Scene) { const f = s.world.fighters[e.owner]; const id = e.from ?? f?.char ?? 'ballast'; return (PALETTES[id][f && f.char === id ? f.palette : 0] ?? PALETTES[id][0]).m; }

  /** Solid light is about to run out: blink the shape, not its colour. */
  const waning = (e: Entity, s: Scene) => left(e) < 45 && Math.floor(s.time / 4) % 2 === 0;

  // ── Fresnel ──
  function pane(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), x = ex(e, s), y = ey(e, s), w = e.w || 24, h = e.h || 172, grow = easeOut(clamp((e.age + s.alpha) / 7, 0, 1));
    const hp = e.data.maxHp ? clamp(e.hp / e.data.maxHp, 0, 1) : 1;
    const jolt = e.data.shake > 0 ? Math.sin(s.time * 2.6) * e.data.shake * 0.8 : 0;
    ctx.save(); ctx.translate(x + jolt, y);
    const H = h * grow, n = 7, tooth = H / n, b = -w / 2, tip = w / 2, root = w * 0.06;
    // Cut glass seen edge on: a bright faceted slab (this is the solid part) with its face falling away behind it.
    const l = -w / 2, r = w / 2, bevel = Math.min(9, H * 0.2), D = 26;
    const body = poly([[l, 0], [l, -H], [r, -H + bevel], [r, 0]]), face = poly([[r, 0], [r, -H + bevel], [r + D, -H + bevel - 12], [r + D, -13]]);
    ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke(face); ctx.stroke(body);
    ctx.fillStyle = c.accentShade; ctx.fill(face);
    // Lens rings on the face.
    ctx.save(); ctx.clip(face); ctx.strokeStyle = c.accent; ctx.lineWidth = 3.4; ctx.beginPath();
    for (let q = 14; q < H; q += 17) { ctx.moveTo(r + D * 0.62 + q * 0.16, -H * 0.5); ctx.ellipse(r + D * 0.62, -H * 0.5, q * 0.16, q * 0.5, 0, 0, TAU); }
    ctx.stroke(); ctx.restore();
    ctx.fillStyle = waning(e, s) ? c.pale : c.accent; ctx.fill(body);
    ctx.save(); ctx.clip(body);
    const rows = 4, rh = h / rows;
    ctx.fillStyle = c.pale; ctx.beginPath(); for (let i = 0; i < rows; i++) { ctx.moveTo(l, -rh * i); ctx.lineTo(r, -rh * (i + 0.5)); ctx.lineTo(l, -rh * (i + 1)); } ctx.fill();
    ctx.fillStyle = mix(c.accent, c.accentShade, 0.5); ctx.beginPath(); for (let i = 0; i < rows; i++) { ctx.moveTo(r, -rh * (i - 0.5)); ctx.lineTo(r, -rh * (i + 0.5)); ctx.lineTo(l + w * 0.55, -rh * i); } ctx.fill();
    // A band of brightness climbs the sheet now and then.
    const g = ((s.time * 2.2 + e.id * 37) % 260) - 40;
    ctx.fillStyle = CREAM; ctx.beginPath(); ctx.moveTo(l, -g); ctx.lineTo(r, -g - 26); ctx.lineTo(r, -g - 40); ctx.lineTo(l, -g - 14); ctx.fill();
    ctx.fillRect(l, -H, 5, H);
    ctx.restore();
    // Wear: cracks run out from where the beam goes in, over slab and face. Three focused shots break it: 4 cracks, then 9 and a lost corner.
    const cracks = hp > 0.99 ? 0 : hp > 0.66 ? 4 : hp > 0.4 ? 6 : 9;
    if (cracks) {
      const all = new Path2D(); all.addPath(body); all.addPath(face);
      ctx.save(); ctx.clip(all);
      const oy = -Math.min(98, H * 0.6), tree = new Path2D();
      for (let i = 0; i < cracks; i++) {
        let a = ((i + 0.5 + 0.5 * hash(e.id + i)) / cracks) * TAU, qx = 2, qy = oy; tree.moveTo(qx, qy);
        for (let q = 0; q < 5; q++) { const len = (12 + 12 * hash(e.id * 3 + i * 5 + q)) * (1.5 - hp); a += (hash(e.id + i * 7 + q) - 0.5) * 1.3; qx += Math.cos(a) * len * 0.7; qy += Math.sin(a) * len * 1.4; tree.lineTo(qx, qy); }
      }
      ctx.strokeStyle = CREAM; ctx.lineWidth = 5.5; ctx.stroke(tree); ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.stroke(tree);
      if (hp < 0.4) { ctx.fillStyle = INK; ctx.fill(poly([[r + D + 4, -H - 20], [r - 7, -H - 20], [r - 3, -H + 14], [r + 6, -H + 9], [r + 11, -H + 24], [r + D + 4, -H + 16]])); }
      ctx.restore();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(body); ctx.stroke(face);
    ctx.restore();
  }

  function shard(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), r = radius(e, 17) * 1.05;
    ctx.save(); ctx.translate(ex(e, s), ey(e, s)); ctx.rotate(Math.atan2(e.vy, e.vx) + Math.sin((s.time + e.id * 9) * 0.35) * 0.5);
    const p = poly([[r * 1.5, 0], [-r * 0.5, r * 0.8], [-r * 0.95, -r * 0.2], [-r * 0.2, -r * 0.75]]);
    ink(ctx, p, 8); ctx.fillStyle = c.accent; ctx.fill(p);
    ctx.fillStyle = c.pale; ctx.fill(poly([[r * 1.5, 0], [-r * 0.2, -r * 0.75], [-r * 0.15, 0]]));
    ctx.fillStyle = c.accentShade; ctx.fill(poly([[r * 1.5, 0], [-r * 0.5, r * 0.8], [-r * 0.15, 0]]));
    ctx.restore();
  }

  function beam(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), foc = e.data.focus === 1, len = e.data.len || 330, at = foc ? Math.min(e.data.focusAt, len) : len;
    const age = e.age + s.alpha, k = Math.min(easeOut(clamp(age / 2.2, 0, 1)), clamp((left(e) + 1) / 6, 0, 1));
    ctx.save(); ctx.translate(ex(e, s), ey(e, s)); ctx.scale(e.facing, 1);
    ctx.lineJoin = 'round';
    /** One straight run of light. The far end is torn, the near end tapers. */
    const run = (x0: number, x1: number, T: number, hot: boolean, torn: boolean) => {
      const w = T * k, n = torn ? T * 1.5 : 0; if (x1 - x0 < 2 || w < 0.5) return;
      const band = (q: number, grow: number, col: string) => {
        const h = w * q + grow, l = x1 + grow * 0.6; ctx.beginPath(); ctx.moveTo(x0, -h * 0.6); ctx.lineTo(x0 + 22, -h); ctx.lineTo(l, -h);
        if (torn) { ctx.lineTo(l + n * q, -h * 0.45); ctx.lineTo(l + n * q * 0.35, -h * 0.12); ctx.lineTo(l + n * q * 1.5, h * 0.12); ctx.lineTo(l + n * q * 0.2, h * 0.4); ctx.lineTo(l + n * q * 0.8, h); } else ctx.lineTo(l, h);
        ctx.lineTo(x0 + 22, h); ctx.lineTo(x0, h * 0.6); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      };
      band(1, 4.5, INK); band(1, 0, hot ? c.accent : c.accentShade);
      // Hard ticks run down the outer band so the beam has a direction.
      ctx.fillStyle = hot ? c.accentShade : c.accent; ctx.beginPath();
      for (let q = x0 + ((s.time * 26) % 74); q < x1 - 46; q += 74) for (const sd of [-1, 1]) { ctx.moveTo(q + 20, sd * w); ctx.lineTo(q + 46, sd * w); ctx.lineTo(q + 34, sd * w * 0.7); ctx.lineTo(q + 8, sd * w * 0.7); }
      ctx.fill();
      band(0.68, 0, hot ? c.pale : c.accent); band(0.34, 0, CREAM);
    };
    const L = len * easeOut(clamp((age + 1) / 3, 0, 1));
    run(0, Math.min(at, L), e.data.thick || 15, false, !foc);
    if (foc) { run(at, L, e.data.focusThick || 24, true, true); ctx.beginPath(); glint(ctx, at, 0, 74 * k, 0.2); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = CREAM; ctx.fill(); }
    ctx.beginPath(); glint(ctx, 0, 0, 40 * k, 0.2); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = CREAM; ctx.fill();
    ctx.restore();
  }

  function step(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), w = (e.w || 116) * easeOut(clamp((e.age + s.alpha + 1) / 5, 0, 1)), x = ex(e, s), y = ey(e, s), l = -w / 2;
    ctx.save(); ctx.translate(x, y);
    // A prism lying on its back: flat top, cut underside.
    const q = Math.min(16, w * 0.14), p = poly([[l, 0], [-l, 0], [-l - q, 15], [w * 0.12, 28], [-w * 0.12, 28], [l + q, 15]]);
    ink(ctx, p, 9); ctx.fillStyle = waning(e, s) ? c.pale : c.accent; ctx.fill(p);
    ctx.save(); ctx.clip(p);
    ctx.fillStyle = c.accentShade; ctx.beginPath(); ctx.moveTo(l + q, 15); ctx.lineTo(-l - q, 15); ctx.lineTo(w * 0.12, 28); ctx.lineTo(-w * 0.12, 28); ctx.moveTo(-l, 0); ctx.lineTo(-l - q, 15); ctx.lineTo(w * 0.24, 15); ctx.fill();
    ctx.fillStyle = c.pale; ctx.beginPath(); ctx.moveTo(l, 0); ctx.lineTo(l + w * 0.36, 0); ctx.lineTo(l + q + w * 0.16, 15); ctx.lineTo(l + q, 15); ctx.moveTo(-w * 0.02, 0); ctx.lineTo(w * 0.16, 0); ctx.lineTo(w * 0.04, 15); ctx.fill();
    ctx.fillStyle = CREAM; ctx.fillRect(l, 0, w, 5); ctx.restore(); ink(ctx, p, 2.6);
    ctx.restore();
  }

  function lampAt(e: Entity, s: Scene): [number, number] {
    const rise = easeOut(clamp((e.age + s.alpha) / 26, 0, 1));
    return [ex(e, s), ey(e, s) + (1 - rise) * 640];
  }
  function lighthouse(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), [x, y] = lampAt(e, s), out = clamp(left(e) / 20, 0, 1);
    // Night falls for the lamp: the city drops back so the light has something to cut.
    const t = s.cam; ctx.globalAlpha = 0.5 * Math.min(1, e.age / 14) * out; ctx.fillStyle = c.shade; ctx.fillRect(t.l - 200, t.t - 200, t.r - t.l + 400, t.b - t.t + 400); ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(x, y + (1 - out) * 500);
    const white: Mat = { base: mix(c.pale, c.main, 0.42), shade: mix(c.pale, c.shade, 0.7) }, navy: Mat = { base: c.main, shade: c.shade }, gold: Mat = { base: c.accent, shade: c.accentShade, lit: c.pale };
    const W = (q: number) => 62 + q * 0.085;
    const tower = poly([[-W(70), 70], [W(70), 70], [W(1500), 1500], [-W(1500), 1500]]);
    cel(ctx, tower, white, { depth: 34, line: 5 });
    ctx.save(); ctx.clip(tower);
    for (let i = 0; i < 6; i++) { const q = 170 + i * 220; ctx.fillStyle = navy.base; ctx.beginPath(); ctx.moveTo(-300, q); ctx.lineTo(300, q - 46); ctx.lineTo(300, q + 58); ctx.lineTo(-300, q + 104); ctx.fill(); ctx.fillStyle = navy.shade; ctx.beginPath(); ctx.moveTo(26, q - 25); ctx.lineTo(300, q - 46); ctx.lineTo(300, q + 58); ctx.lineTo(26, q + 79); ctx.fill(); }
    ctx.restore(); ink(ctx, tower, 5);
    cel(ctx, poly([[-92, 54], [92, 54], [80, 76], [-80, 76]]), navy, { depth: 8, line: 5 });
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); for (let i = -4; i <= 4; i++) { ctx.moveTo(i * 21, 54); ctx.lineTo(i * 21, 30); } ctx.moveTo(-88, 30); ctx.lineTo(88, 30); ctx.stroke();
    // Lens room: stacked prisms around the lamp.
    const room = poly([[-46, 54], [46, 54], [46, -46], [-46, -46]]);
    ctx.fillStyle = c.accent; ctx.fill(room);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? c.pale : c.accentShade; const q = -46 + i * 16.6; ctx.beginPath(); ctx.moveTo(-46, q); ctx.lineTo(46, q); ctx.lineTo(38, q + 9); ctx.lineTo(-38, q + 9); ctx.fill(); }
    ctx.fillStyle = CREAM; ctx.beginPath(); ctx.arc(0, 2, 23 + Math.sin(s.time * 0.5) * 2, 0, TAU); ctx.fill();
    ink(ctx, room, 5); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-16, -46); ctx.lineTo(-16, 54); ctx.moveTo(16, -46); ctx.lineTo(16, 54); ctx.stroke();
    cel(ctx, poly([[-58, -46], [58, -46], [30, -84], [8, -96], [8, -120], [-8, -120], [-8, -96], [-30, -84]]), gold, { depth: 9, rim: 4, line: 5 });
    ctx.restore();
  }
  /** Landfall's light: a hard wedge from the lamp, over the building and under the fighters. The hit is a capsule of the same half-width. */
  function sweep(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), [x, y] = lampAt(e, s), a = ((e.data.angle ?? 90) * Math.PI) / 180, len = e.data.len || 2200, hot = e.data.on === 2;
    // Before it burns, a thin guide line shows exactly where the sweep will start.
    if (!e.data.on) {
      if (left(e) < 34) return;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.setLineDash([26, 18]); ctx.lineDashOffset = -s.time * 3; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(50, 0); ctx.lineTo(len, 0); ctx.lineWidth = 11; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 5; ctx.strokeStyle = c.accent; ctx.stroke(); ctx.restore();
      return;
    }
    const half = (e.hits[0]?.r ?? 62) * 1.02, on = 0.94 + 0.06 * Math.sin(s.time * 1.7);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const wedge = (q: number, col: string) => { const w0 = 20 * q * on, w1 = half * 1.06 * q * on; ctx.beginPath(); ctx.moveTo(0, -w0); ctx.lineTo(260, -w1); ctx.lineTo(len, -w1); ctx.lineTo(len, w1); ctx.lineTo(260, w1); ctx.lineTo(0, w0); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
    wedge(1 + 6 / half, INK); wedge(1, hot ? c.accent : c.accentShade); wedge(0.84, hot ? c.pale : c.accent); wedge(0.6, hot ? CREAM : c.pale); wedge(0.28, hot ? '#ffffff' : CREAM);
    ctx.fillStyle = c.pale; ctx.beginPath();
    for (let q = (s.time * 34) % 190 + 200; q < len; q += 190) { const w1 = half * on; ctx.moveTo(q, -w1 * 0.86); ctx.lineTo(q + 60, -w1 * 0.86); ctx.lineTo(q + 36, -w1 * 0.6); ctx.lineTo(q - 24, -w1 * 0.6); ctx.moveTo(q, w1 * 0.86); ctx.lineTo(q + 60, w1 * 0.86); ctx.lineTo(q + 36, w1 * 0.6); ctx.lineTo(q - 24, w1 * 0.6); }
    ctx.fill();
    ctx.restore();
    ctx.beginPath(); glint(ctx, x, y + 2, 120 * on * (1 + 0.1 * Math.sin(s.time * 0.8)), 0.14); ctx.fillStyle = CREAM; ctx.fill();
  }

  // ── Ballast ──
  function anchor(ctx: Ctx, e: Entity, s: Scene) {
    const m = mats(e, s), x = ex(e, s), y = ey(e, s), v = s.views[e.owner];
    const h = v ? v.joint('handF') : { x: s.pos[e.owner * 2], y: s.pos[e.owner * 2 + 1] - 70 };
    const d = Math.hypot(x - h.x, y - h.y), r = e.hits[0]?.r ?? 28, taut = e.data.pull || e.data.latched || e.data.mode === 2 ? 0 : e.data.back ? 0.16 : e.data.mode === 0 ? 0.1 : 0.05;
    const a = d > 8 ? Math.atan2(y - h.y, x - h.x) : Math.atan2(e.vy, e.vx || e.facing), S = r * 2.5;
    const rx = x - Math.cos(a) * S * 0.62, ry = y - Math.sin(a) * S * 0.62;
    if (d > 24) chainLinks(ctx, h.x, h.y, rx, ry, clamp(d * taut, 0, 60), m.metal2, 11);
    ctx.save(); ctx.translate(rx, ry); ctx.rotate(a - Math.PI / 2);
    anchorShape(ctx, S, m.metal, m.metal2, 3);
    ctx.restore();
  }

  const wave = (x: number, t: number, k: number) => Math.sin(x * 0.011 + t * 0.045 + k) * 9 + Math.sin(x * 0.027 - t * 0.07 + k * 2) * 5;
  function level(e: Entity, s: Scene) { return e.data.level ?? ey(e, s); }
  function waterPath(ctx: Ctx, s: Scene, y: number, k: number, depth: number) {
    const l = s.cam.l - 120, r = s.cam.r + 120;
    ctx.beginPath(); ctx.moveTo(l, y + wave(l, s.time, k));
    for (let x = l; x <= r + 30; x += 30) ctx.lineTo(x, y + wave(x, s.time, k));
    if (depth > 0) for (let x = r + 30; x >= l; x -= 30) ctx.lineTo(x, y + depth + wave(x, s.time, k + 0.6) * 0.8);
    else { ctx.lineTo(r + 30, s.cam.b + 200); ctx.lineTo(l, s.cam.b + 200); }
    ctx.closePath();
  }
  const SEA = ['#0f5a7d', '#17779a', '#2aa0b8', '#8fe8e6'];
  function floodBack(ctx: Ctx, e: Entity, s: Scene) {
    const y = level(e, s);
    ctx.globalAlpha = 0.9; ctx.fillStyle = SEA[1]; waterPath(ctx, s, y - 26, 2.4, 0); ctx.fill();
    ctx.fillStyle = SEA[0]; waterPath(ctx, s, y + 46, 4.1, 0); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = SEA[3]; waterPath(ctx, s, y - 26, 2.4, 6); ctx.fill();
  }
  function water(ctx: Ctx, e: Entity, s: Scene) {
    // Tint the building under the surface, and let light shafts lean through.
    const y = level(e, s);
    ctx.save(); waterPath(ctx, s, y, 0, 0); ctx.clip();
    ctx.globalAlpha = 0.5; ctx.fillStyle = SEA[1]; ctx.fillRect(s.cam.l - 200, y - 40, s.cam.r - s.cam.l + 400, 3000);
    ctx.globalAlpha = 0.2; ctx.fillStyle = SEA[3]; ctx.beginPath();
    for (let i = 0; i < 7; i++) { const x = -1100 + i * 330 + Math.sin(s.time * 0.012 + i) * 50, w = 60 + hash(i) * 70; ctx.moveTo(x, y - 20); ctx.lineTo(x + w, y - 20); ctx.lineTo(x + w + 330, y + 900); ctx.lineTo(x + 240, y + 900); }
    ctx.fill(); ctx.restore();
    // Bubbles.
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.fillStyle = SEA[3]; ctx.beginPath();
    for (let i = 0; i < 26; i++) { const by = s.cam.b - ((s.time * (1.6 + hash(i) * 1.6) + hash(i + 40) * 900) % Math.max(60, s.cam.b - y)), bx = lerp(s.cam.l, s.cam.r, hash(i + 80)) + Math.sin(s.time * 0.06 + i) * 9, r = 3 + hash(i + 3) * 7; ctx.moveTo(bx + r, by); ctx.arc(bx, by, r, 0, TAU); }
    ctx.stroke(); ctx.fill();
  }
  function surface(ctx: Ctx, e: Entity, s: Scene) {
    const y = level(e, s);
    ctx.globalAlpha = 0.13; ctx.fillStyle = SEA[2]; waterPath(ctx, s, y, 0, 0); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = INK; waterPath(ctx, s, y - 4, 0, 24); ctx.fill();
    ctx.fillStyle = SEA[2]; waterPath(ctx, s, y, 0, 16); ctx.fill();
    ctx.fillStyle = CREAM; waterPath(ctx, s, y, 0, 7); ctx.fill();
    // Foam lumps ride the crest.
    ctx.beginPath(); for (let x = Math.floor(s.cam.l / 150) * 150; x < s.cam.r + 100; x += 150) { const q = x + Math.sin(s.time * 0.02 + x) * 26, r = 9 + hash(x) * 8; ctx.moveTo(q + r, y + wave(q, s.time, 0)); ctx.arc(q, y + wave(q, s.time, 0) + 2, r, 0, TAU); ctx.arc(q + r * 1.2, y + wave(q, s.time, 0) + 4, r * 0.7, 0, TAU); }
    ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = CREAM; ctx.fill();
  }

  /** Where a giant is about to land: hard stripes on the floor and a dropping column of arrows. */
  function warn(ctx: Ctx, x: number, floor: number, r: number, col: string, k: number, time: number) {
    ctx.save(); ctx.translate(x, floor);
    const q = r * (1.25 - 0.25 * k);
    ctx.fillStyle = INK; ctx.fillRect(-q - 4, -10, q * 2 + 8, 14);
    ctx.fillStyle = col; ctx.fillRect(-q, -6, q * 2, 8);
    ctx.fillStyle = INK; ctx.beginPath(); for (let i = -q + ((time * 2) % 28); i < q - 12; i += 28) { ctx.moveTo(i, 2); ctx.lineTo(i + 8, -6); ctx.lineTo(i + 18, -6); ctx.lineTo(i + 10, 2); } ctx.fill();
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * q, -14); ctx.lineTo(sd * q, -62); ctx.lineTo(sd * (q - 20), -62); ctx.lineWidth = 11; ctx.strokeStyle = INK; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt'; ctx.stroke(); ctx.lineWidth = 5; ctx.strokeStyle = col; ctx.stroke(); }
    ctx.beginPath(); for (let i = 0; i < 3; i++) { const y = -320 + ((time * 7 + i * 74) % 222), w = 24; ctx.moveTo(-w, y); ctx.lineTo(0, y + 20); ctx.lineTo(w, y); ctx.lineTo(w, y + 13); ctx.lineTo(0, y + 33); ctx.lineTo(-w, y + 13); ctx.closePath(); }
    ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
    ctx.restore();
  }

  function greatAnchor(ctx: Ctx, e: Entity, s: Scene) {
    const m = mats(e, s), c = owner(e, s), d = e.data, x = ex(e, s), r = d.r || 120, S = r * (d.big ? 3.9 : 3.1), floor = d.ty ?? 0;
    if (e.age <= d.warn + 2) warn(ctx, x, floor, r, d.big ? c.pale : c.accent, clamp(e.age / d.warn, 0, 1), s.time);
    if (e.age < d.warn) return;
    // The crown bites the roof; near the end the chain hauls it back up.
    const up = easeIn(clamp(1 - left(e) / 14, 0, 1)) * 1500, top = ey(e, s) + 16 - S - up;
    chainLinks(ctx, x, Math.min(s.cam.t, top) - 260, x, top + 6, 0, m.metal2, 42);
    ctx.save(); ctx.translate(x, top); anchorShape(ctx, S, m.metal, m.metal2, 6); ctx.restore();
    if (d.landed && s.world.frame - d.landed < 12) { // ground cracks outward
      ctx.beginPath(); for (let i = 0; i < 7; i++) { const g = -0.35 - i * 0.4, l = r * (1.1 + hash(i) * 0.6) * easeOut(clamp((s.world.frame - d.landed + 1) / 5, 0, 1)); ctx.moveTo(x + Math.cos(g) * r * 0.4, floor + Math.sin(g) * 14); ctx.lineTo(x + Math.cos(g) * l, floor + Math.sin(g) * l * 0.55); ctx.lineTo(x + Math.cos(g + 0.13) * r * 0.4, floor + Math.sin(g + 0.13) * 14); }
      ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = CREAM; ctx.fill();
    }
  }

  function shock(ctx: Ctx, e: Entity, s: Scene) {
    if (e.data.burst) { slam(ctx, e, s); return; }
    const c = owner(e, s), x = ex(e, s), y = s.floor(ex(e, s), ey(e, s) - 40) ?? ey(e, s), r = radius(e, 22), k = clamp(left(e) / 6, 0.2, 1);
    ctx.save(); ctx.translate(x, y); ctx.scale(e.facing, 1);
    const f = Math.floor(s.time / 3) % 2, h = (r * 2.1 + f * 8) * k;
    const p = poly([[-r * 1.9, 0], [-r * 1.15, -h * 0.42], [-r * 0.85, -h * 0.2], [-r * 0.15, -h * 0.85], [r * 0.1, -h * 0.5], [r * 0.95, -h], [r * 0.85, -h * 0.35], [r * 1.3, 0]]);
    ink(ctx, p, 9); ctx.fillStyle = c.accent; ctx.fill(p);
    ctx.fillStyle = c.pale; ctx.fill(poly([[-r * 0.9, 0], [-r * 0.15, -h * 0.48], [r * 0.12, -h * 0.24], [r * 0.74, -h * 0.66], [r * 0.7, 0]]));
    ctx.restore();
  }

  /** Standing crown of ink-edged spikes, as wide as the hit. */
  function slam(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), r = e.hits[0]?.r ?? 84, x = ex(e, s), y = ey(e, s), k = clamp((e.age + s.alpha) / Math.max(1, e.life), 0, 1);
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath(); const n = 9;
      for (let i = 0; i < n; i++) { const g = -Math.PI * (0.04 + (0.92 * i) / (n - 1)), l = r * (i % 2 ? 0.78 : 1.18) * (0.7 + 0.45 * k) * (pass ? 0.72 : 1), w = 0.17 * (1 - k * 0.4); ctx.moveTo(x + Math.cos(g - w) * r * 0.3, y + Math.sin(g - w) * r * 0.2); ctx.lineTo(x + Math.cos(g) * l, y + Math.sin(g) * l); ctx.lineTo(x + Math.cos(g + w) * r * 0.3, y + Math.sin(g + w) * r * 0.2); ctx.closePath(); }
      if (!pass) { ctx.lineJoin = 'round'; ctx.lineWidth = 9; ctx.strokeStyle = INK; ctx.stroke(); }
      ctx.fillStyle = pass ? c.pale : c.accent; ctx.fill();
    }
  }

  // ── Tourbillon ──
  function gear(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), m = mats(e, s), r = radius(e, 24), x = ex(e, s), y = ey(e, s), tick = e.data.tick ?? 0;
    // Snap a notch per tick with a little overshoot, like an escapement.
    let k = seenTick.get(e.id); if (!k) { k = { tick, at: s.time - 20 }; seenTick.set(e.id, k); if (seenTick.size > 24) seenTick.delete(seenTick.keys().next().value!); }
    if (k.tick !== tick) { k.tick = tick; k.at = s.time; }
    const since = s.time - k.at, back = e.data.back === 1, over = Math.exp(-since * 0.35) * Math.cos(since * 0.9);
    const rot = tick * (TAU / 6) * (back ? -1 : 1) - over * 0.5 + 0;
    // Tick marks left along the way it came.
    ctx.strokeStyle = INK; ctx.lineCap = 'round';
    if (e.data.t <= e.data.move && e.age > 1) {
      const dir = Math.sign(e.vx) || 1; ctx.beginPath(); for (let i = 1; i <= 3; i++) { ctx.moveTo(x - dir * (r + i * 15), y - 9 + i * 2); ctx.lineTo(x - dir * (r + i * 15), y + 9 - i * 2); }
      ctx.lineWidth = 8; ctx.stroke(); ctx.lineWidth = 3.6; ctx.strokeStyle = c.accent; ctx.stroke();
    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    const p = gearPath(r * 1.2, 8);
    ink(ctx, p, 8); ctx.restore();
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    cel(ctx, p, back ? { base: c.accent, shade: c.accentShade } : { base: m.metal.base, shade: m.metal.shade }, { depth: 5, line: 2.6 });
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = back ? c.accentShade : c.accent; ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, r * 0.2, 0, TAU); ctx.fillStyle = c.pale; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
  }

  function spareView(e: Entity, s: Scene): FighterView | null {
    const f = s.world.fighters[e.owner]; if (!f || !make) return null;
    return (spare[e.owner] ??= make(f));
  }
  /** A stand-in fighter in a chosen state, so ghosts use the real figure. */
  function pose(f: Fighter, e: Entity, over: Partial<Fighter>): Fighter {
    return { ...f, x: e.x, y: e.y, px: e.x, py: e.y, vx: 0, vy: 0, kx: 0, ky: 0, hitstop: 0, stopVictim: false, invuln: 0, grounded: true, move: null, grabId: -1, pending: null, ...over };
  }
  /** Draw a view into a scratch canvas and keep only its outline. Costs one figure draw plus a few small blits. */
  function outlined(ctx: Ctx, v: FighterView, x: number, y: number, facing: number, col: string, inner: string, z: number) {
    const W = 260, H = 240, sc = clamp(z, 0.6, 2);
    figure ??= document.createElement('canvas'); outline ??= document.createElement('canvas');
    const cw = Math.ceil(W * sc), ch = Math.ceil(H * sc);
    if (figure.width !== cw || figure.height !== ch) { figure.width = outline.width = cw; figure.height = outline.height = ch; }
    const a = figure.getContext('2d')!, b = outline.getContext('2d')!;
    a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, cw, ch);
    a.setTransform(sc, 0, 0, sc, (-x + W / 2) * sc, (-y + H - 40) * sc); v.draw(a, { flat: col, bare: true });
    b.setTransform(1, 0, 0, 1, 0, 0); b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, cw, ch);
    const o = 3.4 * sc; for (let i = 0; i < 8; i++) b.drawImage(figure, Math.cos((i / 8) * TAU) * o, Math.sin((i / 8) * TAU) * o);
    b.globalCompositeOperation = 'destination-out'; b.drawImage(figure, 0, 0);
    ctx.save(); ctx.globalAlpha = 0.3; ctx.drawImage(figure, x - W / 2, y - H + 40, W, H); ctx.globalAlpha = 1; ctx.drawImage(outline, x - W / 2, y - H + 40, W, H); ctx.restore();
    void facing; void inner;
  }

  function dial(ctx: Ctx, x: number, y: number, r: number, c: OwnerColors, frac: number, line: number) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.lineWidth = line + 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = line; ctx.strokeStyle = c.accent; ctx.stroke();
    ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, q = i % 3 ? 0.84 : 0.72; ctx.moveTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93); ctx.lineTo(x + Math.cos(a) * r * q, y + Math.sin(a) * r * q); }
    ctx.lineWidth = line * 0.8; ctx.strokeStyle = c.accent; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(frac * TAU - Math.PI / 2) * r * 0.78, y + Math.sin(frac * TAU - Math.PI / 2) * r * 0.78);
    ctx.moveTo(x, y); ctx.lineTo(x + Math.cos((frac * TAU) / 12 - Math.PI / 2) * r * 0.5, y + Math.sin((frac * TAU) / 12 - Math.PI / 2) * r * 0.5);
    ctx.lineCap = 'round'; ctx.lineWidth = line + 4; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = line; ctx.strokeStyle = c.pale; ctx.stroke();
  }

  function ghost(ctx: Ctx, e: Entity, s: Scene) {
    const f = s.world.fighters[e.owner]; if (!f || f.state === 'dead') return;
    const c = owner(e, s), x = ex(e, s), y = ey(e, s), fx = s.pos[e.owner * 2], fy = s.pos[e.owner * 2 + 1];
    // Dotted trail: the actual path she will run back along.
    const H = f.history, n = H.length;
    if (n > 8) {
      ctx.beginPath(); let lx = x, ly = y - 62, run = 0;
      for (let i = Math.max(0, n - 90); i < n; i++) {
        const q = H[i], qx = q.x, qy = q.y - 62, d = Math.hypot(qx - lx, qy - ly); run += d; lx = qx; ly = qy;
        if (run > 23) { run = 0; const r = 4.6; ctx.moveTo(qx + r, qy); ctx.arc(qx, qy, r, 0, TAU); }
      }
      ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = c.accent; ctx.fill();
    }
    // Everything inside this ring is hit when she arrives: wait one step outside it.
    const R = f.def.moves.dspecial?.params?.hitR ?? 0;
    if (R) { ctx.beginPath(); ctx.arc(x, y - 58, R, 0, TAU); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = c.accent; ctx.stroke(); }
    if (Math.hypot(fx - x, fy - y) < 34) return; // standing in it: no second figure to read
    const v = spareView(e, s); if (!v) return;
    v.update(pose(f, e, { state: 'idle', sf: Math.floor(s.time) % 60, facing: (e.data.facing as 1 | -1) || e.facing || 1 }), s.world, x, y, s.dt);
    dial(ctx, x, y - 66, 47, c, (s.time % 90) / 90, 3);
    outlined(ctx, v, x, y, e.facing, c.accent, c.accentShade, s.cam.zoom);
  }

  function echo(ctx: Ctx, e: Entity, s: Scene) {
    const f = s.world.fighters[e.owner]; if (!f) return;
    const c = owner(e, s), x = ex(e, s), y = ey(e, s), def = s.world.fighters.find((q) => q.char === e.from)?.def.moves.sspecial ?? f.def.moves.sspecial;
    if (e.data.strike === 2) return;
    const strike = e.data.strike === 1, h = def.hits[0];
    const frame = strike ? (h?.from ?? 9) : Math.max(1, (h?.from ?? 9) - 2);
    const v = spareView(e, s); if (!v) return;
    v.update(pose(f, e, { state: 'attack', sf: frame, facing: e.facing, move: { slot: 'sspecial', def, frame, total: def.total, hits: def.hits, charge: 0, charging: false, connected: false, log: {}, airborne: false, from: e.from, v: {} } }), s.world, x, y, s.dt);
    if (strike) {
      // Speed bars behind the lunge.
      ctx.beginPath(); for (let i = 0; i < 4; i++) { const by = y - 34 - i * 22, l = 90 + hash(i + e.id) * 60; ctx.moveTo(x - e.facing * 26, by); ctx.lineTo(x - e.facing * (26 + l), by + 3); ctx.lineTo(x - e.facing * 26, by + 7); } ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = c.accent; ctx.fill();
      v.draw(ctx, { flat: c.accent }); outlined(ctx, v, x, y, e.facing, c.pale, c.accent, s.cam.zoom);
    } else {
      outlined(ctx, v, x, y, e.facing, c.accent, c.accentShade, s.cam.zoom);
      const fuse = e.data.fuse ?? 0; // little countdown wedge above the head
      ctx.beginPath(); ctx.moveTo(x, y - 160); ctx.arc(x, y - 160, 14, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(fuse / 32, 0, 1)); ctx.closePath(); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = c.accent; ctx.fill();
    }
  }

  /** Thirteenth Hour: a dial with thirteen numbers fills the sky behind the roof. Pale, because she is dark and so is anyone caught in it. */
  function clockFace(ctx: Ctx, s: Scene) {
    const ts = s.world.timestop!, o = s.world.fighters[ts.owner], c = colorsOf(o), m = PALETTES[o?.char ?? 'tourbillon'][0].m;
    const t = 1 - ts.ticks / Math.max(1, ts.total), k = easeOut(clamp((ts.total - ts.ticks) / 12, 0, 1)) * (ts.ticks < 8 ? ts.ticks / 8 : 1), cam = s.cam;
    ctx.globalAlpha = 0.82 * k; ctx.fillStyle = mix(c.accentShade, c.main, 0.45); ctx.fillRect(cam.l - 200, cam.t - 200, cam.r - cam.l + 400, cam.b - cam.t + 400); ctx.globalAlpha = 1;
    const R = 520 * (0.7 + 0.3 * k), x = 0, y = -210;
    ctx.globalAlpha = k;
    ctx.fillStyle = mix(c.accent, CREAM, 0.35); ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    ctx.lineWidth = 18; ctx.strokeStyle = mix(m.metal.base, c.shade, 0.35); ctx.stroke(); ctx.lineWidth = 5; ctx.strokeStyle = mix(c.accent, c.accentShade, 0.6); ctx.beginPath(); ctx.arc(x, y, R * 0.93, 0, TAU); ctx.moveTo(x + R * 0.62, y); ctx.arc(x, y, R * 0.62, 0, TAU); ctx.stroke();
    // Time used up, as a filled slice.
    ctx.fillStyle = mix(c.accent, c.accentShade, 0.35); ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, R * 0.62, -Math.PI / 2, -Math.PI / 2 + TAU * t); ctx.closePath(); ctx.fill();
    const tick = Math.floor(t * 13);
    for (let i = 0; i < 13; i++) { const a = ((i + 1) / 13) * TAU - Math.PI / 2, on = i < tick, last = i === 12; text(ctx, ROMAN[i], x + Math.cos(a) * R * 0.78, y + Math.sin(a) * R * 0.78, last ? 74 : 50, last ? c.main : on ? c.shade : mix(c.accent, c.accentShade, 0.7), { align: 'center', base: 'middle' }); }
    const hand = (a: number, l: number, w: number, col: string) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(-w, 34); ctx.lineTo(-w * 0.5, -l * 0.7); ctx.lineTo(0, -l); ctx.lineTo(w * 0.5, -l * 0.7); ctx.lineTo(w, 34); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.restore(); };
    hand((tick / 13) * TAU, R * 0.46, 17, mix(c.accentShade, c.main, 0.4)); hand(t * TAU, R * 0.7, 11, c.main);
    ctx.beginPath(); ctx.arc(x, y, 22, 0, TAU); ctx.fillStyle = c.main; ctx.fill(); ctx.globalAlpha = 1;
  }

  // ── Gavel ──
  function lot(ctx: Ctx, e: Entity, s: Scene) {
    const m = mats(e, s), c = owner(e, s), x = ex(e, s), y = ey(e, s), type = e.data.type ?? 0, r = radius(e, 24);
    ctx.save(); ctx.translate(x, y);
    ctx.rotate((e.data.spin ?? 0) * (type === 1 ? 0.15 : 1)); lotItem(ctx, type, r, m.metal, c); ctx.restore();
  }

  function podium(ctx: Ctx, e: Entity, s: Scene) {
    const c = owner(e, s), m = mats(e, s), k = Math.min(easeOut(clamp((e.age + s.alpha) / 5, 0, 1)), clamp(left(e) / 8, 0, 1)), h = (e.h || 70) * k;
    if (h < 2) return;
    ctx.save(); ctx.translate(ex(e, s), ey(e, s));
    const wood: Mat = m.wood, gold: Mat = m.metal;
    cel(ctx, poly([[-34, 0], [34, 0], [40, -h], [-40, -h]]), { base: c.main, shade: c.shade }, { depth: 10, line: 4 });
    if (h > 30) { cel(ctx, poly([[-22, -8], [22, -8], [26, -h + 14], [-26, -h + 14]]), { base: c.accent, shade: c.accentShade }, { depth: 6, line: 2.6 }); if (h > 60) coin(ctx, 0, -h * 0.48, 13, 0, 2.6); }
    cel(ctx, poly([[-50, -h - 10], [50, -h - 10], [46, -h + 4], [-46, -h + 4]]), gold, { depth: 5, line: 4 });
    cel(ctx, poly([[-46, -7], [46, -7], [50, 2], [-50, 2]]), wood, { depth: 4, line: 4 });
    ctx.restore();
  }

  function greatGavel(ctx: Ctx, e: Entity, s: Scene) {
    const d = e.data; if (!d.show) return;
    const c = owner(e, s), m = mats(e, s), n = d.n ?? 1, x = ex(e, s), fall = clamp(d.landed ? 1 : (d.fall ?? 0) + (d.fall > 0 ? s.alpha / d.drop : 0), 0, 1), r = d.r || 108;
    const floor = d.ty ?? 0, t = e.age - d.wait, down = fall >= 1;
    if (!down) warn(ctx, x, floor, r, n === 3 ? c.pale : c.accent, clamp(t / d.warn, 0, 1), s.time);
    // It swings from a pivot far off to one side, so it really arcs in.
    const side = n % 2 ? 1 : -1, reach = 980, HH = r * 1.5, raise = down ? 0 : lerp(0.62, 0, easeIn(fall)) + (1 - easeOut(clamp(t / 12, 0, 1))) * 0.5;
    const out = easeIn(1 - clamp(left(e) / 12, 0, 1)) * 0.8;
    ctx.save(); ctx.translate(x + side * reach, floor - HH / 2); ctx.rotate(side * (raise + out)); ctx.translate(-side * reach, 0); ctx.scale(side, 1);
    if (!down && fall > 0.05) { ctx.beginPath(); for (let i = 0; i < 3; i++) { ctx.moveTo(-r * 0.7 + i * r * 0.6, -HH * 0.6); ctx.lineTo(-r * 0.62 + i * r * 0.6, -HH * (1.5 + i * 0.2)); ctx.lineTo(-r * 0.4 + i * r * 0.6, -HH * 0.6); } ctx.fillStyle = c.pale; ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke(); ctx.fill(); }
    const wood: Mat = m.wood, gold: Mat = { ...m.metal };
    const handle = poly([[r * 0.8, -r * 0.16], [reach + 300, -r * 0.3], [reach + 300, r * 0.3], [r * 0.8, r * 0.16]]);
    cel(ctx, handle, wood, { depth: 12, rim: 6, line: 6 });
    cel(ctx, poly([[r * 1.02, -r * 0.25], [r * 1.3, -r * 0.25], [r * 1.3, r * 0.25], [r * 1.02, r * 0.25]]), gold, { depth: 10, line: 5 });
    const hw = r * 0.95, head = poly([[-hw, -HH / 2], [hw, -HH / 2], [hw, HH / 2], [-hw, HH / 2]]);
    ctx.strokeStyle = INK; ctx.lineWidth = 14; ctx.lineJoin = 'round'; ctx.stroke(head);
    cel(ctx, head, wood, { depth: 26, rim: 9, line: 6 });
    for (const q of [-HH / 2, HH / 2 - HH * 0.2]) cel(ctx, poly([[-hw - 9, q], [hw + 9, q], [hw + 9, q + HH * 0.2], [-hw - 9, q + HH * 0.2]]), gold, { depth: 9, rim: 5, line: 6 });
    cel(ctx, poly([[-hw, -HH * 0.13], [hw, -HH * 0.13], [hw, HH * 0.13], [-hw, HH * 0.13]]), { base: c.accent, shade: c.accentShade }, { depth: 9, line: 4 });
    ctx.save(); ctx.scale(side, 1); text(ctx, n === 1 ? 'GOING' : n === 2 ? 'GOING' : 'GONE', 0, 3, HH * 0.19, c.pale, { align: 'center', base: 'middle' }); ctx.restore();
    ctx.restore();
  }
  return layer;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII'];

/** Vase, painting or safe, centred, fitting radius r. Shared with the HUD's next-lot chip. */
export function lotItem(ctx: Ctx, type: number, r: number, gold: Mat, c: OwnerColors, line = 3): void {
  const u = r / 24;
  if (type === 0) {
    const p = new Path2D(`M ${-9 * u} ${-25 * u} L ${9 * u} ${-25 * u} L ${6 * u} ${-15 * u} Q ${23 * u} ${-7 * u} ${16 * u} ${10 * u} Q ${12 * u} ${18 * u} ${8 * u} ${25 * u} L ${-8 * u} ${25 * u} Q ${-12 * u} ${18 * u} ${-16 * u} ${10 * u} Q ${-23 * u} ${-7 * u} ${-6 * u} ${-15 * u} Z`);
    ink(ctx, p, line * 2.6); cel(ctx, p, { base: '#7fd0c4', shade: '#3f8f93' }, { depth: 7 * u, line });
    ctx.save(); ctx.clip(p); ctx.fillStyle = CREAM; ctx.fillRect(-30 * u, -4 * u, 60 * u, 10 * u); ctx.strokeStyle = c.accent; ctx.lineWidth = 2.6 * u; ctx.beginPath(); for (let i = -4; i < 5; i++) { ctx.moveTo(i * 8 * u, 4 * u); ctx.lineTo((i + 0.5) * 8 * u, -2 * u); ctx.lineTo((i + 1) * 8 * u, 4 * u); } ctx.stroke(); ctx.restore(); ink(ctx, p, line);
  } else if (type === 1) {
    const o = poly([[-27 * u, -21 * u], [27 * u, -21 * u], [27 * u, 21 * u], [-27 * u, 21 * u]]);
    ink(ctx, o, line * 2.6); cel(ctx, o, gold, { depth: 5 * u, line });
    ctx.fillStyle = '#f2a27f'; ctx.fillRect(-19 * u, -13 * u, 38 * u, 26 * u); ctx.fillStyle = CREAM; ctx.beginPath(); ctx.arc(-6 * u, -2 * u, 6 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3f5f8f'; ctx.beginPath(); ctx.moveTo(-19 * u, 13 * u); ctx.lineTo(-19 * u, 3 * u); ctx.lineTo(-8 * u, 3 * u); ctx.lineTo(-8 * u, -3 * u); ctx.lineTo(0, -3 * u); ctx.lineTo(0, 5 * u); ctx.lineTo(6 * u, 5 * u); ctx.lineTo(6 * u, -9 * u); ctx.lineTo(13 * u, -9 * u); ctx.lineTo(13 * u, 3 * u); ctx.lineTo(19 * u, 3 * u); ctx.lineTo(19 * u, 13 * u); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = line * 0.8; ctx.strokeRect(-19 * u, -13 * u, 38 * u, 26 * u);
  } else {
    const o = new Path2D(); o.roundRect(-23 * u, -23 * u, 46 * u, 46 * u, 5 * u);
    ink(ctx, o, line * 2.6); cel(ctx, o, { base: '#6f7ba6', shade: '#434876', lit: '#a9b6dc' }, { depth: 8 * u, rim: 3 * u, line });
    const d = poly([[-16 * u, -16 * u], [16 * u, -16 * u], [16 * u, 16 * u], [-16 * u, 16 * u]]); ink(ctx, d, line * 0.8);
    ctx.beginPath(); ctx.arc(-1 * u, 0, 8.5 * u, 0, TAU); ctx.fillStyle = gold.base; ctx.fill(); ctx.lineWidth = line * 0.9; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-1 * u, -5 * u); ctx.lineTo(-1 * u, 1 * u); ctx.stroke(); ctx.fillStyle = gold.shade; ctx.fillRect(17 * u, -12 * u, 4 * u, 8 * u); ctx.fillRect(17 * u, 4 * u, 4 * u, 8 * u);
  }
}
