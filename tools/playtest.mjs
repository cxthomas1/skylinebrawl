/**
 * Plays whole matches in the real game, start to finish, through the menus and with real input: keys, a (stubbed) gamepad, fingers.
 * It reads the world to know where everybody is, but never writes to it. Slow on purpose: a match takes as long as a match takes.
 *   node tools/playtest.mjs              all
 *   node tools/playtest.mjs touch        only runs whose name contains "touch"
 *   BASE=http://localhost:4173/ node tools/playtest.mjs     against a build that is already being served
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = Number(process.env.PLAY_PORT ?? 5230), BASE = process.env.BASE ?? `http://localhost:${PORT}/`, only = process.argv[2] ?? '';
mkdirSync('.shots', { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = process.env.BASE ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE)).ok) break; } catch { /* not up yet */ } await wait(150); }

// ── hands: each turns { x, y, press: [...] } into real input ──
const KB1 = { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', JUMP: 'Space', ATTACK: 'KeyJ', SPECIAL: 'KeyK', HEAVY: 'KeyL', SHIELD: 'KeyE', GRAB: 'KeyU', ULT: 'KeyI' };
const KB2 = { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', JUMP: 'Numpad0', ATTACK: 'Comma', SPECIAL: 'Period', HEAVY: 'Slash', SHIELD: 'KeyM', GRAB: 'KeyN', ULT: 'KeyB' };
function keyboard(page, map) {
  const down = new Set();
  return async ({ x, y, press }) => {
    const want = new Set([x < 0 && map.l, x > 0 && map.r, y < 0 && map.u, y > 0 && map.d, ...press.map((b) => map[b])].filter(Boolean));
    for (const k of [...down]) if (!want.has(k)) { down.delete(k); await page.keyboard.up(k); }
    for (const k of want) if (!down.has(k)) { down.add(k); await page.keyboard.down(k); }
  };
}
const PAD = { ATTACK: 0, SPECIAL: 1, JUMP: 2, HEAVY: 4, GRAB: 5, SHIELD: 7, ULT: 11 };
const gamepad = (page) => ({ x, y, press }) => page.evaluate(([x, y, on]) => {
  const p = window.pads[0]; p.axes[0] = x; p.axes[1] = y;
  p.buttons.forEach((b, i) => { b.pressed = on.includes(i); b.value = b.pressed ? 1 : 0; });
}, [x, y, press.map((b) => PAD[b])]);
/** Two thumbs: one on the stick, one going from button to button. */
async function touch(page) {
  const cdp = await page.context().newCDPSession(page), at = {};
  for (const b of ['ATTACK', 'SPECIAL', 'JUMP', 'SHIELD', 'GRAB', 'ULT']) {
    const r = await page.locator(`.tc-${b.toLowerCase()}`).first().boundingBox();
    if (r) at[b] = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
  const { width, height } = page.viewportSize(), home = { x: width * 0.17, y: height * 0.68 }, on = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...on].map(([id, p]) => ({ id, x: p.x, y: p.y })) });
  return async ({ x, y, press }) => {
    if (x || y) {
      if (!on.has(1)) { on.set(1, home); await send('touchStart'); }
      on.set(1, { x: home.x + x * 46, y: home.y + y * 46 }); await send('touchMove');
    } else if (on.delete(1)) await send('touchEnd');
    if (on.delete(2)) await send('touchEnd');
    // A heavy is a swipe out of Attack.
    const b = press[0] === 'HEAVY' ? 'ATTACK' : press[0], p = at[b];
    if (!p) return;
    on.set(2, p); await send('touchStart');
    if (press[0] === 'HEAVY') { on.set(2, { x: p.x + (x || 1) * 44, y: p.y }); await send('touchMove'); await wait(40); on.delete(2); await send('touchEnd'); }
  };
}

