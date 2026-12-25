/**
 * Fighter art gallery. Serve with `npx vite --port 5181 --strictPort`, open /tools/gallery.html?view=...
 *   view=sil                       solid black line-up at 90px
 *   view=lineup&z=3                all four, idle
 *   view=states&char=fresnel       every state at several frames
 *   view=clips&char=fresnel        every move from the data file at key frames, hitboxes drawn
 *   view=palettes                  4 fighters x 4 colourways
 *   view=portraits                 every portrait pose
 *   view=foreign                   Gavel performing everyone else's specials
 *   view=perf                      timing
 *   view=play&char=...&slot=...    animated loop
 */
import '@fontsource/barlow-condensed/600.css';
import { FIGHTERS, STAGES } from '../src/data';
import { setStamps, createFighterView } from '../src/render/fighter-view';
import { setOutline } from '../src/render/cel';
import { K } from '../src/render/rig';
import { Animator } from '../src/render/animator';
import { ART } from '../src/render/fighters';
import { drawPortrait, drawStockIcon } from '../src/render/portrait';
import { createWorld, step } from '../src/sim/world';
import { createCpu } from '../src/ai/cpu';
import { PALETTES } from '../src/render/palette';
import { Btn, FIGHTER_IDS, NO_INPUT, type Fighter, type FighterId, type FighterState, type MoveSlot, type World } from '../src/sim/types';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

export function mockFighter(char: FighterId, id = 0, palette = 0): Fighter {
  const def = FIGHTERS[char];
  return {
    id, char, def, palette, cpu: 0, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, kx: 0, ky: 0, facing: 1, grounded: true, platform: -1,
    state: 'idle', sf: 0, dur: 0, move: null, damage: 0, stocks: 3, meter: 0, shield: 60, hitstop: 0, stopVictim: false, invuln: 0, launched: 0, pending: null,
    jumps: 1, fastfall: false, usedUp: false, usedAirDodge: false, usedWallJump: false, ledgeGrabs: 0, ledgeLock: 0, ledgeSide: 0, coyote: 0, dropThrough: 0, wallTouch: 0,
    grabId: -1, grabTimer: 0, buf: {}, input: { ...NO_INPUT }, prevInput: { ...NO_INPUT }, flickX: 99, flickY: 99, stale: [], lastSpecial: null, sold: {}, owned: null, cooldown: {}, history: [], v: {},
    lastHitBy: -1, combo: 0, comboTimer: 0, comboDamage: 0, stats: { dealt: 0, taken: 0, kos: 0, falls: 0, maxCombo: 0, ults: 0, buys: 0, slips: 0, shields: 0 },
  };
}
export function mockWorld(f: Fighter[]): World {
  return { sudden: false, tied: [], frame: 0, phase: 'fight', phaseFrame: 0, clock: -1, rules: { stocks: 3, time: 0, training: true }, stage: STAGES.cornice, fighters: f, entities: [], events: [], timestop: null, cinematic: null, rng: 1, nextId: 1, winner: -1 };
}

/** Run a script of per-tick changes and return the view at the end, at the origin. */
export function simulate(char: FighterId, ticks: number, step: (f: Fighter, i: number, w: World) => void, palette = 0) {
  const f = mockFighter(char, 0, palette), w = mockWorld([f]), v = createFighterView(char, palette);
  for (let i = 0; i < 30; i++) { f.sf++; v.update(f, w, f.x, f.y, 1); }
  for (let i = 0; i < ticks; i++) { step(f, i, w); f.x += f.vx + f.kx; if (!f.grounded) f.y += f.vy + f.ky; v.update(f, w, f.x, f.y, 1); }
  return { v, f, w };
}
const set = (f: Fighter, s: FighterState, dur = 0) => { if (f.state !== s) { f.state = s; f.sf = 1; f.dur = dur; } else f.sf++; };

