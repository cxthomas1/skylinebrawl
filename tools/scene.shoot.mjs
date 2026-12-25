// node tools/scene.shoot.mjs [WxH[@dpr][touch]] name[:ticksAfterEvent] ...   → .shots/scene-<name>-<ticks>.png
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
let [W, H, D, T] = [1280, 720, 1, false], tag = '';
if (/^\d+x\d+/.test(args[0] ?? '')) { const m = args.shift().match(/^(\d+)x(\d+)(?:@([\d.]+))?(touch)?/); W = +m[1]; H = +m[2]; D = +(m[3] ?? 1); T = !!m[4]; tag = `-${W}x${H}`; }
mkdirSync('.shots', { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: D, hasTouch: T, isMobile: T });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message, e.stack?.split('\n').slice(1, 4).join('\n')));
p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()); });
await p.goto(`http://localhost:${process.env.SCENE_PORT ?? 5182}/tools/scene.html`);
await p.waitForSelector('body[data-ready]', { timeout: 30000 });
for (const a of args) {
  const [n, t = '0'] = a.split(':');
  if (n === 'q') { await p.evaluate((q) => window.scene.setQuality(q), +t); tag += `-q${t}`; continue; }
  if (n === 'soak') { const [x, y, k = '3600', sd = '1'] = t.split('-'); console.log('soak', t, JSON.stringify(await p.evaluate((q) => window.scene.soak(q[0], q[1], +q[2], +q[3]), [x, y, k, sd]))); continue; }
  if (n === 'bench') { console.log('bench', t, JSON.stringify(await p.evaluate((q) => window.scene.bench(q), t))); continue; }
  if ((await p.evaluate(([q, k]) => window.scene.run(q, k), [n, +t])) === false) console.log('never happened:', n);
  const f = `.shots/scene-${n.replace(/[@#]/g, '_')}-${t}${tag}.png`; await p.screenshot({ path: f }); console.log(f);
}
await b.close();
