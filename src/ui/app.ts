/** Menus. A stack of DOM screens over the game canvas; empty stack = the match has the floor. */
import './css/index.css';
import './fonts';
import type { AppDeps, DeviceId, MatchConfig, MenuEvent } from '../app-types';
import { FIGHTER_IDS } from '../sim/types';
import type { DevicesPlus } from '../input/devices';
import { loadKeyboardLayout } from '../input/keys';
import type { TouchPlus } from '../input/touch';
import type { Ctx, Prefs, Screen } from './ctx';
import { h, reducedMotion } from './dom';
import { DEFAULT_LINEUP, outbid, readLineup } from './match';
import { refreshGlyphs } from './widgets';
import { mainScreen, titleScreen } from './screens/title';
import { selectScreen } from './screens/select';
import { optionsScreen } from './screens/options';
import { howToScreen } from './screens/howto';
import { movesScreen } from './screens/moves';
import { pauseScreen } from './screens/pause';
import { resultsScreen } from './screens/results';
import { reminder } from './screens/reminder';
import { createCoach } from './coach';

const PREFS = 'skyline-brawl.ui.v1';
/** Length of every screen change. Same as --wipe in tokens.css. */
const WIPE = 150;
/** A thumb needs a moment to get from RESUME back to the stick. Counted down as 3, 2, 1. */
const THUMBS = 900;

function loadPrefs(): Prefs {
  try {
    const s = JSON.parse(localStorage.getItem(PREFS) ?? '{}') ?? {};
    return { padTap: !!s.padTap, lineup: readLineup(s.lineup) };
  } catch { return { padTap: false, lineup: readLineup(DEFAULT_LINEUP) }; }
}

export interface App {
  /** Jump straight to a screen. For screenshots and tests. */
  open(screen: 'title' | 'main' | 'brawl' | 'training' | 'options' | 'howto'): void;
  /** Name of the screen on top, or null during a match. */
  readonly top: string | null;
}

