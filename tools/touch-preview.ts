/**
 * Touch controls on the real sim with an idle opponent. `npx vite --port 5185 --strictPort`, open /tools/touch-preview.html on a phone.
 * ?char=gavel  ?nolog  ?nodraw  ?hints=0|1  ?notch (fakes a phone cut-out). window.tp is for tools/touch-preview.mjs.
 */
import '../src/ui/fonts';
import { createTouch } from '../src/input/touch';
import { createRenderer } from '../src/render/renderer';
import { createWorld, step } from '../src/sim/world';
import { Btn, NO_INPUT, type FighterId, type InputFrame } from '../src/sim/types';

const q = new URLSearchParams(location.search);
if (q.has('hints')) { if (q.get('hints') === '1') localStorage.removeItem('skyline-brawl.touch.seen'); else localStorage.setItem('skyline-brawl.touch.seen', '1'); }
if (q.has('notch')) for (const [k, v] of [['left', 47], ['right', 47], ['bottom', 21]]) document.documentElement.style.setProperty(`--tc-${k}`, `${v}px`);
const canvas = document.getElementById('c') as HTMLCanvasElement, log = document.getElementById('log')!;
if (q.has('nolog')) log.hidden = true;
const R = createRenderer(canvas), touch = createTouch();
const world = createWorld([{ char: (q.get('char') ?? 'fresnel') as FighterId }, { char: 'tourbillon' }], { stocks: 9, time: 0, training: true });
touch.mount(document.getElementById('touch')!); touch.setVisible(true);
interface Row { frame: number; in: InputFrame; state: string; move: string; charge: number; x: number; y: number; vx: number; vy: number; ff: boolean; platform: number; events: string[] }
const tp = { world, touch, rows: [] as Row[], pauses: 0 };
(window as unknown as { tp: typeof tp }).tp = tp;
touch.onPause = () => { tp.pauses++; };
R.reset(world);
addEventListener('resize', () => R.resize());
const names = (b: number) => Object.entries(Btn).filter(([, v]) => b & v).map(([k]) => k).join('+') || '-';
let last = performance.now(), acc = 0;
function frame(t: number): void {
  acc = Math.min(acc + (t - last), 100); last = t;
  let ticks = 0;
  while (acc >= 1000 / 60) {
    acc -= 1000 / 60; ticks++;
    const inp = touch.read();
    step(world, [inp, NO_INPUT]); R.tick(world);
    const f = world.fighters[0];
    tp.rows.push({ frame: world.frame, in: { ...inp }, state: f.state, move: f.move?.slot ?? '', charge: f.move?.charge ?? 0, x: f.x, y: f.y, vx: f.vx, vy: f.vy, ff: f.fastfall, platform: f.grounded ? f.platform : -9, events: world.events.map((e) => e.t + ('kind' in e ? ':' + e.kind : '')) });
    if (tp.rows.length > 1500) tp.rows.shift();
  }
  touch.sync(world, 0);
  if (!q.has('nodraw')) R.draw(world, acc / (1000 / 60), ticks);
  const r = tp.rows[tp.rows.length - 1];
  if (r && !log.hidden) log.textContent = `x ${r.in.x.toFixed(2)}  y ${r.in.y.toFixed(2)}  cx ${r.in.cx}  cy ${r.in.cy}  ${names(r.in.buttons)}\n${r.state} ${r.move} ${r.charge ? 'charge ' + r.charge.toFixed(2) : ''}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
