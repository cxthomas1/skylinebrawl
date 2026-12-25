/** Tiny DOM builder. h('button.slab', { onclick }, 'Text') */
export type Child = Node | string | number | false | null | undefined | Child[];
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(spec: K, props?: Props | null, ...kids: Child[]): HTMLElementTagNameMap[K];
export function h(spec: string, props?: Props | null, ...kids: Child[]): HTMLElement;
export function h(spec: string, props?: Props | null, ...kids: Child[]): HTMLElement {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') el.style.cssText = String(v);
    else if (k === 'class') el.className += ' ' + String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids);
  return el;
}

function add(el: HTMLElement, kids: Child[]): void {
  for (const k of kids) {
    if (Array.isArray(k)) add(el, k);
    else if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : String(k));
  }
}

export function svg(markup: string, cls = ''): HTMLElement {
  const s = document.createElement('span');
  s.className = 'svg ' + cls;
  s.innerHTML = markup;
  return s;
}

export const clear = (el: Element) => { while (el.firstChild) el.firstChild.remove(); };
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
