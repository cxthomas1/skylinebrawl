/** Shared shell for screens that are just a focus list. */
import type { MenuEvent } from '../../app-types';
import type { Ctx, Screen } from '../ctx';
import { Nav, type NavDir } from '../nav';

export interface SimpleOpts {
  onBack?: () => void;
  onStart?: () => void;
  tick?: (t: number) => void;
  onShow?: () => void;
  onClose?: () => void;
  /** Return true to swallow the event before the focus list sees it. */
  intercept?: (ev: MenuEvent) => boolean;
}

export function simpleScreen(ctx: Ctx, el: HTMLElement, o: SimpleOpts = {}): Screen & { nav: Nav } {
  const nav = new Nav(el, (s) => ctx.sound(s));
  const help = el.querySelector('.help');
  if (help) el.addEventListener('focusin', (e) => { help.textContent = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]')?.dataset.desc ?? ''; });
  // Keys and pads get their sound in onEvent; real clicks and taps get theirs here.
  el.addEventListener('click', (e) => { const t = (e.target as HTMLElement).closest('[data-nav]'); if (e.isTrusted && t && !t.classList.contains('slider') && t.getAttribute('aria-disabled') !== 'true') ctx.sound('confirm'); }, { capture: true });
  el.addEventListener('refuse', () => ctx.sound('error'));
  return {
    el, nav,
    tick: o.tick, onClose: o.onClose,
    onShow() { (nav.current ? nav.focus(nav.current, true) : nav.first()); o.onShow?.(); },
    onEvent(ev) {
      if (o.intercept?.(ev)) return;
      switch (ev.action) {
        case 'confirm': ctx.sound('confirm'); nav.confirm(); break;
        case 'back': if (o.onBack) { ctx.sound('back'); o.onBack(); } break;
        case 'start': (o.onStart ?? (() => {}))(); break;
        case 'alt': break;
        default: nav.move(ev.action as NavDir);
      }
    },
  };
}
