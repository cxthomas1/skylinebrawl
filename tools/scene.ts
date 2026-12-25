/**
 * Scene bench for the environment, effects and HUD. A mock world is posed into named situations and stepped by hand, so a
 * screenshot is repeatable: `scene.run('ko', 12)` from the console or tools/scene.shoot.mjs. `?live=name` plays it.
 */
import '@fontsource/bungee';
import '@fontsource/barlow-condensed/600.css';
import { FIGHTERS, STAGES } from '../src/data';
import type { Entity, EntityKind, Fighter, FighterId, FighterState, MoveSlot, SimEvent, World } from '../src/sim/types';
import { goodbye } from '../src/render/fx';
import { createRenderer } from '../src/render/renderer';
import { createCpu } from '../src/ai/cpu';
import { createWorld, step as simStep } from '../src/sim/world';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const R = createRenderer(canvas);

function fighter(id: number, char: FighterId, x: number, facing: 1 | -1, over: Partial<Fighter> = {}): Fighter {
  return {
    id, char, def: FIGHTERS[char], palette: 0, cpu: id === 1 ? 2 : 0, x, y: 0, px: x, py: 0, vx: 0, vy: 0, kx: 0, ky: 0, facing, grounded: true, platform: -1,
    state: 'idle', sf: 20, dur: 0, move: null, damage: 0, stocks: 3, meter: 20, shield: 100, hitstop: 0, stopVictim: false, invuln: 0, launched: 0, pending: null, jumps: 1,
    fastfall: false, usedUp: false, usedAirDodge: false, usedWallJump: false, ledgeGrabs: 0, ledgeLock: 0, ledgeSide: 0, coyote: 0, dropThrough: 0, wallTouch: 0, grabId: -1, grabTimer: 0,
    buf: {}, input: { x: 0, y: 0, cx: 0, cy: 0, buttons: 0 }, prevInput: { x: 0, y: 0, cx: 0, cy: 0, buttons: 0 }, flickX: 0, flickY: 0, stale: [], lastSpecial: null, sold: {}, owned: null,
    cooldown: {}, history: [], v: {}, lastHitBy: -1, combo: 0, comboTimer: 0, comboDamage: 0, stats: { dealt: 0, taken: 0, kos: 0, falls: 0, maxCombo: 0, ults: 0, buys: 0, slips: 0, shields: 0 }, ...over,
  };
}
function world(a: FighterId = 'fresnel', b: FighterId = 'tourbillon', ax = -210, bx = 230): World {
  return { sudden: false, tied: [],
    frame: 1000, phase: 'fight', phaseFrame: 600, clock: 60 * 254, rules: { stocks: 3, time: 420, training: false }, stage: STAGES.cornice, fighters: [fighter(0, a, ax, 1), fighter(1, b, bx, -1)],
    entities: [], events: [], timestop: null, cinematic: null, rng: 1, nextId: 100, winner: -1,
  };
}
let nid = 1;
function ent(w: World, kind: EntityKind, owner: number, x: number, y: number, over: Partial<Entity> = {}): Entity {
  const e: Entity = { id: nid++, kind, owner, x, y, px: x, py: y, vx: 0, vy: 0, facing: 1, age: 30, life: 200, hp: 20, w: 0, h: 0, solid: false, hits: [], log: {}, hitstop: 0, slot: 'nspecial', from: w.fighters[owner].char, data: {}, dead: false, ...over };
  w.entities.push(e); return e;
}
const hitbox = (r: number) => [{ from: 1, to: 999, x: 0, y: 0, r, dmg: 5, angle: 45, kb: 8, kbg: 8 }];
function attack(f: Fighter, slot: MoveSlot, frame: number) { const def = f.def.moves[slot]; f.state = 'attack'; f.sf = frame; f.move = { slot, def, frame, total: def.total, hits: def.hits, charge: 0, charging: false, connected: false, log: {}, airborne: false, from: f.char, v: {} }; }
function state(f: Fighter, s: FighterState, sf = 10, dur = 40) { f.state = s; f.sf = sf; f.dur = dur; }
function air(f: Fighter, x: number, y: number) { f.x = f.px = x; f.y = f.py = y; f.grounded = y >= 0 || y === -205 || y === -405; }

