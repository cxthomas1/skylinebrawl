/** Where the damage cards sit. The HUD draws there, the touch controls and the coach need to know. */
import { clamp } from '../sim/util';

export const CARD = { desk: { w: 262, h: 112 }, phone: { w: 162, h: 74 } };

/**
 * One centred row for two to four fighters, in design units (page size / scale). On a phone a pair stands either side of the clock,
 * wide enough apart to leave the catwalk in view; three or four fill the row left of the pause button and the clock drops below them.
 */
export function cardRow(n: number, W: number, H: number, small: boolean, iL = 0, iR = 0) {
  const L = small ? CARD.phone : CARD.desk, free = W - iL - iR, row = small && n > 2, room = free - (row ? 70 : 16);
  const gap = small && n <= 2 ? clamp(free * 0.5, L.w + 104, 400) : Math.min(room / n, L.w + (n <= 2 ? 200 : 46)), fit = Math.min(1, (gap - 4) / L.w);
  const cw = L.w * fit, ch = L.h * fit, mid = row ? iL + 6 + room / 2 : iL + free / 2;
  return { row, fit, cw, ch, mid, y: small ? 9 : H - ch - 9, x: (i: number) => mid + (i - (n - 1) / 2) * gap - cw / 2 };
}
