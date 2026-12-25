import type { DeviceId, KeyAction, Settings } from '../../app-types';
import { ACTION_NAMES, KEY_ACTIONS, keyLabel, reservedKey } from '../../input/keys';
import { setOutline } from '../../render/cel';
import { bookTabs, PICS } from '../booktabs';
import { CLIPS } from '../clips';
import type { Ctx, Screen } from '../ctx';
import { keyboardPic, padPic, touchPic, type DevicePic } from '../devicepics';
import { h, svg } from '../dom';
import { actionGlyphs, keycap } from '../glyphs';
import { Rink } from '../rink';
import { outlined, paper } from '../tiles';
import { button, header, helper, slider, toggle } from '../widgets';
import { canFullscreen, isFullscreen, toggleFullscreen } from '../fullscreen';
import { simpleScreen } from './simple';

const I = '#17111f';
type PageId = 'sound' | 'picture' | 'controls';
type Kind = 'keys' | 'pad' | 'touch';
interface Page { el: HTMLElement; tick?(t: number): void; close?(): void }

/** A ship's horn. The arcs count how loud it is. */
const HORN = `<svg viewBox="0 0 300 260"><g stroke="${I}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
  <path d="M34 238 H128 L118 206 H44 Z" fill="#6b6780"/><path d="M68 206 V150 H94 V206 Z" fill="#ffc233"/>
  <path d="M30 118 Q30 92 58 92 H92 Q130 88 164 34 V214 Q130 160 92 156 H58 Q30 156 30 130 Z" fill="#e8412f"/><path d="M164 214 Q130 160 92 156 H58 Q32 156 30 134 Q100 140 164 120 Z" fill="#b3244a" stroke="none"/><path d="M30 118 Q30 92 58 92 H92 Q130 88 164 34 V214 Q130 160 92 156 H58 Q30 156 30 130 Z" fill="none"/>
  <ellipse cx="166" cy="124" rx="20" ry="92" fill="#ffc233"/><ellipse cx="168" cy="124" rx="10" ry="62" fill="${I}" stroke="none"/></g>
  <g class="arcs" fill="none" stroke-linecap="round">${[[206, 34], [234, 58], [262, 82]].map(([x, r]) => `<g><path d="M${x} ${124 - r} Q${x + r * 0.62} 124 ${x} ${124 + r}" stroke="${I}" stroke-width="24"/><path d="M${x} ${124 - r} Q${x + r * 0.62} 124 ${x} ${124 + r}" stroke="#3ecbd6" stroke-width="10"/></g>`).join('')}</g>
  <g class="mute"><path d="M212 92 L276 156 M276 92 L212 156" stroke="${I}" stroke-width="28" stroke-linecap="round"/><path d="M212 92 L276 156 M276 92 L212 156" stroke="#e8412f" stroke-width="13" stroke-linecap="round"/></g></svg>`;
const inkPic = (w: number) => `<svg viewBox="0 0 80 64"><g stroke-linejoin="round">${w ? `<path d="M40 8 L70 30 V58 H10 V30 Z M52 4 H62 V24 H52 Z" fill="${I}" stroke="${I}" stroke-width="${w * 2}"/>` : ''}<path d="M52 4 H62 V24 H52 Z" fill="#b3244a"/><path d="M40 8 L70 30 V58 H10 V30 Z" fill="#ff8138"/><path d="M40 8 L70 30 V58 H46 Z" fill="#e8412f"/><path d="M22 36 H36 V58 H22 Z" fill="#ffe27a"/></g></svg>`;

let lastPage: PageId = 'sound';

