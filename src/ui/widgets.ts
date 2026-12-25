/** Menu controls. Each is one focusable element with data-nav; values change on 'adjust' (left/right), click or drag. */
import type { MenuEvent } from '../app-types';
import type { FighterId } from '../sim/types';
import type { PortraitOpts } from '../render/api';
import type { Ctx } from './ctx';
import { drawPortrait } from './data';
import { h, svg, type Child } from './dom';
import { menuGlyph } from './glyphs';

export function button(label: Child, onclick: () => void, o: { cls?: string; first?: boolean; desc?: string } = {}): HTMLButtonElement {
  return h('button', { class: 'slab ' + (o.cls ?? ''), type: 'button', 'data-nav': true, 'data-first': o.first, 'data-desc': o.desc, onclick }, h('span.un', null, label));
}

const tri = (left: boolean) => svg(`<svg viewBox="0 0 12 16"><path d="${left ? 'M11 1 V15 L1 8 Z' : 'M1 1 V15 L11 8 Z'}" fill="currentColor"/></svg>`, 'tri');

export interface Field extends HTMLElement { refresh(): void }

/** ◄ value ► */
export function stepper<T>(label: string, opts: { v: T; t: string }[], get: () => T, set: (v: T) => void, o: { cls?: string; first?: boolean; desc?: string; wrap?: boolean } = {}): Field {
  const val = h('span.val');
  const idx = () => Math.max(0, opts.findIndex((x) => x.v === get()));
  const step = (d: number) => {
    let i = idx() + d;
    if (o.wrap ?? true) i = (i + opts.length) % opts.length; else i = Math.max(0, Math.min(opts.length - 1, i));
    set(opts[i].v); el.refresh();
  };
  const part = (d: number) => h('span.step', null, tri(d < 0));
  // Left of the value steps back, anywhere else steps on. Bigger targets than the arrows alone, and confirm (no position) goes forward.
  const click = (e: MouseEvent) => { const r = val.getBoundingClientRect(); step(e.clientX > 0 && e.clientX < (r.left + r.right) / 2 && e.clientX > r.left - r.height * 3 ? -1 : 1); };
  const el = h('div', { class: 'field ' + (o.cls ?? ''), role: 'spinbutton', tabindex: 0, 'data-nav': true, 'data-first': o.first, 'data-desc': o.desc, 'aria-label': label, onclick: click },
    h('span.lab', null, label), h('span.ctl', null, part(-1), val, part(1))) as unknown as Field;
  el.addEventListener('adjust', (e) => { e.preventDefault(); step((e as CustomEvent).detail); });
  el.refresh = () => { const i = idx(); val.textContent = opts[i].t; el.setAttribute('aria-valuetext', opts[i].t); };
  el.refresh();
  return el;
}

export function toggle(label: string, get: () => boolean, set: (v: boolean) => void, o: { first?: boolean; desc?: string } = {}): Field {
  const knob = h('span.sw', null, h('i'));
  const flip = () => { set(!get()); el.refresh(); };
  const el = h('div.field.toggle', { role: 'switch', tabindex: 0, 'data-nav': true, 'data-first': o.first, 'data-desc': o.desc, 'aria-label': label, onclick: flip }, h('span.lab', null, label), h('span.ctl', null, h('span.val'), knob)) as unknown as Field;
  el.addEventListener('adjust', (e) => { e.preventDefault(); const on = (e as CustomEvent).detail > 0; if (on !== get()) flip(); });
  el.refresh = () => { el.setAttribute('aria-checked', String(get())); el.querySelector('.val')!.textContent = get() ? 'On' : 'Off'; };
  el.refresh();
  return el;
}

