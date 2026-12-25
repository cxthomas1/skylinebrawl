/**
 * Owns the match loop: fixed 60 Hz ticks, inputs in, world out, presentation told what happened.
 * The UI drives it through GameHandle and never touches the world.
 */
import { createSolo } from './input/solo';
import { createCpu, type Cpu } from './ai/cpu';
import type { Audio, DeviceId, Devices, GameHandle, MatchConfig, Settings } from './app-types';
import type { Renderer } from './render/api';
import { outline, setOutline } from './render/cel';
import { NO_INPUT, type InputFrame, type World } from './sim/types';
import { createWorld, step } from './sim/world';

const STEP = 1000 / 60;
/** Sim ticks from the last blow to the results, about 3 s with its slow motion. A match that runs out of time says TIME! first. */
const END_HOLD = 150, END_HOLD_TIME = 210;

export function createGame(renderer: Renderer, audio: Audio, devices: Devices, settings: Settings): GameHandle {
  let world: World | null = null, config: MatchConfig | null = null, paused = false;
  let cpus: (Cpu | null)[] = [];
  let acc = 0, last = 0, slowTicks = 0, slowBy = 1, ended = false, seed = 1, skip = 0;
  let calm = 0; // training: ticks since the dummy was last in trouble
  let slowFrames = 0, frames = 0, spent = 0, resumeIn = 0;

  const training: GameHandle['training'] = {
    dummy: 'stand', hitboxes: false, infiniteMeter: false, slow: false, resetTo: null,
    resetPositions() { if (config) start(config); },
    stepFrame() { if (world) { tick(); renderer.draw(world, 1, 1); } },
  };

  const human = () => config?.mode !== 'demo';

  const solo = createSolo(devices);
  /** Seat of the only person playing, or -1. */
  function alone(): number {
    const people = human() && config ? config.players.filter((p) => p.device !== 'cpu' && p.device !== 'none') : [];
    return people.length === 1 ? config!.players.indexOf(people[0]) : -1;
  }
  function use(d: DeviceId): void { const i = alone(); if (i >= 0 && config!.players[i].device !== d) { config!.players[i].device = d; syncTouch(); } }

  function start(c: MatchConfig): void {
    config = { ...c, players: c.players.map((p) => ({ ...p })) }; // ours: the device in it can change
    solo.reset(); seed = (seed * 48271) % 2147483647;
    if (seed === 1) seed = (performance.now() * 1000) | 1;
    world = createWorld(c.players.map((p) => ({ char: p.char, palette: p.palette, cpu: p.device === 'none' ? -1 : p.cpu })), { stocks: c.stocks, time: c.time, training: c.mode === 'training', timed: c.timed }, seed, c.stage ?? 'cornice');
    cpus = c.players.map((p, i) => (p.device === 'cpu' ? createCpu(p.cpu || 3, seed + i * 7919, p.char) : null));
    acc = 0; slowTicks = 0; resumeIn = 0; ended = false; calm = 0; skip = 2;
    renderer.reset(world);
    if (human()) audio.intensity(0);
    syncTouch();
  }

  function dummyInput(w: World, id: number): InputFrame {
    const t = w.frame % 70;
    if (training.dummy === 'jump') return { ...NO_INPUT, buttons: t < 12 ? 1 : 0 };
    if (training.dummy === 'shield') return { ...NO_INPUT, buttons: 16 };
    if (training.dummy === 'cpu') return (cpus[id] ??= createCpu(5, seed + id, w.fighters[id].char)).think(w, id);
    // Standing dummy still comes back to the stage.
    const f = w.fighters[id];
    return !f.grounded || Math.abs(f.x) > 560 ? (cpus[id] ??= createCpu(5, seed + id, w.fighters[id].char)).think(w, id) : NO_INPUT;
  }

  function tick(): void {
    const w = world!, c = config!, me = alone();
    const inputs = c.players.map((p, i) => {
      if (p.device === 'cpu') return cpus[i]!.think(w, i);
      if (p.device === 'none') return dummyInput(w, i);
      if (i !== me) return devices.read(p.device);
      const r = solo.read(p.device);
      if (r.device !== p.device) { p.device = r.device; game.onDevice?.(r.device); }
      return r.input;
    });
    step(w, inputs);
    if (c.mode === 'training') trainingRules(w);
    renderer.tick(w);
    if (!human()) return;
    audio.tick(w);
    for (const e of w.events) {
      if (e.t === 'hit' && e.launch > 8) {
        devices.rumble(c.players[e.to].device, Math.min(1, e.launch / 32), 60 + e.launch * 5);
        if (!e.projectile) devices.rumble(c.players[e.by].device, Math.min(0.5, e.launch / 60), 50);
      } else if (e.t === 'ko') {
        devices.rumble(c.players[e.f].device, 1, 420);
        slowTicks = e.last ? 14 : 10; slowBy = e.last ? 0.28 : 0.45;
        const total = w.fighters.reduce((n, f) => n + f.stats.falls, 0), most = Math.max(1, (c.timed ? 3 : c.stocks - 1) * w.fighters.length);
        audio.intensity(Math.min(1, total / most));
      }
    }
  }

  function trainingRules(w: World): void {
    if (training.infiniteMeter) for (const f of w.fighters) f.meter = 100;
    if (training.resetTo === null) return;
    for (const f of w.fighters) {
      if (config!.players[f.id].device !== 'none' && config!.players[f.id].device !== 'cpu') continue;
      calm = ['hitstun', 'tumble', 'held', 'reel', 'knockdown'].includes(f.state) || f.hitstop > 0 ? 0 : calm + 1;
      if (calm === 45) f.damage = training.resetTo;
    }
  }

  function syncTouch(): void {
    const t = devices.touch;
    if (!t) return;
    const i = config && human() && !paused ? config.players.findIndex((p) => p.device === 'touch') : -1;
    t.setVisible(i >= 0 && !ended && world?.phase !== 'end'); // the victory shot belongs to the winner
    if (i >= 0 && world) t.sync(world, i);
  }

  /** Phones that cannot keep up get a lower render scale instead of a slower game. */
  function watchSpeed(ms: number): void {
    if (document.hidden || paused || ms > 200) return;
    frames++; spent += ms;
    if (frames < 90) return;
    slowFrames = spent / frames > 20.5 ? slowFrames + 1 : 0;
    frames = 0; spent = 0;
    if (slowFrames >= 2 && renderer.settings.quality > 0.55) { renderer.settings.quality = Math.max(0.5, renderer.settings.quality - 0.15); renderer.resize(); slowFrames = 0; }
  }

  function frame(now: number): void {
    requestAnimationFrame(frame);
    let ms = Math.min(100, now - last); last = now;
    if (!world || !config) return;
    renderer.settings.hud = human();
    renderer.settings.shake = human() ? settings.shake : 0;
    renderer.settings.flash = settings.flash && human();
    renderer.settings.touch = human() && config.players.some((p) => p.device === 'touch');
    if (outline.mode !== settings.outline) setOutline(settings.outline);
    renderer.settings.hitboxes = config.mode === 'training' && training.hitboxes;
    if (skip > 0) { skip--; ms = STEP; }
    if (game.covered && (!human() || ended)) return;
    watchSpeed(ms);
    if (paused) { syncTouch(); renderer.draw(world, 1, 0); return; }
    if (resumeIn > 0) { resumeIn = Math.max(0, resumeIn - ms); devices.poll(); syncTouch(); renderer.draw(world, 1, 0); acc = 0; return; }

    if (human() && !ended) for (const e of devices.menu()) if (e.action === 'start') { game.onPauseRequest?.(e.device); if (paused) return; }

    let rate = config.mode === 'training' && training.slow ? 0.25 : 1;
    if (slowTicks > 0) { rate *= slowBy; }
    // On a ~60 Hz screen run exactly one tick per frame and draw it at once: no judder, no added latency.
    const locked = rate === 1 && Math.abs(ms - STEP) < 2.2;
    let n = 0;
    if (locked) { devices.poll(); tick(); acc = 0; n = 1; } else {
      acc += ms * rate;
      while (acc >= STEP && n < 6) { devices.poll(); tick(); acc -= STEP; n++; if (slowTicks > 0) slowTicks--; }
      if (n === 6) acc = 0;
    }
    if (locked && slowTicks > 0) slowTicks--;
    syncTouch();
    renderer.draw(world, locked ? 1 : acc / STEP, locked ? 1 : (ms * rate) / STEP);
    if (world.phase === 'end' && !ended && world.phaseFrame >= (world.clock === 0 ? END_HOLD_TIME : END_HOLD)) { ended = true; syncTouch(); game.onEnd?.(world); }
  }

  const game: GameHandle = {
    start,
    quit() { world = null; config = null; paused = false; resumeIn = 0; syncTouch(); },
    setPaused(p, delayMs = 0) { paused = p; resumeIn = p ? 0 : delayMs; if (human()) audio.duck(p); acc = 0; syncTouch(); },
    get paused() { return paused; },
    get resumeIn() { return resumeIn; },
    covered: false,
    get world() { return world; },
    get config() { return config; },
    use, onEnd: null, onDevice: null, onPauseRequest: null, training,
  };
  if (devices.touch) devices.touch.onPause = () => game.onPauseRequest?.('touch' as DeviceId);
  window.addEventListener('resize', () => renderer.resize());
  window.addEventListener('orientationchange', () => setTimeout(() => renderer.resize(), 200));
  requestAnimationFrame((t) => { last = t; frame(t); });
  return game;
}
