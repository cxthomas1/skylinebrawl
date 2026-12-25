/** Drives the menus of /tools/ui-preview.html by keyboard and saves screenshots to .shots/ui-*.png. Needs a dev server: `npx vite --port 5184` (another port: UI_PORT=5201). */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const SIZES = { hd: [1280, 720], fhd: [1920, 1080], phone: [844, 390] };
const want = process.argv[2] ?? 'hd', only = process.argv[3];
const b = await chromium.launch();
for (const [name, [width, height]] of Object.entries(SIZES)) {
  if (want !== 'all' && want !== name) continue;
  const p = await b.newPage({ viewport: { width, height } });
  await p.routeWebSocket(/.*/, () => {}); // no hot reload in the middle of a run
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()); });
  const shot = async (n) => { if (only && !n.includes(only)) return; await p.waitForTimeout(260); await p.screenshot({ path: `.shots/ui-${name}-${n}.png` }); };
  const key = async (...ks) => { for (const k of ks) { await p.keyboard.press(k); await p.waitForTimeout(70); } };
  const open = async (s) => { await p.evaluate((x) => window.sb.app.open(x), s); await p.waitForTimeout(200); };
  await p.goto(`http://localhost:${process.env.UI_PORT ?? 5184}/tools/ui-preview.html`);
  await p.waitForFunction(() => window.sb); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  await shot('01-title');
  await key('KeyX'); await shot('02-main');
  await key('KeyS', 'KeyS'); await shot('03-main-moved');
  await open('brawl'); await shot('10-cpu-pick');
  await key('KeyD'); await shot('11-cpu-moved'); await key('KeyJ', 'KeyS', 'KeyD', 'KeyD', 'Enter'); await shot('12-cpu-level');
  await key('Enter', 'KeyS', 'Enter'); await shot('13-cpu-second'); await key('KeyD', 'Enter'); await shot('14-cpu-ready');
  await key('Enter'); await shot('14-versus-card'); await p.waitForTimeout(1500); await shot('15-reminder');
  await key('Escape'); await shot('16-pause');
  await key('KeyS', 'Enter'); await shot('17-movelist'); await key('Escape', 'Escape');
  await p.evaluate(() => window.sb.end(0)); await p.waitForTimeout(1700); await shot('18-results-win');
  await open('brawl'); await shot('20-versus-join'); await key('Comma'); await shot('21-versus-both');
  await key('KeyD', 'KeyD', 'ArrowRight', 'KeyJ'); await shot('22-versus-one-locked'); await key('Comma'); await shot('23-versus-ready');
  await key('KeyJ'); await p.waitForTimeout(1600); await shot('24-versus-reminder'); await p.evaluate(() => window.sb.end(-2)); await p.waitForTimeout(1700); await shot('25-results-draw');
  await open('training'); await key('KeyJ', 'Escape'); await shot('30-training-pause'); await key('Escape');
  await open('main'); await open('options'); await shot('40-options'); await key('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown'); await shot('41-options-moved');
  await p.evaluate(() => document.querySelector('.btab[data-id=controls]').click()); await p.waitForTimeout(150); await shot('41-options-controls'); await p.evaluate(() => [...document.querySelectorAll('.options .slab')].find((x) => /Change keys/.test(x.textContent)).click()); await p.waitForTimeout(150); await shot('42-keys');
  await key('Enter'); await shot('43-keys-listen'); await key('KeyK'); await shot('44-keys-conflict'); await p.evaluate(() => window.sb.devices.resetKeys());
  await open('howto'); await shot('50-howto');
  for (let i = 1; i < 9; i++) { await key('ArrowDown'); await shot(`5${i}-howto`); }
  await p.close();
}
await b.close();
