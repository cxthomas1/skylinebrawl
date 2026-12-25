/** Plays the touch controls with real multi-touch and checks the sim's answer. Needs `npx vite --port 5185 --strictPort`. `shots` only takes pictures. */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = 'http://localhost:5185/tools/touch-preview.html';
const b = await chromium.launch();
let bad = 0;
const ok = (name, pass, info) => { if (!pass) bad++; console.log(pass ? 'PASS' : 'FAIL', name, '|', info); };

async function open(query, width = 844, height = 390) {
  const ctx = await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', e.message); });
  await p.goto(`${URL}?${query}`); await p.waitForFunction(() => window.tp?.rows.length > 20, null, { timeout: 60000 }); await p.evaluate(() => document.fonts.ready);
  const cdp = await ctx.newCDPSession(p), pts = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchCancel' ? [] : [...pts].map(([id, [x, y]]) => ({ id, x, y })) });
  const t = {
    p, ctx,
    at: (n) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, n),
    down: (id, x, y) => { pts.set(id, [x, y]); return send('touchStart'); },
    move: (id, x, y) => { pts.set(id, [x, y]); return send('touchMove'); },
    up: (id) => { pts.delete(id); return send('touchEnd'); },
    cancel: () => { pts.clear(); return send('touchCancel'); },
    drag: (id, x, y, dx, dy, n = 3) => Promise.all(Array.from({ length: n }, (_, i) => t.move(id, x + (dx * (i + 1)) / n, y + (dy * (i + 1)) / n))),
    wait: (ms) => p.waitForTimeout(ms),
    /** Wait n sim ticks: headless frames are slow, so wall time lies. */
    ticks: async (n) => { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); const f = await p.evaluate(() => tp.world.frame); await p.waitForFunction((k) => tp.world.frame >= k, f + n, { polling: 8 }); },
    put: (x, y, over = {}) => p.evaluate(([x, y, o]) => { const f = tp.world.fighters[0]; Object.assign(f, { x, y, px: x, py: y, vx: 0, vy: 0, facing: 1, state: 'air', sf: 0, dur: 0, move: null, grounded: false, jumps: 1, usedUp: false, usedAirDodge: false, fastfall: false, cooldown: {} }, o); tp.world.fighters[1].x = 520; tp.world.entities = []; tp.rows.length = 0; }, [x, y, over]),
    rows: () => p.evaluate(() => tp.rows), clear: () => p.evaluate(() => { tp.rows.length = 0; }),
    shot: (n) => p.screenshot({ path: `.shots/touch-${n}.png` }),
  };
  return t;
}
const states = (rows) => rows.map((r) => r.state + (r.move ? ':' + r.move : '')).filter((s, i, a) => s !== a[i - 1]).join(' > ');