const STATES: [string, FighterState, number[], (f: Fighter, i: number, w: World) => void][] = [
  ['idle', 'idle', [10, 60], (f) => set(f, 'idle')],
  ['walk', 'walk', [12, 20, 28, 36], (f) => { f.vx = f.def.stats.walk; set(f, 'walk'); }],
  ['dash', 'dash', [3, 7], (f) => { f.vx = f.def.stats.dash; set(f, 'dash', 12); }],
  ['run', 'run', [20, 24, 28, 32], (f) => { f.vx = f.def.stats.run; set(f, 'run'); }],
  ['brake', 'brake', [8], (f, i) => { f.vx = Math.max(0, 6 - i * 0.6); set(f, 'brake', 14); }],
  ['crouch', 'crouch', [20], (f) => set(f, 'crouch')],
  ['jumpsquat', 'jumpsquat', [4], (f) => set(f, 'jumpsquat', 4)],
  ['rise', 'air', [8], (f, i) => { f.grounded = false; f.vy = -12 + i * 0.4; f.vx = 2; set(f, 'air'); }],
  ['fall', 'air', [34], (f, i) => { f.grounded = false; f.vy = Math.min(10, -8 + i * 0.6); set(f, 'air'); }],
  ['airjump', 'air', [6, 11, 16], (f, i) => { f.grounded = false; f.vy = -12 + i * 0.5; if (i === 1) f.jumps = 0; set(f, 'air'); }],
  ['land', 'land', [2], (f, i) => { f.grounded = i > 0; f.vy = i ? 0 : 10; set(f, i ? 'land' : 'air', 6); }],
  ['helpless', 'helpless', [20], (f) => { f.grounded = false; f.vy = 6; set(f, 'helpless'); }],
  ['shield', 'shield', [10], (f) => set(f, 'shield')],
  ['shieldstun', 'shieldstun', [2], (f) => set(f, 'shieldstun', 10)],
  ['dizzy', 'dizzy', [30], (f) => set(f, 'dizzy')],
  ['spotdodge', 'spotdodge', [10], (f) => { f.invuln = 1; set(f, 'spotdodge', 24); }],
  ['roll', 'roll', [6, 13, 20], (f) => { f.vx = 7; f.invuln = 1; set(f, 'roll', 28); }],
  ['airdodge', 'airdodge', [6, 12], (f) => { f.grounded = false; f.vy = 1; f.invuln = 1; set(f, 'airdodge', 28); }],
  ['hold', 'hold', [10], (f) => set(f, 'hold')],
  ['held', 'held', [10], (f) => set(f, 'held')],
  ['hit back', 'hitstun', [6], (f) => { f.launched = 6; f.kx = -4; set(f, 'hitstun', 20); }],
  ['hit up', 'hitstun', [8], (f) => { f.grounded = false; f.launched = 12; f.ky = -9; f.kx = -2; set(f, 'hitstun', 30); }],
  ['hit fwd', 'hitstun', [6], (f) => { f.launched = 6; f.kx = 4; set(f, 'hitstun', 20); }],
  ['tumble', 'tumble', [10, 18, 26], (f) => { f.grounded = false; f.launched = 14; f.kx = -9; f.ky = -4; set(f, 'tumble', 60); }],
  ['knockdown', 'knockdown', [20], (f) => set(f, 'knockdown', 40)],
  ['getup', 'getup', [9, 16], (f) => set(f, 'getup', 26)],
  ['tech', 'tech', [5], (f) => set(f, 'tech', 20)],
  ['ledge', 'ledge', [20], (f) => { f.grounded = false; f.ledgeSide = -1; set(f, 'ledge'); }],
  ['ledgeclimb', 'ledgeclimb', [8, 17, 22], (f, i) => { f.grounded = false; set(f, 'ledgeclimb', 28); void i; }],
  ['reel', 'reel', [10], (f) => { f.grounded = false; f.vx = 12; f.vy = -4; set(f, 'reel'); }],
  ['respawn', 'respawn', [20], (f) => { f.invuln = 0; set(f, 'respawn'); }],
  ['taunt', 'taunt', [6, 14, 18, 22, 30, 34, 42, 46, 56], (f) => { f.v.taunts = Number(q.get('n') ?? 12); set(f, 'taunt', 60); }],
  ['win', 'win', [30, 60, 90], (f) => set(f, 'win')],
  ['lose', 'lose', [60], (f) => set(f, 'lose')],
];

