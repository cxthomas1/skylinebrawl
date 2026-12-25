/**
 * Display list for one figure. Parts are recorded back to front, then flushed in two passes: a heavy ink outline behind
 * everything (so limbs merge into one silhouette), then each part in flat base + hard shade + thin ink line.
 * Recording first also lets the same drawing code produce ghosts, hit flashes and tints.
 */
import { INK, LIGHT, mix, outline, type Mat } from '../cel';

type Ctx = CanvasRenderingContext2D;
const enum Kd { shape, limb, fill, stroke, group }

interface Item {
  kind: Kd; path: Path2D; inner: Path2D | null; clip: Path2D | null;
  mat: Mat | null; color: string; depth: number; line: number; sil: boolean; k: number;
  a: number; b: number; c: number; d: number; e: number; f: number;
  /** Rigid groups: cache key, radius and the index after their last part. */
  key: string; r: number; end: number;
}

/** Points are [x, y] for a smooth node or [x, y, 1] for a sharp corner. */
export type Pt = [number, number] | [number, number, number];

/** Closed (or open) curve through points, smooth except at corners. */
export function curve(pts: Pt[], closed = true, tension = 0.5): Path2D {
  const p = new Path2D();
  addCurve(p, pts, closed, tension);
  return p;
}
export function addCurve(p: Path2D, pts: Pt[], closed = true, tension = 0.5): void {
  const n = pts.length, t = tension / 3;
  p.moveTo(pts[0][0], pts[0][1]);
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const b = pts[i], c = pts[(i + 1) % n];
    const a = closed || i > 0 ? pts[(i - 1 + n) % n] : b, d = closed || i + 2 < n ? pts[(i + 2) % n] : c;
    const bs = b[2] === 1, cs = c[2] === 1;
    if (bs && cs) { p.lineTo(c[0], c[1]); continue; }
    const x1 = bs ? b[0] + (c[0] - b[0]) * 0.25 : b[0] + (c[0] - a[0]) * t * 1.15, y1 = bs ? b[1] + (c[1] - b[1]) * 0.25 : b[1] + (c[1] - a[1]) * t * 1.15;
    const x2 = cs ? c[0] - (c[0] - b[0]) * 0.25 : c[0] - (d[0] - b[0]) * t * 1.15, y2 = cs ? c[1] - (c[1] - b[1]) * 0.25 : c[1] - (d[1] - b[1]) * t * 1.15;
    p.bezierCurveTo(x1, y1, x2, y2, c[0], c[1]);
  }
  if (closed) p.closePath();
}
export function circle(x: number, y: number, r: number): Path2D { const p = new Path2D(); p.arc(x, y, r, 0, Math.PI * 2); p.closePath(); return p; }
export function ellipse(x: number, y: number, rx: number, ry: number, rot = 0): Path2D { const p = new Path2D(); p.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); p.closePath(); return p; }
export function rect(x: number, y: number, w: number, h: number, r = 0): Path2D { const p = new Path2D(); if (r) p.roundRect(x, y, w, h, r); else p.rect(x, y, w, h); return p; }
export function line(...c: number[]): Path2D { const p = new Path2D(); p.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) p.lineTo(c[i], c[i + 1]); return p; }
/** Build static shapes on first use (Path2D does not exist where the headless sim runs). */
export function once<T>(f: () => T): () => T { let v: T | undefined; return () => (v ??= f()); }

function addCapsule(p: Path2D, ax: number, ay: number, bx: number, by: number, ra: number, rb: number): void {
  const g = Math.atan2(by - ay, bx - ax);
  p.moveTo(ax + Math.cos(g + Math.PI / 2) * ra, ay + Math.sin(g + Math.PI / 2) * ra);
  p.arc(ax, ay, ra, g + Math.PI / 2, g - Math.PI / 2);
  p.arc(bx, by, rb, g - Math.PI / 2, g + Math.PI / 2);
  p.closePath();
}

const NONE = once(() => new Path2D());
/** Small stable number for a material or palette, for cache keys. */
const ids = new WeakMap<object, number>(); let nextId = 1;
export function idOf(o: object): number { let v = ids.get(o); if (!v) ids.set(o, (v = nextId++)); return v; }

