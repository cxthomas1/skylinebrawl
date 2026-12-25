import type { DeviceId } from '../../app-types';
import type { Ctx, Screen } from '../ctx';
import { h } from '../dom';
import { ICONS, SHAPES, tile, type TileColor, type TileShape } from '../tiles';
import { helper, stepper, toggle } from '../widgets';
import { simpleScreen } from './simple';

const I = '#17111f';
const pic = (body: string) => `<svg viewBox="0 0 100 100"><g stroke="${I}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
/** A thick line with an ink edge. */
const tube = (d: string, c: string) => `<g fill="none"><path d="${d}" stroke-width="27"/><path d="${d}" stroke="${c}" stroke-width="13"/></g>`;
const PICS = {
  play: pic('<path d="M22 10 L90 50 L22 90 Z" fill="#fff"/><path d="M90 50 L22 90 V70 Z" fill="#ffd9a0" stroke="none"/><path d="M22 10 L90 50 L22 90 Z" fill="none"/>'),
  fist: pic('<path d="M50 4 L61 28 L86 14 L78 40 L98 50 L78 61 L88 88 L61 74 L50 97 L39 74 L13 88 L22 61 L2 50 L22 40 L14 14 L39 28 Z" fill="#ffc233"/><path d="M50 30 L56 44 L70 50 L56 57 L50 71 L44 57 L30 50 L44 44 Z" fill="#fff" stroke-width="5"/>'),
  pad: pic('<path d="M26 26 H74 Q92 28 97 66 Q98 84 86 82 Q78 80 70 66 H30 Q22 80 14 82 Q2 84 3 66 Q8 28 26 26 Z" fill="#fff"/><path d="M29 38 V56 M20 47 H38" stroke-width="8"/><circle cx="66" cy="52" r="4" fill="#e8412f"/><circle cx="77" cy="42" r="4" fill="#e8412f"/>'),
  again: pic(`${tube('M78 34 A34 34 0 1 0 84 56', '#fff')}<path d="M92 8 V46 H54 Z" fill="#fff"/>`),
  door: pic('<path d="M10 6 H60 V94 H10 Z" fill="#c98148"/><path d="M10 6 L42 18 V98 L10 94 Z" fill="#e8412f"/><path d="M52 40 H70 V24 L97 50 L70 76 V60 H52 Z" fill="#fff"/>'),
  step: pic('<path d="M8 14 L56 50 L8 86 Z" fill="#fff"/><path d="M66 14 H90 V86 H66 Z" fill="#fff"/>'),
  home: pic('<path d="M50 4 V34 M50 96 V66 M4 50 H34 M96 50 H66" stroke-width="16"/><circle cx="50" cy="50" r="26" fill="#fff"/><circle cx="50" cy="50" r="9" fill="#e8412f"/>'),
};

export function pauseScreen(ctx: Ctx, device: DeviceId, note?: string): Screen {
  const { game } = ctx.deps;
  const cfg = game.config!, tr = game.training, training = cfg.mode === 'training';
  // Whoever pressed pause, or the only person playing when the window lost focus.
  const people = cfg.players.map((p, i) => ({ p, i })).filter((x) => x.p.device !== 'cpu' && x.p.device !== 'none');
  const who = people.find((x) => x.p.device === device) ?? (people.length === 1 ? people[0] : undefined);
  const dev = who?.p.device ?? people[0]?.p.device ?? device;
  // The pauser's own moves open first.
  const chars = [...(who ? [who.p.char] : []), ...cfg.players.map((p) => p.char)];
  const small = (cls: string, label: string, color: TileColor | [string, string], icon: string, desc: string, onclick: () => void, shape: TileShape = SHAPES.slab) =>
    tile({ cls: 'p-sm ' + cls, label, color, icon, desc, onclick, shape });

  const resume = tile({ label: 'RESUME', color: 'quick', icon: PICS.play, shape: SHAPES.swept, cls: 'p-big', first: true, desc: 'Back to the fight.', onclick: () => ctx.resume() });
  const el = h('section', { class: `screen pause ${training ? 'training' : ''} ${who ? `is-p${who.i + 1}` : 'is-cpu'}` }, h('div.shade'),
    h('div.p-menu', null,
      h('h2.p-who', null, who && h('b', null, `P${who.i + 1}`), training ? 'Training' : 'Paused'),
      note && h('p.warn', null, note),
      resume,
      h('div.p-grid', null,
        training && [small('p-step', 'STEP', 'training', PICS.step, 'Move time on by one frame.', () => tr.stepFrame()),
          small('p-reset', 'RESET', ['#ff8138', '#d6532f'], PICS.home, 'Both fighters back to the start.', () => { tr.resetPositions(); ctx.resume(); }, SHAPES.tag)],
        small('p-moves', 'MOVES', ['#9a63d8', '#6a3ba6'], PICS.fist, 'Every move of the fighters in this match.', () => ctx.goMoves(chars, dev)),
        small('p-keys', 'CONTROLS', 'howto', PICS.pad, 'Which button does what.', () => ctx.goOptions('controls'), SHAPES.tag),
        small('p-opt', 'OPTIONS', 'options', ICONS.options, 'Sound, picture and buttons.', () => ctx.goOptions(), SHAPES.tag),
        !training && small('p-again', 'RESTART', ['#ff8138', '#d6532f'], PICS.again, 'Same match from the start.', () => ctx.startMatch(cfg)),
        small('p-pick', 'FIGHTERS', 'brawl', ICONS.paddle, 'Stop here and pick again.', () => ctx.goSelect(training ? 'training' : 'brawl')),
        small('p-quit', 'QUIT', ['#c9b48a', '#a3805f'], PICS.door, 'Stop here and go to the main menu.', () => ctx.goMain(), SHAPES.tag))),
    training && h('div.p-lab', null,
      stepper('Dummy', [{ v: 'stand', t: 'Stands' }, { v: 'jump', t: 'Jumps' }, { v: 'shield', t: 'Shields' }, { v: 'cpu', t: 'Fights' }], () => tr.dummy, (v) => { tr.dummy = v as typeof tr.dummy; }, { desc: 'What the dummy does.' }),
      stepper('Damage', [{ v: null as number | null, t: 'Rises' }, ...[0, 50, 100, 150].map((v) => ({ v: v as number | null, t: `${v}%` }))], () => tr.resetTo, (v) => { tr.resetTo = v; }, { desc: 'After each combo the dummy goes back to this percent.' }),
      toggle('Hitboxes', () => tr.hitboxes, (v) => { tr.hitboxes = v; }, { desc: 'Show what hits and what can be hit.' }),
      toggle('Full meter', () => tr.infiniteMeter, (v) => { tr.infiniteMeter = v; }, { desc: 'Your ultimate is always ready.' }),
      toggle('Slow motion', () => tr.slow, (v) => { tr.slow = v; }, { desc: 'Quarter speed.' })),
    helper(ctx, [{ a: ['confirm'], t: 'Select' }, { a: ['back'], t: 'Resume', onclick: () => ctx.resume() }]));
  // Two columns under one wide tile, spelled out because a selected tile lifts and geometry then sees its neighbour as a row below.
  const cells = [...el.querySelectorAll<HTMLElement>('.p-sm')], sel = (e: HTMLElement | undefined) => (e ? '.' + [...e.classList].find((c) => c.startsWith('p-') && c !== 'p-sm') : '.p-big');
  resume.dataset.down = sel(cells[0]); resume.dataset.up = sel(cells.at(-1));
  cells.forEach((c, i) => {
    c.dataset.up = sel(cells[i - 2]); c.dataset.down = sel(cells[i + 2] ?? (i % 2 && cells.length % 2 && i === cells.length - 2 ? cells.at(-1) : undefined));
    if (i % 2) c.dataset.left = sel(cells[i - 1]); else if (cells[i + 1]) c.dataset.right = sel(cells[i + 1]);
  });
  // The settings keep left and right for themselves, so the way in and out is spelled out.
  const fields = [...el.querySelectorAll<HTMLElement>('.p-lab > .field')];
  if (fields.length) {
    for (const c of ['.p-big', '.p-reset', '.p-keys', '.p-pick', '.p-quit']) el.querySelector<HTMLElement>(c)!.dataset.right = '.p-lab > .field';
    fields[0].dataset.up = '.p-big'; fields.at(-1)!.dataset.down = '.p-big';
  }
  return simpleScreen(ctx, el, { onBack: () => ctx.resume(), onStart: () => ctx.resume() });
}
