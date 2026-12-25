import { FIGHTERS, G } from '../data';
import { staleMul } from '../sim/combat';
import { Btn, NO_INPUT, type Fighter, type FighterId, type InputFrame, type MoveDef, type MoveSlot, type SpecialSlot, type World } from '../sim/types';
import { DEG, clamp, jumpSpeed } from '../sim/util';
import { canReturn, copyWorld, homeStick, offStage, planRecovery, seqInput, tickCopy, type Plan, type Press } from './model';
import { airPath, airTime, covers, flight, groundPath, kills, touches, type Contact, type Path } from './reach';
import { Eyes, type SeenEntity } from './view';

/** 1 (first-time player) to 9 (nemesis). */
export type Level = number;
export interface Cpu { think(w: World, id: number): InputFrame }

interface Skill {
  /** Ticks before anything the opponent does is noticed. */
  react: number;
  /** Shortest and longest gap between decisions, and the pause after an attack. */
  gap: [number, number]; rest: [number, number];
  /** Chances: take an opening, defend a seen attack, steer launches, tech, follow up a hit, guard the edge. */
  attack: number; defend: number; di: number; tech: number; combo: number; edge: number;
  /** How wrong it is about which move is best, and how close to the limit it cuts recoveries. */
  noise: number; nerve: number; mash: number; pummels: number;
}
/** Four tuned tiers. Levels 1 to 9 climb through them (see tierOf) and everything in between is blended. */
const SKILL: Record<1 | 2 | 3 | 4, Skill> = {
  1: { react: 26, gap: [22, 48], rest: [40, 85], attack: 0.34, defend: 0.08, di: 0, tech: 0, combo: 0.12, edge: 0, noise: 1.3, nerve: 0.1, mash: 16, pummels: 0 },
  2: { react: 18, gap: [10, 26], rest: [14, 40], attack: 0.55, defend: 0.3, di: 0.35, tech: 0.25, combo: 0.5, edge: 0.1, noise: 0.7, nerve: 0.35, mash: 10, pummels: 1 },
  3: { react: 12, gap: [5, 14], rest: [3, 18], attack: 0.75, defend: 0.55, di: 0.7, tech: 0.55, combo: 0.8, edge: 0.5, noise: 0.35, nerve: 0.6, mash: 7, pummels: 2 },
  4: { react: 8, gap: [3, 7], rest: [0, 8], attack: 0.9, defend: 0.78, di: 0.95, tech: 0.85, combo: 0.97, edge: 0.8, noise: 0.15, nerve: 0.8, mash: 5, pummels: 3 },
};

/** Evens the fighters out where their tools are not equally easy: Ballast is simple to play badly, Tourbillon is
 *  not. Added to the tier: up to 1.5, then at 2.2, gone by 3. Checked with npm run balance. */
const OFFSET: Record<FighterId, [number, number]> = { ballast: [-0.28, -0.01], tourbillon: [0.14, -0.02], fresnel: [0.055, -0.03], gavel: [-0.01, 0.08] };
/** Level 1 to 9 as a tier from 1 to 4. Small steps up to 5, where beginners are; checked with the models in sparring.ts. */
const TIER = [1, 1.16, 1.33, 1.5, 1.75, 2.25, 2.85, 3.45, 4];
export function tierOf(cpuLevel: Level, char?: FighterId): number {
  const base = TIER[Math.round(clamp(cpuLevel, 1, 9)) - 1];
  if (!char) return base;
  const [low, mid] = OFFSET[char], t = clamp((base - 1.5) / 0.7, 0, 1);
  return Math.max(1, base + (low + (mid - low) * t) * clamp((3 - base) / 0.8, 0, 1));
}

function skillAt(tier: number): Skill {
  const lo = Math.min(3, Math.floor(tier)) as 1 | 2 | 3, t = tier - lo, a = SKILL[lo], b = SKILL[(lo + 1) as 2 | 3 | 4];
  const mix = (x: number, y: number) => x + (y - x) * t;
  const out = Object.fromEntries(Object.entries(a).map(([k, v]) => {
    const u = b[k as keyof Skill];
    return [k, Array.isArray(v) ? v.map((n, i) => mix(n, (u as number[])[i])) : mix(v, u as number)];
  })) as unknown as Skill;
  return out;
}

/** How much a bought special is worth to the buyer, by script. Below 0.5 is junk. */
const WORTH: Record<string, number> = { cast: 1, haul: 0.8, secondhand: 0.9, escapement: 0.6, rewind: 0.9, beam: 0.6, reflect: 0.55, pane: 0.35, deadweight: 0.6 };
/** Distance each fighter likes to hover at between attacks. */
const RANGE: Record<string, number> = { fresnel: 300, ballast: 190, tourbillon: 210, gavel: 200 };

type Mode = 'press' | 'hover' | 'back' | 'wait';
interface Choice { u: number; seq: Press[]; drift: number; slot: MoveSlot | 'none'; sure: boolean }

const AERIALS: { slot: MoveSlot; x: number; y: number }[] = [{ slot: 'nair', x: 0, y: 0 }, { slot: 'fair', x: 1, y: 0 }, { slot: 'bair', x: -1, y: 0 }, { slot: 'uair', x: 0, y: -1 }, { slot: 'dair', x: 0, y: 1 }];
const GROUND = new Set(['idle', 'walk', 'dash', 'run', 'brake', 'crouch']);
const sign = (v: number): 1 | -1 => (v < 0 ? -1 : 1);