// ── a plain, honest player ──
let rnd = 7;
const chance = (p) => { rnd = (rnd * 48271) % 2147483647; return rnd / 2147483647 < p; };
function decide(w, id, mem) {
  const f = w.f[id], foes = w.f.filter((o) => o.id !== id && !o.out && o.state !== 'respawn').sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x)), o = foes[0];
  mem.alt = !mem.alt;
  if (f.out || f.state === 'dead') return { x: 0, y: 0, press: [] };
  const home = f.x > 0 ? -1 : 1, off = Math.abs(f.x) > w.edge + 10 && f.state !== 'ledge';
  if (f.state === 'ledge') return { x: 0, y: mem.alt ? -1 : 0, press: [] };
  if (off || f.y > 40) {
    if (f.jumps > 0 && f.vy > 0) return { x: home, y: 0, press: mem.alt ? ['JUMP'] : [] };
    return f.vy > 0 && f.y > -60 ? { x: home, y: -1, press: mem.alt ? ['SPECIAL'] : [] } : { x: home, y: 0, press: [] };
  }
  if (!o) return { x: 0, y: 0, press: [] };
  const dx = o.x - f.x, side = Math.sign(dx) || 1, near = Math.abs(dx) < 125, level = Math.abs(o.y - f.y) < 90;
  if (!mem.alt) return { x: near ? 0 : side, y: 0, press: [] };
  if (f.meter >= 100 && Math.abs(dx) < 350) return { x: 0, y: 0, press: ['ULT'] };
  if (near && level) {
    if (o.damage > 85) return { x: side, y: 0, press: ['HEAVY'] };
    if (o.attacking && chance(0.35)) return { x: 0, y: 0, press: ['SHIELD'] };
    return chance(0.2) ? { x: 0, y: 0, press: ['GRAB'] } : { x: side, y: 0, press: [chance(0.7) ? 'ATTACK' : 'SPECIAL'] };
  }
  if (near && o.y < f.y - 90) return chance(0.5) ? { x: 0, y: 0, press: ['JUMP'] } : { x: 0, y: -1, press: ['ATTACK'] };
  if (near && o.y > f.y + 90) return { x: 0, y: 1, press: [] };
  return { x: side, y: 0, press: chance(0.12) ? ['SPECIAL'] : chance(0.1) ? ['JUMP'] : [] };
}
const look = (page) => page.evaluate(() => {
  const g = window.__skyline.game, w = g.config && g.config.mode !== 'demo' ? g.world : null;
  return w && { phase: w.phase, frame: w.frame, clock: w.clock, sudden: w.sudden, winner: w.winner, edge: w.stage.main.x2, top: window.__skyline.app.top, stage: w.stage.id ?? '',
    f: w.fighters.map((f) => ({ id: f.id, char: f.char, x: f.x, y: f.y, vy: f.vy, state: f.state, jumps: f.jumps, damage: f.damage, stocks: f.stocks, meter: f.meter, out: f.stocks <= 0, attacking: !!f.move, stats: f.stats })) };
});

const top = (page) => page.evaluate(() => window.__skyline.app.top);
async function toMatch(page, name, press) {
  for (let i = 0; i < 30; i++) { if ((await top(page)) === null && (await look(page))) return; await press(i); await wait(380); }
  await page.screenshot({ path: `.shots/play-${name}-stuck.png` });
  throw new Error(`never reached a match, stuck on "${await top(page)}"`);
}
/** Play until the results are on screen. */
async function play(page, name, hands) {
  const mem = hands.map(() => ({})), t0 = Date.now();
  let w = await look(page), n = 0, first = w.frame, mid = 0;
  while (w && Date.now() - t0 < 9 * 60e3) {
    if (w.top === 'results') break;
    if (w.top) throw new Error(`"${w.top}" opened in the middle of a match`);
    if (w.phase === 'fight') await Promise.all(hands.map((h, i) => h(decide(w, i, mem[i]))));
    if (++n % 60 === 0 && mid++ < 6) await page.screenshot({ path: `.shots/play-${name}-${mid}.png` });
    await wait(45);
    w = (await look(page)) ?? w;
  }
  for (const h of hands) await h({ x: 0, y: 0, press: [] });
  await wait(1800);
  await page.screenshot({ path: `.shots/play-${name}-results.png` });
  if (w.top !== 'results') throw new Error('match did not end');
  const secs = (Date.now() - t0) / 1000;
  return `winner P${w.winner + 1}${w.sudden ? ' after a FINAL BID' : ''}, ${((w.frame - first) / 60).toFixed(0)} s of game in ${secs.toFixed(0)} s, ` + w.f.map((f) => `${f.char} ${f.stats.kos}/${f.stats.falls} dealt ${Math.round(f.stats.dealt)}`).join(', ');
}

