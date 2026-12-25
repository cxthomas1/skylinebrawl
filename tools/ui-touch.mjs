/**
 * Phones: the real game with real touch events, at three sizes. Every screen gets a screenshot in .shots/ and a check for targets
 * under 44 px, covered or off-screen things and words that do not fit.
 *   node tools/ui-touch.mjs             all sizes (starts a dev server on 5184 if none is there; UI_PORT picks another)
 *   node tools/ui-touch.mjs 667         one size
 *   UI_QUIET=1 lists failures only; UI_JOBS=1 runs one size at a time
 */
import { run, wait } from './ui-drive.mjs';

const phone = (size, notch, still) => async (open, ok) => {
  const t = await open({ size, touch: true, notch, still }), k = `touch-${size[0]}-`, look = (n) => t.look(k + n), tab = async (id) => { await t.click(`[data-id=${id}]`); };
  const pause = async () => { await t.p.locator('.tc-pause').tap(); await t.on('the pause button', 'pause'); };
  await look('title'); await t.p.touchscreen.tap(size[0] / 2, size[1] / 2); await t.on('tap to start', 'main'); await look('main');

  // One fighter against three CPUs.
  await t.click('.t-brawl'); await t.on('VERSUS', 'select'); await look('select'); await t.click('.card:nth-child(2)');
  await t.click('.k-off .body'); await t.click('.k-off .body'); await t.click('.k-cpu .lv'); await look('levels'); await t.click('.cell:nth-child(6)');
  await t.click('.k-cpu .body'); await t.click('.card:nth-child(3)'); await look('select-four');
  await t.click('.stage'); await t.click('.rule', 'TIME'); await t.click('.rule', 'TIME'); await look('rules'); await t.click('.cell', '3:00');
  await t.click('.movesbtn'); await t.on('moves', 'movelist'); await look('moves'); await t.click('.mview', 'Attacks'); await look('moves-attacks'); await t.click('.backbtn'); await t.on('and back', 'select');
  await t.click('.ribbon'); await wait(450); await t.shot(k + 'versus');
  let w = await t.fight(); ok('four fighters, three minutes, bare roof', w.players.map((p) => p.device).join() === 'touch,cpu,cpu,cpu' && w.f[0].char === 'ballast' && w.f[1].char === 'tourbillon' && w.players[1].cpu === 6 && w.timed && w.clock > 9000 && w.platforms === 0, w);
  await t.go(); await look('match'); ok('no key prompts by touch', await t.p.locator('.remind .rstrip').count() === 0);

  // The stick really moves him, also after a pause.
  const cdp = await t.p.context().newCDPSession(t.p), send = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ id, x, y })) });
  const drag = async () => {
    await t.p.evaluate(() => { const f = window.__skyline.game.world.fighters[0]; Object.assign(f, { x: -300, px: -300, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, state: 'idle', grounded: true, move: null, hitstop: 0, invuln: 600 }); for (const o of window.__skyline.game.world.fighters.slice(1)) o.x = o.px = 500; });
    const a = (await t.world()).f[0].x, x = size[0] * 0.17, y = size[1] * 0.66; await send('touchStart', [x, y]); await send('touchMove', [x + 50, y]); await wait(450); await send('touchEnd'); return (await t.world()).f[0].x - a;
  };
  ok('the stick moves him', (await drag()) > 50);
  await pause(); await look('pause');
  for (const [b, s] of [['.p-moves', 'movelist'], ['.p-keys', 'options'], ['.p-opt', 'options']]) { await t.click(b); await t.on(b, s); if (b === '.p-keys') { ok('on the buttons page', await t.p.locator('.btab.on[data-id=controls]').count() === 1); await look('pause-controls'); } await t.click('.backbtn'); await t.on('and back', 'pause'); }
  // RESUME counts 3, 2, 1 for the thumbs. Both of them down ends it early, losing the window goes back to the pause.
  const frame = () => t.p.evaluate(() => window.__skyline.game.world.frame), left = () => t.p.evaluate(() => window.__skyline.game.resumeIn), stood = await frame();
  await t.click('.p-big'); await t.on('resume', null); await wait(150); ok('still for a moment after RESUME', (await frame()) === stood && await t.p.locator('.recount').count() === 1); await t.shot(k + 'recount');
  await wait(1100); ok('then it plays', (await frame()) > stood && await t.p.locator('.recount').count() === 0);
  await pause(); await t.click('.p-big'); const j = await t.p.locator('.tc-jump').boundingBox(); await send('touchStart', [size[0] * 0.2, size[1] * 0.7], [j.x + j.width / 2, j.y + j.height / 2]); await wait(80); ok('two thumbs start it at once', (await left()) === 0); await send('touchEnd');
  await pause(); await t.click('.p-big'); await t.p.evaluate(() => window.dispatchEvent(new Event('blur'))); await t.on('losing the window while it counts', 'pause'); await t.click('.p-big'); await wait(1100);
  ok('the stick still moves him', (await drag()) > 50);
  await pause(); const f = (await t.world()).frame; await t.click('.p-again'); await t.on('restart', null); ok('from the start', (await t.world()).frame < f);

  // Results. The last touch of the fight must not press anything.
  await t.go(); await t.p.evaluate(() => { const w = window.__skyline.game.world; w.fighters[0].stats.kos = 9; w.clock = 2; }); await t.on('the bell: results', 'results', 25000);
  await t.p.touchscreen.tap(size[0] * 0.6, size[1] * 0.88); await wait(100); ok('a tap left over from the fight does nothing', (await t.top()) === 'results'); await t.settled(); await look('results');
  await t.click('.r-ranks'); await look('results-more'); await t.click('.a-re'); await t.on('rematch', null); w = await t.world(); ok('same four', w.f.length === 4 && w.timed && w.clock > 9000);
  await t.end(1); await look('results-lost'); await t.click('.a-ch'); await t.on('change fighters', 'select');

  // Two fighters, stock match, then the main menu.
  await t.click('.rule', 'STOCK'); await t.click('.k-cpu .kind'); await t.click('.k-cpu .kind'); ok('CPUs can be sent away', await t.p.locator(t.LIVE + ' .k-off').count() === 2); await look('select-two');
  await t.click('.ribbon'); await t.p.waitForSelector('.versus'); await wait(700); await t.p.touchscreen.tap(size[0] * 0.8, size[1] * 0.7); w = await t.fight(); ok('a tap skips the card', w.f.length === 2 && !w.timed, w); await t.end(0); await look('results-duel'); await t.click('.a-mm'); await t.on('main menu', 'main');

  // Training.
  await t.click('.t-training'); await t.at('select'); await look('training'); await t.click('.ribbon'); w = await t.fight('training'); ok('training by touch', w.players[0].device === 'touch' && w.players[1].device === 'none', w.players); await look('training-match');
  await pause(); await look('training-pause'); for (const field of ['Dummy', 'Hitboxes', 'Full meter']) await t.click('.field', field); ok('settings answer', await t.p.evaluate(() => { const r = window.__skyline.game.training; return r.dummy !== 'stand' && r.hitboxes && r.infiniteMeter; }));
  await t.click('.p-reset'); await t.on('reset', null); await pause(); await t.click('.p-quit'); await t.on('quit', 'main');

  // Books and options.
  await t.click('.t-howto'); await t.at('howto'); for (const id of ['win', 'move', 'home', 'attack', 'defend', 'special', 'fresnel', 'ballast', 'tourbillon', 'gavel']) { await tab(id); await look('howto-' + id); } await t.click('.backbtn'); await t.on('back', 'main');
  await t.click('.t-options'); await t.at('options'); for (const id of ['sound', 'picture', 'controls']) { await tab(id); await look('options-' + id); }
  await t.click('.backbtn'); await t.on('back', 'main');
  await t.click('.t-quick'); w = await t.fight(); ok('quick fight by touch', w.players[0].device === 'touch' && w.players[1].device === 'cpu', w.players);
  // Walking off the roof says what to do while there is still time to do it.
  await t.go(); await t.p.evaluate(() => { localStorage.removeItem('skyline-brawl.coach.v1'); window.tip = null; const look = () => { const f = window.__skyline.game.world?.fighters[0]; if (f && !window.tip && document.querySelector('.coach.on.jump')) window.tip = { y: f.y, lit: !!document.querySelector('.tc-jump.tip') }; if (!window.tip) requestAnimationFrame(look); }; look(); });
  await send('touchStart', [size[0] * 0.17, size[1] * 0.66]); await send('touchMove', [size[0] * 0.17 - 50, size[1] * 0.66]); await t.p.waitForFunction(() => window.tip, null, { timeout: 9000 }).catch(() => {}); await t.shot(k + 'coach'); await send('touchEnd');
  const tip = await t.p.evaluate(() => window.tip); ok('off the roof: JUMP BACK before y = 200, and the button is lit', tip && tip.y < 200 && tip.lit, tip);
  await pause(); await t.click('.p-pick'); await t.on('fighters', 'select'); await t.click('.backbtn'); await t.on('back', 'main');
  if (size[0] === 844) { await t.p.setViewportSize({ width: 390, height: 844 }); await wait(300); await t.shot(k + 'portrait'); ok('portrait: asks to turn the phone', await t.p.locator('.rotate').isVisible()); }
};

await run({
  '667x375, notch': phone([667, 375], true),
  '844x390, reduced motion': phone([844, 390], false, true),
  '932x430, notch': phone([932, 430], true),
});