export function createCpu(cpuLevel: Level, seed: number, char?: FighterId): Cpu {
  /** 1 to 4, fractional. `grade` leaves the fighter out: what a level knows how to do is the same for all of them. */
  const level = tierOf(cpuLevel, char), grade = tierOf(cpuLevel), novice = cpuLevel < 2, showy = cpuLevel >= 5;
  const K = skillAt(level), eyes = new Eyes(K.react);
  let s0 = (seed * 2654435761 + Math.round(level * 97)) | 0;
  const rnd = () => {
    s0 = (s0 + 0x6d2b79f5) | 0;
    let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const chance = (p: number) => rnd() < p, span = ([a, b]: [number, number]) => a + rnd() * (b - a);

  let now = 0, lastOut: InputFrame = NO_INPUT;
  let seq: { list: Press[]; t: number; end: number; drift: number } | null = null;
  let plan: { p: Plan; t: number } | null = null;
  let mode: Mode = 'hover', modeUntil = 0, nextAct = 0;
  let dir = 0, dirAt = -99;
  let guardUntil = 0, seenAttack = -1, seenShot = -99;
  let lastState = '', stateAt = 0, wait = 0, pick = '', diTurn = 0, diHit = false, fall = false, airDir = 0, follow = false;
  let recent: string[] = [], gearAt = -999, mashAt = 0, pummels = 0, edging = 0;
  let gloat = 0, stillFor = 0, lastX = 0, paceDir = 1, paceUntil = 0;

  const start = (list: Press[], drift: number, linger = 0) => {
    const end = Math.max(0, ...list.map((p) => p.at + Math.max(p.hold, 2))) + linger;
    // Fingers must come off a button before they can press it again.
    const busy = list.some((p) => p.at <= 0 && lastOut.buttons & p.btn);
    seq = { list, t: busy ? -1 : 0, end, drift };
  };
  const stick = (x: number, y = 0, buttons = 0): InputFrame => ({ x, y, cx: 0, cy: 0, buttons });
  const tapNow = (btn: number, x = 0, y = 0, hold = 3) => { start([{ at: 0, btn, x, y, hold }], 0); return play(); };
  const play = (): InputFrame => {
    const q = seq!, o = seqInput(q.list, q.t, q.drift);
    if (++q.t >= q.end) seq = null;
    return o;
  };

  // ───────────── moving ─────────────

  /** Walk or run toward a spot without stepping off or dithering. */
  function moveTo(w: World, f: Fighter, tx: number, hurry: boolean): InputFrame {
    const m = w.stage.main, pad = 34;
    tx = clamp(tx, m.x1 + pad, m.x2 - pad);
    const dx = tx - f.x, near = dir !== 0 ? 14 : 34;
    let want = Math.abs(dx) < near ? 0 : sign(dx);
    if (want !== dir && now - dirAt < 9 + (5 - level) * 2) want = dir;
    const room = want > 0 ? m.x2 - f.x : f.x - m.x1;
    if (want && room < pad + (f.vx * want > 0 ? (f.vx * f.vx) / (2 * f.def.stats.friction) : 0)) want = 0;
    if (want !== dir) { dir = want; dirAt = now; }
    if (!want) return stick(0);
    const s = f.def.stats, brakes = s.dash * s.dashFrames + 40;
    if (f.state === 'run' || f.state === 'dash') {
      if (want === f.facing && (room < 70 + (f.vx * f.vx) / (2 * f.def.stats.friction) || (Math.abs(dx) < 70 && !hurry))) return stick(0);
      if (want !== f.facing && room < brakes) return stick(0);
      return stick(want);
    }
    if (hurry && Math.abs(dx) > 130 && room > brakes) return stick(want);
    return stick(want, 0, Btn.WALK);
  }

  function newMode(f: Fighter, foeDx: number): void {
    const far = Math.abs(foeDx) > 420, r = rnd(), shy = f.char === 'fresnel' ? 0.2 : f.char === 'tourbillon' ? 0.05 : 0;
    const eager = 0.3 + K.attack * 0.4 - shy + (far ? 0.15 : 0);
    mode = r < eager ? 'press' : r < eager + 0.28 ? 'hover' : r < eager + 0.42 ? 'back' : 'wait';
    if (novice && chance(0.35)) mode = 'wait';
    modeUntil = now + (mode === 'wait' ? 14 + rnd() * (novice ? 50 : 16) : mode === 'back' ? 16 + rnd() * 18 : 35 + rnd() * 50);
  }

  // ───────────── attacks ─────────────

  /** Using the same move again and again is worth less and less: it goes stale and gets read. */
  const fresh = (slot: string) => Math.pow(0.78, recent.filter((r) => r === slot).length);

  function rate(w: World, f: Fighter, slot: MoveSlot, def: MoveDef, c: Contact, lead: number, kb = 1): { u: number; sure: boolean } {
    const foe = eyes.snap, t = lead + c.frame, busy = frozen(w) ? 999 : eyes.busy(), sure = t < busy + 2;
    const blockable = foe.state === 'shield' || foe.state === 'shieldstun', grab = c.hit.type === 'grab';
    let p = sure ? 0.95 : clamp(0.74 - (slot.endsWith('air') ? 0.011 : 0.016) * t, 0.18, 0.7);
    if (blockable && !sure) p = grab ? 0.85 : 0.12;
    else if (grab && !sure) p *= 0.85;
    if (foe.invuln - eyes.age > t || (foe.state === 'ledge' && foe.sf + eyes.age < 40)) p = 0;
    let dmg = grab ? 15 : slot === 'jab' ? 7 : Math.max(c.hit.dmg, slot === 'nair' && c.hit.every ? 8 : 0);
    dmg *= kb * staleMul(f, slot);
    const at = eyes.at(t), ko = !grab && kills(w.stage, foe.def, foe.damage, at, c.hit, c.dir, kb);
    let gain = dmg * 1.1 + (ko ? 45 : 0);
    if (!ko && c.hit.angle > 60 && c.hit.angle < 100 && foe.damage < 70) gain += 4 * K.combo; // sets up a follow-up
    if (c.hit.angle > 200 && at.y > w.stage.main.y - 20 && offStage(w, at)) gain += 25;
    gain *= fresh(slot);
    if (def.charge && !ko) gain -= sure ? 5 : 9; // heavies are for finishing, not for poking
    if (slot.endsWith('air')) gain += slot === 'dair' && foe.grounded && !sure ? -3 : 0.5;
    return { u: p * gain - (1 - p) * (def.total - c.frame) * 0.2, sure };
  }

  function groundChoices(w: World, f: Fighter, out: Choice[]): void {
    const foe = eyes.snap, th = (n: number) => eyes.at(n), side = sign(th(6).x - f.x), m = w.stage.main;
    const p = f.platform >= 0 ? w.stage.platforms[f.platform] : m, x1 = p?.x1 ?? m.x1, x2 = p?.x2 ?? m.x2;
    const running = f.state === 'run' || f.state === 'dash', oos = f.state === 'shield';
    const busy = frozen(w) ? 60 : eyes.busy();
    const add = (slot: MoveSlot, btn: number, x: number, y: number, face: 1 | -1, lead = 1, scale = 1) => {
      const def = f.def.moves[slot], mine = groundPath(f, def, face, x1, x2);
      const c = covers(def, mine, face, lead, foe.def, th, false);
      if (!c) return;
      let hold = 3, kb = 1;
      if (def.charge) {
        const spare = Math.min(def.charge.max, busy - c.frame - lead - 3);
        if (spare > 6 && grade >= 1.7) { hold = def.charge.at + Math.floor(spare); kb = 1 + (def.charge.kb - 1) * (spare / def.charge.max); }
      }
      const r = rate(w, f, slot, def, c, lead + (hold > 3 ? hold - def.charge!.at : 0), kb);
      out.push({ u: r.u * scale, seq: [{ at: 0, btn, x, y, hold }], drift: 0, slot, sure: r.sure });
    };
    if (!oos) {
      if (!running) {
        if (side === f.facing) add('jab', Btn.ATTACK, 0, 0, side);
        add('ftilt', Btn.ATTACK, side, 0, side);
      } else if (side === f.facing) add('dash', Btn.ATTACK, side, 0, side);
      add('utilt', Btn.ATTACK, 0, -1, f.facing);
      add('dtilt', Btn.ATTACK, 0, 1, f.facing);
      add('fheavy', Btn.HEAVY, side, 0, side);
      add('dheavy', Btn.HEAVY, 0, 1, f.facing);
    }
    add('uheavy', Btn.HEAVY, 0, -1, f.facing);
    add('grab', Btn.GRAB, side, 0, oos ? f.facing : side);
    jumpChoices(w, f, out, false);
  }

  /** Jump (or air jump) and come down on them with something. */
  function jumpChoices(w: World, f: Fighter, out: Choice[], air: boolean): void {
    const foe = eyes.snap, th = (n: number) => eyes.at(n), s = f.def.stats, floor = f.platform >= 0 && f.grounded ? f.y : w.stage.main.y;
    const dx = th(16).x - f.x, drift = Math.abs(dx) < 24 ? 0 : sign(dx);
    if (Math.abs(dx) > 420 || (air && f.jumps < 1)) return;
    const squat = air ? 0 : s.jumpsquat + 1;
    for (const [height, hold] of air ? [[s.airJump, 3]] : [[s.shortHop, 1], [s.jump, 10]]) {
      const path = airPath(f, drift, jumpSpeed(f, height), floor), top = airTime(f, height);
      for (const a of AERIALS) {
        const def = f.def.moves[a.slot];
        let best: Choice | null = null;
        for (const d of [1, 6, 11, 16, 22, 28]) {
          const lead = squat + d;
          if (d + def.hits[0].from > top) break;
          const c = covers(def, path, f.facing, lead, foe.def, th, true);
          if (!c || lead + c.frame > squat + top) continue;
          const r = rate(w, f, a.slot, def, c, lead);
          const choice: Choice = { u: r.u - (hold > 1 ? 1 : 0), drift, slot: a.slot, sure: r.sure, seq: [{ at: 0, btn: Btn.JUMP, x: drift, y: 0, hold }, { at: lead, btn: Btn.ATTACK, x: a.x * f.facing, y: a.y, hold: 3 }] };
          if (!best || choice.u > best.u) best = choice;
        }
        if (best) out.push(best);
      }
    }
  }

  function airChoices(w: World, f: Fighter, out: Choice[]): void {
    const foe = eyes.snap, th = (n: number) => eyes.at(n), dx = th(8).x - f.x;
    const drift = Math.abs(dx) < 18 ? 0 : sign(dx), path = airPath(f, drift, 0, w.stage.main.y);
    for (const a of AERIALS) {
      const def = f.def.moves[a.slot], c = covers(def, path, f.facing, 1, foe.def, th, true);
      if (!c || (path(c.frame).y >= w.stage.main.y && f.y < w.stage.main.y)) continue;
      const r = rate(w, f, a.slot, def, c, 1);
      out.push({ u: r.u + 1, seq: [{ at: 0, btn: Btn.ATTACK, x: a.x * f.facing, y: a.y, hold: 3 }], drift, slot: a.slot, sure: r.sure });
    }
    if (chance(0.5)) jumpChoices(w, f, out, true);
  }

  // ───────────── specials ─────────────

  /** Would something thrown from here (constant gravity) meet them? */
  function shot(x: number, y: number, vx: number, vy: number, g: number, r: number, from: number, life: number, end = 1e9): number {
    const x0 = x, stage = edges;
    for (let t = 0; t < life; t++) {
      if (touches(x, y, r, eyes.snap.def, eyes.at(from + t), -8)) return from + t;
      vy += g; x += vx; y += vy;
      if (y > stage.y && x > stage.x1 && x < stage.x2) return 0;
      if (Math.abs(x - x0) > end) return 0;
    }
    return 0;
  }

  /** What one special is good for right now, by its script. The same code serves a lot Gavel bought. */
  function specialChoice(w: World, f: Fighter, slot: SpecialSlot, def: MoveDef, stickX: 0 | 1, out: Choice[]): void {
    const foe = eyes.snap, p = def.params ?? {}, side = sign(eyes.at(10).x - f.x), th = (n: number) => eyes.at(n), m = w.stage.main;
    const dx = Math.abs(eyes.at(14).x - f.x), busy = eyes.busy(), y = slot === 'dspecial' ? 1 : 0, x = slot === 'sspecial' || stickX ? side : 0;
    const mine = w.entities.filter((e) => e.owner === f.id && !e.dead), hittable = foe.invuln <= eyes.age;
    const add = (u: number, extra: Partial<Choice> = {}, hold = 3) => out.push({ u: u * fresh(slot), seq: [{ at: 0, btn: Btn.SPECIAL, x, y, hold }], drift: 0, slot, sure: false, ...extra });
    // Neutral special fires the way you already face; only a side press turns.
    const faces = f.facing === side || x !== 0;
    const gain = (t: number, dmg: number, kb: number, kbg: number, angle: number) => {
      const h = { from: 0, to: 1, x: 0, y: 0, r: 1, dmg, kb, kbg, angle }, ko = kills(w.stage, foe.def, foe.damage, th(t), h, side);
      const sure = t < busy + 2, pr = sure ? 0.95 : foe.state === 'shield' ? 0.15 : clamp(0.62 - t * 0.009, 0.2, 0.6);
      // Throwing things in someone's face is asking to be hit.
      return { u: pr * (dmg * 1.1 + (ko ? 40 : 0)) - (1 - pr) * 3.2 - (!sure && dx < 190 ? 3 : 0), sure };
    };
    if (def.hits.length && def.script !== 'pane' && def.script !== 'secondhand' && def.script !== 'buy' && def.script !== 'deadweight') {
      const c = covers(def, f.grounded ? groundPath(f, def, side, m.x1, m.x2) : airPath(f, 0, 0, 0), side, 1, foe.def, th, !f.grounded);
      if (c) { const r = rate(w, f, slot, def, c, 1); add(r.u - 1, { sure: r.sure }); }
    }
    if (!hittable && def.script !== 'pane') return;
    switch (def.script) {
      case 'pane': {
        const wall = mine.find((e) => e.kind === 'pane');
        if (!wall) { if (f.grounded && faces && dx > 170 && dx < 620 && m.x2 - Math.abs(f.x) > 120) add(4.5 + (dx > 300 ? 2 : 0)); break; }
        const s = sign(wall.x - f.x), foeAt = th(p.shatterAt + 6), past = (foeAt.x - wall.x) * s;
        if (past > 6 && past < 270 && foeAt.y > wall.y - 220) { const g = gain(p.shatterAt + past / p.shardSpeed, p.shardDmg * 2.4, p.shardKb, p.shardKbg, 42); add(g.u + 2, { sure: g.sure }); }
        break;
      }
      case 'beam': {
        const oy = f.y + p.oy, ox = f.x + side * p.ox, foeAt = th(p.at + 1), d = (foeAt.x - ox) * side;
        const wall = mine.find((e) => e.kind === 'pane' && (e.x - ox) * side > -60 && (e.x - ox) * side < p.len && oy < e.y && oy > e.y - e.h);
        const focus = !!wall && (wall.x - f.x) * side > 0, r = focus ? p.focusThick : p.thick;
        if (d < 10 || d > (focus ? p.focusLen : p.len) || !touches(foeAt.x, oy, r, foe.def, foeAt, -6)) break;
        const g = focus ? gain(p.at, p.focusDmg, p.focusKb, p.focusKbg, p.angle) : gain(p.at, p.dmg, p.kb, p.kbg, p.angle);
        add(g.u + (focus ? 4 : dx > 220 ? 1.5 : -2), { sure: g.sure });
        break;
      }
      case 'haul':
        if (f.grounded && dx > 75 && dx < 420 && Math.abs(foe.y - f.y) < 90) add(dx < 210 ? 4.4 : 3.2, {}, 4);
        break;
      case 'cast': {
        // Never thrown at people from off stage or at the lip: it would hook the wall instead.
        if (!f.grounded && Math.abs(f.x) > m.x2 - 80) break;
        const t = shot(f.x + side * 50, f.y - 84, p.speed * side, 0, 0, p.r, p.at, 18, p.range);
        if (t && dx > 110) { const g = gain(t, p.dmg + p.popDmg + 7, p.popKb, p.popKbg, p.popAngle); add(g.u + 0.5, { sure: g.sure }); }
        break;
      }
      case 'deadweight': {
        if (f.grounded) {
          const c = covers(def, groundPath(f, def, f.facing, m.x1, m.x2), f.facing, 1, foe.def, th, false);
          if (c) { const r = rate(w, f, slot, def, c, 1); add(r.u - 1, { sure: r.sure }); }
        } else if (Math.abs(f.x) < m.x2 - 130 && Math.abs(eyes.at(18).x - f.x) < 60 && foe.y > f.y + 90 && Math.abs(f.vx) < 6) add(3.5);
        break;
      }
      case 'escapement': {
        if (!f.grounded || !faces || mine.some((e) => e.kind === 'gear')) break;
        if (dx > 120 && dx < 470 && Math.abs(foe.y - f.y) < 110) add(5.5);
        break;
      }
      case 'secondhand': {
        const far = f.x + side * (p.speed * 9 + 60);
        if (Math.abs(far) > m.x2 - (f.grounded ? 20 : 60)) break;
        const h = def.hits[0];
        for (let t = h.from; t <= h.to; t++) {
          const a = th(t), cx = f.x + side * ((t - 7) * p.speed + h.x);
          if (!touches(cx, f.y + h.y, h.r, foe.def, a)) continue;
          const g = gain(t, h.dmg + 4, h.kb, h.kbg, h.angle); add(g.u + 1, { sure: g.sure });
          break;
        }
        break;
      }
      case 'rewind': {
        const ghost = mine.find((e) => e.kind === 'ghost'); // her own ghost: she knows where it is
        if (!ghost) break;
        const a = th(p.at + 2), hit = touches(ghost.x, ghost.y - 58, p.hitR - 14, foe.def, a);
        if (hit && Math.hypot(ghost.x - f.x, ghost.y - f.y) > 90 && !offStage(w, ghost)) { const g = gain(p.at + 2, p.dmg, p.kb, p.kbg, p.angle); add(g.u + 2, { sure: g.sure }); }
        break;
      }
      case 'buy': {
        if (f.owned || !foe.lastSpecial || !faces) break;
        const script = FIGHTERS[foe.def.id].moves[foe.lastSpecial].script ?? '', worth = script === 'buy' ? 0 : WORTH[script] ?? (script === 'lot' ? 0.7 : 0.5);
        if (worth < 0.5) break;
        const c = covers(def, f.grounded ? groundPath(f, def, side, m.x1, m.x2) : airPath(f, 0, 0, 0), side, 1, foe.def, th, !f.grounded);
        if (c) { const r = rate(w, f, slot, def, c, 1); add(r.u + worth * 7, { sure: r.sure }); }
        break;
      }
      case 'lot': {
        const k = ['vase', 'paint', 'safe'][(f.v.lotNext || 0) % 3];
        const t = shot(f.x + side * 40, f.y - 96, p[k + 'Vx'] * side, p[k + 'Vy'], p[k + 'G'], p[k + 'R'], p.at, k === 'paint' ? p.paintLife : 70);
        if (t && dx > 110) { const g = gain(t, p[k + 'Dmg'], p[k + 'Kb'], p[k + 'Kbg'], p[k + 'Angle']); add(g.u + 1.5, { sure: g.sure }); }
        else if (dx > 480 && f.grounded && k === 'vase') add(1);
        break;
      }
    }
  }

  function specials(w: World, f: Fighter, out: Choice[]): void {
    for (const slot of ['nspecial', 'sspecial', 'dspecial'] as const) {
      if ((f.sold[slot] ?? 0) > w.frame) continue;
      const own = f.def.moves[slot];
      if (slot === 'nspecial' && own.script === 'buy' && f.owned) { specialChoice(w, f, 'nspecial', FIGHTERS[f.owned.from].moves[f.owned.slot], f.owned.from === 'fresnel' ? 0 : 0, out); continue; }
      const shatter = own.script === 'pane' && w.entities.some((e) => e.kind === 'pane' && e.owner === f.id && !e.dead);
      if ((f.cooldown[slot] ?? 0) > w.frame && !shatter) continue;
      if (own.script === 'reserve') continue; // purely defensive
      specialChoice(w, f, slot, own, 0, out);
    }
  }

  function wantsUltimate(w: World, f: Fighter): boolean {
    const foe = eyes.snap;
    if (f.meter < 100 || foe.state === 'dead' || foe.state === 'respawn' || foe.invuln > eyes.age || foe.state === 'ledge') return false;
    const d = Math.hypot(eyes.at(8).x - f.x, foe.y - f.y), busy = eyes.busy(), on = !offStage(w, foe, 20);
    switch (f.def.moves.ultimate.script) {
      case 'thirteenth': return on && d < 330 && (f.grounded || !offStage(w, f));
      case 'landfall': return on && (busy > 12 || foe.state === 'hitstun' || foe.damage > 60);
      default: return on && (busy > 8 || foe.damage > 50) && d < 900;
    }
  }

  // ───────────── defence ─────────────

  /** Ticks until something seen coming will hit me where I stand, or -1. */
  function threat(w: World, f: Fighter): { in: number; last: number; dmg: number; grab: boolean; id: number; shot: boolean } | null {
    const foe = eyes.snap, me = f.def, at = { x: f.x, y: f.y };
    if (foe.state === 'attack' && foe.hits.length) {
      const fr = foe.mframe + eyes.age - (foe.charging ? eyes.age : 0);
      for (const h of foe.hits) {
        if (h.type === 'wind' || h.to < fr) continue;
        const n = Math.max(0, h.from - fr);
        if (n > 22) continue;
        const p = eyes.at(n), reach = Math.abs(h.x2 ?? h.x) > Math.abs(h.x) ? h.x2! : h.x;
        // Lean cautious: people move while they attack.
        if (touches(p.x + reach * foe.facing, p.y + (h.y + (h.y2 ?? h.y)) / 2, h.r + 26 + Math.min(40, Math.abs(foe.vx) * 3), me, at, 0)) return { in: n, last: h.to - fr, dmg: h.dmg, grab: h.type === 'grab', id: foe.attackId, shot: false };
      }
    }
    const lamp = beamThreat(f);
    if (lamp) return lamp;
    for (const e of eyes.ents) {
      if (e.owner === f.id || !e.hits.length) continue;
      const n = shotEta(e, f);
      if (n >= 0) return { in: n, last: n + 8, dmg: e.hits[0].dmg, grab: false, id: -1, shot: true };
    }
    return null;
  }
  /** Leading Light has no hitbox until it fires. The raised lamp, and a pane in its path, say where it will be. */
  function beamThreat(f: Fighter): ReturnType<typeof threat> {
    const foe = eyes.snap;
    if (foe.state !== 'attack' || foe.script !== 'beam') return null;
    const b = FIGHTERS.fresnel.moves.sspecial.params!, n = b.at + 1 - (foe.mframe + eyes.age), s = foe.facing;
    const ox = foe.x + s * b.ox, d = (f.x - ox) * s, y = foe.y + b.oy;
    const lit = eyes.ents.some((e) => e.kind === 'pane' && e.owner === eyes.target && (e.x - ox) * s > -60 && (e.x - ox) * s < b.len && y < e.y && y > e.y - e.h);
    if (n < 0 || n > 14 || d < -20 || d > (lit ? b.focusLen : b.len) + 20) return null;
    if (!touches(f.x, y, (lit ? b.focusThick : b.thick) + 20, f.def, { x: f.x, y: f.y }, 0)) return null;
    return { in: n, last: n + b.active, dmg: lit ? b.focusDmg : b.dmg, grab: false, id: foe.attackId, shot: false };
  }
  function shotEta(e: SeenEntity, f: Fighter): number {
    const h = e.hits[0], at = { x: f.x, y: f.y };
    if (e.data.seg === 1) {
      const bx = (h.x2 ?? 0) * e.facing, by = (h.y2 ?? 0), l = Math.hypot(bx, by) || 1, k = clamp(((f.x - e.x) * bx + (f.y - 60 - e.y) * by) / l, 0, l);
      return Math.hypot(e.x + (bx / l) * k - f.x, e.y + (by / l) * k - (f.y - 60)) < h.r + 130 ? 4 : -1;
    }
    let vy = e.vy;
    let x = e.x + h.x * e.facing, y = e.y + h.y;
    for (let n = 1 - eyes.age; n < 20; n++) {
      vy += e.data.g || 0; x += e.vx; y += vy;
      if (n >= 0 && touches(x, y, h.r + 10, f.def, at, 0)) return n;
    }
    return -1;
  }

  /** Roll once per attack whether it was read, then answer it. */
  function defend(w: World, f: Fighter): InputFrame | null {
    const t = frozen(w) ? null : threat(w, f);
    if (!t) return null;
    if (t.shot) { if (now - seenShot < 40) return null; seenShot = now; } else { if (t.id === seenAttack) return null; seenAttack = t.id; }
    if (!chance(K.defend)) return null;
    const foe = eyes.snap, away = sign(f.x - foe.x), m = w.stage.main, room = away > 0 ? m.x2 - f.x : f.x - m.x1;
    if (!f.grounded) {
      if (f.usedAirDodge || offStage(w, f, -40) || t.in > 12 || !chance(0.4)) return null;
      return tapNow(Btn.SHIELD, chance(0.5) ? away : 0, chance(0.5) ? 0 : -0.6);
    }
    const reflect = f.def.moves.dspecial, dReady = (f.sold.dspecial ?? 0) <= w.frame;
    if (reflect.script === 'reserve' && dReady && !t.grab && t.dmg < reflect.params!.reserve && t.in >= reflect.params!.from - 1 && chance(0.6)) return tapNow(Btn.SPECIAL, 0, 1);
    if (reflect.script === 'reflect' && dReady && t.shot && t.in >= 4 && t.in < 16 && chance(0.7)) return tapNow(Btn.SPECIAL, 0, 1);
    if (t.in > 14 && !t.shot) { seenAttack = -1; return null; } // too early to answer; look again
    if (t.grab) { if (t.in < 5) return null; return tapNow(Btn.JUMP, away, 0, 10); }
    const r = rnd();
    if (f.shield < 30 || r < 0.22) {
      if (room > 150 || Math.abs(foe.x - f.x) < 90) {
        // Roll through them when cornered.
        const d = room > 150 && chance(0.6) ? away : -away;
        start([{ at: 0, btn: Btn.SHIELD, x: 0, y: 0, hold: 6 }, { at: 2, btn: 0, x: d, y: 0, hold: 2 }], 0);
        return play();
      }
    }
    if (r < 0.36) { start([{ at: 0, btn: Btn.SHIELD, x: 0, y: 0, hold: 6 }, { at: 2, btn: 0, x: 0, y: 1, hold: 2 }], 0); return play(); }
    guardUntil = now + clamp(t.last, t.in, 30) + 5;
    return stick(0, 0, Btn.SHIELD);
  }

  // ───────────── the edge ─────────────

  /** Run the real sim over a jump-out before trying it. Only go if there is a way back. */
  function safeOut(w: World, f: Fighter, c: Choice, def: MoveDef): boolean {
    const g = copyWorld(w, f.id), me = g.fighters[f.id], end = c.seq[c.seq.length - 1].at + def.total + 10; // a few ticks of slack for slow fingers
    for (let t = 0; t < end; t++) {
      tickCopy(g, f.id, seqInput(c.seq, t, t > end - def.total + 4 ? homeStick(g, me) : c.drift));
      if (me.grounded && t > 8) return true;
      if (me.y > w.stage.main.y + 330) return false;
    }
    return canReturn(g, f.id);
  }

  // ───────────── every state that is not "free" ─────────────

  function captive(w: World, f: Fighter): InputFrame | null {
    const fresh = f.state !== lastState || f.sf < stateAt;
    if (fresh) { pick = ''; wait = now; }
    lastState = f.state; stateAt = f.sf;
    switch (f.state) {
      case 'held': case 'dizzy': case 'reel':
        seq = null;
        // Mash: a different button each time, pressed and let go.
        if (now >= mashAt) { mashAt = now + K.mash + Math.floor(rnd() * 5); return stick(0, 0, [Btn.ATTACK, Btn.JUMP, Btn.SPECIAL][Math.floor(rnd() * 3)]); }
        return stick(f.state === 'held' && rnd() < 0.5 ? lastOut.x : 0);
      case 'hitstun': {
        seq = null; plan = null; guardUntil = 0;
        if (f.pending) {
          if (!diHit) {
            diHit = true; diTurn = 0;
            if (chance(K.di)) {
              // Try both ways of leaning and keep whichever ends up furthest from the blast zone.
              let best = -1e9;
              for (const k of [0, 1, -1]) { const r = flight(w.stage, f.def, f, f.pending.launch, f.pending.angle, f.pending.dir, k * G.launch.diMax * DEG); if (r.margin > best + 1) { best = r.margin; diTurn = k; } }
            } else if (chance(0.5)) diTurn = chance(0.5) ? 1 : -1;
          }
          const a = f.pending.angle * DEG, ux = Math.cos(a) * f.pending.dir, uy = -Math.sin(a);
          return stick(clamp(-uy * diTurn, -1, 1), clamp(ux * diTurn, -1, 1));
        }
        diHit = false;
        // Tech: press guard just before the floor.
        const vy = f.vy + f.ky;
        if (f.launched >= G.launch.tumbleAt && vy > 2 && !pick && f.y + vy * 8 > w.stage.main.y && f.y < w.stage.main.y && Math.abs(f.x) < w.stage.main.x2) {
          pick = 'x';
          if (chance(K.tech)) return tapNow(Btn.SHIELD, chance(0.5) ? sign(-f.x) : 0, 0);
        }
        return stick(offStage(w, f) ? homeStick(w, f) : diTurn && f.sf < 10 ? lastOut.x : 0);
      }
      case 'knockdown': {
        if (now - wait < (novice ? 34 : G.down.min) + (5 - level) * 5 * (pick ? 0 : rnd())) return stick(0);
        const near = Math.abs(eyes.at(0).x - f.x) < 120, r = rnd();
        if (near && r < 0.35) return tapNow(Btn.ATTACK);
        if (r < 0.7) return stick(chance(0.65) ? sign(-f.x) : -sign(-f.x));
        return stick(0, -1);
      }
      case 'ledge': return onLedge(w, f);
      case 'hold': return throwing(w, f);
      case 'respawn': {
        const foe = eyes.snap;
        if (f.sf < 24 + (5 - level) * 12) return stick(0);
        return stick(clamp((foe.x - f.x) / 80, -1, 1) || 0.6);
      }
      case 'dead': case 'win': case 'lose': seq = null; plan = null; return stick(0);
      case 'roll': case 'spotdodge': case 'airdodge': case 'getup': case 'getuproll': case 'tech': case 'techroll': case 'ledgeclimb': case 'ledgeroll':
        return seq ? play() : stick(f.state === 'airdodge' && offStage(w, f, -30) ? homeStick(w, f) : 0);
    }
    diHit = false;
    return null;
  }

  function onLedge(w: World, f: Fighter): InputFrame {
    plan = null;
    if (seq) return play();
    if (!pick) {
      const foe = eyes.snap, near = Math.abs(foe.x - f.x) < 210 && !offStage(w, foe), r = rnd();
      pick = near ? (r < 0.28 ? 'roll' : r < 0.52 ? 'jump' : r < 0.78 ? 'attack' : 'climb') : r < 0.6 ? 'climb' : r < 0.85 ? 'jump' : 'roll';
      wait = now + G.ledge.delay + 2 + rnd() * (novice ? 50 : f.ledgeGrabs > 1 ? 4 : 26);
    }
    if (now < wait) return stick(0);
    const side = sign(-f.x), p = pick; pick = '';
    if (p === 'roll') return tapNow(Btn.SHIELD);
    if (p === 'attack') return tapNow(Btn.ATTACK);
    if (p === 'jump') { start([{ at: 0, btn: Btn.JUMP, x: 0, y: 0, hold: 6 }], side, 14); return play(); }
    start([{ at: 0, btn: 0, x: side, y: 0, hold: 3 }], 0); return play();
  }

  function throwing(w: World, f: Fighter): InputFrame {
    const foe = eyes.snap, st = w.stage, M = f.def.moves;
    if (seq) return play();
    if (pick === '') { pick = 'x'; pummels = Math.floor(rnd() * (K.pummels + 1) * (0.5 + foe.damage / 100)); wait = now + 8 + rnd() * (novice ? 26 : 5); }
    if (now < wait) return stick(0);
    if (pummels > 0 && f.grabTimer > 34) { pummels--; wait = now + G.grab.pummelEvery + 1; return tapNow(Btn.ATTACK); }
    let best = 'f', top = -1e9;
    const at = { x: f.x + f.facing * 50, y: f.y };
    for (const [k, slot, d] of [['f', 'fthrow', f.facing], ['b', 'bthrow', -f.facing], ['u', 'uthrow', f.facing], ['d', 'dthrow', f.facing]] as const) {
      const h = M[slot].hits[0], ko = kills(st, foe.def, foe.damage, at, h, d as 1 | -1);
      let u = h.dmg + (ko ? 60 : 0) + rnd() * 5 * (0.5 + K.noise);
      if (k === 'd' && foe.damage < 80) u += 7 * K.combo;
      if ((k === 'f' || k === 'b') && f.x * d > 250) u += 5; // toward the near edge
      if (u > top) { top = u; best = k; }
    }
    pick = 'done'; wait = now + 6;
    const x = best === 'f' ? f.facing : best === 'b' ? -f.facing : 0, y = best === 'u' ? -1 : best === 'd' ? 1 : 0;
    start([{ at: 0, btn: 0, x, y, hold: 3 }], 0); return play();
  }

  /** Mid-move: jab strings, holding the whirl, aerial drift, landing back on the roof. */
  function duringAttack(w: World, f: Fighter): InputFrame {
    const m = f.move!, foe = eyes.at(6), off = offStage(w, f, -25), script = m.def.script;
    if (seq) return play();
    if (m.frame <= 1) { fall = chance(0.3 + level * 0.12); airDir = seqDrift; follow = chance(novice ? 0.5 : 0.95); }
    if ((m.slot === 'jab' || m.slot === 'jab2') && follow && (m.connected || novice) && m.frame >= (m.def.params?.chain ?? 8) - 3) return stick(0, 0, lastOut.buttons & Btn.ATTACK ? 0 : Btn.ATTACK);
    if (script === 'haul' && !m.v.flown) {
      const d = Math.abs(foe.x - f.x), side = sign(foe.x - f.x), held = m.v.t || 0, level2 = Math.abs(eyes.snap.y - f.y) < 80;
      // Let fly when they step out of the whirl but stay inside the chain's reach.
      const go = held > 12 && ((d > 165 && d < 260 + held * 1.4 && level2) || held > 84) && chance(0.1 + level * 0.12);
      if (go) return stick(side);
      return stick(d > 130 ? side * 0.9 : d < 85 ? -side * 0.9 : 0, 0, Btn.SPECIAL);
    }
    if (f.grounded) return stick(0);
    if (off) return stick(homeStick(w, f));
    if (m.airborne && script !== 'secondhand') {
      const last = Math.max(0, ...m.hits.map((h) => h.to));
      if (m.connected || m.frame > last) { if (airDir && chance(0.12)) airDir = grade > 2.4 ? -sign(foe.x - f.x) : 0; } else airDir = Math.abs(foe.x - f.x) < 20 ? 0 : sign(foe.x - f.x);
      if (fall && f.vy > 0 && !f.fastfall && m.frame >= last - 3 && m.slot.endsWith('air')) { fall = false; return stick(airDir * 0.5, 1); }
      return stick(airDir, fall && f.fastfall && lastOut.y > 0.5 ? 1 : 0);
    }
    return stick(0);
  }
  let seqDrift = 0;
  /** The roof, refreshed every tick. */
  let edges = { x1: 0, x2: 0, y: 0 };

  function recover(w: World, f: Fighter): InputFrame {
    guardUntil = 0; edging = 0;
    if (f.grounded) { plan = null; return tapNow(Btn.JUMP, sign(-f.x), 0, 10); } // standing on a step of light over the drop
    if (plan) {
      const e = plan.p.track[plan.t - 1];
      if (plan.t >= plan.p.track.length || (e && Math.hypot(e.x - f.x, e.y - f.y) > 14)) plan = null;
    }
    if (!plan) {
      seq = null;
      const g = f.history[0], foe = eyes.at(10);
      const safe = !!g && !offStage(w, g, -30) && Math.hypot(foe.x - g.x, foe.y - g.y) > 130;
      // Start with a clean hand so the first press is a real press.
      if (lastOut.buttons) return stick(homeStick(w, f));
      plan = { p: planRecovery(w, f.id, rnd(), clamp(K.nerve + (rnd() - 0.5) * 0.5, 0, 1), safe), t: 0 };
    }
    return seqInput(plan.p.seq, plan.t++, homeStick(w, f));
  }

  // ───────────── free to act ─────────────

  function take(w: World, f: Fighter, c: Choice): InputFrame {
    recent = [c.slot, ...recent.slice(0, 4)]; seqDrift = c.drift;
    if (c.slot === 'nspecial' && f.def.moves.nspecial.script === 'escapement') gearAt = now;
    nextAct = frozen(w) ? now : now + span(K.rest) + (c.sure ? 0 : K.gap[0]);
    start(c.seq, c.drift);
    return play();
  }

  /** A beginner who is not sure what to do shuffles about, with a nervous hop now and then. */
  function pace(w: World, f: Fighter): InputFrame {
    if (now >= paceUntil) {
      const m = w.stage.main;
      paceDir = f.x < m.x1 + 160 ? 1 : f.x > m.x2 - 160 ? -1 : -paceDir;
      paceUntil = now + 16 + rnd() * 26;
      if (chance(0.12)) return tapNow(Btn.JUMP);
    }
    return moveTo(w, f, f.x + paceDir * 120, false);
  }

  /** Room for a taunt: feet on the roof and nobody near. */
  const alone = (w: World, f: Fighter, room: number) => w.fighters.every((o) => o === f || o.state === 'dead' || Math.hypot(o.x - f.x, o.y - f.y) > room);

  function onGround(w: World, f: Fighter): InputFrame {
    const foe = eyes.snap, away = foe.state === 'dead' || foe.state === 'respawn';
    if (f.state === 'shield') {
      if (now < guardUntil && f.shield > 14) return stick(0, 0, Btn.SHIELD);
      if (now < nextAct || !chance(K.attack)) return stick(0);
      const o: Choice[] = []; groundChoices(w, f, o);
      const c = best(o);
      return c && c.u > 1 ? take(w, f, c) : stick(0);
    }
    const d = defend(w, f);
    if (d) return d;
    if (now < guardUntil) return stick(0, 0, Btn.SHIELD);
    if (now < gloat && alone(w, f, 500)) {
      if (f.state !== 'idle' && f.state !== 'walk') return stick(0);
      gloat = 0;
      return tapNow(Btn.TAUNT);
    }
    if (away) { nextAct = now + 10; return moveTo(w, f, foe.state === 'dead' ? 0 : sign(f.x) * 260, false); }

    const at = eyes.at(4), dx = at.x - f.x, dist = Math.abs(dx), m = w.stage.main;
    const outside = offStage(w, foe, 10) && foe.state !== 'ledge', stunned = foe.state === 'hitstun' || foe.state === 'dizzy' || foe.state === 'tumble';
    const punish = frozen(w) || eyes.busy() > 8;
    if ((now >= nextAct || (punish && chance(K.combo * 0.35))) && !(foe.invuln - eyes.age > 25)) {
      nextAct = now + span(K.gap);
      if (wantsUltimate(w, f) && chance(novice ? 0.15 : 0.4)) return tapNow(Btn.ULT);
      // They are rushing in: sometimes guess that a hit is coming instead of waiting to see it.
      const closing = (foe.vx - f.vx) * sign(dx) < -4 && dist < 230 && dist > 50 && !punish;
      if (closing && chance(K.defend * 0.28)) {
        if (f.def.moves.dspecial.script === 'reserve' && (f.sold.dspecial ?? 0) <= w.frame && chance(0.55)) { nextAct = now + 12; return tapNow(Btn.SPECIAL, 0, 1); }
        guardUntil = now + 12 + rnd() * 12;
        return stick(0, 0, Btn.SHIELD);
      }
      const list: Choice[] = [];
      groundChoices(w, f, list); specials(w, f, list);
      const ranked = list.filter((c) => c.u > 0.6).map((c) => ({ c, k: c.u * (1 + (rnd() - 0.5) * K.noise) })).sort((a, b) => b.k - a.k);
      for (const { c } of ranked.slice(0, 4)) {
        const jumps = c.seq[0].btn === Btn.JUMP;
        if (!chance(c.sure ? K.combo : K.attack * (c.u > 4 ? 1 : 0.6))) break;
        if (jumps) {
          // Anything that might end past the edge has to be checked against the way back first.
          const land = f.x + c.drift * f.def.stats.airSpeed * 34;
          if (Math.abs(land) > m.x2 - 30) {
            if (outside && !chance(K.edge)) continue;
            if (!safeOut(w, f, c, f.def.moves[c.slot as MoveSlot])) continue;
          }
        }
        return take(w, f, c);
      }
    }
    if (now >= modeUntil) newMode(f, dx);
    if (novice && !outside && stillFor > 45) return pace(w, f);

    // Off the edge: go and stand where they have to come back.
    if (outside) {
      if (!edging) edging = chance(K.edge) ? 1 : 2;
      const lip = sign(foe.x) * (m.x2 - (edging === 1 ? 95 : 300));
      return moveTo(w, f, lip, Math.abs(lip - f.x) > 200);
    }
    edging = 0;
    if (f.platform >= 0 && foe.y > f.y + 60 && f.state !== 'crouch' && mode !== 'wait') { start([{ at: 0, btn: 0, x: 0, y: 1, hold: 2 }, { at: 2, btn: 0, x: 0, y: 1, hold: 2 }, { at: 4, btn: 0, x: 0, y: 1, hold: 2 }, { at: 6, btn: 0, x: 0, y: 1, hold: 2 }], 0); return play(); }
    if (foe.y < f.y - 120 && foe.grounded && dist < 260 && mode === 'press' && chance(0.03 + level * 0.02)) { start([{ at: 0, btn: Btn.JUMP, x: sign(dx), y: 0, hold: 10 }], sign(dx), 10); return play(); }

    const hitX = f.def.moves.ftilt.hits[0], reach = Math.abs(hitX.x2 ?? hitX.x) + hitX.r * 0.4 + 6;
    const hover = RANGE[f.char] + (foe.state === 'attack' ? 30 : 0);
    const gear = now - gearAt < 90;
    if (punish || (stunned && follow) || gear || mode === 'press') return moveTo(w, f, at.x - sign(dx) * reach, dist > 190 || punish);
    if (mode === 'wait') { if (novice) return pace(w, f); dir = 0; return stick(0); }
    const back = f.x - sign(dx) * 170;
    if (mode === 'back') {
      // Cornered: walk back in rather than hug the lip.
      if (Math.abs(back) > m.x2 - 60) { mode = 'press'; return stick(0); }
      return moveTo(w, f, back, grade >= 1.7);
    }
    return Math.abs(dist - hover) < 45 ? moveTo(w, f, f.x, false) : moveTo(w, f, at.x - sign(dx) * hover, dist > hover + 150);
  }
  const best = (list: Choice[]): Choice | null => { let b: Choice | null = null; for (const c of list) { c.u *= 1 + (rnd() - 0.5) * K.noise; if (!b || c.u > b.u) b = c; } return b; };

  function inAir(w: World, f: Fighter): InputFrame {
    const foe = eyes.snap, m = w.stage.main, at = eyes.at(8), dx = at.x - f.x;
    // Heading for the drop with nothing planned: steer back in.
    const landX = f.x + f.vx * clamp((m.y - f.y) / 9, 4, 40);
    if (offStage(w, f, -4) || (Math.abs(landX) > m.x2 - 20 && Math.abs(f.x) > m.x2 - 130)) {
      if (grade > 2.4 && now >= nextAct && offStage(w, foe, 10) && foe.state !== 'ledge' && Math.abs(f.x) < m.x2 + 200 && f.y < 60) {
        // Already out here with them: swing if it is free and there is still a way home.
        nextAct = now + 4;
        const o: Choice[] = []; airChoices(w, f, o);
        const c = best(o.filter((k) => k.seq[0].btn === Btn.ATTACK));
        if (c && c.u > 5 && chance(K.edge) && safeOut(w, f, c, f.def.moves[c.slot as MoveSlot])) { plan = null; return take(w, f, c); }
      }
      return recover(w, f);
    }
    plan = null;
    if (f.state === 'helpless') return stick(clamp(-f.x / 100, -1, 1));
    const d = defend(w, f);
    if (d) return d;
    const below = at.y > f.y + 60 && Math.abs(dx) < 170, danger = f.state === 'tumble' || (below && f.vy > 0 && foe.state !== 'attack' && f.damage > 40 && grade >= 1.7);
    if (now >= nextAct) {
      nextAct = now + Math.max(2, span(K.gap) * 0.6);
      if (wantsUltimate(w, f) && chance(0.35)) return tapNow(Btn.ULT);
      if (f.def.moves.dspecial.script === 'rewind' && danger && (f.cooldown.dspecial ?? 0) <= w.frame && (f.sold.dspecial ?? 0) <= w.frame && f.history[0]) {
        const g = f.history[0];
        if (!offStage(w, g, -40) && Math.hypot(g.x - at.x, g.y - at.y) > 230 && chance(K.defend * 0.5)) return tapNow(Btn.SPECIAL, 0, 1);
      }
      const list: Choice[] = []; airChoices(w, f, list); specials(w, f, list);
      const c = best(list.filter((k) => k.u > 0.5));
      if (c && chance(c.sure ? K.combo : K.attack)) {
        const land = f.x + c.drift * f.def.stats.airSpeed * 30;
        if (Math.abs(land) < m.x2 - 20 || safeOut(w, f, c, f.def.moves[c.slot as MoveSlot])) return take(w, f, c);
      }
      if (danger) {
        airDir = Math.abs(f.x) > 380 ? sign(-f.x) : -sign(dx || 1);
        if (!f.usedAirDodge && chance(K.defend * 0.15)) return tapNow(Btn.SHIELD, airDir, chance(0.5) ? 0.7 : 0);
        if (f.jumps > 0 && chance(K.defend * 0.12)) { start([{ at: 0, btn: Btn.JUMP, x: airDir, y: 0, hold: 3 }], airDir, 10); return play(); }
      } else airDir = Math.abs(dx) < 70 ? 0 : mode === 'back' ? -sign(dx) : sign(dx);
      fall = f.vy > -2 && chance(0.12 * level) && !danger;
    }
    if (fall && !f.fastfall && f.vy > -2) { fall = false; start([{ at: 0, btn: 0, x: 0, y: 1, hold: 2 }], airDir); return play(); }
    const to = f.x + airDir * 90;
    return stick(Math.abs(to) > m.x2 - 40 && to * airDir > 0 ? 0 : airDir);
  }

  const frozen = (w: World) => !!w.timestop;

  function decide(w: World, f: Fighter): InputFrame {
    const c = captive(w, f);
    if (c) return c;
    if (f.state === 'attack') return duringAttack(w, f);
    if (f.state === 'taunt') return f.sf >= G.taunt.cancel && !alone(w, f, 380) ? onGround(w, f) : stick(0);
    if (seq) return play();
    if (f.state === 'air' || f.state === 'tumble' || f.state === 'helpless' || (f.grounded && offStage(w, f))) return inAir(w, f);
    if (GROUND.has(f.state) || f.state === 'shield') { plan = null; return onGround(w, f); }
    if (f.state === 'shieldstun') { guardUntil = Math.max(guardUntil, now + 4 + rnd() * 10); return stick(0, 0, Btn.SHIELD); }
    return stick(0); // land, jumpsquat
  }

  return {
    think(w, id) {
      const f = w.fighters[id];
      const paused = w.phase !== 'fight' || !!w.cinematic || (!!w.timestop && w.timestop.owner !== id);
      if (!eyes.observe(w, id, !!w.cinematic) || paused) { if (w.phase !== 'fight') seq = null; return (lastOut = stick(0)); }
      eyes.still = !!w.timestop;
      now++; edges = w.stage.main;
      if (Math.abs(f.x - lastX) > 0.5 || !f.grounded) stillFor = 0; else stillFor++;
      lastX = f.x;
      // Enjoy the moment, now and then.
      if (showy && w.events.some((e) => e.t === 'ko' && e.by === id && e.f !== id) && chance(0.25)) gloat = now + 90;
      return (lastOut = decide(w, f));
    },
  };
}