const DESK = { viewport: { width: 960, height: 540 } }, phone = (width, height) => ({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const key = (page, k) => page.keyboard.press(k, { delay: 60 });
const RUNS = {
  async keyboard(page) {
    await toMatch(page, 'keyboard', () => key(page, 'KeyJ'));
    const a = await play(page, 'keyboard', [keyboard(page, KB1)]);
    await key(page, 'KeyJ'); await wait(900);
    if ((await top(page)) !== null || (await look(page))?.phase === 'end') throw new Error('rematch did not start');
    return `${a}; rematch started`;
  },
  async couch(page) {
    await key(page, 'KeyJ'); await wait(500); await key(page, 'KeyJ'); await wait(500);
    await key(page, 'Comma'); await wait(300); await key(page, 'KeyJ'); await wait(200); await key(page, 'Comma'); await wait(300);
    await toMatch(page, 'couch', (i) => key(page, i % 2 ? 'Comma' : 'KeyJ'));
    const who = await page.evaluate(() => window.__skyline.game.config.players.map((p) => p.device));
    if (who.join() !== 'kb1,kb2') throw new Error(`expected two keyboards, got ${who}`);
    return play(page, 'couch', [keyboard(page, KB1), keyboard(page, KB2)]);
  },
  async pad(page) {
    await page.evaluate(() => window.plug());
    const hand = gamepad(page), hit = async (b) => { await hand({ x: 0, y: 0, press: [b] }); await wait(80); await hand({ x: 0, y: 0, press: [] }); };
    await toMatch(page, 'pad', () => hit('ATTACK'));
    const who = await page.evaluate(() => window.__skyline.game.config.players[0].device);
    if (who !== 'pad0') throw new Error(`expected pad0, got ${who}`);
    return play(page, 'pad', [hand]);
  },
  async touch(page) {
    await page.touchscreen.tap(330, 250); await wait(700);
    await page.locator('.t-quick').first().tap();
    await toMatch(page, 'touch', async () => {});
    await wait(700);
    return play(page, 'touch', [await touch(page)]);
  },
  async four(page) {
    // As a returning player: four seats and a one-minute timed match on the flat stage are what was used last.
    await page.evaluate(() => {
      localStorage.setItem('skyline-brawl.ui.v1', JSON.stringify({ lineup: ['gavel', 'fresnel', 'ballast', 'tourbillon'].map((char, i) => ({ kind: i ? 'cpu' : 'human', char, palette: 0, cpu: 3 + i })) }));
      localStorage.setItem('skyline-brawl-settings', JSON.stringify({ timed: true, timedLength: 60, stage: 'bareroof' }));
    });
    await page.reload(); await page.waitForFunction(() => window.__skyline); await wait(900);
    await toMatch(page, 'four', () => key(page, 'KeyJ'));
    const c = await page.evaluate(() => window.__skyline.game.config);
    if (c.players.length !== 4 || !c.timed || c.stage !== 'bareroof') throw new Error('wrong match: ' + JSON.stringify(c));
    return play(page, 'four', [keyboard(page, KB1)]);
  },
};
const VIEW = { touch: phone(667, 375) };

let failed = 0;
const browser = await chromium.launch();
try {
  const todo = Object.entries(RUNS).filter(([n]) => n.includes(only));
  // Two at a time: more than that and software rendering cannot keep the game at speed.
  await Promise.all([0, 1].map(async (lane) => {
    for (const [name, run] of todo.filter((_, i) => i % 2 === lane)) {
      const page = await (await browser.newContext(VIEW[name] ?? DESK)).newPage(), errors = [];
      await page.routeWebSocket(/.*/, () => {}); // no hot reload in the middle of a match
      page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.addInitScript(() => {
        window.pads = [null, null, null, null];
        window.plug = () => { window.pads[0] = { id: 'Xbox Wireless Controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }; };
        navigator.getGamepads = () => window.pads;
      });
      let said = '';
      try { await page.goto(BASE); await page.waitForFunction(() => window.__skyline); await wait(900); said = await run(page); } catch (e) { errors.push(e.message.split('\n')[0]); }
      if (errors.length) failed++;
      console.log(errors.length ? 'FAIL' : 'ok  ', name.padEnd(9), said, errors.slice(0, 3).join(' | '));
      await page.close();
    }
  }));
} finally { await browser.close(); server?.kill(); }
process.exit(failed ? 1 : 0);
