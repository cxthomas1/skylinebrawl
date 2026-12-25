/**
 * Every way through the menus in the real game: keyboard alone, two people on one keyboard, gamepads, mouse alone, mixes.
 *   node tools/ui-flow.mjs              everything (starts a dev server on 5184 if none is there; UI_PORT picks another)
 *   node tools/ui-flow.mjs pad mouse    only scenarios with those words in the name
 *   UI_QUIET=1 lists failures only; UI_JOBS=1 runs one scenario at a time
 * It ends matches by throwing fighters off the roof, so the match end and the results are the real ones. Phones: ui-touch.mjs.
 */
import { run, wait, A, B, X, START, UP, DOWN, LEFT, RIGHT } from './ui-drive.mjs';

const devs = (w) => w.players.map((p) => p.device).join();
/** Did this fighter move that way while the key was down? */
async function moved(t, i, down, up) { const a = (await t.world()).f[i].x; await down(); await wait(500); await up(); return (await t.world()).f[i].x - a; }
const byKey = (t, i, k) => moved(t, i, () => t.p.keyboard.down(k), () => t.p.keyboard.up(k));
const byPad = (t, i, pad, b) => moved(t, i, () => t.p.evaluate(([p, b]) => window.hold(p, b, true), [pad, b]), () => t.p.evaluate(([p, b]) => window.hold(p, b, false), [pad, b]));
const seats = (t) => t.p.evaluate((L) => [...document.querySelectorAll(L + ' .seat')].map((e) => (e.classList.contains('k-human') ? 'H' : e.classList.contains('k-cpu') ? 'C' : e.classList.contains('k-dummy') ? 'D' : '-') + (e.classList.contains('down') && !e.classList.contains('k-off') ? '+' : '')).join(' '), t.LIVE);
const names = (t) => t.p.evaluate((L) => [...document.querySelectorAll(L + ' .seat .name .outlined')].map((e) => e.textContent), t.LIVE);

