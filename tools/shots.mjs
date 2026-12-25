/**
 * Drives the real game in Chromium and writes screenshots to .shots/.
 *   node tools/shots.mjs            all scenes
 *   node tools/shots.mjs match      only scenes whose name contains "match"
 * Starts its own dev server on port 5190 and stops it at the end.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Playwright is needed for screenshots: npm i -g playwright && npx playwright install chromium'); process.exit(1); }

const PORT = Number(process.env.SHOTS_PORT ?? 5190), URL = `http://localhost:${PORT}/`, only = process.argv[2] ?? '';
mkdirSync('.shots', { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready() { for (let i = 0; i < 80; i++) { try { if ((await fetch(URL)).ok) return; } catch { /* not up yet */ } await wait(150); } throw new Error('dev server did not start'); }

const cpu = (char, level = 4, palette = 0) => ({ char, palette, device: 'cpu', cpu: level });
const start = (page, players, extra = {}) => page.evaluate(([players, extra]) => {
  document.getElementById('ui').style.display = 'none';
  window.__skyline.game.start({ mode: 'brawl', stocks: 3, time: 420, players, ...extra });
}, [players, extra]);
const until = (page, fn, timeout = 60000) => page.waitForFunction(fn, null, { timeout, polling: 'raf' });

const SCENES = {
  async title(page) { await wait(1500); },
  async 'match-heroes'(page) { await start(page, [cpu('fresnel'), cpu('ballast')]); await until(page, () => window.__skyline.game.world.fighters.some((f) => f.damage > 40)); },
  async 'match-villains'(page) { await start(page, [cpu('tourbillon'), cpu('gavel')]); await until(page, () => window.__skyline.game.world.fighters.some((f) => f.damage > 40)); },
};
for (const char of ['fresnel', 'ballast', 'tourbillon', 'gavel']) {
  SCENES[`ult-${char}`] = async (page) => {
    await start(page, [cpu(char), cpu(char === 'ballast' ? 'gavel' : 'ballast', 1)]);
    await until(page, () => window.__skyline.game.world.phase === 'fight');
    await page.evaluate(() => { window.__skyline.game.world.fighters[0].meter = 100; });
    await until(page, () => window.__skyline.game.world.fighters[0].stats.ults > 0);
    await wait(1500);
  };
}
const VIEWS = { desktop: { viewport: { width: 1280, height: 720 } }, phone: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } };

let failed = false;
const browser = await chromium.launch();
try {
  await ready();
  for (const [view, opts] of Object.entries(VIEWS)) for (const [name, run] of Object.entries(SCENES)) {
    const id = `game-${view}-${name}`;
    if (only && !id.includes(only)) continue;
    const page = await (await browser.newContext(opts)).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    try {
      await page.goto(URL); await page.waitForFunction(() => window.__skyline);
      await run(page);
      await page.screenshot({ path: `.shots/${id}.png` });
    } catch (e) { errors.push(e.message.split('\n')[0]); }
    console.log(errors.length ? 'FAIL' : 'ok  ', id, errors.join(' | '));
    failed ||= errors.length > 0;
    await page.context().close();
  }
} finally { await browser.close(); server.kill(); }
process.exit(failed ? 1 : 0);