export function createApp(root: HTMLElement, deps: AppDeps): App {
  const { game, audio, settings } = deps;
  const devices = deps.devices as DevicesPlus;
  const stack: Screen[] = [];
  /** Devices whose controls have been shown this session. */
  const reminded = new Set<DeviceId>();
  let hideReminder: (() => void) | null = null;
  const prefs = loadPrefs();
  root.classList.add('sb-ui');
  if (reducedMotion()) root.classList.add('still');
  const toasts = h('div.toasts', { 'aria-live': 'polite' });
  root.append(toasts);

  const applyInput = () => {
    devices.tapJump.kb1 = devices.tapJump.kb2 = settings.tapJump;
    for (const p of ['pad0', 'pad1', 'pad2', 'pad3']) devices.tapJump[p] = prefs.padTap;
  };
  applyInput();

  const ctx: Ctx = {
    deps, devices, prefs, device: 'kb1',
    offered: () => devices.connected().filter((d) => !d.startsWith('kb') || (devices.hasKeyboard?.() ?? true)),
    savePrefs() { applyInput(); try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* storage blocked */ } },
    sound: (s, char) => audio.ui(s, char),
    push(s) {
      const under = stack.at(-1);
      if (under) { wipe(under.el); under.el.classList.add('under'); }
      stack.push(s);
      root.append(s.el);
      root.classList.add('open');
      refreshGlyphs(s.el, ctx);
      if (band) tint(s.el); else s.el.classList.add('enter');
      s.onShow?.();
    },
    pop() {
      const s = stack.pop();
      if (s) remove(s, true);
      const under = stack.at(-1);
      if (under) { under.el.classList.remove('under', 'enter'); tint(under.el); refreshGlyphs(under.el, ctx); under.onShow?.(); }
      else root.classList.remove('open');
    },
    goMain() { ensureDemo(); audio.music('menu'); clearStack(); ctx.push(mainScreen(ctx)); },
    goSelect(mode) { ensureDemo(); audio.music('menu'); clearStack(); ctx.push(selectScreen(ctx, mode)); },
    goOptions(page) { ctx.push(optionsScreen(ctx, page)); },
    goHowTo(page) { ctx.push(howToScreen(ctx, page)); },
    goMoves(chars, device) { ctx.push(movesScreen(ctx, chars, device)); },
    startMatch(cfg) {
      clearStack();
      devices.flush?.();
      audio.duck(false);
      audio.music('battle');
      game.start(cfg);
      if (game.paused) game.setPaused(false);
      remind();
    },
    resume() {
      clearStack(); devices.flush?.();
      // Keys and pads never left the hand. Frame 0 is a training reset: nothing to walk back into.
      const byTouch = ctx.device === 'touch' && game.world!.frame > 0 && game.config!.players.some((p) => p.device === 'touch');
      game.setPaused(false, byTouch ? THUMBS : 0);
      recount(); remind();
      if (game.config) for (const p of game.config.players) if (gone(p.device)) ctx.toast(unplugged(p.device));
    },
    results(world, cfg) { hideReminder?.(); toasts.replaceChildren(); audio.music(outbid(cfg, world.winner) ? 'outbid' : 'results'); clearStack(); ctx.push(resultsScreen(ctx, world, cfg)); },
    toast(text) {
      const t = h('p.toast', null, text);
      toasts.append(t);
      setTimeout(() => t.classList.add('out'), 3200);
      setTimeout(() => t.remove(), 3500);
    },
  };

  /** Which key is what, once per device: at the start of a match, or when somebody picks up another device in the middle of one. */
  function remind(): void {
    hideReminder?.();
    const fresh = game.config!.players.map((p) => p.device).filter((d) => d !== 'cpu' && d !== 'none' && !reminded.has(d));
    fresh.forEach((d) => reminded.add(d));
    if (fresh.some((d) => d !== 'touch')) hideReminder = reminder(ctx, root, game.config!);
  }
  const gone = (d: DeviceId | 'cpu' | 'none') => d.startsWith('pad') && !devices.connected().includes(d as DeviceId);
  const unplugged = (d: DeviceId | 'cpu' | 'none') => `${devices.label(d as DeviceId)} was unplugged. Reconnect it to play on.`;

  // ── the wipe ──
  // The old screen stays on top for a moment and is wiped off. The new one is under it, complete and live, from the first frame.
  let band: HTMLElement | null = null, wiped: HTMLElement | null = null, wipeTimer = 0;
  function endWipe(): void {
    clearTimeout(wipeTimer);
    band?.remove(); band = null;
    wiped?.classList.remove('wiping', 'back');
    if (wiped?.classList.contains('leave')) wiped.remove();
    wiped = null;
  }
  function wipe(old: HTMLElement, back = false): void {
    endWipe();
    if (reducedMotion()) return;
    old.classList.remove('enter');
    old.classList.add('wiping'); old.classList.toggle('back', back);
    band = h('div', { class: 'wipe' + (back ? ' back' : ''), 'aria-hidden': 'true' }, h('i'), h('i'));
    tint(old);
    root.append(band);
    wiped = old;
    wipeTimer = window.setTimeout(endWipe, WIPE + 20);
  }
  /** The wipe carries the colour of the place it leads to. */
  function tint(to: HTMLElement): void { band?.style.setProperty('--sec', getComputedStyle(to).getPropertyValue('--sec')); }
  function remove(s: Screen, back = false): void {
    s.onClose?.();
    s.el.inert = true;
    s.el.classList.add('leave');
    if (!s.el.classList.contains('under')) wipe(s.el, back);
    if (wiped !== s.el) s.el.remove();
  }
  function clearStack(): void { while (stack.length) remove(stack.pop()!); root.classList.remove('open'); }

  // ── play goes on ──
  const count = h('div.recount', { 'aria-hidden': 'true' });
  /** Every frame: the numeral of the moment, and an early end once both thumbs are back. */
  function recount(): void {
    const touch = devices.touch as TouchPlus | null, on = () => game.resumeIn > 0 && !stack.length;
    if (on() && touch?.ready) game.setPaused(false);
    const n = on() ? String(Math.ceil(game.resumeIn / (THUMBS / 3))) : '';
    touch?.hold?.(on());
    if (n === (count.isConnected ? count.textContent : '')) return;
    count.remove();
    // Put back rather than changed, so each numeral lands.
    if (n) { count.textContent = n; root.append(count); }
  }

  // ── the match behind the menus ──
  /** Pages of paper and the versus card hide the canvas completely; the title and the pause menu do not. While a wipe runs both screens are on show. */
  function cover(): void {
    const top = stack.at(-1)?.el;
    game.covered = !!top && !band && (top.classList.contains('versus') || !!top.querySelector(':scope > .paper'));
  }
  const inMatch = () => !!game.config && game.config.mode !== 'demo';
  function demoConfig(): MatchConfig {
    const a = Math.floor(Math.random() * 4), b = (a + 1 + Math.floor(Math.random() * 3)) % 4;
    return { mode: 'demo', stocks: 3, time: 180, players: [a, b].map((i) => ({ char: FIGHTER_IDS[i], palette: 0, device: 'cpu' as const, cpu: 3 })) };
  }
  /** Something always moves behind the title. If the game runs its own demo after quit(), leave it alone. */
  function ensureDemo(): void {
    if (inMatch()) { game.quit(); audio.duck(false); }
    if (!game.world || !game.config || game.config.mode !== 'demo') game.start(demoConfig());
    if (game.paused) game.setPaused(false);
  }

  game.onEnd = (world) => {
    const cfg = game.config;
    if (!cfg || cfg.mode === 'demo') { game.start(demoConfig()); return; }
    if (cfg.mode !== 'training') ctx.results(world, cfg);
  };
  function pause(device: DeviceId, note?: string): void {
    if (!inMatch() || stack.length || game.world?.phase === 'end') return;
    hideReminder?.();
    toasts.replaceChildren();
    useDevice(device);
    devices.flush?.();
    game.setPaused(true);
    ctx.sound('pause');
    ctx.push(pauseScreen(ctx, device, note));
  }
  game.onPauseRequest = (device) => pause(device);
  game.onDevice = (device) => { useDevice(device); remind(); };

  /** Prompts, target sizes and the solo player's controls all follow the last thing touched. */
  function useDevice(d: DeviceId): void {
    game.use(d);
    if (d === ctx.device) return;
    ctx.device = d;
    root.classList.toggle('touch', d === 'touch');
    refreshGlyphs(root, ctx);
    stack.at(-1)?.onDevice?.(d);
  }
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') useDevice('touch');
    else if (ctx.device === 'touch') useDevice('kb1');
  }, { capture: true });

  // ── phone manners ──
  // Safari shows :active only on pages that listen for touches.
  document.addEventListener('touchstart', () => {}, { passive: true });
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  for (const t of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault());
  root.append(h('div.rotate', null, h('div.phone', null, h('i')), h('h2', null, 'Turn your phone sideways'), h('p', null, 'Skyline Brawl is played in landscape.')));
  matchMedia('(orientation: portrait)').addEventListener('change', (e) => { if (e.matches && coarse) pause('touch'); });
  // A back swipe from the screen edge should step back in the menus, or pause, before it can leave the page.
  if (coarse) {
    try {
      const arm = () => history.pushState({ sb: 1 }, '');
      arm();
      window.addEventListener('popstate', () => {
        const top = stack.at(-1), root = top && /\b(title|main)\b/.test(top.el.className);
        if (root) { history.back(); return; }
        arm();
        if (top) top.onEvent({ device: 'touch', action: 'back' }); else pause('touch');
      });
    } catch { /* sandboxed frame */ }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(ctx.device); });
  window.addEventListener('blur', () => pause(ctx.device));
  window.addEventListener('gamepaddisconnected', (e) => {
    const id = `pad${e.gamepad.index}` as DeviceId;
    if (!inMatch() || !game.config!.players.some((p) => p.device === id)) return;
    // Pads fall asleep during a long pause: say so there too.
    if (stack.length) ctx.toast(unplugged(id)); else pause(id, `${devices.label(id)} was unplugged. Reconnect it, then resume.`);
  });

  // ── input and frame loop ──
  const unlock = () => { audio.unlock(); };
  for (const t of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(t, unlock, { capture: true });
  let soundHinted = false;

  function handle(ev: MenuEvent, batch: MenuEvent[]): void {
    // Esc sends back and start together; in menus only the back counts.
    if (ev.action === 'start' && batch.some((b) => b.device === ev.device && b.action === 'back')) return;
    useDevice(ev.device);
    root.classList.remove('mouse');
    // Browsers keep audio locked until a key or click; a gamepad press does not count.
    if (!soundHinted && ev.device.startsWith('pad') && navigator.userActivation && !navigator.userActivation.hasBeenActive) { soundHinted = true; ctx.toast('Click the page once to turn the sound on.'); }
    stack.at(-1)?.onEvent(ev);
  }
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') root.classList.add('mouse'); });

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const w = game.world, cfg = game.config;
    if (w && cfg) cfg.players.forEach((p, i) => { if (devices.ultReady) devices.ultReady[p.device] = (w.fighters[i]?.meter ?? 0) >= 100; });
    recount();
    coach.frame(stack.length || game.resumeIn > 0 ? null : w, cfg);
    cover();
    if (!stack.length) return;
    const batch = devices.menu();
    // A press that changed the screen must not leak into the next one.
    const top = stack.at(-1);
    for (const ev of batch) { handle(ev, batch); if (stack.at(-1) !== top) break; }
    stack.at(-1)?.tick?.(now / 1000);
    cover();
  }

  const coach = createCoach(ctx, root);
  void loadKeyboardLayout().then(() => refreshGlyphs(root, ctx));
  if (coarse) useDevice('touch');
  ensureDemo();
  audio.music('menu');
  ctx.push(titleScreen(ctx));
  requestAnimationFrame(frame);

  return {
    open(s) {
      clearStack();
      if (s === 'title') { ensureDemo(); ctx.push(titleScreen(ctx)); } else if (s === 'main') ctx.goMain();
      else if (s === 'options') { ctx.goMain(); ctx.goOptions(); } else if (s === 'howto') { ctx.goMain(); ctx.goHowTo(); } else ctx.goSelect(s);
    },
    get top() { return stack.at(-1)?.el.className.match(/\b(title|main|select|options|keys|howto|movelist|pause|results|versus)\b/)?.[0] ?? null; },
  };
}