/** 0..1 slider in steps of 5%. */
export function slider(label: string, get: () => number, set: (v: number) => void, o: { first?: boolean; desc?: string } = {}): Field {
  const bar = h('i'), val = h('span.val'), track = h('span.track', null, bar);
  const put = (v: number) => { set(Math.max(0, Math.min(1, Math.round(v * 20) / 20))); el.refresh(); };
  const el = h('div.field.slider', { role: 'slider', tabindex: 0, 'data-nav': true, 'data-first': o.first, 'data-desc': o.desc, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span.lab', null, label), h('span.ctl', null, track, val)) as unknown as Field;
  el.addEventListener('adjust', (e) => { e.preventDefault(); put(get() + (e as CustomEvent).detail * 0.05); });
  const drag = (e: PointerEvent) => { const r = track.getBoundingClientRect(); put((e.clientX - r.left) / r.width); };
  // The whole right half is live, not just the thin bar, so a thumb can grab it.
  const ctl = el.querySelector<HTMLElement>('.ctl')!;
  ctl.addEventListener('pointerdown', (e) => { ctl.setPointerCapture(e.pointerId); drag(e); });
  ctl.addEventListener('pointermove', (e) => { if (ctl.hasPointerCapture(e.pointerId)) drag(e); });
  el.refresh = () => { const p = Math.round(get() * 100); bar.style.width = p + '%'; val.textContent = p + '%'; el.setAttribute('aria-valuenow', String(p)); };
  el.refresh();
  return el;
}

/** Title bar with a Back button that a finger or mouse can hit. */
export function header(ctx: Ctx, title: Child, back: () => void, ...more: Child[]): HTMLElement {
  return h('header.bar', null, h('button.backbtn', { type: 'button', tabindex: -1, onclick: () => { ctx.sound('back'); back(); } },
    svg('<svg viewBox="0 0 16 16"><path d="M10 2 L4 8 L10 14" fill="none" stroke="currentColor" stroke-width="3.4"/></svg>', 'arrow'), 'Back'), title instanceof Node ? title : h('h2', null, title), more);
}

/** Bottom prompt bar. Entries with onclick double as mouse and touch buttons. */
export function hints(ctx: Ctx, list: { a: MenuEvent['action'][]; t: string; onclick?: () => void }[]): HTMLElement {
  return h('footer.hints', null, list.map((x) => h(x.onclick ? 'button.hint' : 'span.hint', { onclick: x.onclick, tabindex: x.onclick ? -1 : undefined, type: x.onclick ? 'button' : undefined },
    x.a.map((a) => h('span.g', { 'data-glyph': a }, menuGlyph(ctx.devices, ctx.device, a))), x.t)));
}
/** The bottom bar: one sentence about the selected thing (its data-desc), then the prompts. */
export function helper(ctx: Ctx, list: Parameters<typeof hints>[1] = []): HTMLElement {
  const bar = hints(ctx, list);
  bar.prepend(h('p.help', { 'aria-live': 'polite' }));
  return bar;
}
/** Rewrites every prompt after the player picks up another device. */
export function refreshGlyphs(root: ParentNode, ctx: Ctx): void {
  root.querySelectorAll<HTMLElement>('[data-glyph]').forEach((g) => g.replaceChildren(menuGlyph(ctx.devices, ctx.device, g.dataset.glyph as MenuEvent['action'])));
}

/** A canvas that keeps a portrait sharp at any size and only redraws when asked. */
export class Portrait {
  el = h('canvas.portrait', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
  private key = '';
  constructor(public char: FighterId | null, public opts: PortraitOpts = {}) {}
  /** animate=false redraws only after a change of size, fighter or palette. */
  draw(t: number, animate: boolean): void {
    const c = this.el, w = c.clientWidth, hgt = c.clientHeight;
    if (!w || !hgt) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), pw = Math.round(w * dpr), ph = Math.round(hgt * dpr);
    const key = [this.char, this.opts.palette, this.opts.pose, this.opts.facing, pw, ph].join();
    if (!animate && key === this.key) return;
    this.key = key;
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    if (!this.char) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPortrait(g, this.char, w, hgt, { ...this.opts, time: t });
  }
}