if (process.argv[2] !== 'shots') {
  const t = await open('hints=0&char=fresnel&nodraw');
  const [ax, ay] = await t.at('.tc-attack'), [sx, sy] = await t.at('.tc-special'), [jx, jy] = await t.at('.tc-jump'), [gx, gy] = await t.at('.tc-shield'), L = [130, 280];
  const ground = async (x = -300) => { await t.put(x, -2); await t.ticks(20); await t.clear(); };
  let r;

  // Hold time is measured in ticks, since jumpsquat is.
  const peak = async (hold) => { await ground(); if (hold) { await t.down(1, jx, jy); await t.ticks(hold); await t.up(1); } else await Promise.all([t.down(1, jx, jy), t.up(1)]); await t.ticks(60); return Math.round(-Math.min(...(await t.rows()).map((q) => q.y))); };
  const short = await peak(0), full = await peak(14);
  ok('short hop vs full hop', short > 40 && full > short * 1.5, `tap ${short} units, hold ${full} units`);

  await ground(); await Promise.all([t.down(0, ...L), t.drag(0, ...L, 60, 6)]); await t.ticks(24); r = await t.rows(); await t.up(0);
  ok('dash then run', r.some((q) => q.state === 'dash') && r.at(-1).state === 'run', states(r));
  await ground(); await Promise.all([t.down(0, ...L), t.move(0, L[0] + 34, L[1])]); await t.ticks(20); r = await t.rows(); await t.up(0);
  ok('walk on a part tilt', r.at(-1).state === 'walk' && !r.some((q) => q.state === 'dash'), `${states(r)} x=${r.at(-1).in.x.toFixed(2)}`);
  await ground(0); await Promise.all([t.down(0, ...L), t.drag(0, ...L, 60, 0, 2)]); await t.ticks(6); await t.drag(0, L[0] + 60, L[1], -100, 0, 2); await t.ticks(6); r = await t.rows(); await t.up(0);
  ok('dash dance', r.some((q) => q.state === 'dash' && q.vx > 0) && r.some((q) => q.state === 'dash' && q.vx < 0), states(r));

  await ground(); await Promise.all([t.down(1, sx, sy), t.drag(1, sx, sy, 3, -40)]); await t.ticks(4); await t.up(1); r = await t.rows();
  ok('up special by swipe', r.some((q) => q.move === 'uspecial') && !r.some((q) => /[nsd]special/.test(q.move)), states(r));
  await ground(); await Promise.all([t.down(0, ...L), t.drag(0, ...L, 8, -58)]); await Promise.all([t.down(1, sx, sy), t.up(1)]); await t.ticks(14); r = await t.rows(); await t.up(0);
  ok('up special by stick', r.some((q) => q.move === 'uspecial'), states(r));
  await t.put(-300, -330, { vy: 4 }); await Promise.all([t.down(0, ...L), t.drag(0, ...L, 60, 0)]); await Promise.all([t.down(1, sx, sy), t.drag(1, sx, sy, -44, 8)]); await t.ticks(8); r = await t.rows(); await t.up(1); const fac = await t.p.evaluate(() => tp.world.fighters[0].facing); await t.up(0);
  ok('side special left while the stick holds right', r.some((q) => q.move === 'sspecial') && fac === -1, `facing ${fac}, ${states(r)}`);

  await ground(); await Promise.all([t.down(1, ax, ay), t.drag(1, ax, ay, 45, 4)]); await t.ticks(40); r = await t.rows(); const ch = Math.max(...r.map((q) => q.charge)); await t.shot('charge'); await t.up(1); await t.ticks(30); r = await t.rows();
  ok('charged side heavy by swipe and hold', ch > 0.3 && r.some((q) => q.move === 'fheavy') && r.some((q) => q.events.includes('swing')) && !r.some((q) => /jab|tilt/.test(q.move)), `charge ${ch.toFixed(2)}, ${states(r)}`);
  await ground(); await Promise.all([t.down(1, ax, ay), t.up(1)]); await t.ticks(5); r = await t.rows();
  ok('tap attack is a jab', r.some((q) => q.move === 'jab') && r.filter((q) => q.in.buttons & 2).length === 1, states(r));

  await ground(0); await t.down(1, gx, gy); await t.ticks(6); await Promise.all([t.down(0, ...L), t.drag(0, ...L, -60, 0, 2)]); await t.ticks(12); r = await t.rows(); await t.shot('shield'); await t.up(0); await t.up(1);
  ok('shield then roll', r.some((q) => q.state === 'shield') && r.some((q) => q.state === 'roll'), states(r));

  await t.put(-300, -420, { vy: 0 }); await Promise.all([t.down(0, ...L), t.drag(0, ...L, 60, 0)]); await t.ticks(4); await Promise.all([t.down(1, ax, ay), t.drag(1, ax, ay, 2, -40, 2)]); await t.ticks(10); r = await t.rows(); await t.up(1); await t.up(0);
  ok('up aerial while drifting right', r.some((q) => q.move === 'uair' && q.vx > 2 && q.in.x === 1), `vx ${r.at(-1).vx.toFixed(1)}, ${states(r)}`);

  await t.put(0, -600, { vy: 1 }); await t.ticks(4); await Promise.all([t.down(0, ...L), t.drag(0, ...L, 4, 50, 2), t.up(0)]); await t.ticks(4); r = await t.rows();
  ok('fast fall by flick', r.some((q) => q.events.includes('fastfall')), `vy ${Math.max(...r.map((q) => q.vy)).toFixed(1)}`);
  const plat = await t.p.evaluate(() => { const p = tp.world.stage.platforms[0]; return [(p.x1 + p.x2) / 2, p.y]; });
  await t.put(plat[0], plat[1] - 4); await t.ticks(20); await t.clear(); await Promise.all([t.down(0, ...L), t.drag(0, ...L, -5, 50, 2), t.up(0)]); await t.ticks(16); r = await t.rows();
  ok('drop through a platform by flick', r[0].platform === 0 && r.at(-1).y > plat[1] + 30, states(r));

  await ground(); await t.down(1, jx, jy); await t.ticks(1); await t.drag(1, jx, jy, ax - jx, ay - jy, 3); await t.ticks(12); r = await t.rows(); await t.up(1);
  ok('slide from jump to attack: short hop aerial', r.some((q) => q.move === 'nair'), states(r));

  await ground(); await Promise.all([t.down(0, ...L), t.drag(0, ...L, 60, 0)]); await t.down(1, gx, gy); await t.ticks(3); await t.cancel(); await t.ticks(2); r = (await t.rows()).at(-1);
  ok('cancel clears everything', !r.in.x && !r.in.buttons, JSON.stringify(r.in));
  await t.down(1, gx, gy); await t.ticks(2); await t.p.evaluate(() => window.dispatchEvent(new Event('blur'))); await t.ticks(2); r = (await t.rows()).at(-1); await t.up(1);
  ok('blur clears everything', !r.in.buttons, JSON.stringify(r.in));
  const [px, py] = await t.at('.tc-pause'); await t.down(0, ...L); await Promise.all([t.down(1, px, py), t.up(1)]); await t.up(0);
  ok('pause with a thumb on the stick', (await t.p.evaluate(() => tp.pauses)) === 1, '');
  await ground(); await t.p.evaluate(() => { tp.world.fighters[0].meter = 100; }); await t.ticks(3); await t.clear(); const [ux, uy] = await t.at('.tc-ult'); await Promise.all([t.down(1, ux, uy), t.up(1)]); await t.ticks(4); r = await t.rows();
  ok('ultimate appears and fires', r.some((q) => q.move === 'ultimate'), states(r));
  await t.ctx.close();
}