interface Situation { w: World; tick?(w: World, i: number): SimEvent[] | void }
const S: Record<string, () => Situation> = {
  idle: () => ({ w: world() }),
  dusk: () => { const w = world('ballast', 'gavel'); w.fighters[0].stocks = 2; w.fighters[1].stocks = 2; w.fighters[0].damage = 64; w.fighters[1].damage = 101; w.fighters[0].meter = 70; air(w.fighters[1], 350, -205); return { w }; },
  night: () => { const w = world('tourbillon', 'fresnel', -350, 90); w.fighters[0].stocks = 1; w.fighters[1].stocks = 1; w.fighters[0].damage = 143; w.fighters[1].damage = 188; w.fighters[0].meter = 100; w.clock = 60 * 24; air(w.fighters[1], 60, -405); return { w }; },
  wide: () => { const w = world('gavel', 'ballast'); air(w.fighters[0], -980, 120); state(w.fighters[0], 'air'); air(w.fighters[1], 860, -420); state(w.fighters[1], 'air'); return { w }; },
  hit: () => { const w = world('ballast', 'tourbillon', -40, 70); attack(w.fighters[0], 'ftilt', 12); w.fighters[0].hitstop = 9; state(w.fighters[1], 'hitstun', 1); Object.assign(w.fighters[1], { hitstop: 9, stopVictim: true, damage: 47 });
    return { w, tick: (_w, i) => (i === 40 ? [{ t: 'hit', x: 52, y: -78, by: 0, to: 1, dmg: 11, launch: 19, angle: 40, fx: 'metal', stop: 9, big: false, slot: 'ftilt', projectile: false }] : []) }; },
  bighit: () => { const w = world('gavel', 'fresnel', -60, 60); attack(w.fighters[0], 'fheavy', 20); w.fighters[0].hitstop = 14; state(w.fighters[1], 'hitstun', 1); Object.assign(w.fighters[1], { hitstop: 14, stopVictim: true, damage: 121 });
    return { w, tick: (_w, i) => (i === 40 ? [{ t: 'hit', x: 40, y: -66, by: 0, to: 1, dmg: 19, launch: 40, angle: 38, fx: 'gavel', stop: 15, big: true, slot: 'fheavy', projectile: false }] : []) }; },
  launch: () => { const w = world('fresnel', 'gavel', -330, -200); const f = w.fighters[1]; f.damage = 96; f.lastHitBy = 0; f.launched = 34; let k = 34;
    return { w, tick: (_w, i) => { if (i < 40) return []; if (i === 40) { state(f, 'tumble', 1, 60); f.grounded = false; } f.px = f.x; f.py = f.y; k = Math.max(0, k - 0.42); f.kx = k * 0.8; f.ky = -k * 0.6; f.x += f.kx; f.y += f.ky; return i === 40 ? [{ t: 'hit', x: -215, y: -70, by: 0, to: 1, dmg: 14, launch: 34, angle: 37, fx: 'light', stop: 0, big: true, slot: 'fheavy', projectile: false }, { t: 'launch', f: 1, launch: 34, angle: 37 }] : []; } }; },
  ko: () => { const w = world('ballast', 'tourbillon', 120, 1400); const f = w.fighters[1]; f.y = f.py = -260; state(f, 'tumble'); f.grounded = false; f.damage = 137; return { w, tick: (_w, i) => { if (i !== 40) return []; f.stocks--; f.state = 'dead'; f.damage = 0; return [{ t: 'ko', f: 1, by: 0, x: 1350, y: -260, side: 'right', last: false }]; } }; },
  kotop: () => { const w = world('fresnel', 'gavel', -300, 160); const f = w.fighters[1]; w.fighters[0].stocks = 2; f.stocks = 1; f.y = f.py = -960; state(f, 'tumble'); f.grounded = false; return { w, tick: (_w, i) => { if (w.phase === 'end') w.phaseFrame++; if (i !== 40) return []; f.stocks--; f.state = 'dead'; w.phase = 'end'; w.phaseFrame = 0; w.winner = 0; w.fighters[0].state = 'win'; return [{ t: 'ko', f: 1, by: 0, x: 160, y: -980, side: 'top', last: true }, { t: 'end', winner: 0, reason: 'stocks' }]; } }; },
  fresnel: () => { const w = world('fresnel', 'ballast', -260, 330); attack(w.fighters[0], 'sspecial', 18); ent(w, 'pane', 0, -40, 0, { w: 24, h: 172, hp: 24, data: { maxHp: 24 }, solid: true }); ent(w, 'beam', 0, -186, -80, { life: 8, age: 4, data: { len: 860, focus: 1, focusAt: 146, thick: 15, focusThick: 24 } }); ent(w, 'step', 0, -420, -110, { w: 116, h: 10 });
    for (let i = 0; i < 3; i++) ent(w, 'shard', 0, 60 + i * 46, -230 - i * 24, { vx: 14, vy: -3 + i * 2, hits: hitbox(14) }); return { w }; },
  panes: () => { const w = world('fresnel', 'fresnel', -300, 300); w.fighters[1].palette = 1; [24, 17, 10, 4].forEach((hp, i) => ent(w, 'pane', i % 2, -160 + i * 110, 0, { w: 24, h: 172, hp, data: { maxHp: 24 }, facing: i % 2 ? -1 : 1 })); ent(w, 'beam', 1, 226, -80, { life: 8, age: 4, facing: -1, data: { len: 120, focus: 0, focusAt: 0, thick: 15 } }); return { w }; },
  landfall: () => { const w = world('fresnel', 'gavel', -330, 180); w.fighters[1].stocks = 2; state(w.fighters[1], 'hitstun'); air(w.fighters[1], 200, -70); ent(w, 'landfall', 0, 0, -560, { age: 60, life: 194, data: { angle: 68, on: 1, len: 2200, thick: 62 }, hits: hitbox(37) }); return { w }; },
  ballast: () => { const w = world('ballast', 'fresnel', -300, 330); attack(w.fighters[0], 'sspecial', 18); ent(w, 'anchor', 0, 60, -96, { vx: 26, data: { mode: 1 }, hits: hitbox(26) }); ent(w, 'shock', 0, 440, 0, { vx: 11, hits: hitbox(26), life: 12, from: 'ballast' }); return { w }; },
  whirl: () => { const w = world('ballast', 'gavel', -120, 330); ent(w, 'anchor', 0, 130, -240, { vx: 20, vy: -12, data: { mode: 0 }, hits: hitbox(32) }); w.fighters[0].facing = 1; return { w }; },
  crush: () => { const w = world('ballast', 'tourbillon', -330, 160); w.fighters[0].stocks = 2; state(w.fighters[1], 'air'); air(w.fighters[1], 210, -90); ent(w, 'flood', 0, 0, -250, { age: 90, data: { level: -250 } }); const g = ent(w, 'greatanchor', 0, 160, -900, { age: 0, life: 73, data: { warn: 34, fall: 9, ty: 0, big: 1, r: 120 } }); return { w, tick: (w, i) => { g.age = i - 20; const k = Math.max(0, Math.min(1, (g.age - 34) / 9)); g.py = g.y; g.y = -900 + 900 * k * k; if (k >= 1 && !g.data.landed) { g.data.landed = w.frame; return [{ t: 'cue', name: 'splash', f: 0, x: g.x, y: 0 }]; } return []; } }; },
  tourbillon: () => { const w = world('tourbillon', 'gavel', 40, 420); const f = w.fighters[0]; air(f, 90, -230); state(f, 'air'); for (let i = 0; i < 90; i++) { const q = i / 89; f.history.push({ x: -330 + q * 420, y: -Math.sin(q * 2.2) * 285, facing: 1, jumps: 1, usedUp: 0 }); }
    ent(w, 'ghost', 0, -330, 0, { data: { facing: 1 }, life: -1 }); const g = ent(w, 'gear', 0, 240, -62, { data: { tick: 1, r: 24, move: 7, rest: 12, t: 9, back: 0 }, hits: hitbox(24) }); return { w, tick: (_w, i) => { g.data.t++; if (i % 19 === 0) { g.data.t = 1; g.data.tick++; return [{ t: 'cue', name: 'tick', f: 0, x: g.x, y: g.y }]; } return []; } }; },
  echo: () => { const w = world('tourbillon', 'ballast', 140, 330); attack(w.fighters[0], 'sspecial', 12); ent(w, 'echo', 0, -170, 0, { data: { fuse: 18 } }); ent(w, 'echo', 0, -430, 0, { data: { fuse: 0, strike: 1 } }); return { w }; },
  thirteenth: () => { const w = world('tourbillon', 'fresnel', -40, 120); w.timestop = { owner: 0, ticks: 80, total: 190 }; state(w.fighters[1], 'hitstun'); return { w }; },
  gavel: () => { const w = world('gavel', 'ballast', -260, 260); const f = w.fighters[0]; attack(f, 'sspecial', 18); f.owned = { from: 'ballast', slot: 'sspecial', uses: 2, until: 1600 }; f.v.lotNext = 1; w.fighters[1].sold = { sspecial: 1300 }; ent(w, 'lot', 0, -90, -170, { data: { type: 0 }, hits: hitbox(24) }); ent(w, 'lot', 0, 20, -120, { data: { type: 1 }, hits: hitbox(24) }); ent(w, 'lot', 0, 120, -60, { data: { type: 2, spin: 0.3 }, hits: hitbox(34) }); ent(w, 'podium', 0, -430, 0, { life: 40 }); return { w }; },
  buy: () => { const w = world('gavel', 'ballast', -90, 40); attack(w.fighters[0], 'nspecial', 12); return { w, tick: (_w, i) => (i === 40 ? [{ t: 'buy', by: 0, from: 1, slot: 'sspecial', price: 24, x: 0, y: -80 }] : []) }; },
  going: () => { const w = world('gavel', 'tourbillon', -400, 140); w.fighters[0].stocks = 2; const g = ent(w, 'greatgavel', 0, 140, 0, { age: 0, life: 75, data: { n: 3, show: 1, wait: 0, warn: 26, drop: 7, fall: 0, ty: 0, r: 108 } }); return { w, tick: (_w, i) => { g.age = i - 20; g.data.fall = Math.max(0, Math.min(1, (g.age - 26) / 7)); if (g.data.fall >= 1 && !g.data.landed) { g.data.landed = 1; return [{ t: 'cue', name: 'gavel', f: 0, x: 140, y: 0, n: 4 }]; } return []; } }; },
  shield: () => { const w = world('gavel', 'ballast', -120, 110); state(w.fighters[0], 'shield', 12); w.fighters[0].shield = 92; state(w.fighters[1], 'shieldstun', 3); w.fighters[1].shield = 38; return { w, tick: (_w, i) => (i === 40 ? [{ t: 'shieldhit', x: 60, y: -70, by: 0, to: 1, dmg: 9 }] : []) }; },
  parry: () => { const w = world('fresnel', 'gavel', -80, 90); state(w.fighters[0], 'shield', 2); return { w, tick: (_w, i) => (i === 40 ? [{ t: 'parry', x: -30, y: -70, by: 1, to: 0 }] : []) }; },
  dizzy: () => { const w = world('fresnel', 'gavel', -80, 160); state(w.fighters[0], 'dizzy', 30, 250); return { w, tick: (_w, i) => (i === 40 ? [{ t: 'shieldbreak', f: 0, x: -80, y: -60 }] : []) }; },
  ledge: () => { const w = world('fresnel', 'ballast', -627, -480); const f = w.fighters[0]; f.y = f.py = 100; f.grounded = false; state(f, 'ledge'); f.ledgeSide = -1; return { w, tick: (_w, i) => (i === 40 ? [{ t: 'ledge', f: 0, x: -600, y: 0 }] : []) }; },
  offscreen: () => { const w = world('tourbillon', 'ballast', -1500, 760); air(w.fighters[0], -1320, -160); state(w.fighters[0], 'tumble'); air(w.fighters[1], 1030, 180); state(w.fighters[1], 'air'); return { w }; },
  combo: () => { const w = world('tourbillon', 'gavel', -60, 60); Object.assign(w.fighters[0], { combo: 7, comboDamage: 38.4 }); w.fighters[1].damage = 62; attack(w.fighters[0], 'jab', 5); return { w }; },
  behind: () => { const w = world('ballast', 'gavel', -760, 200); air(w.fighters[0], -700, 330); state(w.fighters[0], 'air'); return { w }; },
  respawn: () => { const w = world('ballast', 'gavel', 0, 300); air(w.fighters[0], 0, -430); state(w.fighters[0], 'respawn'); w.fighters[0].invuln = 60; w.fighters[0].stocks = 2; return { w }; },
  debug: () => { const w = world('gavel', 'fresnel', -90, 60); attack(w.fighters[0], 'fheavy', 20); state(w.fighters[1], 'hitstun', 5, 30); ent(w, 'pane', 1, 260, 0, { w: 24, h: 172, hp: 24, data: { maxHp: 24 } }); ent(w, 'lot', 0, 170, -200, { data: { type: 0 }, hits: hitbox(24) }); return { w }; },
  dust: () => { const w = world('ballast', 'tourbillon', -200, 200); return { w, tick: (_w, i) => (i === 40 ? [{ t: 'land', f: 0, hard: true, x: -200, y: 0 }, { t: 'jump', f: 1, kind: 'ground', x: 200, y: 0 }, { t: 'jump', f: 1, kind: 'air', x: 330, y: -120 }] : []) }; },
};
for (const n of [1, 2, 3] as const) S['count' + n] = () => { const w = world(); w.phase = 'intro'; w.phaseFrame = 60; return { w, tick: (_w, i) => (i === 40 ? [{ t: 'count', n }] : []) }; };
S.draw = () => ({ w: world(), tick: (w, i) => (i === 40 ? (w.phase = 'end', w.winner = -2, [{ t: 'end', winner: -2, reason: 'time' }]) : []) });
for (const c of ['fresnel', 'ballast', 'tourbillon', 'gavel'] as FighterId[]) S['ult-' + c] = () => { const w = world(c, c === 'gavel' ? 'fresnel' : 'gavel'); return { w, tick: (_w, i) => { if (i >= 40) w.cinematic = { owner: 0, ticks: 54 - (i - 40), total: 54 }; return []; } }; };
for (const c of ['fresnel', 'gavel'] as FighterId[]) S['ult2-' + c] = () => { const w = world('ballast', c); return { w, tick: (_w, i) => { if (i >= 40) w.cinematic = { owner: 1, ticks: 54 - (i - 40), total: 54 }; return []; } }; };

