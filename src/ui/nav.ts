/**
 * Focus movement shared by every plain menu. Real DOM focus is the single source of truth, so keyboard, pad, mouse
 * and Tab all agree on what is selected. Focusable things carry data-nav. Things with a value listen for 'adjust'.
 */
import type { UiSound } from '../app-types';

export type NavDir = 'up' | 'down' | 'left' | 'right';

export class Nav {
  private last: HTMLElement | null = null;
  constructor(private root: HTMLElement, private sound: (s: UiSound) => void, private scope = '[data-nav]') {
    root.addEventListener('focusin', (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(this.scope); if (t) this.last = t; });
    // Hover selects, but only when the pointer itself moved: scrolling under a still mouse must not steal the cursor.
    root.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return;
      const t = (e.target as HTMLElement).closest<HTMLElement>(this.scope);
      if (t && t !== this.current && this.usable(t)) this.focus(t);
    });
  }

  private usable(el: HTMLElement): boolean { return !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true' && el.offsetParent !== null; }
  items(): HTMLElement[] { return Array.from(this.root.querySelectorAll<HTMLElement>(this.scope)).filter((e) => this.usable(e)); }
  get current(): HTMLElement | null {
    const a = document.activeElement as HTMLElement | null;
    if (a && this.root.contains(a) && a.matches(this.scope)) return a;
    return this.last && this.root.contains(this.last) && this.usable(this.last) ? this.last : null;
  }

  focus(el: HTMLElement | null | undefined, silent = false): void {
    if (!el) return;
    this.last = el;
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
      if (!silent) this.sound('move');
    }
    // Scroll only the nearest scrolling box. scrollIntoView would also move a parent page when the game is in an iframe.
    const box = el.closest<HTMLElement>('.scroll');
    if (box) {
      const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(), m = r.height * 0.6;
      if (r.top < b.top + m) box.scrollTop -= b.top + m - r.top;
      else if (r.bottom > b.bottom - m) box.scrollTop += r.bottom - b.bottom + m;
    }
  }
  first(silent = true): void { this.focus(this.root.querySelector<HTMLElement>(`${this.scope}[data-first]`) ?? this.items()[0], silent); }

  /** Returns false when nothing lies that way. */
  move(dir: NavDir): boolean {
    const cur = this.current;
    if (!cur) { this.first(false); return true; }
    if (dir === 'left' || dir === 'right') {
      const ev = new CustomEvent('adjust', { detail: dir === 'left' ? -1 : 1, cancelable: true });
      cur.dispatchEvent(ev);
      if (ev.defaultPrevented) return true;
    }
    // Interlocking tiles can name their neighbours: data-up/down/left/right = a selector.
    const named = cur.dataset[dir] ? this.root.querySelector<HTMLElement>(cur.dataset[dir]!) : null;
    if (named && this.usable(named)) { this.focus(named); return true; }
    const vertical = dir === 'up' || dir === 'down', sign = dir === 'up' || dir === 'left' ? -1 : 1;
    const a = cur.getBoundingClientRect();
    const mid = (r: DOMRect) => (vertical ? (r.top + r.bottom) / 2 : (r.left + r.right) / 2);
    const gap = (r: DOMRect) => vertical ? Math.max(0, r.left - a.right, a.left - r.right) : Math.max(0, r.top - a.bottom, a.top - r.bottom);
    const skew = (r: DOMRect) => vertical ? Math.abs((r.left + r.right) / 2 - (a.left + a.right) / 2) : Math.abs((r.top + r.bottom) / 2 - (a.top + a.bottom) / 2);
    let best: HTMLElement | null = null, bestScore = Infinity;
    let wrap: HTMLElement | null = null, wrapScore = Infinity;
    for (const el of this.items()) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const d = (mid(r) - mid(a)) * sign;
      // Sideways moves must stay on roughly the same row; vertical moves may drift between columns.
      if (!vertical && gap(r) > 0) continue;
      if (d > 2) {
        const s = d + gap(r) * 3 + skew(r) * 0.15;
        if (s < bestScore) { bestScore = s; best = el; }
      } else if (vertical && d < -2 && gap(r) === 0) {
        const s = d + skew(r) * 0.15;
        if (s < wrapScore) { wrapScore = s; wrap = el; }
      }
    }
    const next = best ?? wrap;
    if (!next) return false;
    this.focus(next);
    return true;
  }

  confirm(): void { this.current?.click(); }
}
