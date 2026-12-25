// Draws the app icon and renders it to public/icons/. Run after changing the art: node scripts/icons.mjs
// Needs Playwright with Chromium on your machine (it is not a dependency). The PNGs are committed.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = fileURLToPath(new URL('../public/icons/', import.meta.url));
const INK = '#17111f';

/** A comic impact star: long and short points alternate, slightly uneven. */
function star(cx, cy, big, small, n, turn) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = turn + (i * Math.PI) / n;
    const r = i % 2 ? small : big * (i % 4 ? 0.8 : 1);
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}
/** Tower with a lit left face and a hard violet shadow on the right. */
const tower = (x, y, w, lit, shade) => `<path d="M${x} ${y}h${w}V520H${x}z" fill="${lit}"/><path d="M${x + w * 0.55} ${y}h${w * 0.45}V520h${-w * 0.45}z" fill="${shade}"/><path d="M${x} ${y}h${w}V520H${x}z" fill="none"/>`;
const windows = (x, y, cols, rows, c) => Array.from({ length: cols * rows }, (_, i) => `<rect x="${x + (i % cols) * 26}" y="${y + Math.floor(i / cols) * 36}" width="14" height="20" fill="${c}" stroke="none"/>`).join('');

// Everything that matters sits inside the middle 80%, which is all a round Android icon keeps.
const art = `
  <rect width="512" height="512" fill="#ff8138"/>
  <path d="M0 0H512V150L0 330Z" fill="#ffb347"/>
  <circle cx="256" cy="232" r="176" fill="#ffe27a"/>
  <path d="M256 56a176 176 0 0 1 0 352c90-60 110-250 0-352z" fill="#ffc53a"/>
  <g stroke="${INK}" stroke-width="13" stroke-linejoin="round">
    ${tower(-10, 300, 92, '#54307a', '#3b2156')}
    ${tower(430, 280, 96, '#54307a', '#3b2156')}
    <g transform="rotate(-9 150 420)">${tower(84, 236, 112, '#3ecbd6', '#23718f')}</g>
    <g transform="rotate(9 362 420)">${tower(316, 236, 112, '#d42f45', '#8a1f4a')}</g>
    <path d="M-20 452H532V540H-20z" fill="${INK}"/>
    <path d="${star(256, 226, 150, 74, 9, -1.35)}" fill="#fff3d6" stroke-width="17"/>
    <path d="${star(258, 229, 92, 42, 9, -1.2)}" fill="#ff8138" stroke="none"/>
    <path d="${star(258, 231, 50, 24, 9, -1.35)}" fill="#ffe27a" stroke="none"/>
  </g>
  ${windows(112, 344, 2, 3, '#fff3d6')}${windows(364, 344, 2, 3, '#ffe27a')}`;

const svg = (full) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${full ? art : `<clipPath id="c"><rect x="12" y="12" width="488" height="488" rx="96"/></clipPath><g clip-path="url(#c)">${art}</g><rect x="12" y="12" width="488" height="488" rx="96" fill="none" stroke="${INK}" stroke-width="20"/>`}</svg>`;

mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + 'icon.svg', svg(false));
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, full] of [['icon-192', 192, false], ['icon-512', 512, false], ['maskable-512', 512, true], ['apple-touch-180', 180, true]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg(full)}`);
  await page.screenshot({ path: `${OUT}${name}.png`, omitBackground: !full });
}
await browser.close();
console.log('icons written to ' + OUT);
