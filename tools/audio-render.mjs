/**
 * Measure the game's sound: `node tools/audio-render.mjs [songs] [tracks] [sfx] [match] [fight] [--out DIR] [--port 5183]`
 * With no section named, runs all of them. Writes WAVs and spectrograms to DIR (default: a temp folder).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i < 0 ? def : args.splice(i, 2)[1]; };
const out = opt('--out', join(tmpdir(), 'skyline-audio'));
const port = opt('--port', '5183');
const pick = opt('--only', '');
/** Cap on song length, for quick looks. */
const cap = Number(opt('--sec', '999'));
const want = (s) => args.length === 0 || args.includes(s);
mkdirSync(out, { recursive: true });

let chromium;
for (const base of [import.meta.url, '/opt/node22/lib/node_modules/', '/usr/lib/node_modules/', '/usr/local/lib/node_modules/']) {
  try { ({ chromium } = createRequire(base)('playwright')); break; } catch { /* try the next place */ }
}
if (!chromium) throw new Error('playwright not found');

const server = spawn('npx', ['vite', '--port', port, '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
const stop = () => { try { process.kill(-server.pid); } catch { /* gone */ } };
process.on('exit', stop);
await new Promise((ok, no) => {
  server.stdout.on('data', (d) => String(d).includes('Local') && ok());
  server.stderr.on('data', (d) => process.stderr.write(d));
  server.on('exit', (c) => no(new Error('vite exited ' + c)));
});

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('PAGE', m.text()));
// Other people edit files while this runs. Without a live socket Vite cannot reload the page under a render.
await page.addInitScript(() => { window.WebSocket = class { addEventListener() {} removeEventListener() {} send() {} close() {} }; });
await page.goto(`http://localhost:${port}/tools/audio-render.html`);
await page.waitForFunction(() => window.lab);

const run = async (name, job) => {
  const t0 = Date.now();
  const r = await page.evaluate((j) => window.lab.run(j), job);
  if (r.wav) writeFileSync(join(out, name + '.wav'), Buffer.from(r.wav, 'base64'));
  if (r.image) writeFileSync(join(out, name + '.png'), Buffer.from(r.image, 'base64'));
  Object.assign(r.stats, { spoken: r.spoken, crowd: r.crowd, desk: r.desk });
  r.stats.cost = (Date.now() - t0) / 10 / job.seconds;
  return r.stats;
};
const n1 = (v, w = 6) => v.toFixed(1).padStart(w);
const head = 'name'.padEnd(26) + '   sec  peak    rms   LUFS  max100  phone  tail | <60  -250  -500   -2k   -5k  -10k   10k+ | width bent% clip cpu%';
const row = (name, s) => name.padEnd(26) + n1(s.seconds) + n1(s.peakDb) + n1(s.rmsDb, 7) + n1(s.lufs, 7) + n1(s.maxLufs, 8) + n1(s.phone, 7) + s.tail.toFixed(2).padStart(6) + ' |'
  + s.bands.map((b) => n1(b, 5)).join(' ') + ' | ' + s.width.toFixed(2) + ' ' + s.bentPct.toFixed(2) + ' ' + s.clipped + ' ' + s.cost.toFixed(0) + (s.bad ? ` NaN:${s.bad}` : '') + (s.gaps.length ? ` GAPS ${s.gaps.slice(0, 4).join(' ')}` : '');

if (want('songs')) {
  console.log('\nSONGS (music slider 0.8, master 1)\n' + head);
  for (const [id, sec, levels] of [['battle', 100, [0, 0.5, 1]], ['menu', 84, [0]], ['results', 42, [0]], ['outbid', 46, [0]], ['sudden', 24, [1]]]) {
    if (pick && pick !== id) continue;
    for (const v of levels) console.log(row(`${id} @${v}`, await run(`${id}-${v}`, { seconds: Math.min(cap, sec), music: id, intensity: v, wav: true, image: true })));
  }
}
if (want('tracks')) {
  console.log('\nTRACKS SOLOED\n' + head);
  for (const [id, sec] of [['battle', 100], ['menu', 84], ['results', 42], ['outbid', 46], ['sudden', 24]]) {
    if (pick && pick !== id) continue;
    for (const t of await page.evaluate((i) => window.lab.tracks(i), id)) console.log(row(`${id}/${t}`, await run('', { seconds: Math.min(cap, sec), music: id, intensity: 1, solo: [t] })).replace(/GAPS.*/, ''));
  }
}
if (want('sfx')) {
  console.log('\nEFFECTS (sfx slider 0.8, master 1)\n' + head);
  const all = await page.evaluate(() => window.lab.EFFECTS);
  for (const e of all) if (!pick || e.includes(pick)) console.log(row(e, await run('fx-' + e.replace(/[:/]/g, '_'), { seconds: 3.2, fx: [[0.05, e]], wav: true, image: /hit:.*:38|ult|ko|parry/.test(e) })).replace(/GAPS.*/, ''));
}
if (want('match')) {
  // Thirty seconds of a busy fight on top of the music, everything at full volume: the worst case for the limiter.
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const fx = [[0.1, 'count:1'], [1.1, 'count:2'], [2.1, 'count:3']];
  const pool = ['hit:blunt:7', 'hit:slash:9', 'hit:metal:18', 'hit:light:12', 'hit:gavel:22', 'hit:gear:10', 'swing:ballast:2', 'swing:tourbillon:0', 'swing:gavel:1', 'jump:ground', 'jump:air', 'land:soft', 'dash', 'dodge', 'shieldhit:6', 'special:fresnel/nspecial', 'spawn:pane', 'special:ballast/sspecial', 'cue:hook', 'cue:rewind', 'cue:arrive', 'parry'];
  for (let t = 3; t < 28; t += 0.05 + rnd() * 0.22) fx.push([t, pool[Math.floor(rnd() * pool.length)]]);
  fx.push([10, 'hit:metal:38'], [10.4, 'launch:38'], [11.2, 'ko:'], [18, 'ult:gavel'], [19.4, 'falling:greatgavel'], [19.95, 'cue:gavel:4'], [27.5, 'hit:gavel:40'], [28.2, 'ko:last'], [28.2, 'end:stocks']);
  console.log('\nBUSY MATCH\n' + head);
  console.log(row('defaults (0.8s)', await run('match-default', { seconds: 32, music: 'battle', intensity: 0.8, fx, vol: { master: 0.8, music: 0.8, sfx: 0.8 }, wav: true, image: true })));
  console.log(row('everything at 1.0', await run('match-max', { seconds: 32, music: 'battle', intensity: 1, fx, vol: { master: 1, music: 1, sfx: 1 }, wav: true })));
}
if (want('fight')) {
  // Real CPU matches through the real sim, with and without the voices: how much they say and what they add.
  const ALL = ['fresnel', 'ballast', 'tourbillon', 'gavel'];
  console.log('\nREAL FIGHTS, 60 s from the first count (sliders 0.8)\n' + head);
  for (const [name, chars, level] of [['two', ['ballast', 'gavel'], 5], ['four', ALL, 7], ['four-mute', ALL, 7], ['four-phone', ALL, 7]]) {
    if (pick && pick !== name) continue;
    const seconds = Math.min(cap, 60);
    const s = await run('fight-' + name, { seconds, music: 'battle', intensity: 0.5, fight: { chars, level, seed: 11, stocks: 3, time: 420, voices: name !== 'four-mute' }, lite: name === 'four-phone', vol: { master: 0.8, music: 0.8, sfx: 0.8 }, wav: true, image: true });
    console.log(row(name, s));
    const kinds = {};
    for (const l of s.spoken) { const k = l.mouth < 0 ? 'auctioneer' : l.line.split('/')[1].replace('2', ''); kinds[k] = (kinds[k] ?? 0) + 1; }
    const loose = s.spoken.filter((l) => l.mouth >= 0).map((l) => l.at), gaps = loose.slice(1).map((t, i) => t - loose[i]).sort((a, b) => a - b);
    console.log(`  ${s.spoken.length} lines ${JSON.stringify(kinds)}, at most ${s.crowd} at once, ${s.desk} sounds on the desk; between lines: median ${(gaps[gaps.length >> 1] ?? 0).toFixed(2)} s, shortest ${(gaps[0] ?? 0).toFixed(2)} s`);
  }
}
if (want('live')) {
  // CPU time of the page's own process while the real thing plays: percent of one core.
  const cdp = await browser.newBrowserCDPSession();
  const cpu = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === 'renderer' || /audio/i.test(p.type) || p.type === 'utility').reduce((a, p) => a + p.cpuTime, 0);
  const during = async (label, ms, fn) => { const a = await cpu(), t = Date.now(); await fn(); console.log(label.padEnd(44) + (((await cpu()) - a) / ((Date.now() - t) / 1000) * 100).toFixed(1) + ' %'); };
  const wait = (ms) => page.waitForTimeout(ms);
  for (const phone of [false, true]) {
    console.log(`\nLIVE, ${phone ? 'phone' : 'desktop'} profile`);
    await page.reload();
    await page.waitForFunction(() => window.lab);
    await page.evaluate((p) => { const m = window.matchMedia.bind(window); window.matchMedia = (q) => (/coarse/.test(q) ? { matches: p } : m(q)); window.lab.live.make(); window.lab.live.audio.music('battle'); window.lab.live.audio.intensity(1); }, phone);
    await page.evaluate(() => { window.lab.live.audio.ui('move'); window.lab.live.audio.duck(true); window.lab.live.audio.duck(false); }); // must be harmless before unlock
    await wait(2500);
    console.log('contexts before a gesture:', await page.evaluate(() => window.lab.live.contexts.length));
    await during('page alone', 0, () => wait(3000));
    await page.mouse.click(10, 10);
    await wait(500);
    console.log('after a click:', await page.evaluate(() => window.lab.live.contexts.map((c) => c.state).join()));
    await wait(8000); // into the hook
    await during('battle, all layers', 0, () => wait(6000));
    await during('battle, all layers + an event every 60 ms', 0, () => page.evaluate(() => window.lab.live.storm(6000, 60)));
    await page.evaluate(() => window.lab.live.audio.music('menu'));
    await wait(1500);
    await during('menu', 0, () => wait(4000));
    await page.evaluate(async () => { const c = window.lab.live.contexts[0]; await c.suspend(); });
    await page.mouse.click(20, 20);
    await wait(300);
    console.log('suspended by the system, then tapped:', await page.evaluate(() => window.lab.live.contexts.map((c) => c.state).join()));
    if (!phone) {
      const L = (label, ms, before) => page.evaluate(async ([m, b]) => { if (b) new Function('live', b)(window.lab.live); return window.lab.live.listen(m); }, [ms, before]).then((v) => console.log('  ' + label.padEnd(42) + v.toFixed(1) + ' dB'));
      console.log('a match, as heard at the speakers:');
      await page.evaluate(() => { window.lab.live.audio.music('battle'); window.lab.live.audio.intensity(0); });
      await wait(400);
      await L('first count', 350, "live.send({t:'count',n:1})");
      await wait(4000);
      await L('hook, full stocks', 2500);
      await L('paused', 1200, 'live.audio.duck(true)');
      await L('resumed', 1500, 'live.audio.duck(false)');
      await L('stopped time (muffled)', 1200, "live.send(null,{timestop:{owner:0,ticks:100,total:190}})");
      await L('last-stock KO', 600, "live.send({t:'ko',f:0,by:1,x:900,y:0,side:'right',last:true})");
      await L('... its tail, music held down', 300, 'void 0');
      await wait(5000);
      await L('music back', 1500);
      await L('TIME!', 900, "live.send({t:'timeup'},{phase:'time'})");
      await L('FINAL BID sting', 1400, "live.send({t:'sudden',ids:[0,1]},{sudden:true,phase:'intro',phaseFrame:30})");
      await wait(400);
      await L('stripped, faster track', 2500, "live.send(null,{sudden:true})");
      await L('five', 900, "live.send({t:'last',n:5},{sudden:true})");
      await L('one', 900, "live.send({t:'last',n:1},{sudden:true})");
      await page.evaluate(() => { const l = window.lab.live; l.audio.music('battle'); l.audio.intensity(0); l.send({ t: 'count', n: 1 }); });
      await wait(4000);
      await L('rematch after FINAL BID, hook', 2500);
      await page.evaluate(() => window.lab.live.audio.music('results'));
      await wait(300);
      await L('results fanfare', 2500);
      await page.evaluate(() => window.lab.live.audio.music('outbid'));
      await wait(300);
      await L('outbid, the falling motif', 2500);
      await L('music(null)', 10, 'live.audio.music(null)');
      await wait(1500);
      await L('silence', 500);
    }
    const errors = await page.evaluate(() => window.lab.live.errors);
    console.log(errors.length ? 'ERRORS ' + errors.join(' | ') : 'no errors');
  }
}
await browser.close();
stop();
console.log('\nfiles in', out);
process.exit(0);
