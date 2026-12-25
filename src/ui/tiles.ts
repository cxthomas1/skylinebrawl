/**
 * The big friendly tiles every menu is built from, and the paper page behind them.
 * A tile is one focusable button: ink edge, flat colour, one hard shade facet, a picture and an outlined label. Styles: css/base.css.
 */
import { h, svg, type Child } from './dom';
import { skylineStrip } from './logo';

/** Section colours. Each is a pair of tokens: --name and --name-d. */
export type TileColor = 'brawl' | 'quick' | 'training' | 'howto' | 'options' | 'p1' | 'p2' | 'p3' | 'p4' | 'cpu' | 'gold';

export interface TileShape {
  /** x, y, w, h of the drawing. Paths use the same coordinates. */
  box: [number, number, number, number];
  d: string;
  /** The hard shade. Clipped to the shape. */
  facet: string;
  /** Keep the box's proportions. Without it the shape stretches to the tile (the ink line never does). */
  exact?: boolean;
}

/** Ready-made silhouettes that stretch to any size. */
export const SHAPES = {
  /** Slanted slab, the everyday tile. */
  slab: { box: [0, 0, 100, 100], d: 'M4 0 H100 L96 100 H0 Z', facet: 'M100 0 V100 H0 L70 66 Z' },
  /** Tall panel leaning right. */
  tower: { box: [0, 0, 100, 100], d: 'M12 0 H100 L88 100 H0 Z', facet: 'M100 0 V100 H44 Z' },
  /** Wide, with one swept end. */
  swept: { box: [0, 0, 100, 100], d: 'M3 0 H86 Q92 60 100 100 H0 Z', facet: 'M0 100 L0 74 L100 52 V100 Z' },
  /** Lot tag with a clipped corner. */
  tag: { box: [0, 0, 100, 100], d: 'M16 0 H100 V100 H0 V30 Z', facet: 'M100 24 V100 H20 Z' },
  plain: { box: [0, 0, 100, 100], d: 'M0 0 H100 V100 H0 Z', facet: 'M100 0 V100 H30 Z' },
} satisfies Record<string, TileShape>;

export interface TileOpts {
  /** One string, or one per line. */
  label: string | string[];
  /** A token name, or your own [colour, shade] (CSS colours or var()s). */
  color: TileColor | [string, string];
  onclick: () => void;
  /** SVG markup, viewBox 0 0 100 100 (see ICONS), or any node such as Portrait.el. */
  icon?: string | Node;
  shape?: TileShape;
  cls?: string;
  /** Selected when the screen opens. One per screen. */
  first?: boolean;
  /** One short sentence for the helper line. */
  desc?: string;
  disabled?: boolean;
  /** Extra content on top of the face. */
  more?: Child;
}

/** White shout with a thick ink edge. */
export function outlined(text: string, cls = ''): HTMLElement { return h('span', { class: 'outlined ' + cls, 'data-t': text }, text); }
/** Changes the words of an outlined() label. */
export function setOutlined(el: HTMLElement, text: string): void { el.dataset.t = text; el.textContent = text; }

let n = 0;
export function tile(o: TileOpts): HTMLButtonElement {
  const s: TileShape = o.shape ?? SHAPES.slab, id = 'tl' + n++;
  const [c, d] = typeof o.color === 'string' ? [`var(--${o.color})`, `var(--${o.color}-d)`] : o.color;
  const lines = Array.isArray(o.label) ? o.label : [o.label];
  const open = `<svg viewBox="${s.box.join(' ')}" ${s.exact ? '' : 'preserveAspectRatio="none"'} overflow="visible"`;
  // The drop shadow is its own drawing so it can be moved in rem, whatever the shape is stretched to.
  const shape = svg(`${open} class="drop"><path d="${s.d}"/></svg>${open} class="face"><clipPath id="${id}"><path d="${s.d}"/></clipPath>
    <path class="fill" d="${s.d}"/><g clip-path="url(#${id})"><path class="facet" d="${s.facet}"/><path class="flash" d="${s.d}"/><path class="glow" d="${s.d}"/></g><path class="rim" d="${s.d}"/></svg>`, 'shape');
  const el = h('button', { class: 'tile ' + (o.cls ?? ''), type: 'button', 'data-nav': true, 'data-first': o.first, 'data-desc': o.desc, 'aria-label': lines.join(' '), 'aria-disabled': o.disabled ? 'true' : undefined, style: `--tc:${c};--ts:${d}` },
    shape, o.icon && (typeof o.icon === 'string' ? svg(o.icon, 'icon') : h('span.icon', null, o.icon)), o.more,
    h('span.label', { 'aria-hidden': 'true' }, lines.map((t, i) => [i > 0 && h('br'), outlined(t)])));
  el.addEventListener('click', () => { if (el.getAttribute('aria-disabled') === 'true') refuse(el); else o.onclick(); });
  return el;
}

/** "No." A quick shake; the screen plays the error sound. */
export function refuse(el: HTMLElement): void {
  el.classList.remove('refuse'); void el.offsetWidth; el.classList.add('refuse');
  el.dispatchEvent(new CustomEvent('refuse', { bubbles: true }));
}

/** Page background: warm paper, slow stripes, a very faint Port Meridian. Put it first in a full-page screen. */
export function paper(seed = 991): HTMLElement {
  return h('div.paper', { 'aria-hidden': 'true' }, skylineStrip('#f6e2bd', seed));
}