let cur: Situation = S.idle(), i = 0;
function load(name: string) { cur = (S[name] ?? S.idle)(); i = 0; nid = 1; R.settings.hitboxes = name === 'debug'; R.reset(cur.w); }
function step(n = 1, dt = 1) {
  for (let k = 0; k < n; k++) {
    i++; const w = cur.w; w.frame++; if (w.clock > 0) w.clock--;
    for (const e of w.entities) e.px = e.x, e.py = e.y;
    w.events = (cur.tick?.(w, i) as SimEvent[]) ?? [];
    R.tick(w); R.draw(w, 1, dt);
  }
}
// ── three and four fighters, at every damage colour ──
const timed = (clock: number, ev: SimEvent[]) => () => { const w = world('gavel', 'fresnel'); w.rules = { stocks: 3, time: 120, training: false, timed: true }; w.clock = clock + 40; w.fighters[0].stats.kos = 2; w.fighters[1].stats.falls = 1; w.fighters[0].damage = 88; w.fighters[1].damage = 200; return { w, tick: (_w: World, k: number) => (k === 40 ? ev : []) }; };
/** A fall off the top at a frame that gets the goodbye asked for. */
const leave = (kind: 'far' | 'lens') => () => {
  const w = world('ballast', 'tourbillon', -120, 240), e: SimEvent = { t: 'ko', f: 1, by: 0, x: 200, y: -1130, side: 'top', last: false };
  while (goodbye({ ...w, frame: w.frame + 40 } as World, e) !== kind) w.frame++;
  return { w, tick: (q: World, k: number) => { if (k !== 40) return []; const v = q.fighters[1]; v.state = 'dead'; v.stocks = 2; v.y = v.py = -1130; return [e]; } };
};
Object.assign(S, {
  far: leave('far'), lens: leave('lens'),
  last5: timed(300, [{ t: 'last', n: 5 }]), last1: timed(60, [{ t: 'last', n: 1 }]), final: () => { const w = world('gavel', 'fresnel'); w.sudden = true; w.clock = 1500; for (const f of w.fighters) { f.damage = 300; f.stocks = 1; } return { w, tick: (_w: World, k: number) => (k === 40 ? [{ t: 'sudden', ids: [0, 1] }] : []) }; },
  bare: () => { const w = world('fresnel', 'ballast'); w.stage = STAGES.bareroof; return { w }; },
  corner: () => { const w = world('fresnel', 'ballast', 120, 520); return { w }; },
  corners: () => { const w = world('fresnel', 'ballast', -560, 560); return { w }; },
  spread: () => { const w = world('ballast', 'tourbillon', -1150, -200); w.fighters.push(fighter(2, 'gavel', 300, -1), fighter(3, 'fresnel', 1180, -1)); air(w.fighters[0], -1150, -300); air(w.fighters[3], 1180, 260); air(w.fighters[2], 300, -900); w.fighters[0].state = w.fighters[3].state = w.fighters[2].state = 'tumble'; return { w }; },
});
const crowd = (n: number, dmg: number[]) => () => {
  const w = world('ballast', 'tourbillon', -330, -90); w.fighters.push(fighter(2, 'gavel', 130, -1), fighter(3, 'fresnel', 340, -1)); w.fighters.length = n;
  w.fighters.forEach((f, k) => { f.damage = dmg[k]; f.stocks = 3 - (k % 3); f.meter = k === 1 ? 100 : 20 + k * 20; }); return { w };
};
/** Every status chip at once: buyer with a lot in hand, sellers locked out. n = fighters, st = stocks. */
const auction = (n: number, st = 3) => () => {
  const w = world('gavel', 'fresnel', -330, -90), F = w.fighters; F.push(fighter(2, 'tourbillon', 130, -1), fighter(3, 'ballast', 340, -1)); F.length = n; w.rules.stocks = st;
  F.forEach((f, k) => { f.damage = [139, 48, 104, 21][k]; f.stocks = Math.max(1, st - k); f.meter = [100, 55, 30, 80][k]; });
  F[0].owned = { from: 'fresnel', slot: 'sspecial', uses: 2, until: w.frame + 600 }; F[0].v.lotNext = 2; F[1].sold.sspecial = w.frame + 560; if (n > 2) F[2].sold.nspecial = w.frame + 400; if (n > 3) F[3].sold.dspecial = w.frame + 100; return { w };
};
for (const [n, st] of [[2, 3], [2, 4], [4, 3], [4, 4], [2, 6]]) S[`auction${n}x${st}`] = auction(n, st);
S.taunts = () => { const w = crowd(4, [0, 38, 84, 156])(); w.w.fighters.forEach((f, k) => { f.facing = k < 2 ? 1 : -1; }); return { w: w.w, tick: (q, i) => { for (const f of q.fighters) { f.v.taunts = 3; if (i >= 20) { f.state = 'taunt'; f.sf = i - 19; f.dur = 60; } } } }; };
S.spent = () => { const w = crowd(4, [0, 38, 84, 156])(); w.w.fighters.forEach((f, k) => { air(f, -520 + k * 330, -230); state(f, k % 2 ? 'air' : 'helpless', 20); f.grounded = false; f.vy = 4; }); return w; };
Object.assign(S, { three: crowd(3, [12, 48, 88]), four: crowd(4, [0, 38, 84, 156]), ramp: crowd(4, [20, 66, 107, 128]) });

