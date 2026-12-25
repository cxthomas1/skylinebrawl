/** Shared by ui-flow.mjs and ui-touch.mjs: opens the REAL game in Chromium and drives it like a person, waiting for things instead of for time. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = Number(process.env.UI_PORT ?? 5184), URL = process.env.BASE ?? `http://localhost:${PORT}/`;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const A = 0, B = 1, X = 2, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
mkdirSync('.shots', { recursive: true });

/** Uses the dev server that is already on the port, or starts one and stops it at the end. */
async function serve() {
  const up = async () => { try { return (await fetch(URL)).ok; } catch { return false; } };
  if (await up()) return () => {};
  const s = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 80 && !(await up()); i++) await wait(150);
  return () => s.kill();
}

/** Runs scenarios ({ name: async (open, ok) => {} }), a few at a time. Words on the command line pick them by name. */
export async function run(scenarios, words = process.argv.slice(2)) {
  const stop = await serve(), browser = await chromium.launch();
  const todo = Object.entries(scenarios).filter(([n]) => !words.length || words.some((w) => n.includes(w)));
  let failed = 0, passed = 0;
  const one = async ([name, fn]) => {
    const out = [], pages = [];
    const ok = (what, cond, extra) => { if (cond) passed++; else failed++; out.push(`  ${cond ? 'ok  ' : 'FAIL'} ${what}${cond || extra === undefined ? '' : '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra))}`); return cond; };
    const began = Date.now();
    try { await fn(async (o) => { const t = await open(browser, name, ok, o); pages.push(t); return t; }, ok); }
    catch (e) {
      ok('ran to the end', false, `${e.message.split('\n').slice(0, 3).join(' ')} ${(e.stack.match(/ui-(flow|touch)\.mjs:\d+/) ?? [''])[0]}`);
      await pages.at(-1)?.p.screenshot({ path: `.shots/fail-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
    }
    for (const t of pages) { ok('no errors in the console', !t.errors.length, t.errors.slice(0, 4)); await t.p.context().close(); }
    const bad = out.filter((l) => l.startsWith('  FAIL')), show = process.env.UI_QUIET ? bad : out;
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name}  (${out.length} checks, ${((Date.now() - began) / 1000).toFixed(0)} s)${show.length ? '\n' + show.join('\n') : ''}`);
  };
  await Promise.all(Array.from({ length: Number(process.env.UI_JOBS ?? 3) }, async () => { while (todo.length) await one(todo.shift()); }));
  await browser.close(); stop();
  console.log(failed ? `${failed} failed, ${passed} passed` : `all ${passed} passed`);
  process.exitCode = failed ? 1 : 0;
}

async function open(browser, name, ok, { size = [1280, 720], touch = false, notch = false, pads = 0, still = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, ...(touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}), ...(still ? { reducedMotion: 'reduce' } : {}) });
  const p = await ctx.newPage(), errors = [];
  await p.routeWebSocket(/.*/, () => {}); // no hot reload in the middle of a run
  p.on('pageerror', (e) => errors.push('page: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU|WebGL|AudioContext/i.test(m.text()))) errors.push('console: ' + m.text()); });
  p.setDefaultTimeout(6000);
  await p.addInitScript((n) => {
    window.pads = [null, null, null, null];
    window.plug = (i) => { window.pads[i] = { id: 'Xbox Wireless Controller', index: i, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }; };
    window.unplug = (i) => { window.pads[i] = null; const e = new Event('gamepaddisconnected'); e.gamepad = { index: i }; window.dispatchEvent(e); };
    navigator.getGamepads = () => window.pads;
    for (let i = 0; i < n; i++) window.plug(i);
    /** Two frames: one for the game to see it, one to show it. */
    window.frames2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.hold = (i, n, on) => { const x = window.pads[i].buttons[n]; x.pressed = on; x.value = on ? 1 : 0; };
    window.hit = async (i, n) => { window.hold(i, n, true); await window.frames2(); await new Promise((r) => setTimeout(r, 30)); window.hold(i, n, false); await window.frames2(); await new Promise((r) => setTimeout(r, 30)); };
  }, pads);
  await p.goto(URL);
  if (notch) await p.addStyleTag({ content: ':root{--sl:47px!important;--sr:47px!important;--sb:21px!important}#touch{--tc-left:47px;--tc-right:47px;--tc-bottom:21px}' });
  await p.waitForFunction(() => window.__skyline); await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => window.frames2());

  const LIVE = '.sb-ui > .screen:not(.leave):not(.under)';
  const t = {
    p, errors, LIVE,
    top: () => p.evaluate(() => window.__skyline.app.top),
    /** True once that screen is on top (null: the match has the floor). */
    at: (s, ms = 6000) => p.waitForFunction((s) => window.__skyline.app.top === s, s, { timeout: ms }).then(() => true, () => false),
    on: async (what, s, ms) => { const y = await t.at(s, ms); return ok(what, y, y ? '' : `on "${await t.top()}", wanted "${s}"`); },
    world: () => p.evaluate(() => { const g = window.__skyline.game, w = g.world; return w && { mode: g.config.mode, paused: g.paused, frame: w.frame, phase: w.phase, sudden: w.sudden, winner: w.winner, clock: w.clock, timed: !!w.rules.timed, stocks: w.rules.stocks, platforms: w.stage.platforms.length, players: g.config.players, f: w.fighters.map((f) => ({ char: f.char, palette: f.palette, x: f.x, y: f.y, state: f.state, damage: f.damage, stocks: f.stocks })) }; }),
    focus: () => p.evaluate(() => document.activeElement?.className ?? ''),
    keys: async (...ks) => { for (const k of ks) { await p.keyboard.press(k, { delay: 20 }); await p.evaluate(() => window.frames2()); } },
    pad: async (i, ...bs) => { for (const n of bs) await p.evaluate(([i, n]) => window.hit(i, n), [i, n]); },
    click: async (sel, text) => { const l = p.locator(`${LIVE} ${sel}`, text ? { hasText: text } : {}).first(); await (touch ? l.tap() : l.click()); await p.evaluate(() => window.frames2()); },
    /** Waits until fighters are on the roof in a match of this mode, and returns the world. */
    fight: async (mode = 'brawl', ms = 9000) => { await p.waitForFunction((m) => window.__skyline.game.config?.mode === m && window.__skyline.app.top === null && !document.querySelector('.versus'), mode, { timeout: ms }).catch(() => {}); return t.world(); },
    /** Skips the count. */
    go: () => p.evaluate(() => { const w = window.__skyline.game.world; if (w.phase === 'intro') { w.phase = 'fight'; w.phaseFrame = 0; } }),
    /** Throws everyone but `win` (-1: everyone) off the roof, last life first (a time match: gives `win` nine KOs and rings the bell), and waits for the results. */
    end: async (win) => {
      await t.go();
      const out = () => p.evaluate((win) => { const w = window.__skyline.game.world; if (w.rules.timed && !w.sudden) { w.fighters[win].stats.kos = 9; w.clock = 2; return; } for (const f of w.fighters) if (f.id !== win) { f.stocks = 1; f.state = 'air'; f.grounded = false; f.hitstop = 0; f.x = f.px = 0; f.y = f.py = 3000; } }, win);
      await out();
      // Everybody at once is not over yet: FINAL BID follows, and only a second time is a tie.
      if (win < 0 && !(await t.world()).sudden) { await p.waitForFunction(() => window.__skyline.game.world.sudden, null, { timeout: 9000 }); await t.go(); await out(); }
      const y = await t.at('results', 25000); if (!y) return ok('match ends on the results', false, await t.world());
      await t.settled(); return true;
    },
    /** The results have stopped moving and take presses. */
    settled: async () => { await p.waitForFunction(() => document.querySelector('.results.done'), null, { timeout: 9000 }); await wait(750); },
    shot: (n) => p.screenshot({ path: `.shots/${n}.png` }),
    /** Small, covered or off-screen targets, words that spill, and a page that scrolls. */
    audit: () => p.evaluate((LIVE) => {
      const out = [], W = innerWidth, H = innerHeight, top = document.querySelector(LIVE), sheet = top?.querySelector('.sheet1');
      const pads = window.__skyline.app.top === null ? [...document.querySelectorAll('.tc-btn, .tc-pause')] : [];
      const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width && s.visibility !== 'hidden' && s.display !== 'none'; };
      const touch = document.querySelector('.sb-ui').classList.contains('touch');
      for (const e of [...(top?.querySelectorAll('button, .field') ?? []), ...pads]) {
        if ((sheet && !sheet.contains(e)) || !seen(e) || e.closest('[inert]')) continue;
        const r = e.getBoundingClientRect(), id = `${e.className} "${e.textContent.slice(0, 16)}"`, scroll = !!e.closest('.scroll');
        if (touch && !e.closest('.hints') && (r.height < 43.5 || r.width < 43.5)) out.push(`small ${id} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
        const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (at && !pads.includes(e) && !e.contains(at) && !at.contains(e) && !scroll) out.push(`covered ${id} by ${at.className}`);
        if (!scroll && !e.classList.contains('ribbon') && (r.left < -2 || r.right > W + 2 || r.top < -2 || r.bottom > H + 2)) out.push(`off-screen ${id} ${r.left.toFixed(0)},${r.top.toFixed(0)} to ${r.right.toFixed(0)},${r.bottom.toFixed(0)}`);
      }
      for (const e of top?.querySelectorAll('.outlined, h2, h3, .help, figcaption, .toast') ?? []) {
        if (!seen(e) || e.closest('.scroll') || e.closest('.tokens') || e.closest('.ribbon')) continue;
        const r = e.getBoundingClientRect();
        if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) out.push(`words off-screen "${e.textContent}"`);
        const box = e.closest('.card, .seat, .vcard, .r-col, .rule');
        if (box) { const b = box.getBoundingClientRect(); if (r.left < b.left - 1 || r.right > b.right + 1) out.push(`words spill "${e.textContent}" by ${Math.max(b.left - r.left, r.right - b.right).toFixed(0)}`); }
      }
      // Loose labels that hang on something else must not land on each other or on a control.
      const tags = [...(top?.querySelectorAll('.results cite, .r-moretab, .p-who, .p-warn, .p-lab > .field') ?? [])].filter(seen);
      tags.forEach((e, i) => tags.slice(i + 1).forEach((o) => {
        const a = e.getBoundingClientRect(), b = o.getBoundingClientRect();
        if (!(e.matches('.field') && o.matches('.field')) && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push(`"${e.textContent}" lies on "${o.textContent}"`);
      }));
      if (document.documentElement.scrollWidth > W || document.documentElement.scrollHeight > H) out.push('the page scrolls');
      return out;
    }, LIVE),
    /** Screenshot and audit together, once things have come to rest. */
    look: async (n) => { await wait(350); await t.shot(n); const bad = await t.audit(); return ok(`layout: ${n}`, !bad.length, '\n       ' + bad.join('\n       ')); },
  };
  return t;
}
