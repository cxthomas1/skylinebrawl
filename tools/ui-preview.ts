/** Menus against a fake game: open /tools/ui-preview.html on the dev server. No sim, no audio. */
import { createApp } from '../src/ui/app';
import { createDevices } from '../src/input/devices';
import type { Audio, GameHandle, MatchConfig, Settings } from '../src/app-types';
import type { World } from '../src/sim/types';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const devices = createDevices();
const log: string[] = [];
const say = (...a: unknown[]) => { log.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };

function fakeWorld(cfg: MatchConfig): World {
  return {
    phase: 'fight', clock: cfg.time * 60, winner: -1, rules: { stocks: cfg.stocks, time: cfg.time, training: false },
    fighters: cfg.players.map((p, i) => ({ id: i, char: p.char, palette: p.palette, meter: 40, stats: { dealt: 312.4 - i * 88, kos: 3 - i, falls: 2 + i, maxCombo: 5 - i, ults: 1, buys: 0 } })),
  } as unknown as World;
}
let world: World | null = null, config: MatchConfig | null = null, paused = false;
const game: GameHandle = {
  start(c) { config = c; world = fakeWorld(c); paused = false; say('start', c); },
  quit() { config = null; world = null; say('quit'); },
  setPaused(p) { paused = p; say('paused', String(p)); },
  get paused() { return paused; }, get world() { return world; }, get config() { return config; },
  resumeIn: 0, covered: false, onEnd: null, use() {}, onDevice: null, onPauseRequest: null,
  training: { dummy: 'stand', hitboxes: false, infiniteMeter: false, slow: false, resetTo: null, resetPositions: () => say('resetPositions'), stepFrame: () => say('stepFrame') },
};
const audio: Audio = { unlock() {}, tick() {}, music: (id) => say('music', String(id)), intensity() {}, ui: (s) => say('ui', s), volume: { master: 0.8, music: 0.7, sfx: 0.9 }, applyVolume() {}, duck() {} };
const settings: Settings = { master: 0.8, music: 0.7, sfx: 0.9, shake: 1, flash: true, stocks: 3, time: 420, cpu: 3, tapJump: true, timed: false, timedLength: 120, stage: 'cornice', outline: 'thick' };

function loop(t: number): void {
  requestAnimationFrame(loop);
  devices.poll();
  if (config && config.mode !== 'demo' && !paused && world?.phase !== 'end') for (const e of devices.menu()) if (e.action === 'start') game.onPauseRequest?.(e.device);
  if (canvas.width !== innerWidth) { canvas.width = innerWidth; canvas.height = innerHeight; }
  const g = canvas.getContext('2d')!, w = canvas.width, h = canvas.height;
  for (const [y, c] of [[0, '#c2416b'], [0.28, '#ff8138'], [0.5, '#ffb347'], [0.68, '#ffd36b']] as const) { g.fillStyle = c; g.fillRect(0, h * y, w, h); }
  g.fillStyle = '#b5486e'; for (let i = 0; i < 14; i++) g.fillRect((i * w) / 13 - 20, h * (0.5 + ((i * 37) % 23) / 100), w / 16, h);
  g.fillStyle = '#3a2450'; g.fillRect(w * 0.2, h * 0.72, w * 0.6, h); g.fillStyle = '#17111f'; g.fillRect(w * 0.2, h * 0.72, w * 0.6, 6);
  g.fillStyle = '#34508f'; g.fillRect(w * (0.45 + 0.08 * Math.sin(t / 700)), h * 0.72 - h * 0.16, h * 0.06, h * 0.16);
  g.fillStyle = '#8d3479'; g.fillRect(w * (0.6 + 0.05 * Math.cos(t / 500)), h * 0.72 - h * 0.15, h * 0.05, h * 0.15);
}
requestAnimationFrame(loop);
const app = createApp(document.getElementById('ui')!, { game, devices, audio, settings, saveSettings: () => say('save', settings) });
Object.assign(window, { sb: { app, game, devices, settings, log, end(winner: number, clock = 100) { if (world) { world.winner = winner; world.clock = clock; world.phase = 'end'; game.onEnd?.(world); } } } });