function real(chars: FighterId[], seed: number) { return createWorld(chars.map((char, k) => ({ char, cpu: 4, palette: chars.indexOf(char) < k ? 1 : 0 })), { stocks: 3, time: 420, training: false }, seed); }
/** `match-a-b[-c-d][@what][#seed]`: play until `what` (an event, cue or entity) appears, then `after` ticks more. */
function match(name: string, after: number) {
  const [, cast, what, seed] = /^match-([\w-]+)(?:@(\w+))?(?:#(\d+))?$/.exec(name)!, w = real(cast.split('-') as FighterId[], +(seed ?? 1));
  const cpu = w.fighters.map((_f, j) => createCpu(4, +(seed ?? 1) + j * 9));
  cur = { w }; R.reset(w); let left = what ? Infinity : after, prev: World['entities'] = [];
  for (let k = 0; k < 9000 && left > 0; k++) {
    if (what && k % 600 === 0) for (const f of w.fighters) f.meter = 100;
    simStep(w, w.fighters.map((_f, j) => cpu[j].think(w, j))); R.tick(w);
    if (left === Infinity && (w.events.some((e) => e.t === what || (e.t === 'cue' && e.name === what)) || w.entities.some((e) => e.kind === what && !prev.includes(e)))) left = after + 1;
    prev = [...w.entities]; left--;
    // Fast-forward draws every fourth tick.
    if (left < 80 || !(k % 4)) R.draw(w, 1, left < 80 ? 1 : 4);
  }
  return left <= 0;
}

/** The same view at a lower render scale, to judge what phones that struggle will see. */
const setQuality = (q: number) => { R.settings.quality = q; };

const api = {
  setQuality,
  names: () => Object.keys(S),
  /** Load a situation, settle 40 ticks, then advance `after` more. Events fire at tick 40. */
  run(name: string, after = 0) { if (name.startsWith('match-')) return match(name, after); load(name); step(40 + after); },
  /** Real sim, level 4 CPUs, meters full: every special and ultimate as the game really sends it. Draws each tick, returns what was seen. */
  soak(a: FighterId, b: FighterId, ticks = 3600, seed = 1) {
    const seen: Record<string, number> = {}, w = real([a, b], seed), cpu = [createCpu(4, seed), createCpu(4, seed + 9)];
    for (let k = 0; k < ticks && w.phase !== 'end'; k++) {
      if (k % 900 === 0) for (const f of w.fighters) f.meter = 100;
      simStep(w, w.fighters.map((_f, j) => cpu[j].think(w, j)));
      for (const e of w.events) { const n = e.t === 'cue' ? 'cue:' + e.name : e.t === 'spawn' ? 'spawn:' + e.kind : e.t; seen[n] = (seen[n] ?? 0) + 1; }
      R.tick(w); R.draw(w, 1, 1);
    }
    return seen;
  },
  step, R, load,
  /** Mean ms per frame over n frames, pixels included. */
  bench(name: string, n = 120) { load(name); step(45); const g = canvas.getContext('2d')!; g.getImageData(0, 0, 1, 1); const t = performance.now(); let js = 0; for (let k = 0; k < n; k++) { const a = performance.now(); step(1); js += performance.now() - a; } g.getImageData(0, 0, 1, 1); return { js: js / n, total: (performance.now() - t) / n }; },
};
Object.assign(window, { scene: api });
document.fonts.ready.then(() => Promise.all([document.fonts.load('40px Bungee'), document.fonts.load('600 20px "Barlow Condensed"')])).then(() => {
  load('idle'); document.body.dataset.ready = '1';
  const live = new URLSearchParams(location.search).get('live');
  if (live) { load(live); const loop = () => { step(1); if (i > 260) load(live); requestAnimationFrame(loop); }; loop(); }
});