export function optionsScreen(ctx: Ctx, open?: PageId): Screen {
  const { settings: s, audio } = ctx.deps;
  const save = () => ctx.deps.saveSettings();
  const body = h('div.obody');
  let page: Page | null = null, at: PageId | null = null, kind: Kind = ctx.device === 'touch' ? 'touch' : ctx.device.startsWith('pad') ? 'pad' : 'keys';
  /** While true every press goes to the practice fighter and none to the menu. */
  let trying = false, escaped = false;
  const look = { shake: () => s.shake, flash: () => s.flash };

  function sound(): Page {
    const horn = svg(HORN, 'horn');
    const show = (v: number) => { horn.dataset.lv = String(v <= 0 ? 0 : v < 0.34 ? 1 : v < 0.67 ? 2 : 3); };
    const vol = (k: 'master' | 'music' | 'sfx') => (v: number) => {
      if (v === s[k]) return;
      s[k] = v; audio.volume[k] = v; audio.applyVolume(); save(); show(v);
      horn.classList.remove('toot'); void horn.offsetWidth; horn.classList.add('toot');
      if (k !== 'music') ctx.sound('confirm');
    };
    show(s.master);
    const list = [slider('Volume', () => s.master, vol('master'), { first: true, desc: 'Everything at once.' }), slider('Music', () => s.music, vol('music'), { desc: 'The band.' }), slider('Effects', () => s.sfx, vol('sfx'), { desc: 'Hits, voices and menus.' })];
    list.forEach((f, i) => f.addEventListener('focus', () => show([s.master, s.music, s.sfx][i])));
    return { el: h('div.opage.osound', null, h('div.ofields', null, list, button('Reset all options', reset, { cls: 'row', desc: 'Sound, picture, controls and keys, all back to how they started.' })), h('div.obox.hornbox', null, horn)) };
  }

  function picture(): Page {
    setOutline(s.outline);
    const rink = new Rink(CLIPS.spar, look);
    const inks = ([['thick', 'Thick', 7], ['thin', 'Thin', 3], ['off', 'Off', 0]] as [Settings['outline'], string, number][]).map(([v, t, w], i) => h('button.ink', {
      type: 'button', role: 'radio', 'data-nav': true, 'data-first': i === 0, 'data-v': v, 'data-desc': 'The ink line round the fighters.', onclick: () => { s.outline = v; setOutline(v); save(); mark(); },
    }, svg(inkPic(w), 'inkpic'), h('b', null, t)));
    const mark = () => inks.forEach((b) => { const on = b.dataset.v === s.outline; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    mark();
    const full = canFullscreen() && toggle('Full screen', isFullscreen, () => { void toggleFullscreen().then((ok) => { if (!ok) ctx.toast('This page is not allowed to go full screen.'); }); });
    const onFull = () => { if (full) full.refresh(); };
    document.addEventListener('fullscreenchange', onFull);
    return {
      el: h('div.opage.opicture', null, h('div.ofields', null, h('h3', null, 'Fighter outline'), h('div.inks', { role: 'radiogroup', 'aria-label': 'Fighter outline' }, inks),
        slider('Screen shake', () => s.shake, (v) => { s.shake = v; save(); }, { desc: 'How hard the picture jolts on a big hit.' }),
        toggle('Flashes', () => s.flash, (v) => { s.flash = v; save(); }, { desc: 'One bright frame on the biggest hits. Off is easier on the eyes.' }), full),
      h('div.obox.oview', null, rink.el)),
      tick: (t) => rink.tick(t), close: () => document.removeEventListener('fullscreenchange', onFull),
    };
  }

  function controls(): Page {
    const offer = ctx.offered(), kinds: [Kind, string][] = [];
    if (offer.some((d) => d.startsWith('kb'))) kinds.push(['keys', 'Keyboard']);
    kinds.push(['pad', 'Gamepad']);
    if (offer.includes('touch')) kinds.push(['touch', 'Touch']);
    if (!kinds.some((k) => k[0] === kind)) kind = kinds[0][0];
    const pic: DevicePic = kind === 'keys' ? keyboardPic(ctx) : kind === 'pad' ? padPic(ctx) : touchPic();
    const me = ctx.prefs.lineup[0].char, char = me === 'random' ? 'fresnel' : me;
    let frame = pic.read();
    const rink = new Rink({ cast: [{ char, x: -110, palette: ctx.prefs.lineup[0].palette }, { char: char === 'ballast' ? 'gavel' : 'ballast', x: 70 }], tape: [], loop: 1, w: 520, h: 330, floor: 0.82, sky: ['#a9e6c4', '#6cc7b4'] }, look, { char, input: () => (frame = pic.read()) });
    const stop = h('span.stop', null, kind === 'pad' ? 'Start to stop' : 'Esc to stop');
    const plugged = () => kind !== 'pad' || ctx.devices.connected().some((d) => d.startsWith('pad')), here = plugged();
    const go = kind !== 'touch' && here && button('Try it', () => { trying = true; escaped = false; el.classList.add('trying'); ctx.devices.flush?.(); }, { cls: 'try', desc: 'Every button goes to the fighter until you stop.' });
    const note = h('p.onote');
    const say = () => {
      note.replaceChildren(...(kind === 'touch' ? ['Swipe from Attack: ', h('b', null, 'heavy'), '. Swipe from Special: ', h('b', null, 'aim it'), '. Tap your own %: ', h('b', null, 'taunt'), '.']
        : kind === 'pad' ? (here ? ['Flick the stick and press Attack: ', h('b', null, 'heavy'), '. The right stick does it too. ', h('b', null, actionGlyphs(ctx.devices, ctx.devices.connected().find((d) => d.startsWith('pad'))!, 'TAUNT')), ' taunts.'] : ['No gamepad yet. Plug one in and press any button.'])
          : ['Direction + Attack or Special does something different. ', h('b', null, 'Hold Heavy to charge.')]));
    };
    say();
    const jump = kind === 'keys'
      ? toggle('Up also jumps', () => s.tapJump, (v) => { s.tapJump = v; save(); ctx.savePrefs(); }, { desc: 'Press up to jump, as well as the jump key. Both keyboard players.' })
      : kind === 'pad' && here ? toggle('Stick up also jumps', () => ctx.prefs.padTap, (v) => { ctx.prefs.padTap = v; ctx.savePrefs(); }, { desc: 'Flick the stick up to jump, as well as the jump buttons.' }) : null;
    return {
      el: h('div', { class: 'opage ocontrols dev-' + kind }, h('div.odevs', { role: 'radiogroup', 'aria-label': 'Device' }, kinds.map(([k, t]) => h('button', {
        class: 'odev' + (k === kind ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': String(k === kind), 'data-nav': true, 'data-first': k === kind, 'data-desc': 'See its buttons and try them.', onclick: () => { kind = k; show('controls', true); },
      }, t))),
      h('div.obox.opic', null, pic.el), h('div.obox.oview', null, rink.el, stop),
      h('div.orow', null, note, jump, kind === 'keys' && button('Change keys', () => ctx.push(keysScreen(ctx)), { cls: 'row', desc: 'Pick your own keys, for both halves of the keyboard.' }), go)),
      tick(t) {
        rink.tick(t); pic.tick(frame);
        if (plugged() !== here) show('controls', true);
      },
      close: () => { pic.close(); },
    };
  }

  function show(id: PageId, again = false): void {
    if (id === at && !again) return;
    page?.close?.(); endTry();
    at = id;
    if (id !== open) lastPage = id; // a page somebody was sent to is not a page they chose
    page = id === 'sound' ? sound() : id === 'picture' ? picture() : controls();
    body.replaceChildren(page.el);
    tabs.mark(id);
    if (again) screen.nav.first();
  }
  function endTry(): void { if (!trying) return; trying = false; el.classList.remove('trying'); ctx.devices.flush?.(); }
  function reset(): void {
    Object.assign(s, { master: 0.8, music: 0.6, sfx: 0.9, shake: 1, flash: true, tapJump: true, outline: 'thick' } satisfies Partial<Settings>);
    Object.assign(audio.volume, { master: s.master, music: s.music, sfx: s.sfx }); audio.applyVolume(); setOutline(s.outline);
    ctx.prefs.padTap = false; ctx.savePrefs(); ctx.devices.resetKeys(); save();
    show('sound', true);
    ctx.toast('Everything is back to its default, keys included.');
  }

  const tabs = bookTabs([{ id: 'sound', t: 'SOUND', pic: PICS.sound }, { id: 'picture', t: 'PICTURE', pic: PICS.picture }, { id: 'controls', t: 'CONTROLS', pic: PICS.controls }], (id) => show(id as PageId), { wide: true });
  const el = h('section.screen.options', null, paper(), header(ctx, 'Options', () => ctx.pop(), tabs), body,
    helper(ctx, [{ a: ['left', 'right'], t: 'Change' }, { a: ['back'], t: 'Back', onclick: () => { ctx.sound('back'); ctx.pop(); } }]));
  const onEsc = (e: KeyboardEvent) => { if (e.code === 'Escape') escaped = true; };
  window.addEventListener('keydown', onEsc, true);
  el.addEventListener('pointerdown', (e) => { if (trying && !(e.target as HTMLElement).closest('.try')) endTry(); });

  const screen = simpleScreen(ctx, el, {
    onBack: () => ctx.pop(), onStart: () => ctx.pop(),
    onClose: () => { page?.close?.(); window.removeEventListener('keydown', onEsc, true); },
    tick: (t) => page?.tick?.(t),
    // Coming back from Change keys: the picture must show the new ones.
    onShow: () => { if (at === 'controls') show('controls', true); },
    intercept: (ev) => {
      if (trying) {
        if (ev.action === 'start' && ev.device.startsWith('pad')) { ctx.sound('back'); endTry(); }
        else if (escaped && ev.action === 'back') { ctx.sound('back'); endTry(); }
        return true;
      }
      return false;
    },
  });
  show(open ?? lastPage);
  return screen;
}

export function keysScreen(ctx: Ctx): Screen {
  const kbs = ['kb1', 'kb2'] as const;
  const note = h('p.onote');
  let waiting: { id: 'kb1' | 'kb2'; a: KeyAction; el: HTMLElement } | null = null;
  const caps: Record<string, HTMLElement> = {};
  const names = { kb1: 'Left side', kb2: 'Right side' };
  const pic = keyboardPic(ctx);

  const block = (id: 'kb1' | 'kb2') => h('div', { class: 'bside ' + (id === 'kb1' ? 'is-p1' : 'is-p2') }, h('h3', null, outlined(names[id])), h('div.binds', null, KEY_ACTIONS.map((a) => {
    const c = (caps[id + a] = h('span.caps'));
    const b = h('button.bind', { type: 'button', 'data-nav': true, 'data-first': id === 'kb1' && a === 'left', onclick: () => listen(id, a, b) }, h('span', null, ACTION_NAMES[a]), c);
    return b;
  })));
  const draw = () => { for (const id of kbs) for (const a of KEY_ACTIONS) caps[id + a].replaceChildren(...ctx.devices.getKeys(id)[a].map(keycap)); pic.redraw(); };

  function stop(): void { if (!waiting) return; waiting.el.classList.remove('listening'); waiting = null; ctx.devices.capture = null; ctx.devices.flush?.(); draw(); }
  function listen(id: 'kb1' | 'kb2', a: KeyAction, el: HTMLElement): void {
    stop();
    waiting = { id, a, el };
    el.classList.add('listening');
    caps[id + a].replaceChildren(h('em', null, 'Press a key'));
    note.textContent = `Press the new key for ${ACTION_NAMES[a]}. Esc cancels.`;
    ctx.devices.capture = (code) => {
      if (code === 'Escape') { note.textContent = 'Nothing changed.'; stop(); return; }
      const why = reservedKey(code);
      if (why) { ctx.sound('error'); note.textContent = `${why} Press another one.`; return; }
      // Work out who loses the key before it moves, so the player can be told.
      let lost: { id: 'kb1' | 'kb2'; a: KeyAction; spare: boolean } | null = null;
      for (const k of kbs) for (const x of KEY_ACTIONS) if (!(k === id && x === a) && ctx.devices.getKeys(k)[x].includes(code)) lost = { id: k, a: x, spare: ctx.devices.getKeys(k)[x].length > 1 };
      ctx.devices.setKey(id, a, code);
      stop();
      ctx.sound('confirm');
      const key = keyLabel(code);
      if (!lost) { note.textContent = `${ACTION_NAMES[a]} is now ${key}.`; return; }
      const left = ctx.devices.getKeys(lost.id)[lost.a];
      const who = lost.id === id ? '' : `, ${names[lost.id].toLowerCase()},`;
      note.textContent = left.length ? `${ACTION_NAMES[a]} is now ${key}. ${ACTION_NAMES[lost.a]}${who} ${lost.spare ? 'keeps' : 'moved to'} ${left.map(keyLabel).join(' or ')}.` : `${ACTION_NAMES[a]} is now ${key}. ${ACTION_NAMES[lost.a]}${who} has no key now.`;
      const cell = caps[lost.id + lost.a].parentElement!;
      cell.classList.add('changed');
      setTimeout(() => cell.classList.remove('changed'), 900);
    };
  }

  const el = h('section.screen.keys', null, paper(), header(ctx, 'Change keys', () => { stop(); ctx.pop(); }),
    h('div.kbody', null, h('div.obox.opic', null, pic.el), h('div.bsides', null, block('kb1'), block('kb2')),
      h('div.orow', null, note, button('Reset keys', () => { stop(); ctx.devices.resetKeys(); draw(); note.textContent = 'Both sides are back to their default keys.'; }, { cls: 'row' }))),
    helper(ctx, [{ a: ['confirm'], t: 'Change' }, { a: ['back'], t: 'Back', onclick: () => { stop(); ctx.sound('back'); ctx.pop(); } }]));
  draw();
  note.textContent = 'Pick an action, then press its new key. If the key is taken, the two swap.';
  return simpleScreen(ctx, el, {
    onBack: () => ctx.pop(), onClose: () => { stop(); pic.close(); },
    tick: () => pic.tick(pic.read()),
    // While listening, a gamepad can still back out.
    intercept: (ev) => { if (!waiting) return false; if (ev.action === 'back') { note.textContent = 'Nothing changed.'; stop(); } return true; },
  });
}
export type { DeviceId };
