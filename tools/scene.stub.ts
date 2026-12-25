/** Mannequin stand-ins for fighter-view and portrait, used by the scene bench only while the real ones are missing. */
import type { Fighter, FighterId } from '../src/sim/types';
import type { DrawPortrait, FighterDrawOpts, FighterView, JointName } from '../src/render/api';
import { capsule, cel, silhouette, type Mat } from '../src/render/cel';
import { PALETTES } from '../src/render/palette';

type P = [number, number];
export function createFighterView(char: FighterId, palette: number): FighterView {
  const m = PALETTES[char][palette].m;
  let x = 0, y = 0, dir = 1, f: Fighter | null = null, t = 0;
  let hand: P = [34, -70], back: P = [-26, -62], foot: P = [18, 0], foot2: P = [-18, 0], lean = 0;
  return {
    update(g, _w, X, Y, dt) {
      f = g; x = X; y = Y; dir = g.facing; t += dt;
      const h = g.move?.def.hits[0]; lean = g.state === 'hitstun' || g.state === 'tumble' ? -0.6 : 0;
      hand = g.state === 'attack' && h ? [h.x, h.y] : [34, -66 + Math.sin(t * 0.08) * 2];
      foot = g.grounded ? [18, 0] : [22, -14]; foot2 = g.grounded ? [-18, 0] : [-24, -4];
    },
    draw(ctx, o?: FighterDrawOpts) {
      if (!f) return;
      ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.translate(0, -60); ctx.rotate(lean); ctx.translate(0, 60); if (o?.alpha !== undefined) ctx.globalAlpha = o.alpha;
      const parts: [Path2D, Mat][] = [
        [capsule(-6, -84, back[0], back[1], 9, 7), m.coat], [capsule(-6, -48, foot2[0], foot2[1] - 8, 11, 8), m.legs], [capsule(6, -48, foot[0], foot[1] - 8, 11, 8), m.legs],
        [capsule(0, -84, 0, -50, 20, 15), m.coat], [capsule(2, -108, 3, -104, 16, 14), m.skin], [capsule(8, -84, hand[0], hand[1], 9, 8), m.gloves],
      ];
      silhouette(ctx, parts.map((p) => p[0]), 5.5, o?.flat);
      for (const [p, mat] of parts) { if (o?.flat) { ctx.fillStyle = o.flat; ctx.fill(p); } else cel(ctx, p, mat, { depth: 6 }); }
      ctx.restore();
    },
    joint(n: JointName) { const p = n === 'head' ? [2, -106] : n === 'chest' ? [0, -80] : n === 'hip' ? [0, -50] : n === 'handB' ? back : n === 'footF' ? foot : n === 'footB' ? foot2 : hand; return { x: x + p[0] * dir, y: y + p[1] }; },
  };
}
export const drawPortrait: DrawPortrait = (ctx, char, w, h, o) => {
  const m = PALETTES[char][o?.palette ?? 0].m, k = h / 100;
  ctx.save(); ctx.translate(w / 2, h); ctx.scale(k * (o?.facing ?? 1), k);
  const parts: [Path2D, Mat][] = [[capsule(0, -10, 0, 20, 34, 40), m.coat], [capsule(0, -58, 2, -50, 24, 21), m.skin], [capsule(-2, -72, 4, -70, 22, 20), m.hair]];
  silhouette(ctx, parts.map((p) => p[0]), 4); for (const [p, a] of parts) cel(ctx, p, a, { depth: 8 });
  ctx.restore();
};