const SIZES = { se: [667, 375], phone: [844, 390], max: [932, 430], tablet: [1180, 820] };
for (const [n, [w, h]] of Object.entries(SIZES)) { const t = await open(`nolog&hints=1&char=fresnel${n === 'phone' ? '&notch' : ''}`, w, h); await t.wait(1100); await t.shot(`${n}-teach`); await t.ctx.close(); }
{
  const t = await open('nolog&hints=0&char=ballast'); await t.shot('rest-ballast');
  await t.p.evaluate(() => { const f = tp.world.fighters[0]; f.meter = 100; f.sold.sspecial = tp.world.frame + 9999; }); await t.wait(900); await t.shot('ult');
  await Promise.all([t.down(0, 130, 280), t.move(0, 180, 282)]); await t.wait(400); await t.shot('sold'); await t.ctx.close();
  const h = await open('nolog&hints=0&char=fresnel'); const [x, y] = await h.at('.tc-attack'); await h.put(0, -2); await h.wait(300); await Promise.all([h.down(1, x, y), h.drag(1, x, y, -40, 2)]); await h.wait(300); await h.shot('aim'); await h.ctx.close();
  const g = await open('nolog&hints=0&char=gavel'); await g.p.evaluate(() => { const w = tp.world; w.fighters[0].owned = { from: 'tourbillon', slot: 'dspecial', uses: 2, until: w.frame + 9999 }; }); await g.wait(400); await g.shot('lot'); await g.ctx.close();
  const o = await open('nolog&hints=0&char=tourbillon'); await o.p.evaluate(() => { const w = tp.world; w.fighters[0].cooldown.dspecial = w.frame + 330; }); await o.down(0, 130, 280); await o.move(0, 130, 330); await o.wait(300); await o.shot('cool'); await o.ctx.close();
}
await b.close();
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exitCode = bad ? 1 : 0;
