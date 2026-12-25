/**
 * Ink-and-gel toolkit. Everything drawn in the play layer goes through here so it all looks like one hand.
 * Flat base colour, one hard-edged shade away from a fixed light, optional thin lit rim, ink line.
 */
export const INK = '#17111f';
/** Unit vector pointing TOWARD the light, in screen space (upper left). */
export const LIGHT = { x: -0.6, y: -0.8 };

export type OutlineMode = 'thick' | 'thin' | 'off';
/** Fighter silhouette weight in world units outside the shape. Player option; read by the fighter painter every draw. */
export const outline = { mode: 'thick' as OutlineMode, width: 3.9 };
export function setOutline(mode: OutlineMode): void {
  outline.mode = mode;
  outline.width = mode === 'thick' ? 3.9 : mode === 'thin' ? 2.1 : 0;
}

export interface Mat { base: string; shade: string; lit?: string }

export interface CelOpts {
  /** Shade thickness in local units. 0 = no shade. */
  depth?: number;
  /** Lit rim thickness. Only used when the material has `lit`. */
  rim?: number;
  /** Ink line width. 0 = none. */
  line?: number;
}

type Ctx = CanvasRenderingContext2D;

/** The light vector in the context's current local space, so mirrored or rotated parts stay lit from upper left. */
export function localLight(ctx: Ctx): { x: number; y: number } {
  const m = ctx.getTransform();
  const det = m.a * m.d - m.b * m.c || 1;
  const x = (m.d * LIGHT.x - m.c * LIGHT.y) / det;
  const y = (-m.b * LIGHT.x + m.a * LIGHT.y) / det;
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

const M = typeof DOMMatrix !== 'undefined' ? new DOMMatrix() : (null as unknown as DOMMatrix);
function shifted(path: Path2D, dx: number, dy: number): Path2D {
  const inv = new Path2D();
  inv.rect(-4000, -4000, 8000, 8000);
  M.a = 1; M.b = 0; M.c = 0; M.d = 1; M.e = dx; M.f = dy;
  inv.addPath(path, M);
  return inv;
}

/** Fill a closed path with hard two-tone shading, then ink it. */
export function cel(ctx: Ctx, path: Path2D, mat: Mat, o: CelOpts = {}): void {
  const depth = o.depth ?? 6;
  const line = o.line ?? 2.6;
  ctx.fillStyle = mat.base;
  ctx.fill(path);
  if (depth > 0 || (mat.lit && o.rim)) {
    const l = localLight(ctx);
    ctx.save();
    ctx.clip(path);
    if (depth > 0) {
      ctx.fillStyle = mat.shade;
      ctx.fill(shifted(path, l.x * depth, l.y * depth), 'evenodd');
    }
    if (mat.lit && o.rim) {
      ctx.fillStyle = mat.lit;
      ctx.fill(shifted(path, -l.x * o.rim, -l.y * o.rim), 'evenodd');
    }
    ctx.restore();
  }
  if (line > 0) ink(ctx, path, line);
}

export function ink(ctx: Ctx, path: Path2D, width = 2.6, color = INK): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke(path);
}

/** Heavy outline behind a group of parts so they read as one silhouette. Call BEFORE drawing the parts. */
export function silhouette(ctx: Ctx, paths: Path2D[], width = 6, color = INK): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width * 2;
  for (const p of paths) ctx.stroke(p);
}

/** Smooth closed blob through points (Catmull-Rom). */
export function blob(pts: [number, number][], tension = 0.5): Path2D {
  const p = new Path2D();
  const n = pts.length;
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
    const t = tension / 3;
    p.bezierCurveTo(b[0] + (c[0] - a[0]) * t, b[1] + (c[1] - a[1]) * t, c[0] - (d[0] - b[0]) * t, c[1] - (d[1] - b[1]) * t, c[0], c[1]);
  }
  p.closePath();
  return p;
}

export function poly(pts: [number, number][]): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}

/** Tapered limb segment from a to b with radii ra, rb. */
export function capsule(ax: number, ay: number, bx: number, by: number, ra: number, rb: number): Path2D {
  const p = new Path2D();
  const ang = Math.atan2(by - ay, bx - ax);
  p.arc(ax, ay, ra, ang + Math.PI / 2, ang - Math.PI / 2);
  p.arc(bx, by, rb, ang - Math.PI / 2, ang + Math.PI / 2);
  p.closePath();
  return p;
}

/** Jagged comic impact star. */
export function star(cx: number, cy: number, outer: number, inner: number, points: number, rot = 0, jitter = 0, seed = 1): Path2D {
  const p = new Path2D();
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < points * 2; i++) {
    const r = (i % 2 ? inner : outer) * (1 + rnd() * jitter);
    const a = rot + (i / (points * 2)) * Math.PI * 2;
    i ? p.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : p.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  p.closePath();
  return p;
}

export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = (sh: number) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}