function floor(x0: number, x1: number, y: number) { ctx.strokeStyle = '#a0687055'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
function label(t: string, x: number, y: number) { ctx.fillStyle = '#17111f'; ctx.font = '600 15px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(t, x, y); }
function place(v: ReturnType<typeof createFighterView>, f: Fighter, x: number, y: number, z: number, opts = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(z, z); ctx.translate(-f.x, f.grounded ? 0 : -f.y); v.draw(ctx, opts); ctx.restore();
}
function size(w: number, h: number) { canvas.width = w; canvas.height = h; ctx.fillStyle = '#e9bd93'; ctx.fillRect(0, 0, w, h); }

const chars: FighterId[] = q.get('char') ? [q.get('char') as FighterId] : FIGHTER_IDS;
const z = Number(q.get('z') ?? 1);

function attackStep(slot: MoveSlot, from: FighterId, last: number, charging = false) {
  const def = FIGHTERS[from].moves[slot];
  return (f: Fighter, i: number) => {
    f.grounded = !/air$/.test(slot);
    if (f.state !== 'attack') { f.state = 'attack'; f.sf = 1; f.move = { slot, def, frame: 1, total: def.total, hits: def.hits, charge: 0, charging: false, connected: false, log: {}, airborne: !f.grounded, from, v: {} }; }
    else if (f.move!.frame < last) { f.sf++; f.move!.frame++; }
    if (charging && f.move!.frame === last) { f.move!.charging = true; f.move!.charge = Math.min(1, f.move!.charge + 0.03); }
    void i;
  };
}

async function main() {
  await document.fonts.load('600 15px "Barlow Condensed"');
  const view = q.get('view') ?? 'lineup';
  if (q.get('stamps') === '1') setStamps(true);
  if (view === 'sil' || view === 'lineup') {
    const sil = view === 'sil', Z = sil ? 90 / 128 : z, W = 230 * Z + (sil ? 40 : 0);
    size(W * chars.length + 40, 210 * Z + 40);
    chars.forEach((c, i) => {
      const { v, f } = simulate(c, 40, (f) => set(f, (q.get('state') as FighterState) ?? 'idle'), Number(q.get('pal') ?? 0));
      if (!sil) floor(i * W, (i + 1) * W, 190 * Z); place(v, f, i * W + W / 2, 190 * Z, Z, sil ? { flat: '#000000' } : {});
      if (!sil) label(FIGHTERS[c].name, i * W + W / 2, 190 * Z + 24);
    });
  } else if (view === 'palettes') {
    size(8 * 190 * z, 2 * 200 * z);
    chars.forEach((c, r) => { for (let p = 0; p < 4; p++) { const { v, f } = simulate(c, 40, (f) => set(f, 'idle'), p); const x = ((r % 2) * 4 + p + 0.5) * 190 * z, y = (Math.floor(r / 2) + 0.86) * 200 * z; place(v, f, x, y, z); label(PALETTES[c][p].name, x, y + 20); } });
  } else if (view === 'states') {
    const cells: [string, number, (typeof STATES)[number]][] = [];
    const only = q.get('only')?.split(',');
    for (const s of STATES) if (!only || only.includes(s[0])) for (const n of s[2]) cells.push([s[0], n, s]);
    const cw = 190 * z, ch = 215 * z, cols = Number(q.get('cols') ?? 10);
    size(cols * cw, Math.ceil(cells.length / cols) * ch * chars.length);
    chars.forEach((c, ci) => cells.forEach(([name, n, s], i) => {
      const r = simulate(c, n, s[3], Number(q.get('pal') ?? 0));
      const x = ((i % cols) + 0.5) * cw, y = (Math.floor(i / cols) + ci * Math.ceil(cells.length / cols)) * ch + ch * 0.86;
      floor(x - cw / 2, x + cw / 2, y); place(r.v, r.f, x, y, z); label(`${name} ${n}`, x, y + 18);
    }));
  } else if (view === 'clips' || view === 'foreign') {
    const c = chars[0], list: [MoveSlot, FighterId][] = [];
    const slots = q.get('slots')?.split(',') as MoveSlot[] | undefined;
    if (view === 'foreign') { for (const o of FIGHTER_IDS) for (const s of ['nspecial', 'sspecial', 'uspecial', 'dspecial'] as MoveSlot[]) if (o !== c) list.push([s, o]); }
    else for (const s of slots ?? (Object.keys(FIGHTERS[c].moves) as MoveSlot[])) list.push([s, c]);
    const cw = 260 * z, ch = 235 * z, per = 5, cols = Number(q.get('cols') ?? 2);
    size(cols * per * cw, Math.ceil(list.length / cols) * ch);
    list.forEach(([s, from], i) => {
      const def = FIGHTERS[from].moves[s]; let fa = 1e9, la = 0;
      for (const h of def.hits) { fa = Math.min(fa, h.from); la = Math.max(la, h.to); }
      if (!la) { fa = Math.round((def.params?.at ?? def.total * 0.3)); la = fa + 6; }
      la = Math.min(la, fa + 24);
      const mid = Math.round((fa + la) / 2), fr = [Math.max(1, fa - 1), fa, Math.min(la, Math.max(mid, fa + 1)), la, Math.min(def.total, la + Math.round((def.total - la) * 0.3))];
      fr.forEach((n, k) => {
        const x = ((i % cols) * per + k + 0.42) * cw, y = Math.floor(i / cols) * ch + ch * 0.86;
        const r = simulate(c, n, attackStep(s, from, n), Number(q.get('pal') ?? 0));
        floor(x - cw * 0.42, x + cw * 0.58, y); place(r.v, r.f, x, y, z);
        if (q.get('hb') !== '0') for (const h of def.hits) if (n >= h.from && n <= h.to) { const u = h.to > h.from ? (n - h.from) / (h.to - h.from) : 0; ctx.strokeStyle = '#ff2040'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x + (h.x + ((h.x2 ?? h.x) - h.x) * u) * z, y + (h.y + ((h.y2 ?? h.y) - h.y) * u) * z, h.r * z, 0, 7); ctx.stroke(); }
        label(`${s} ${def.anim.clip}/${def.anim.limb} f${n}`, x, y + 18);
      });
    });
  } else if (view === 'portraits') {
    size(1960, 340 * chars.length);
    chars.forEach((c, r) => {
      let x = 10;
      for (const [pose, w, h] of [['select', 230, 320], ['select', 330, 82], ['win', 240, 320], ['lose', 200, 260], ['splash', 320, 320], ['icon', 130, 130], ['icon', 40, 40], ['icon', 28, 28]] as const) {
        ctx.save(); ctx.translate(x, r * 340 + 10); ctx.fillStyle = '#f3d7b2'; ctx.fillRect(0, 0, w, h); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
        drawPortrait(ctx, c, w, h, { pose, palette: Number(q.get('pal') ?? 0), time: Number(q.get('t') ?? 60) }); ctx.restore(); x += w + 12;
      }
      for (let i = 0; i < 4; i++) { drawStockIcon(ctx, c, i, 1500 + i * 34, r * 340 + 230, 28, i === 3); drawStockIcon(ctx, c, i, 1500 + i * 56, r * 340 + 280, 48); }
      for (const [px, py, w, h, pal] of [[1740, 10, 200, 50, 1], [1740, 70, 200, 50, 2], [1740, 130, 90, 200, 3], [1840, 130, 100, 130, 1]]) { ctx.save(); ctx.translate(px, r * 340 + py); ctx.fillStyle = PALETTES[c][pal].main; ctx.fillRect(0, 0, w, h); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); drawPortrait(ctx, c, w, h, { palette: pal, facing: pal === 1 ? -1 : 1 }); ctx.restore(); }
    });
  } else if (view === 'perf') {
    // Cost of drawing, raster included (the 1px readback forces it). ops = path fills and strokes per figure.
    size(900, 520);
    const lines: string[] = [], P = CanvasRenderingContext2D.prototype as unknown as Record<string, (...a: unknown[]) => unknown>; let ops = 0, clips = 0, imgs = 0; const od = P.drawImage;
    const of = P.fill, os = P.stroke, oc = P.clip;
    for (const zz of [0.6, 1, 1.6]) {
      const row: string[] = []; let all = 0;
      for (const c of FIGHTER_IDS) {
        const f = mockFighter(c), w = mockWorld([f]), v = createFighterView(c, 0);
        for (let i = 0; i < 20; i++) { f.vx = 6; set(f, 'run'); v.update(f, w, f.x += 6, 0, 1); }
        for (let i = 0; i < 90; i++) { v.update(f, w, f.x += 6, 0, 1); ctx.setTransform(zz, 0, 0, zz, 300 - f.x * zz, 300); v.draw(ctx); }
        P.drawImage = function (...a) { imgs++; return od.apply(this, a); };
        P.fill = function (...a) { ops++; return of.apply(this, a); }; P.stroke = function (...a) { ops++; return os.apply(this, a); }; P.clip = function (...a) { clips++; return oc.apply(this, a); };
        ops = clips = imgs = 0; ctx.setTransform(zz, 0, 0, zz, 300 - f.x * zz, 300); v.draw(ctx); const n = ops, k = clips, im = imgs; P.drawImage = od; P.fill = of; P.stroke = os; P.clip = oc;
        const N = 120, times: number[] = [];
        for (let r = 0; r < 5; r++) { const a = performance.now(); for (let i = 0; i < N; i++) { f.x += 6; v.update(f, w, f.x, 0, 1); ctx.setTransform(zz, 0, 0, zz, 300 - f.x * zz, 300); v.draw(ctx); } ctx.getImageData(0, 0, 1, 1); times.push((performance.now() - a) / N); }
        const t = Math.min(...times); all += t; row.push(`${c.slice(0, 4)} ${t.toFixed(2)}ms ${n} ops ${k} clips ${im} stamps`);
      }
      lines.push(`z=${zz}: ${row.join(' | ')} | all four ${all.toFixed(2)}ms`);
    }
    // What each layer costs, by switching it off.
    const bench = () => { let sum = 0; for (const c of FIGHTER_IDS) { const f = mockFighter(c), w = mockWorld([f]), v = createFighterView(c, 0); for (let i = 0; i < 9; i++) { f.vx = 6; set(f, 'run'); v.update(f, w, f.x += 6, 0, 1); } let best = 1e9; for (let r = 0; r < 5; r++) { const a = performance.now(); for (let i = 0; i < 60; i++) { ctx.setTransform(1, 0, 0, 1, 300 - f.x, 300); v.draw(ctx); } ctx.getImageData(0, 0, 1, 1); best = Math.min(best, (performance.now() - a) / 60); } sum += best; } return sum.toFixed(2); };
    lines.push(`all layers ${bench()}`);
    setOutline('off'); lines.push(`no outline ${bench()}`); setOutline('thick');
    P.clip = () => undefined; lines.push(`no clip ${bench()}`); P.clip = oc;
    P.stroke = () => undefined; lines.push(`no strokes ${bench()}`); P.stroke = os;
    P.fill = () => undefined; lines.push(`no fills ${bench()}`); P.stroke = () => undefined; P.clip = () => undefined; lines.push(`script and stamps ${bench()}`); P.drawImage = () => undefined; lines.push(`script only ${bench()}`); P.drawImage = od; P.fill = of; P.stroke = os; P.clip = oc;
    console.log(lines.join('\n'));
  } else if (view === 'stable') {
    // Every state at whole, long and irregular frame lengths: nothing may leave the neighbourhood of the body.
    size(1000, 60);
    const out: string[] = [], modes: [string, (i: number) => number][] = [['1', () => 1], ['2', () => 2], ['3', () => 3], ['4', () => 4], ['irr', (i) => [1, 4, 0, 2.5, 0.4, 3, 1, 0.1][i % 8]]];
    for (const c of chars) for (const [mn, dtAt] of modes) {
      let worst = 0, where = '', sq = 0, smear = 0, jitter = 0, jw = '';
      const cases: [string, (f: Fighter, i: number, w: World) => void][] = [...STATES.map((s) => [s[0], s[3]] as [string, (typeof STATES)[number][3]]), ...(Object.keys(FIGHTERS[c].moves) as MoveSlot[]).map((s) => [s, attackStep(s, c, 999)] as [string, (f: Fighter, i: number) => void])];
      for (const [name, step] of cases) {
        const f = mockFighter(c), w = mockWorld([f]), an = new Animator(ART[c]); let acc = 0, i = 0, px = 0, py = 0;
        for (let fr = 0; fr < 120; fr++) {
          const dt = dtAt(fr); acc += dt;
          while (acc >= 1) { acc -= 1; f.px = f.x; f.py = f.y; step(f, i++ % 60, w); f.x += f.vx + f.kx; if (!f.grounded) f.y += f.vy + f.ky; if (i % 60 === 0) { f.state = 'idle'; f.move = null; f.grounded = true; f.vx = f.vy = f.kx = f.ky = 0; f.y = 0; } if (f.move && f.move.frame > f.move.total) f.move.frame = 1; }
          an.update(f, w, f.px + (f.x - f.px) * acc, f.py + (f.y - f.py) * acc, dt);
          for (const l of an.local) for (let k = 0; k < l.length; k += 2) { const d = Math.hypot(l[k], l[k + 1] + 70); if (!(d <= worst)) { worst = d; where = name; } }
          for (const t of an.trail) smear = Math.max(smear, Math.hypot(t.x, t.y + 70));
          sq = Math.max(sq, Math.abs(an.scaleX) - 1, Math.abs(an.scaleY - 1)); const l = an.local[0];
          if (l && name === 'idle' && fr > 60) { const e = l.length - 2, d = Math.hypot(l[e] - px, l[e + 1] - py); if (d > jitter) { jitter = d; jw = name; } } if (l) { px = l[l.length - 2]; py = l[l.length - 1]; }
        }
      }
      let pj = 0, pm = 0; for (const [nm, stp] of STATES.filter((q) => ['run', 'fall', 'rise'].includes(q[0])).map((q) => [q[0], q[3]] as const)) { const f = mockFighter(c), w = mockWorld([f]), an = new Animator(ART[c]); let pa = 0; for (let fr = 0; fr < 90; fr++) { const dt = dtAt(fr); stp(f, 40, w); an.update(f, w, f.x += f.vx * dt, 0, dt); const v = an.pose[K.pa]; if (fr > 55) pj = Math.max(pj, Math.abs(v - pa)); pm = Math.max(pm, Math.abs(v)); pa = v; } void nm; }
      out.push(`${c} dt=${mn}: settled weapon swing/step ${pj.toFixed(2)} max angle ${pm.toFixed(0)}, cloth max ${worst.toFixed(0)} (${where}), scale ±${sq.toFixed(2)}, smear max ${smear.toFixed(0)}, idle cloth step ${jitter.toFixed(2)}${jw ? '' : ' -'}`);
    }
    console.log(out.join('\n'));
  } else if (view === 'match') {
    // Real sim, CPU against CPU, sampled into tiles. a, b = fighters; at = first tick; every = ticks between tiles.
    const a = (q.get('a') ?? 'fresnel') as FighterId, b = (q.get('b') ?? 'ballast') as FighterId, at = Number(q.get('at') ?? 260), every = Number(q.get('every') ?? 22), n = Number(q.get('n') ?? 30), cols = Number(q.get('cols') ?? 5), dt = Number(q.get('dt') ?? 1);
    const tw = 460 * z, th = 330 * z, want = q.get('want')?.split(',');
    size(cols * tw, Math.ceil(n / cols) * th);
    const w = createWorld([{ char: a, cpu: 7, palette: 0 }, { char: b, cpu: 7, palette: 1 }], { stocks: 3, time: 0, training: false } as World['rules'], Number(q.get('seed') ?? 3));
    const ai = w.fighters.map((f) => createCpu(4, 11 + f.id)), vs = w.fighters.map((f) => createFighterView(f.char, f.palette));
    let k = 0, next = at, last = '';
    for (let t = 0; t < 14000 && k < n; t++) {
      step(w, w.fighters.map((_, i) => ai[i].think(w, i)));
      if (t % dt === 0) w.fighters.forEach((f, i) => vs[i].update(f, w, f.x, f.y, dt));
      const hit = want ? w.fighters.find((f) => want.includes(f.state) || (f.move && want.includes(f.move.slot))) : null, key = hit ? hit.id + hit.state + (hit.move?.slot ?? '') : '';
      const go = want ? !!hit && t > at && (key !== last ? hit.sf > 6 : t - next >= every) : t >= next;
      if (!go) continue;
      last = key; next = want ? t : t + every;
      const ox = (k % cols) * tw, oy = Math.floor(k / cols) * th, A = w.fighters[0], B = w.fighters[1], C = hit ?? (A.state === 'dead' ? B : A), D = Math.hypot(A.x - B.x, A.y - B.y) < 330 ? { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 } : C;
      ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, tw, th); ctx.clip(); ctx.translate(ox + tw / 2, oy + th * 0.66); ctx.scale(z, z); ctx.translate(-D.x, -D.y);
      ctx.fillStyle = '#c98f74'; ctx.fillRect(w.stage.main.x1, w.stage.main.y, w.stage.main.x2 - w.stage.main.x1, 400); for (const p of w.stage.platforms) ctx.fillRect(p.x1, p.y, p.x2 - p.x1, 12);
      for (const v of vs) v.draw(ctx);
      for (const f of w.fighters) if (f.move) for (const h of f.move.hits) if (f.move.frame >= h.from && f.move.frame <= h.to) { ctx.strokeStyle = '#ff204090'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(f.x + f.facing * h.x, f.y + h.y, h.r, 0, 7); ctx.stroke(); }
      for (const e of w.entities) { ctx.fillStyle = '#6fd0ff80'; ctx.beginPath(); ctx.arc(e.x, e.y, 12, 0, 7); ctx.fill(); }
      ctx.restore(); ctx.strokeStyle = '#00000030'; ctx.strokeRect(ox, oy, tw, th);
      label(w.fighters.map((f) => `${f.char.slice(0, 4)} ${f.move ? f.move.slot + ' ' + f.move.frame : f.state + ' ' + f.sf}`).join('  |  '), ox + tw / 2, oy + th - 6);
      k++;
    }
  } else if (view === 'fight') {
    // Four CPUs, a camera that keeps zooming: how often are stamps painted afresh, and what does a frame cost at worst?
    const W = 1280, H = 720, dpr = Number(q.get('dpr') ?? 1); size(W, H); canvas.width = W * dpr; canvas.height = H * dpr;
    const w = createWorld(FIGHTER_IDS.map((char, i) => ({ char, cpu: 7, palette: i })), { stocks: 9, time: 0, training: false } as World['rules'], 5);
    const ai = w.fighters.map((f) => createCpu(6, 11 + f.id)), vs = w.fighters.map((f) => createFighterView(f.char, f.palette));
    const mk = document.createElement.bind(document); let made = 0, px = 0; const born: HTMLCanvasElement[] = [];
    document.createElement = ((t: string) => { const e = mk(t); if (t === 'canvas') { made++; born.push(e as HTMLCanvasElement); } return e; }) as typeof document.createElement;
    const N = Number(q.get('n') ?? 900), per: number[] = [], ms: number[] = [], js: number[] = [];
    for (let t = 0; t < N + 200; t++) {
      step(w, w.fighters.map((_, i) => ai[i].think(w, i))); w.fighters.forEach((f, i) => vs[i].update(f, w, f.x, f.y, 1));
      if (t < 200) continue;
      const zz = (0.85 + 0.3 * Math.sin(t / 47)) * dpr, m0 = made, a = performance.now();
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#e8bd94'; ctx.fillRect(0, 0, W * dpr, H * dpr); ctx.setTransform(zz, 0, 0, zz, W * dpr / 2, H * dpr * 0.66);
      for (const v of vs) v.draw(ctx);
      const sc = performance.now() - a; js.push(sc); ctx.getImageData(0, 0, 1, 1); ms.push(performance.now() - a); per.push(made - m0);
    }
    document.createElement = mk; for (const c of born) px += c.width * c.height;
    const srt = [...ms].sort((x, y) => x - y), late = per.slice(N / 2);
    console.log(`fight dpr=${dpr}: stamps painted ${made} (${(late.reduce((x, y) => x + y, 0) / late.length).toFixed(2)} per frame in the 2nd half, worst ${Math.max(...late)}), pixels painted ${(px / 1e6).toFixed(1)}M; raster included, per frame: mean ${(ms.reduce((x, y) => x + y, 0) / N).toFixed(2)}ms p99 ${srt[Math.floor(N * 0.99)].toFixed(2)}ms; script mean ${(js.reduce((x, y) => x + y, 0) / N).toFixed(2)}ms`);
  } else if (view === 'strip') {
    // Real sim, one row per fighter: dash, run, jump, air jump, air dodge, land; onion-skinned every few ticks. Prints foot slide.
    const every = Number(q.get('every') ?? 5), W = 2000, H = 430; size(W, H * chars.length);
    chars.forEach((c, r) => {
      const w = createWorld([{ char: c, cpu: 0, palette: 0 }, { char: 'gavel', cpu: 0, palette: 1 }] as Parameters<typeof createWorld>[0], { stocks: 3, time: 0, training: true }, 1), I = () => ({ ...NO_INPUT });
      for (let i = 0; i < 400 && w.phase !== 'fight'; i++) step(w, [I(), I()]);
      const f = w.fighters[0], v = createFighterView(c, 0), an = new Animator(ART[c]); w.fighters[1].x = 4000; f.x = f.px = w.stage.main.x1 + 60; f.y = f.py = w.stage.main.y; f.grounded = true; f.facing = 1;
      const plan = q.get('plan') ?? 'run', slip: Record<string, number[]> = {}; let last: number[] | null = null; const down = [0, 0, 0]; const oy = H * (r + 1) - 40, ox = 60 - f.x * z;
      floor(0, W, oy);
      for (let t = 0; t < 130; t++) {
        const i = I(); if (t > 3) i.x = plan === 'walk' ? 0.55 : 1;
if (plan === 'run' && ((t >= 34 && t < 50) || (t >= 64 && t < 78))) i.buttons |= Btn.JUMP;
        if (plan === 'sprint' && f.x > w.stage.main.x2 - 80) { const k = f.x - (w.stage.main.x1 + 80); f.x -= k; f.px -= k; if (last) { last[0] -= k; last[2] -= k; } last = null; }
        step(w, [i, I()]); w.fighters[1].x = 4000;
        v.update(f, w, f.x, f.y, 1); an.update(f, w, f.x, f.y, 1);
        const J = an.j, now = [f.x + J.anF[0] * f.facing * an.scaleX, J.anF[1], f.x + J.anB[0] * f.facing * an.scaleX, J.anB[1], f.x];
        if (last && f.grounded && (f.state === 'run' || f.state === 'walk') && f.sf > 5) for (const k of [0, 2]) { const on = now[k + 1] > -ART[c].pr.ankle - 1.2; if (on && down[k] >= 2) (slip[f.state] ??= []).push(Math.abs(now[k] - last[k])); down[k] = on ? down[k] + 1 : 0; } else down[0] = down[2] = 0;
        last = now;
        if (q.get('film') && t >= Number(q.get('from') ?? 0) && (t - Number(q.get('from') ?? 0)) % every === 0) { const n = (t - Number(q.get('from') ?? 0)) / every; ctx.save(); ctx.translate((n + 0.5) * 150 * z, oy - (f.grounded ? 0 : 20)); ctx.scale(z, z); ctx.translate(-f.x, -f.y); v.draw(ctx); ctx.restore(); label(`${f.state} ${f.sf}`, (n + 0.5) * 150 * z, oy + 20); }
        else if (!q.get('film') && t % every === 0 && f.x * z + ox < W + 60) { const vy = f.y * z; ctx.save(); ctx.translate(f.x * z + ox, oy + vy); ctx.scale(z, z); ctx.translate(-f.x, -f.y); v.draw(ctx); ctx.restore(); }
      }
      console.log(c, Object.entries(slip).map(([k, a]) => `${k} planted-foot slide mean ${(a.reduce((p, q) => p + q, 0) / a.length).toFixed(2)} max ${Math.max(...a).toFixed(2)} px/tick over ${a.length}`).join('; '), `end x ${f.x.toFixed(0)} vx ${f.vx.toFixed(1)}`);
    });
  } else if (view === 'play') {
    size(700 * z, 330 * z);
    const c = chars[0], slot = q.get('slot') as MoveSlot | null, state = (q.get('state') ?? 'idle') as FighterState;
    const f = mockFighter(c), w = mockWorld([f]), v = createFighterView(c, 0); let i = 0;
    const loop = () => {
      size(700 * z, 330 * z); floor(0, 700 * z, 290 * z);
      if (slot) { const t = FIGHTERS[c].moves[slot].total; if (i % (t + 20) === 0) { f.state = 'idle'; f.move = null; } if (i % (t + 20) < t) attackStep(slot, c, 999)(f, i); else { f.move = null; set(f, 'idle'); f.grounded = true; } }
      else set(f, state, 30);
      v.update(f, w, 0, 0, 1); i++; ctx.save(); ctx.scale(z, z); ctx.translate(300, 290); v.draw(ctx); ctx.restore(); requestAnimationFrame(loop);
    };
    loop();
  }
  (window as unknown as { ready: boolean }).ready = true;
}
main();