// ── pictures ──
const I = '#17111f';
/** A line drawn as an inked, coloured tube. */
const tube = (d: string, color: string, w = 8, edge = 5) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${I}" stroke-width="${w + edge * 2}"/><path d="${d}" stroke="${color}" stroke-width="${w}"/></g>`;
const pic = (body: string) => `<svg viewBox="0 0 100 100"><g stroke="${I}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const BLADE = 'M-14 -47 H14 L21 -40 V-11 L14 -4 H-14 L-21 -11 V-40 Z';
const PADDLE = `<path d="M-5 -4 H5 V43 Q0 48 -5 43 Z" fill="#c98148"/><path d="${BLADE}" fill="#fff"/><path d="M21 -38 V-11 L14 -4 H-8 Z" fill="#ffd9a0" stroke="none"/><path d="${BLADE}" fill="none"/><path d="M-6 -33 L3 -38 V-14 M-6 -14 H11" transform="translate(-2 1)" fill="none" stroke="#e8412f" stroke-width="7" stroke-linecap="butt" stroke-linejoin="miter"/>`;

export const ICONS = {
  /** Crossed bidding paddle and anchor. */
  brawl: pic(`<g transform="translate(51 52) rotate(40) scale(1.12)">${tube('M0 -31 V37 M-15 -21 H15 M-28 14 Q-22 37 0 37 Q22 37 28 14', '#8fdce6', 8)}<circle cy="-38" r="7.5" fill="none" stroke-width="15"/><circle cy="-38" r="7.5" fill="none" stroke="#8fdce6" stroke-width="6"/><path d="M-37 20 L-29 5 L-17 18 Z M37 20 L29 5 L17 18 Z" fill="#8fdce6" stroke-width="4.5"/></g>
    <g transform="translate(48 51) rotate(-40) scale(1.12)">${PADDLE}</g>`),
  /** The lighthouse lens with a spark in it. */
  quick: pic(`<circle cx="50" cy="50" r="43" fill="#fff0b4"/><path d="M50 93 A43 43 0 0 0 80 19 L20 81 A43 43 0 0 0 50 93 Z" fill="#ffdd72" stroke="none"/><circle cx="50" cy="50" r="43" fill="none"/><circle cx="50" cy="50" r="32" fill="none" stroke-width="3"/>
    <path d="M58 8 L24 56 H45 L38 93 L77 40 H54 Z" fill="#fff" stroke-width="6"/><path d="M77 40 L38 93 L45 56 L52 48 L62 40 Z" fill="#ff8138" stroke="none"/><path d="M58 8 L24 56 H45 L38 93 L77 40 H54 Z" fill="none" stroke-width="6"/>`),
  /** Sandbag on a hook. */
  training: pic(`${tube('M50 4 V16 Q62 18 58 28 Q50 36 42 27', '#cfd6e6', 5, 4.5)}<path d="M36 34 H64 L60 43 Q80 54 78 78 Q76 95 50 95 Q24 95 22 78 Q20 54 40 43 Z" fill="#f3d9a2"/><path d="M60 43 Q80 54 78 78 Q76 95 50 95 Q40 95 33 92 Q64 84 58 44 Z" fill="#c98f6a" stroke="none"/><path d="M36 34 H64 L60 43 Q80 54 78 78 Q76 95 50 95 Q24 95 22 78 Q20 54 40 43 Z" fill="none"/><path d="M39 43 H61" stroke="#e8412f" stroke-width="7"/><path d="M36 62 L46 72 M46 62 L36 72 M56 62 L66 72 M66 62 L56 72 M43 83 H59" stroke-width="4.5"/>`),
  /** Open book. */
  howto: pic(`<path d="M4 22 L50 30 L96 22 V84 L50 93 L4 84 Z" fill="#e8412f"/><path d="M50 26 Q32 10 10 15 V77 Q32 73 50 87 Z" fill="#fff"/><path d="M50 26 Q68 10 90 15 V77 Q68 73 50 87 Z" fill="#ffe7bd"/><path d="M20 29 Q30 27 40 33 M20 42 Q30 40 40 46 M20 55 Q30 53 40 59" stroke-width="4.5"/><path d="M60 52 L69 30 L80 47 Z" fill="#ffc233" stroke-width="4"/><path d="M62 65 Q70 59 80 60" stroke-width="4.5"/>`),
  /** Valve wheel. */
  options: pic(`${tube('M50 50 L50 14 M50 50 L84 39 M50 50 L71 79 M50 50 L29 79 M50 50 L16 39', '#ffc233', 6, 4)}<circle cx="50" cy="50" r="36" fill="none" stroke-width="19"/><circle cx="50" cy="50" r="36" fill="none" stroke="#ff6a4d" stroke-width="10"/><path d="M83 36 A36 36 0 0 1 24 75" fill="none" stroke="#c22a48" stroke-width="10" stroke-linecap="butt"/><g fill="#ff6a4d" stroke-width="4"><circle cx="50" cy="11" r="7"/><circle cx="87" cy="38" r="7"/><circle cx="73" cy="82" r="7"/><circle cx="27" cy="82" r="7"/><circle cx="13" cy="38" r="7"/></g><circle cx="50" cy="50" r="11" fill="#fff"/>`),
  /** The bidding paddle alone: our token. Colour the blade with CSS (.blade). */
  paddle: `<svg viewBox="0 0 100 100"><g transform="translate(50 50) scale(1.02)" stroke="${I}" stroke-width="5" stroke-linejoin="round"><path d="M-5 0 H5 V44 Q0 48 -5 44 Z" fill="#c98148"/><path class="blade" d="M-19 -46 H19 L27 -38 V-4 L19 4 H-19 L-27 -4 V-38 Z" fill="var(--pc, #fff)"/></g></svg>`,
};