await run({
  async 'keyboard: title to fight in three presses'(open, ok) {
    const t = await open();
    await t.on('title first', 'title'); await t.keys('Enter'); await t.on('1st press: main menu', 'main');
    await t.keys('Enter'); await t.on('2nd press: fighter select', 'select'); await t.keys('Enter');
    const w = await t.fight();
    ok('3rd press: a match', w.mode === 'brawl' && w.players.length === 2 && devs(w) === 'kb1,cpu', w);
    ok('it counts in first', w.phase === 'intro', w.phase); await t.p.waitForFunction(() => window.__skyline.game.world.phase === 'fight', null, { timeout: 12000 }); ok('and then it is live', true);
    ok('D walks right', (await byKey(t, 0, 'KeyD')) > 60);
  },
  async 'keyboard: quick fight in two presses, input during the wipe'(open, ok) {
    const t = await open();
    await t.keys('Enter', 'ArrowRight', 'Enter'); const w = await t.fight();
    ok('a match at once', w.mode === 'brawl' && w.players.length === 2 && w.players[1].device === 'cpu' && w.players[1].cpu === 1 && w.f[0].char !== w.f[1].char, w);
    ok('arrow keys play it', w.players[0].device === 'kb2'); await t.go(); ok('arrows move him', (await byKey(t, 0, 'ArrowRight')) > 60); ok('and so does the other half of the keyboard', (await byKey(t, 0, 'KeyA')) < -60);
    await t.p.evaluate(() => { window.__skyline.app.open('main'); }); await t.p.keyboard.press('ArrowRight'); await t.p.keyboard.press('ArrowDown'); await t.p.evaluate(() => window.frames2());
    ok('presses count while the screen changes', /t-training/.test(await t.focus()), await t.focus());
  },
  async 'keyboard: everything on pause'(open, ok) {
    const t = await open();
    await t.keys('Enter', 'KeyD', 'Enter'); let w = await t.fight(); await t.go();
    const pause = async () => { await t.keys('Escape'); await t.at('pause'); };
    await pause(); await t.on('Esc pauses', 'pause'); const f = (await t.world()).frame; await wait(300); ok('time stands still', (await t.world()).frame === f);
    await t.keys('Escape'); await t.on('Esc resumes', null); await wait(300); w = await t.world(); ok('time runs again', w.frame > f && !w.paused);
    await pause(); await t.keys('Enter'); await t.on('RESUME is preselected', null);
    await pause(); await t.keys('KeyP'); await t.on('P resumes too', null);
    await pause(); await t.keys('KeyS'); ok('down to MOVES', /p-moves/.test(await t.focus()), await t.focus()); await t.keys('Enter'); await t.on('moves', 'movelist'); await t.keys('KeyD', 'KeyD', 'Escape'); await t.on('back to pause', 'pause');
    ok('and to the same tile', /p-moves/.test(await t.focus()), await t.focus());
    await t.keys('KeyD', 'Enter'); await t.on('controls', 'options'); await t.keys('Escape'); await t.on('back to pause', 'pause');
    await t.keys('KeyS', 'KeyA'); ok('options is under moves', /p-opt/.test(await t.focus()), await t.focus()); await t.keys('Enter'); await t.on('options', 'options');
    const vol = () => t.p.evaluate(() => window.__skyline.audio.volume.master); const v = await vol();
    await t.p.locator(t.LIVE + ' .slider').first().focus(); await t.keys('KeyA'); ok('left lowers the volume', Math.abs((await vol()) - (v - 0.05)) < 0.001, [v, await vol()]);
    await t.keys('Escape'); await t.on('back to pause', 'pause'); ok('still paused behind it', (await t.world()).paused);
    await t.p.evaluate(() => { window.old = window.__skyline.game.world; }); await t.keys('KeyD', 'Enter'); await t.on('restart', null); w = await t.world(); ok('from the start, same people', await t.p.evaluate(() => window.old !== window.__skyline.game.world) && w.phase === 'intro' && !w.paused && devs(w) === 'kb1,cpu', w);
    await pause(); await t.keys('KeyW'); ok('up from RESUME wraps to QUIT', /p-quit/.test(await t.focus()), await t.focus()); await t.keys('KeyA', 'Enter'); await t.on('fighters', 'select'); ok('the match is gone', (await t.world()).mode === 'demo');
    await t.keys('Enter'); await t.fight(); await t.keys('Escape'); await t.on('Esc pauses the count too', 'pause'); await t.keys('KeyW', 'Enter'); await t.on('quit', 'main'); ok('the match is gone', (await t.world()).mode === 'demo');
  },
  async 'keyboard: results, rematch, change fighters, main menu'(open, ok) {
    const t = await open();
    await t.keys('Enter', 'Enter', 'Enter'); await t.fight(); await t.go();
    await t.p.evaluate(() => { const w = window.__skyline.game.world, f = w.fighters[1]; f.stocks = 1; f.state = 'air'; f.grounded = false; f.y = f.py = 3000; });
    await t.on('a match that is over shows the results', 'results', 25000);
    await t.keys('Enter'); ok('a press at the final blow is not a rematch', (await t.top()) === 'results'); await t.settled();
    ok('SOLD!', /SOLD!/.test(await t.p.locator(t.LIVE).textContent())); ok('REMATCH is preselected', /a-re/.test(await t.focus()), await t.focus());
    await t.keys('KeyL'); ok('heavy opens the numbers', await t.p.locator('.results.details').count() === 1);
    const was = await t.world(); await t.keys('Enter'); await t.on('rematch', null); const w = await t.world();
    ok('same fighters, fresh stocks', w.phase !== 'end' && w.f.map((f) => f.char).join() === was.f.map((f) => f.char).join() && w.f.every((f) => f.stocks === 3), w);
    await t.end(1); ok('losing to a CPU: OUTBID!', /OUTBID!/.test(await t.p.locator(t.LIVE).textContent()));
    await t.keys('KeyD', 'Enter'); await t.on('change fighters', 'select'); await t.keys('Enter'); await t.fight();
    await t.end(-1); ok('nobody left: NO SALE!', /NO SALE!/.test(await t.p.locator(t.LIVE).textContent()));
    await t.keys('KeyD', 'KeyD', 'Enter'); await t.on('main menu', 'main');
    await t.keys('Enter', 'Enter'); await t.fight(); await t.end(0); await t.keys('Escape'); await t.on('Esc on the results: change fighters', 'select');
  },
  async 'one person: touch, then keys, then touch again'(open, ok) {
    const t = await open({ size: [844, 390], touch: true }), dev = async () => (await t.world()).players[0].device;
    const buttons = () => t.p.evaluate(() => { const e = document.querySelector('.tc-btn'), r = e?.getBoundingClientRect(); return !!r && r.width > 0 && getComputedStyle(e).visibility !== 'hidden' && !!e.offsetParent; });
    /** Holds the CPU still, so a stray hit cannot spoil a walk. */
    const freeze = (n) => t.p.evaluate((n) => { window.__skyline.game.world.fighters[1].hitstop = n; }, n);
    await t.p.touchscreen.tap(400, 200); await t.at('main'); await t.click('.t-quick'); await t.fight(); await t.go(); await freeze(9999); await wait(200);
    ok('starts on touch', (await dev()) === 'touch' && (await buttons()), await dev());
    ok('D walks right without asking anybody', (await byKey(t, 0, 'KeyD')) > 60); ok('and the match is on keys now', (await dev()) === 'kb1'); await wait(100); ok('the buttons on the glass are gone', !(await buttons()));
    await t.keys('Escape'); await t.on('Esc pauses', 'pause'); await t.keys('Enter'); await t.on('Enter resumes', null); ok('A walks left', (await byKey(t, 0, 'KeyA')) < -60);
    await t.p.touchscreen.tap(400, 120); await wait(150); ok('a finger on the glass brings the buttons back', (await dev()) === 'touch' && (await buttons()), await dev());
    await freeze(0); await t.end(1); await wait(300); const f = (await t.world()).frame; await wait(400); ok('nothing runs behind the results', (await t.world()).frame === f);
    await t.keys('Enter'); await t.on('rematch from the keyboard', null); await t.go(); await freeze(9999); ok('and D walks', (await byKey(t, 0, 'KeyD')) > 60);
  },
  async 'a double KO goes to FINAL BID, a second one is a tie'(open, ok) {
    const t = await open(); await t.keys('Enter', 'Enter', 'Enter'); await t.fight();
    await t.end(-1); const w = await t.world(); ok('through FINAL BID', w.sudden && w.winner === -2, w); const s = await t.p.locator(t.LIVE).textContent(); ok('NO SALE!, and it says how', /NO SALE!/.test(s) && /Level even after FINAL BID/i.test(s)); await t.look('flow-results-tie');
  },
  async 'damaged settings'(open, ok) {
    const t = await open();
    for (const bad of ['{"stage":"gone"}', '{"stocks":null,"time":null,"cpu":"x","outline":"zz"}', 'null', 'nonsense']) {
      await t.p.evaluate((v) => localStorage.setItem('skyline-brawl-settings', v), bad); await t.p.reload(); await t.p.waitForFunction(() => window.__skyline?.app.top === 'title'); await t.p.evaluate(() => window.frames2());
      await t.keys('Enter', 'ArrowRight', 'Enter'); const w = await t.fight(); ok(`a normal match with ${bad}`, w?.mode === 'brawl' && w.f.every((f) => f.stocks === 3) && w.clock > 20000, w);
    }
  },
  async 'results: the next level up or down'(open, ok) {
    const t = await open(), saved = () => t.p.evaluate(() => JSON.parse(localStorage.getItem('skyline-brawl-settings') ?? '{}').cpu);
    const tryIt = () => t.p.evaluate((L) => document.querySelector(L + ' .a-lv')?.getAttribute('aria-label') ?? null, t.LIVE);
    await t.keys('Enter', 'ArrowRight', 'Enter'); await t.fight(); await t.end(1); ok('lost at level 1: nothing lower to offer', (await tryIt()) === null, await tryIt()); ok('but a reason', (await t.p.locator('.r-why').count()) === 1);
    await t.keys('Enter'); await t.on('rematch', null); ok('at the same level', (await t.world()).players[1].cpu === 1); await t.end(0); ok('won without a fall: two up', (await tryIt()) === 'TRY LV.3', await tryIt()); ok('no reason needed', (await t.p.locator('.r-why').count()) === 0);
    ok('nothing changes by itself', (await saved() ?? 1) === 1, await saved()); const was = await t.world(); await t.keys('KeyD', 'Enter'); await t.on('one press', null); let w = await t.world();
    ok('the same match at level 3', w.players[1].cpu === 3 && w.f.map((f) => f.char).join() === was.f.map((f) => f.char).join() && w.f.every((f) => f.stocks === 3), w.players); ok('remembered', (await saved()) === 3, await saved());
    await t.go(); await t.p.evaluate(() => { window.__skyline.game.world.fighters[0].stats.falls = 1; }); await t.end(0); ok('won with a fall: one up', (await tryIt()) === 'TRY LV.4', await tryIt());
    await t.keys('Enter'); await t.end(1); ok('lost: one down', (await tryIt()) === 'TRY LV.2', await tryIt()); await t.look('flow-results-lost');
    await t.p.reload(); await t.p.waitForFunction(() => window.__skyline); await t.keys('Enter', 'ArrowRight', 'Enter'); w = await t.fight(); ok('Quick Fight starts at level 3 next time', w.players[1].cpu === 3, w.players);
  },
  async 'keyboard: two people'(open, ok) {
    const t = await open();
    await t.keys('Space', 'KeyJ'); await t.on('select', 'select'); await t.keys('Comma'); ok('comma joins as P2', /^H\+ H/.test(await seats(t)), await seats(t));
    await t.keys('KeyA', 'KeyD', 'ArrowLeft', 'KeyJ', 'Comma'); ok('both have picked', /^H\+ H\+/.test(await seats(t)), await seats(t)); await t.keys('KeyJ');
    let w = await t.fight(); ok('kb1 against kb2', devs(w) === 'kb1,kb2', w); await t.go();
    ok('D moves P1 only', (await byKey(t, 0, 'KeyD')) > 60); ok('left arrow moves P2', (await byKey(t, 1, 'ArrowLeft')) < -60);
    await t.end(1); await t.keys('ArrowRight', 'Comma'); await t.on('P2 can change fighters', 'select'); ok('both are still here', /^H H/.test(await seats(t)), await seats(t));
    for (let i = 0; i < 5 && (await names(t))[0] !== (await names(t))[1]; i++) await t.keys('ArrowRight');
    await t.keys('KeyJ', 'Comma', 'KeyJ'); w = await t.fight(); ok('same fighter, different colours', w.f[0].char === w.f[1].char && w.f[0].palette !== w.f[1].palette, w.players);
  },
  async 'pads: one'(open, ok) {
    const t = await open({ pads: 1 });
    await t.pad(0, A); await t.on('A: main menu', 'main'); await t.pad(0, A); await t.on('A: select', 'select');
    await t.pad(0, RIGHT, X, A); ok('X changes colours', /H\+/.test(await seats(t))); await t.pad(0, A);
    let w = await t.fight(); ok('a match on pad0', devs(w) === 'pad0,cpu' && w.players[0].palette === 1, w.players); await t.go(); ok('the d-pad moves him', (await byPad(t, 0, 0, RIGHT)) > 60);
    await t.pad(0, START); await t.on('Start pauses', 'pause'); await t.pad(0, B); await t.on('B resumes', null);
    await t.pad(0, START); await t.at('pause'); await t.pad(0, START); await t.on('Start resumes', null);
    await t.pad(0, START); await t.at('pause'); await t.pad(0, DOWN, DOWN, DOWN, A); await t.on('fighters', 'select'); await t.pad(0, B); await t.on('B leaves', 'main');
    await t.pad(0, RIGHT, RIGHT, A); await t.on('how to play', 'howto'); await t.pad(0, RIGHT, RIGHT, B); await t.on('B: back', 'main');
    await t.pad(0, DOWN, A); await t.on('options', 'options'); await t.pad(0, B); await t.on('B: back', 'main');
    await t.pad(0, LEFT, A); await t.on('training', 'select'); await t.pad(0, A); w = await t.fight('training'); ok('on a dummy', devs(w) === 'pad0,none', w);
    await t.pad(0, START); await t.at('pause'); await t.p.evaluate(() => window.unplug(0)); ok('unplugging on pause is harmless', (await t.top()) === 'pause');
  },
  async 'pads: two, a rematch and an unplugged one'(open, ok) {
    const t = await open({ pads: 2 });
    await t.pad(0, A); await t.at('main'); await t.pad(0, A); await t.at('select'); await t.pad(1, A); ok('the second one joins', /^H\+ H/.test(await seats(t)), await seats(t));
    await t.pad(1, RIGHT, A); await t.pad(0, A); let w = await t.fight(); ok('pad0 against pad1', devs(w) === 'pad0,pad1', w); await t.go();
    ok('pad 1 moves P1', (await byPad(t, 0, 0, RIGHT)) > 60); ok('pad 2 moves P2', (await byPad(t, 1, 1, LEFT)) < -60);
    await t.p.evaluate(() => window.unplug(1)); await t.on('unplugging pauses', 'pause'); ok('and says so', /unplugged/.test(await t.p.locator('.p-menu').textContent()));
    await t.p.evaluate(() => window.plug(1)); await t.pad(1, B); await t.on('plugged in again, it can resume', null);
    await t.end(0); await t.pad(1, A); await t.on('P2 can ask for a rematch', null); w = await t.world(); ok('same people', devs(w) === 'pad0,pad1');
    await t.end(0); await t.pad(0, B); await t.on('change fighters', 'select'); ok('both are still here', /^H H/.test(await seats(t)), await seats(t));
  },
  async 'pads: one that falls asleep during a pause'(open, ok) {
    const t = await open({ pads: 1 }), said = () => t.p.locator('.toast', { hasText: 'unplugged' }).count();
    await t.pad(0, A, A, A); await t.fight(); await t.go(); await wait(100); ok('on a pad', (await t.world()).players[0].device === 'pad0', (await t.world()).players);
    await t.pad(0, START); await t.on('paused', 'pause'); await t.p.evaluate(() => window.unplug(0)); await wait(100); ok('it says so on the pause screen', (await said()) > 0); await t.shot('flow-pause-unplugged');
    await t.p.evaluate(() => window.plug(0)); await wait(3800); ok('and stops saying it', (await said()) === 0); await t.p.evaluate(() => window.unplug(0)); await wait(100);
    await t.keys('Enter'); await t.on('resumed from the keyboard', null); ok('the keyboard has taken over', (await byKey(t, 0, 'KeyD')) > 60 && (await t.world()).players[0].device === 'kb1', (await t.world()).players);
  },
  async 'mix: two people and two CPUs'(open, ok) {
    const t = await open({ pads: 1 });
    await t.keys('Enter', 'Enter'); await t.at('select'); await t.pad(0, A, RIGHT, A);
    await t.click('.k-off .body'); await t.click('.k-off .body'); ok('four panels', (await seats(t)) === 'H+ H+ C+ C+', await seats(t));
    await t.look('flow-select-four'); await t.click('.ribbon'); await wait(500); await t.shot('flow-versus-four'); const w = await t.fight();
    ok('kb1, pad0 and two CPUs', devs(w) === 'kb1,pad0,cpu,cpu' && new Set(w.f.map((f) => f.char + f.palette)).size === 4, w.players);
    await t.go(); await wait(900); await t.shot('flow-match-four'); await t.pad(0, START); await t.on('P2 pauses', 'pause'); ok('and it says P2', /P2/.test(await t.p.locator('.p-who').textContent())); await t.look('flow-pause-four'); await t.pad(0, B);
    await t.end(2); await t.look('flow-results-four'); ok('three others are ranked', await t.p.locator('.r-col').count() === 3); await t.keys('Enter'); await t.on('rematch', null); ok('with all four', (await t.world()).f.length === 4);
  },
  async 'time match on the bare roof, FINAL BID'(open, ok) {
    const t = await open();
    await t.keys('Enter', 'Enter'); await t.at('select'); await t.click('.rule', 'TIME'); await t.click('.rule', 'TIME'); await t.click('.cell', '1:00'); await t.click('.stage'); await t.look('flow-select-time');
    await t.keys('Enter'); let w = await t.fight(); ok('one minute on the flat roof', w.timed && w.clock > 3000 && w.clock <= 3600 && w.platforms === 0, w); await t.go(); await wait(400); await t.shot('flow-match-bareroof');
    await t.p.evaluate(() => { window.__skyline.game.world.clock = 2; }); await t.p.waitForFunction(() => window.__skyline.game.world.sudden, null, { timeout: 6000 }); ok('level at the bell: FINAL BID', (await t.world()).f.every((f) => f.damage === 300 && f.stocks === 1));
    await t.end(0); ok('results say so', /FINAL BID/.test(await t.p.locator(t.LIVE).textContent())); await t.look('flow-results-final');
    await t.keys('Enter'); w = await t.fight(); ok('rematch keeps the rules', w.timed && w.clock > 3000 && w.platforms === 0, w); await t.go();
    await t.p.evaluate(() => { const w = window.__skyline.game.world; w.fighters[0].stats.kos = 2; w.clock = 2; }); await t.on('ahead at the bell: results', 'results', 25000); await t.settled(); ok('and P1 won', (await t.world()).winner === 0);
    await t.p.reload(); await t.p.waitForFunction(() => window.__skyline); await t.keys('Enter', 'Enter'); await t.at('select'); ok('rules are remembered', /TIME 1:00/.test(await t.p.locator('.rule.on').textContent()) && /Bare/i.test(await t.p.locator('.stage').textContent()));
  },
  async 'training'(open, ok) {
    const t = await open();
    await t.keys('Enter', 'KeyD', 'KeyS', 'Enter'); await t.on('select', 'select'); ok('one person and a dummy', /^H\+ D\+/.test(await seats(t)), await seats(t)); await t.keys('Enter');
    let w = await t.fight('training'); ok('straight in, no card, no count', w.phase === 'fight' && devs(w) === 'kb1,none', w); ok('D moves him', (await byKey(t, 0, 'KeyD')) > 60);
    await t.keys('Escape'); await t.at('pause'); await t.look('flow-pause-training'); await t.keys('KeyS'); ok('STEP is first', /p-step/.test(await t.focus()), await t.focus()); const f = (await t.world()).frame; await t.keys('Enter', 'Enter'); ok('steps two frames', (await t.world()).frame === f + 2, [(await t.world()).frame, f]);
    const tr = () => t.p.evaluate(() => { const { dummy, resetTo, hitboxes, infiniteMeter, slow } = window.__skyline.game.training; return { dummy, resetTo, hitboxes, infiniteMeter, slow }; });
    await t.keys('KeyW', 'KeyD'); ok('right leads to the settings', /field/.test(await t.focus()), await t.focus()); await t.keys('KeyD', 'KeyS', 'KeyD', 'KeyS', 'KeyD', 'KeyS', 'KeyD', 'KeyS', 'KeyD');
    const s = await tr(); ok('all five settings change', s.dummy === 'jump' && s.resetTo === 0 && s.hitboxes && s.infiniteMeter && s.slow, s);
    await t.keys('KeyS'); ok('down from the last one leads out', /p-big/.test(await t.focus()), await t.focus()); await t.keys('KeyS', 'KeyD', 'Enter'); await t.on('reset', null); w = await t.world(); ok('both back at the start', w.frame < 60 && !w.paused, w);
    await t.keys('Escape'); await t.at('pause'); await t.keys('KeyW', 'Enter'); await t.on('quit', 'main');
  },
  async 'back from every screen'(open, ok) {
    const t = await open({ pads: 1 }), go = (s) => t.p.evaluate((s) => window.__skyline.app.open(s), s);
    const ways = { Esc: () => t.keys('Escape'), Backspace: () => t.keys('Backspace'), 'pad B': () => t.pad(0, B), 'Back button': () => t.click('.backbtn') };
    await t.keys('Enter');
    for (const [way, back] of Object.entries(ways)) {
      for (const [s, top] of [['brawl', 'select'], ['training', 'select'], ['options', 'options'], ['howto', 'howto']]) { await go(s); await t.at(top); await back(); await t.on(`${way}: ${s} to main`, 'main', 1500); }
      await go('brawl'); await t.click('.movesbtn'); await t.at('movelist'); await back(); await t.on(`${way}: moves to select`, 'select', 1500);
      await go('options'); await t.click('.btab[data-id=controls]'); await t.click('.odev', 'Keyboard'); await t.click('button', 'Change keys'); await t.on('change keys opens', 'keys', 1500); await back(); await t.on(`${way}: change keys to options`, 'options', 1500);
    }
    await go('brawl'); await t.keys('KeyW', 'Enter'); ok('up and Enter opens the stock list', await t.p.locator('.sheet1').count() === 1); await t.keys('Escape'); ok('Esc closes a list of choices, not the screen', (await t.top()) === 'select' && await t.p.locator('.sheet1').count() === 0);
    await go('main'); await t.keys('Escape'); ok('Esc on the main menu does no harm', ['main', 'title'].includes(await t.top()));
  },
  async 'mouse alone'(open, ok) {
    const t = await open();
    await t.p.mouse.click(600, 400); await t.on('title', 'main'); await t.look('flow-main'); await t.click('.t-brawl'); await t.on('VERSUS', 'select');
    await t.click('.card:nth-child(4)'); await t.click('.k-cpu .body'); await t.click('.card:nth-child(3)'); await t.click('.k-cpu .lv'); await t.click('.cell:nth-child(7)'); await t.look('flow-select'); await t.click('.ribbon');
    let w = await t.fight(); ok('Gavel against a level 7 Tourbillon', w.f.map((f) => f.char).join() === 'gavel,tourbillon' && w.players[1].cpu === 7, w.players); ok('on a keyboard', w.players[0].device === 'kb1');
    await t.go(); await t.keys('Escape'); await t.at('pause'); await t.look('flow-pause');
    for (const [b, s] of [['.p-moves', 'movelist'], ['.p-keys', 'options'], ['.p-opt', 'options']]) { await t.click(b); await t.on(b, s); await t.look('flow-' + s + b.slice(2)); await t.click('.backbtn'); await t.on('and back', 'pause'); }
    await t.click('.p-again'); await t.on('restart', null); await t.go(); await t.keys('Escape'); await t.at('pause'); await t.click('.p-big'); await t.on('resume', null);
    await t.end(0); await t.look('flow-results'); await t.click('.r-ranks'); ok('more numbers', await t.p.locator('.results.details').count() === 1); await t.click('.a-re'); await t.on('rematch', null);
    await t.end(1); await t.click('.a-ch'); await t.on('change fighters', 'select'); await t.click('.ribbon'); await t.fight(); await t.end(0); await t.click('.a-mm'); await t.on('main menu', 'main');
    await t.click('.t-quick'); w = await t.fight(); ok('quick fight', w.mode === 'brawl' && w.players[1].cpu === 7, w.players); await t.go(); await t.keys('Escape'); await t.at('pause'); await t.click('.p-quit'); await t.on('quit', 'main');
    await t.click('.t-howto'); await t.on('how to play', 'howto'); for (const id of ['move', 'home', 'attack', 'defend', 'special', 'ballast']) { await t.click(`[data-id=${id}]`); await t.look('flow-howto-' + id); } await t.click('.backbtn');
    await t.click('.t-options'); for (const id of ['sound', 'picture', 'controls']) { await t.click(`[data-id=${id}]`); await t.look('flow-options-' + id); }
    await t.click('button', 'Change keys'); await t.on('change keys', 'keys'); await t.look('flow-keys'); await t.click('.bind', 'Attack'); await t.keys('KeyK');
    ok('rebinding moves the key', await t.p.evaluate(() => { const k = window.__skyline.devices.getKeys('kb1'); return k.ATTACK.join() === 'KeyK' && k.SPECIAL.join() === 'KeyG'; })); await t.keys('KeyG'); await t.on('menus use the new keys', 'options');
    await t.click('.btab[data-id=sound]'); await t.click('button', 'Reset all'); ok('reset brings them back', await t.p.evaluate(() => window.__skyline.devices.getKeys('kb1').ATTACK.join() === 'KeyJ,KeyF')); await t.click('.backbtn'); await t.on('back', 'main');
  },
});
