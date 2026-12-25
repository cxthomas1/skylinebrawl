import type { Settings } from './app-types';
import { createAudio } from './audio/audio';
import { createGame } from './game';
import { createDevices } from './input/devices';
import { createTouch } from './input/touch';
import { registerPwa } from './pwa';
import { createRenderer } from './render/renderer';
import { createApp } from './ui/app';

const KEY = 'skyline-brawl-settings';
const DEFAULTS: Settings = { master: 0.8, music: 0.6, sfx: 0.9, shake: 1, flash: true, stocks: 3, time: 420, timed: false, timedLength: 120, stage: 'cornice', cpu: 1, tapJump: true, outline: 'thick' };

function load(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; }
}

const canvas = document.getElementById('game') as HTMLCanvasElement, root = document.getElementById('ui')!;
const settings = load();
if (matchMedia('(prefers-reduced-motion: reduce)').matches && !localStorageHas()) { settings.shake = 0.4; settings.flash = false; }
function localStorageHas(): boolean { try { return localStorage.getItem(KEY) !== null; } catch { return false; } }

const audio = createAudio(), devices = createDevices(), renderer = createRenderer(canvas);
Object.assign(audio.volume, { master: settings.master, music: settings.music, sfx: settings.sfx });
audio.applyVolume();

const pads = document.createElement('div');
pads.id = 'touch';
document.body.insertBefore(pads, root);
const touch = createTouch();
touch.mount(pads);
devices.touch = touch;

const game = createGame(renderer, audio, devices, settings);
const app = createApp(root, {
  game, devices, audio, settings,
  saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: settings last for the session */ } },
});
// An installed app left open picks up a new version by itself, but never in the middle of a match.
registerPwa(() => !game.config || game.config.mode === 'demo');

// Handles for tests and screenshots (tools/shots.mjs). Harmless in production.
Object.assign(window as object, { __skyline: { game, devices, renderer, app, audio } });