const stamps = new Map<string, HTMLCanvasElement>(); let stampPx = 0;
/** Most stamp pixels kept (4 bytes each), and most painted afresh per figure per frame. Whatever misses is drawn as vectors. */
const STAMP_PX = 5e6, STAMP_NEW = 2;
const MX = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const STEP = Math.PI / 4;

export type Tint = 'none' | 'flash' | 'frozen' | 'invuln' | 'spent';
const tintCache: Record<string, Map<string, string>> = { flash: new Map(), frozen: new Map(), invuln: new Map(), spent: new Map() };
function grey(c: string, t: number): string {
  const v = parseInt(c.slice(1), 16), l = Math.round(((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.55 + (v & 255) * 0.15);
  return mix(c, '#' + ((1 << 24) | (l << 16) | (l << 8) | l).toString(16).slice(1), t);
}
function tinted(c: string, t: Tint): string {
  if (t === 'none' || c[0] !== '#' || c.length !== 7) return c;
  const m = tintCache[t];
  let v = m.get(c);
  if (v === undefined) {
    if (t === 'flash') v = c === INK ? INK : '#ffffff';
    else if (t === 'frozen') v = c === INK ? INK : mix(grey(c, 0.6), '#3b3566', 0.38);
    else if (t === 'invuln') v = c === INK ? '#4a4668' : mix(c, '#ffffff', 0.42);
    else v = c === INK ? INK : mix(grey(c, 0.35), '#2c2648', 0.22);
    m.set(c, v);
  }
  return v;
}

export class Painter {
  private items: Item[] = [];
  private n = 0;
  private st: number[] = [];
  private a = 1; private b = 0; private c = 0; private d = 1; private e = 0; private f = 0;
  /** Direction to the light in figure space. */
  lx = LIGHT.x; ly = LIGHT.y;
  /** Interior line weight multiplier and outline weight. Portraits use finer lines. */
  lw = 1; outScale = 1;
  /** Outline multiplier for the parts being recorded. Thin weapons use less so their colour survives at small size. */
  silK = 1;
  /** Draw rigid pieces from bitmaps (see setStamps in fighter-view.ts). Portraits are always vector. */
  cache = false;
  /** 0 tiny, 1 in game, 2 close up. */
  detail = 1;

  begin(ctx: Ctx, detail = 1, lw = 1): void {
    this.n = 0; this.st.length = 0;
    this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
    this.detail = detail; this.lw = lw; this.silK = 1;
    const m = ctx.getTransform();
    const det = m.a * m.d - m.b * m.c || 1;
    const x = (m.d * LIGHT.x - m.c * LIGHT.y) / det, y = (-m.b * LIGHT.x + m.a * LIGHT.y) / det, l = Math.hypot(x, y) || 1;
    this.lx = x / l; this.ly = y / l;
  }

  push(x: number, y: number, ang = 0, sx = 1, sy = sx): this {
    this.st.push(this.a, this.b, this.c, this.d, this.e, this.f);
    const { a, b, c, d } = this;
    this.e += a * x + c * y; this.f += b * x + d * y;
    const co = Math.cos(ang), si = Math.sin(ang);
    this.a = (a * co + c * si) * sx; this.b = (b * co + d * si) * sx;
    this.c = (-a * si + c * co) * sy; this.d = (-b * si + d * co) * sy;
    return this;
  }
  pop(): void {
    const s = this.st;
    this.f = s.pop()!; this.e = s.pop()!; this.d = s.pop()!; this.c = s.pop()!; this.b = s.pop()!; this.a = s.pop()!;
  }
  /** Map a point from the current frame to figure space. */
  map(x: number, y: number): [number, number] { return [this.a * x + this.c * y + this.e, this.b * x + this.d * y + this.f]; }

  private add(kind: Kd, path: Path2D): Item {
    let it = this.items[this.n];
    if (!it) { it = { kind, path, inner: null, clip: null, mat: null, color: '', depth: 0, line: 0, sil: false, k: 1, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, key: '', r: 0, end: 0 }; this.items[this.n] = it; }
    this.n++;
    it.kind = kind; it.path = path; it.inner = null; it.clip = null; it.mat = null; it.sil = false; it.k = this.silK;
    it.a = this.a; it.b = this.b; it.c = this.c; it.d = this.d; it.e = this.e; it.f = this.f;
    return it;
  }

  /**
   * A piece that never bends (head, boot, weapon head). Its inside is painted once per look, size and light angle and then
   * stamped, when `cache` is on. `key` must name everything that changes the
   * drawing; `r` is how far it reaches from the current origin.
   */
  rigid(key: string, r: number, draw: () => void): void {
    if (!this.cache) { draw(); return; }
    const it = this.add(Kd.group, NONE()); it.key = key; it.r = r;
    draw(); it.end = this.n;
  }

  /** A solid part: flat base, hard shade `depth` units deep on the side away from the light, ink line. */
  shape(path: Path2D, mat: Mat, depth = 4, line = 1.9, sil = true): void {
    const it = this.add(Kd.shape, path);
    it.mat = mat; it.depth = depth; it.line = line; it.sil = sil;
  }
  /** Flat decoration without ink, optionally clipped to the part it sits on. */
  fill(path: Path2D, color: string, clip: Path2D | null = null): void {
    const it = this.add(Kd.fill, path); it.color = color; it.clip = clip;
  }
  stroke(path: Path2D, width = 1.6, color = INK, clip: Path2D | null = null, sil = false): void {
    const it = this.add(Kd.stroke, path); it.color = color; it.line = width; it.clip = clip; it.sil = sil;
  }

  /**
   * A tapered tube through 2 or 3 points: the shade comes from a slimmer copy pushed toward the light, so limbs need no
   * clipping and elbows never show a seam. c = [x,y,r, x,y,r, ...]
   */
  tube(c: number[], mat: Mat, depth = 4, line = 1.9, sil = true): void {
    const o = new Path2D(), i = new Path2D();
    // Undo the frame rotation so the light stays fixed on screen.
    const k = 1 / (Math.hypot(this.a, this.b) || 1), det = this.a * this.d - this.b * this.c || 1;
    let lx = (this.d * this.lx - this.c * this.ly) / det, ly = (-this.b * this.lx + this.a * this.ly) / det;
    const l = Math.hypot(lx, ly) || 1; lx /= l; ly /= l; void k;
    const h = depth / 2;
    for (let q = 0; q + 5 < c.length; q += 3) {
      addCapsule(o, c[q], c[q + 1], c[q + 3], c[q + 4], c[q + 2], c[q + 5]);
      const ra = Math.max(0.3, c[q + 2] - h), rb = Math.max(0.3, c[q + 5] - h);
      const ka = c[q + 2] - ra, kb = c[q + 5] - rb;
      addCapsule(i, c[q] + lx * ka, c[q + 1] + ly * ka, c[q + 3] + lx * kb, c[q + 4] + ly * kb, ra, rb);
    }
    const it = this.add(Kd.limb, o);
    it.inner = i; it.mat = mat; it.depth = depth; it.line = line; it.sil = sil;
  }

  /** Cloth strip along a spine: pts = [x,y,halfWidth,...]. `tip` shapes the hem: 0 square, >0 pointed, <0 notched. */
  ribbon(c: number[], mat: Mat, depth = 4, line = 1.9, tip = 0, sil = true): void {
    const it = this.add(Kd.limb, ribbonPath(c, 0, 0, 0, tip));
    it.inner = ribbonPath(c, depth / 2, this.lx * depth / 2, this.ly * depth / 2, tip);
    it.mat = mat; it.line = line; it.sil = sil;
  }

  flush(ctx: Ctx, tint: Tint = 'none', flat?: string): void {
    const m = ctx.getTransform();
    const A = m.a, B = m.b, C = m.c, D = m.d, E = m.e, F = m.f;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const set = (i: Item) => ctx.setTransform(A * i.a + C * i.b, B * i.a + D * i.b, A * i.c + C * i.d, B * i.c + D * i.d, A * i.e + C * i.f + E, B * i.e + D * i.f + F);
    const inkC = flat ?? tinted(INK, tint);
    ctx.strokeStyle = inkC; ctx.fillStyle = inkC;
    const out = outline.width * this.outScale * 2;
    if (flat) for (let q = 0; q < this.n; q++) {
      const i = this.items[q];
      if (!i.sil || i.kind === Kd.group) continue;
      set(i); ctx.lineWidth = (i.kind === Kd.stroke ? i.line + out * i.k : out * i.k) / (Math.hypot(i.a, i.b) || 1);
      ctx.stroke(i.path); if (i.kind !== Kd.stroke) ctx.fill(i.path);
    } else if (out > 0) {
      // One stroke round everything of the same weight: far cheaper than one per part, and it is the same picture.
      ctx.setTransform(A, B, C, D, E, F);
      let k = 0;
      for (let q = 0; q < this.n; q++) { const i = this.items[q]; if (i.sil && i.kind < Kd.fill && i.k > k) k = i.k; }
      while (k > 0) { // heaviest first, then each lighter weight in turn
        const all = new Path2D(); let next = 0;
        for (let q = 0; q < this.n; q++) {
          const i = this.items[q];
          if (!i.sil || i.kind >= Kd.fill || i.k > k) continue;
          if (i.k < k) { if (i.k > next) next = i.k; continue; }
          MX.a = i.a; MX.b = i.b; MX.c = i.c; MX.d = i.d; MX.e = i.e; MX.f = i.f;
          all.addPath(i.path, MX);
        }
        ctx.lineWidth = out * k; ctx.stroke(all); k = next;
      }
      for (let q = 0; q < this.n; q++) { const i = this.items[q]; if (i.sil && i.kind === Kd.stroke) { set(i); ctx.lineWidth = (i.line + out * i.k) / (Math.hypot(i.a, i.b) || 1); ctx.stroke(i.path); } }
    }
    this.fresh = 0;
    if (!flat) this.inside(ctx, tint, A, B, C, D, E, F, 0, this.n, true);
    ctx.restore();
  }

  private fresh = 0;
  /** Stamp a rigid group, painting it first if this look has not been needed before. False when it is too big to be worth it. */
  private stamp(ctx: Ctx, g: Item, q: number, tint: Tint, A: number, B: number, C: number, D: number, E: number, F: number): boolean {
    const gs = Math.hypot(g.a, g.b), z = Math.max(Math.hypot(A, B), Math.hypot(C, D)) * gs;
    // Sizes go in steps so a zooming camera reuses what it has.
    const lv = Math.ceil(Math.log2(z) * 2 - 0.02), s = Math.pow(2, lv / 2), half = Math.ceil(g.r * s) + 1;
    if (tint !== 'none' || half > 260 || half < 1) return false; // tints are brief, not worth a set of their own
    const key = `${g.key}|${lv}|${Math.round(Math.atan2(g.b, g.a) / STEP) & 7}|${this.lx < 0 ? 0 : 1}${g.a * g.d < g.b * g.c ? 'm' : ''}${this.detail}`;
    let c = stamps.get(key);
    if (!c) {
      if (++this.fresh > STAMP_NEW) return false;
      for (const [k, o] of stamps) { if (stampPx < STAMP_PX) break; stamps.delete(k); stampPx -= o.width * o.height; o.width = o.height = 0; } // oldest use first
      stampPx += half * half * 4;
      c = document.createElement('canvas'); c.width = c.height = half * 2;
      const x = c.getContext('2d')!; x.lineJoin = 'round'; x.lineCap = 'round';
      const det = g.a * g.d - g.b * g.c || 1, a = (g.d / det) * s, b = (-g.b / det) * s, cc = (-g.c / det) * s, d = (g.a / det) * s;
      this.inside(x, tint, a, b, cc, d, half - (a * g.e + cc * g.f), half - (b * g.e + d * g.f), q + 1, g.end, false);
      stamps.set(key, c);
    } else { stamps.delete(key); stamps.set(key, c); }
    ctx.setTransform((A * g.a + C * g.b) / s, (B * g.a + D * g.b) / s, (A * g.c + C * g.d) / s, (B * g.c + D * g.d) / s, A * g.e + C * g.f + E, B * g.e + D * g.f + F);
    ctx.drawImage(c, -half, -half);
    return true;
  }

  /** Paint parts from..to: flat base, hard shade, ink line. */
  private inside(ctx: Ctx, tint: Tint, A: number, B: number, C: number, D: number, E: number, F: number, from: number, to: number, stamping: boolean): void {
    const set = (i: Item) => ctx.setTransform(A * i.a + C * i.b, B * i.a + D * i.b, A * i.c + C * i.d, B * i.c + D * i.d, A * i.e + C * i.f + E, B * i.e + D * i.f + F);
    const inkC = tinted(INK, tint), zoom = Math.hypot(C, D);
      const lw = this.lw;
      for (let q = from; q < to; q++) {
        const i = this.items[q];
        if (i.kind === Kd.group) { if (stamping && this.stamp(ctx, i, q, tint, A, B, C, D, E, F)) q = i.end - 1; continue; }
        set(i);
        const s = Math.hypot(i.a, i.b) || 1;
        switch (i.kind) {
          case Kd.limb: {
            const mt = i.mat!;
            if (i.line > 0) { ctx.lineWidth = (i.line * lw * 1.7) / s; ctx.strokeStyle = inkC; ctx.stroke(i.path); }
            ctx.fillStyle = tinted(mt.shade, tint); ctx.fill(i.path);
            ctx.fillStyle = tinted(mt.base, tint); ctx.fill(i.inner!);
            break;
          }
          case Kd.shape: {
            const mt = i.mat!;
            if (i.depth * zoom > 1.2) {
              const det = i.a * i.d - i.b * i.c || 1;
              const lx = (i.d * this.lx - i.c * this.ly) / det, ly = (-i.b * this.lx + i.a * this.ly) / det, l = Math.hypot(lx, ly) || 1;
              const k = i.depth / s / l;
              ctx.fillStyle = tinted(mt.shade, tint); ctx.fill(i.path);
              ctx.save(); ctx.clip(i.path); ctx.translate(lx * k, ly * k);
              ctx.fillStyle = tinted(mt.base, tint); ctx.fill(i.path);
              ctx.restore();
            } else { ctx.fillStyle = tinted(mt.base, tint); ctx.fill(i.path); }
            if (i.line > 0) { ctx.lineWidth = (i.line * lw) / s; ctx.strokeStyle = inkC; ctx.stroke(i.path); }
            break;
          }
          case Kd.fill: case Kd.stroke: {
            if (i.clip) { ctx.save(); ctx.clip(i.clip); }
            if (i.kind === Kd.fill) { ctx.fillStyle = tinted(i.color, tint); ctx.fill(i.path); }
            else { ctx.lineWidth = (i.line * (i.color === INK ? lw : 1)) / s; ctx.strokeStyle = i.color === INK ? inkC : tinted(i.color, tint); ctx.stroke(i.path); }
            if (i.clip) ctx.restore();
          }
        }
      }
  }
}

function ribbonPath(c: number[], shrink: number, ox: number, oy: number, tip: number): Path2D {
  const n = c.length / 3, L: Pt[] = [], R: Pt[] = [];
  let nx = 0, ny = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3;
    const dx = c[b] - c[a], dy = c[b + 1] - c[a + 1], l = Math.hypot(dx, dy) || 1;
    nx = -dy / l; ny = dx / l;
    const w = Math.max(0.4, c[i * 3 + 2] - shrink), x = c[i * 3] + ox, y = c[i * 3 + 1] + oy;
    const k = i === 0 || i === n - 1 ? 1 : 0;
    L.push([x + nx * w, y + ny * w, k]); R.push([x - nx * w, y - ny * w, k]);
  }
  if (tip) { // extra node on the hem, along the spine
    const e = (n - 1) * 3;
    L.push([c[e] + ox + ny * (tip - (tip > 0 ? shrink : 0)), c[e + 1] + oy - nx * (tip - (tip > 0 ? shrink : 0)), 1]);
  }
  R.reverse();
  return curve(L.concat(R));
}
