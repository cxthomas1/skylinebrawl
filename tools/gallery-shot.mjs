/** Screenshot gallery views: node tools/gallery-shot.mjs name "view=states&char=fresnel" [name query ...]. Needs the vite server on 5181 (or GALLERY_PORT). Writes to .shots/ (or SHOTS_DIR). */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 800, height: 600 } });
p.on('console', (m) => console.log('[page]', m.text())); p.on('pageerror', (e) => console.log('[error]', e.message));
const a = process.argv.slice(2);
for (let i = 0; i < a.length; i += 2) {
  await p.goto(`http://localhost:${process.env.GALLERY_PORT ?? 5181}/tools/gallery.html?${a[i + 1]}`);
  await p.waitForFunction(() => window.ready, null, { timeout: 60000 }).catch((e) => console.log('timeout', a[i]));
  await p.locator('#c').screenshot({ path: `${process.env.SHOTS_DIR ?? '.shots'}/${a[i]}.png` });
}
await b.close();
