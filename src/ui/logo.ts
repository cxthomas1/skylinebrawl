/** The wordmark: SKYLINE with a dusk skyline cut into the letters, BRAWL slammed underneath. */
import { svg } from './dom';

let n = 0;
/** Deterministic little city so the logo never changes between visits. */
function city(seed: number, x0: number, x1: number, base: number, min: number, max: number, wmin: number, wmax: number): { x: number; y: number; w: number }[] {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = [];
  for (let x = x0; x < x1;) { const w = wmin + r() * (wmax - wmin); out.push({ x, y: base - (min + r() * (max - min)), w: w + 1 }); x += w; }
  return out;
}

export function logo(cls = ''): HTMLElement {
  const id = 'lg' + n++;
  const sky = 'x="500" y="196" font-size="206" textLength="930" lengthAdjust="spacingAndGlyphs"';
  const brawl = 'x="512" y="432" font-size="272" textLength="800" lengthAdjust="spacingAndGlyphs"';
  const far = city(77, 20, 980, 200, 52, 96, 26, 52), near = city(1234, 20, 980, 210, 22, 66, 20, 44);
  let win = '';
  near.forEach((b, i) => { for (let y = b.y + 8; y < 192; y += 13) for (let x = b.x + 6; x < b.x + b.w - 8; x += 10) if ((x * 7 + y * 13 + i * 5) % 5 < 2) win += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="4.5" height="6"/>`; });
  return svg(`<svg viewBox="-10 -34 1020 520" role="img" aria-label="Skyline Brawl" font-family="Bungee, Impact, sans-serif" font-weight="400" text-anchor="middle">
  <defs>
    <clipPath id="${id}a"><text ${sky}>SKYLINE</text></clipPath>
    <clipPath id="${id}b"><text ${brawl}>BRAWL</text></clipPath>
    <pattern id="${id}d" width="15" height="15" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><circle cx="7.5" cy="7.5" r="4.6" fill="#b3202f"/></pattern>
  </defs>
  <g transform="rotate(-4 500 240)">
    <g stroke="#17111f" fill="#17111f" stroke-linejoin="round">
      <g class="roofs" stroke="none">
        <path d="M148 40 V-18 H153 V40 Z M139 -2 H162 V3 H139 Z M143 -11 H158 V-7 H143 Z"/>
        <path d="M604 40 L610 6 H606 V-22 L622 -33 L638 -22 V6 H634 L640 40 H632 L629 22 H615 L612 40 Z"/>
        <path d="M838 40 V-24 H845 V-18 L912 -8 V-2 H886 V16 H882 V-2 H845 V40 Z"/>
      </g>
      <text ${sky} stroke-width="42" transform="translate(9 12)">SKYLINE</text>
      <text ${brawl} stroke-width="46" transform="translate(11 14)">BRAWL</text>
      <text ${sky} stroke-width="34">SKYLINE</text>
      <text ${brawl} stroke-width="38">BRAWL</text>
    </g>
    <text ${sky} stroke="#fff3d6" stroke-width="13" stroke-linejoin="round" fill="#fff3d6">SKYLINE</text>
    <g clip-path="url(#${id}a)">
      <rect x="0" y="0" width="1000" height="230" fill="#7a2f78"/>
      <rect x="0" y="66" width="1000" height="200" fill="#d8405f"/>
      <rect x="0" y="100" width="1000" height="200" fill="#ff8138"/>
      <rect x="0" y="134" width="1000" height="200" fill="#ffc53a"/>
      <circle cx="560" cy="142" r="52" fill="#fff0b8"/>
      <g fill="#6a2d72">${far.map((b) => `<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="140"/>`).join('')}</g>
      <g fill="#17111f">${near.map((b) => `<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="140"/>`).join('')}</g>
      <g fill="#ffd96a">${win}</g>
    </g>
    <text ${brawl} stroke="#fff3d6" stroke-width="15" stroke-linejoin="round" fill="#fff3d6">BRAWL</text>
    <g clip-path="url(#${id}b)">
      <rect x="0" y="200" width="1000" height="260" fill="#e8344a"/>
      <path d="M0 366 L1000 296 V470 H0 Z" fill="url(#${id}d)"/>
      <path d="M0 200 H1000 V250 L0 320 Z" fill="#ff6a4d"/>
    </g>
  </g></svg>`, 'logo ' + cls);
}

/** A flat city silhouette strip for poster backgrounds. */
export function skylineStrip(color: string, seed: number, cls = ''): HTMLElement {
  const b = city(seed, 0, 1600, 200, 40, 170, 40, 110);
  const caps = b.map((r, i) => (i % 4 === 1 ? `<rect x="${(r.x + r.w / 2 - 2).toFixed(0)}" y="${(r.y - 34).toFixed(0)}" width="4" height="36"/>` : i % 4 === 3 ? `<path d="M${(r.x + r.w * 0.3).toFixed(0)} ${r.y.toFixed(0)} v-12 h-4 v-20 l12 -8 l12 8 v20 h-4 v12 Z"/>` : '')).join('');
  return svg(`<svg viewBox="0 0 1600 200" preserveAspectRatio="none" fill="${color}">${b.map((r) => `<rect x="${r.x.toFixed(0)}" y="${r.y.toFixed(0)}" width="${(r.w + 1).toFixed(0)}" height="200"/>`).join('')}${caps}</svg>`, 'city ' + cls);
}
