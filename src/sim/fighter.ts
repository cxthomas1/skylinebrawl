import { FIGHTERS, G } from '../data';
import { isThrow, releaseThrow } from './combat';
import { physics } from './physics';
import { MOVE_SCRIPTS } from './scripts';
import { Btn, type ActiveMove, type Fighter, type InputFrame, type MoveDef, type MoveSlot, type SpecialSlot, type World } from './types';
import { BUFFERED, CSTICK, DEG, aim, approach, clamp, consume, cue, emit, floorBelow, held, jumpSpeed, pressed, setState, sgn, slowOf } from './util';

// ───────────────────────────── input ─────────────────────────────

export function readInput(f: Fighter, inp: InputFrame): void {
  const prev = f.input;
  f.prevInput = prev;
  f.input = { x: inp.x, y: inp.y, cx: inp.cx, cy: inp.cy, buttons: inp.buttons };
  // Buffered presses do not go stale during hitstop.
  const age = f.hitstop > 0 ? 0 : 1;
  for (const b of BUFFERED) {
    const e = f.buf[b];
    if (b === Btn.SHIELD && inp.buttons & b && !(prev.buttons & b) && (f.state === 'hitstun' || f.state === 'tumble')) {
      // Mashing is not teching: a second press too soon after the first does not count.
      f.v.mash = (f.v.techAge ?? 99) < G.input.techLock ? 1 : 0; f.v.techAge = 0;
    }
    if (inp.buttons & b && !(prev.buttons & b)) { e.age = 0; e.x = inp.x; e.y = inp.y; } else e.age = Math.min(99, e.age + age);
  }
  f.v.techAge = Math.min(99, (f.v.techAge ?? 99) + age);
  const c = f.buf[CSTICK];
  const on = Math.abs(inp.cx) > 0.5 || Math.abs(inp.cy) > 0.5, was = Math.abs(prev.cx) > 0.5 || Math.abs(prev.cy) > 0.5;
  if (on && !was) { c.age = 0; c.x = inp.cx; c.y = inp.cy; } else c.age = Math.min(99, c.age + age);
  f.flickX = Math.abs(inp.x) < 0.3 ? 0 : prev.x * inp.x < 0 ? 1 : Math.min(99, f.flickX + 1);
  f.flickY = Math.abs(inp.y) < 0.3 ? 0 : prev.y * inp.y < 0 ? 1 : Math.min(99, f.flickY + 1);
}
const flicked = (f: Fighter) => f.flickX > 0 && f.flickX <= 3 && Math.abs(f.input.x) >= G.input.dashThreshold;
const anyPress = (f: Fighter) => BUFFERED.some((b) => f.buf[b].age === 0) || f.flickX === 1 || f.flickY === 1;

// ───────────────────────────── moves ─────────────────────────────

const SWING_WEIGHT: Partial<Record<MoveSlot, 0 | 1 | 2>> = { jab: 0, jab2: 0, dtilt: 0, nair: 0, fheavy: 2, uheavy: 2, dheavy: 2, dair: 2, ultimate: 2 };
const isAerial = (s: MoveSlot) => s === 'nair' || s === 'fair' || s === 'bair' || s === 'uair' || s === 'dair';
const isSpecial = (s: MoveSlot): s is SpecialSlot => s === 'nspecial' || s === 'sspecial' || s === 'uspecial' || s === 'dspecial';

export function startMove(w: World, f: Fighter, slot: MoveSlot, def: MoveDef = f.def.moves[slot], from = f.char): ActiveMove {
  interrupt(w, f, true);
  const m: ActiveMove = {
    slot, def, frame: 1, total: def.total, hits: def.hits, charge: 0, charging: false, connected: false,
    log: {}, airborne: !f.grounded, from, v: {},
  };
  f.move = m;
  setState(f, 'attack');
  if (isSpecial(slot) || slot === 'ultimate') emit(w, { t: 'special', f: f.id, slot, from, x: f.x, y: f.y - f.def.stats.height / 2 });
  MOVE_SCRIPTS[def.script ?? '']?.start?.(w, f, m);
  runMotion(f, m);
  return m;
}

/** Stop whatever the fighter is doing. `soft` keeps a grabbed opponent (throws). */
export function interrupt(w: World, f: Fighter, soft = false): void {
  if (f.move) { const m = f.move; f.move = null; MOVE_SCRIPTS[m.def.script ?? '']?.end?.(w, f, m, true); }
  if (!soft && f.grabId >= 0) forceRelease(w, f, true);
  f.ledgeSide = 0;
}

export function forceRelease(w: World, f: Fighter, pop: boolean): void {
  const o = f.grabId >= 0 ? w.fighters[f.grabId] : null;
  f.grabId = -1; f.grabTimer = 0;
  if (!o || o.grabId !== f.id) return;
  o.grabId = -1; o.grabTimer = 0;
  if (!pop) return;
  const lag = G.grab.releaseLag;
  for (const [p, q] of [[f, o], [o, f]] as const) {
    if (p.state !== 'held' && p.state !== 'hold' && !(p.state === 'attack' && p.move && isThrow(p.move.slot))) continue;
    p.move = null; p.v.regrab = G.grab.regrabLock;
    setState(p, p.grounded ? 'land' : 'air', lag);
    p.vx = -sgn(q.x - p.x) * 5;
    if (!p.grounded) p.vy = -4;
  }
}

function runMotion(f: Fighter, m: ActiveMove): void {
  for (const k of m.def.motion ?? []) {
    if (m.frame < k.at || m.frame > (k.to ?? k.at)) continue;
    if (k.only && (k.only === 'air') === f.grounded) continue;
    if (k.vx !== undefined) f.vx = k.vx * f.facing;
    if (k.vy !== undefined && !f.grounded) f.vy = k.vy;
  }
}

/** May this slot be used now? Handles sold moves and cooldowns, with a cue so a refused press is never silent. */
export function special(w: World, f: Fighter, slot: SpecialSlot): boolean {
  let def = f.def.moves[slot], from = f.char, real: SpecialSlot = slot;
  if ((f.sold[slot] ?? 0) > w.frame) { if (f.buf[Btn.SPECIAL].age <= 1) cue(w, 'soldout', f.id, f.x, f.y - 130); return false; }
  if (slot === 'nspecial' && f.owned && f.def.moves.nspecial.script === 'buy') {
    from = f.owned.from; real = f.owned.slot; def = FIGHTERS[from].moves[real];
  }
  const s = MOVE_SCRIPTS[def.script ?? ''];
  if ((f.cooldown[slot] ?? 0) > w.frame && !s?.ignoreCooldown?.(w, f)) { if (f.buf[Btn.SPECIAL].age <= 1) cue(w, 'cooldown', f.id, f.x, f.y - 130); return false; }
  if (s?.refuse?.(w, f)) { if (f.buf[Btn.SPECIAL].age <= 1) cue(w, 'cooldown', f.id, f.x, f.y - 130); return false; }
  if (slot === 'uspecial') {
    if (f.usedUp) return false;
    if (!f.grounded || onOwnStep(w, f)) f.usedUp = true;
  } else if (!(f.char === 'gavel' && slot === 'nspecial')) f.lastSpecial = slot;
  if (from !== f.char || real !== slot) { if (--f.owned!.uses <= 0) f.owned = null; }
  // A bought move must not lock the buyer's own special for long.
  if (def.cooldown) f.cooldown[slot] = w.frame + (from === f.char ? def.cooldown : Math.min(60, def.cooldown));
  const a = f.buf[Btn.SPECIAL];
  if (Math.abs(a.x) > 0.3) f.facing = sgn(a.x);
  startMove(w, f, slot, def, from);
  return true;
}

function specialSlot(f: Fighter): SpecialSlot {
  const a = aim(f, Btn.SPECIAL), t = G.input.tiltThreshold, ax = Math.abs(a.x), ay = Math.abs(a.y);
  if (a.y < -t && ay >= ax * 0.7) return 'uspecial';
  if (a.y > t && ay >= ax * 0.9) return 'dspecial';
  if (ax > t) { f.buf[Btn.SPECIAL].x = a.x; return 'sspecial'; }
  return 'nspecial';
}

// ───────────────────────────── what you can do ─────────────────────────────

function jumpFirst(f: Fighter): boolean {
  if (!pressed(f, Btn.JUMP)) return false;
  let oldest = -1;
  for (const b of [Btn.ATTACK, Btn.SPECIAL, Btn.HEAVY, CSTICK]) if (pressed(f, b)) oldest = Math.max(oldest, f.buf[b].age);
  return f.buf[Btn.JUMP].age >= oldest;
}

export function groundAction(w: World, f: Fighter): boolean {
  if (pressed(f, Btn.ULT) && f.meter >= 100) { consume(f, Btn.ULT); ultimate(w, f); return true; }
  if (jumpFirst(f)) { startJump(f); return true; }
  if (pressed(f, Btn.SPECIAL)) { const s = specialSlot(f); if (special(w, f, s)) { consume(f, Btn.SPECIAL); return true; } }
  if (pressed(f, Btn.GRAB)) { consume(f, Btn.GRAB); turnTo(f, f.buf[Btn.GRAB].x); startMove(w, f, 'grab'); return true; }
  for (const b of [Btn.HEAVY, CSTICK]) {
    if (!pressed(f, b)) continue;
    const a = aim(f, b); consume(f, b);
    if (a.y < -0.35 && Math.abs(a.y) >= Math.abs(a.x)) startMove(w, f, 'uheavy');
    else if (a.y > 0.35 && Math.abs(a.y) >= Math.abs(a.x)) startMove(w, f, 'dheavy');
    else { turnTo(f, a.x); startMove(w, f, 'fheavy'); }
    f.move!.v.c = b === CSTICK ? 1 : 0;
    return true;
  }
  if (pressed(f, Btn.ATTACK)) {
    const a = aim(f, Btn.ATTACK); consume(f, Btn.ATTACK);
    const running = f.state === 'run' || (f.state === 'dash' && f.sf > 5);
    if (a.y < -0.35 && Math.abs(a.y) >= Math.abs(a.x)) startMove(w, f, 'utilt');
    else if (a.y > 0.35 && Math.abs(a.y) >= Math.abs(a.x) * 0.8) startMove(w, f, 'dtilt');
    else if (running && (a.x * f.facing > 0.3 || Math.abs(a.x) < 0.3)) startMove(w, f, 'dash');
    else if (Math.abs(a.x) > 0.3) { turnTo(f, a.x); startMove(w, f, 'ftilt'); if (f.state === 'attack') f.vx *= 0.6; }
    else startMove(w, f, 'jab');
    return true;
  }
  if (pressed(f, Btn.JUMP)) { startJump(f); return true; }
  if (held(f, Btn.SHIELD) && f.shield > 6) {
    f.v.freshGuard = f.buf[Btn.SHIELD].age <= 2 ? 1 : 0;
    setState(f, 'shield'); emit(w, { t: 'shieldup', f: f.id });
    return true;
  }
  // Only from standing about, and only on a fresh press: never something that slips out of a mash.
  if (f.buf[Btn.TAUNT].age <= 2 && (f.state === 'idle' || f.state === 'walk' || f.state === 'crouch') && w.frame >= (f.v.tauntAt || 0)) {
    consume(f, Btn.TAUNT); f.v.taunts = (f.v.taunts || 0) + 1; f.v.tauntAt = w.frame + G.taunt.cooldown;
    setState(f, 'taunt', G.taunt.dur); emit(w, { t: 'taunt', f: f.id, n: f.v.taunts });
    return true;
  }
  return false;
}
function turnTo(f: Fighter, x: number): void { if (Math.abs(x) > 0.3) f.facing = sgn(x); }
/** Fresnel's own steps hold her up but do not refresh anything, or she could live off stage. */
export const onOwnStep = (w: World, f: Fighter) => f.grounded && f.platform >= 1000 && w.entities.some((e) => e.id === f.platform - 1000 && e.owner === f.id);
function startJump(f: Fighter): void { consume(f, Btn.JUMP); setState(f, 'jumpsquat', f.def.stats.jumpsquat); }

function ultimate(w: World, f: Fighter): void {
  f.meter = 0; f.stats.ults++;
  f.vx *= 0.2; if (!f.grounded) f.vy = 0;
  startMove(w, f, 'ultimate');
  w.cinematic = { owner: f.id, ticks: G.ultFreeze, total: G.ultFreeze };
  emit(w, { t: 'ult', f: f.id, from: f.char });
}

export function airAction(w: World, f: Fighter): boolean {
  if (pressed(f, Btn.ULT) && f.meter >= 100) { consume(f, Btn.ULT); ultimate(w, f); return true; }
  if (jumpFirst(f) && airJump(w, f)) return true;
  if (pressed(f, Btn.SPECIAL)) { const s = specialSlot(f); if (special(w, f, s)) { consume(f, Btn.SPECIAL); return true; } }
  // A mashed tech stays missed: it does not turn into a free air dodge.
  if (pressed(f, Btn.SHIELD) && !f.usedAirDodge && !(f.state === 'tumble' && f.v.mash)) { consume(f, Btn.SHIELD); airDodge(w, f); return true; }
  for (const b of [Btn.ATTACK, Btn.HEAVY, CSTICK]) {
    if (!pressed(f, b)) continue;
    const a = aim(f, b), ax = Math.abs(a.x), ay = Math.abs(a.y); consume(f, b);
    if (a.y < -0.35 && ay >= ax) startMove(w, f, 'uair');
    else if (a.y > 0.35 && ay >= ax) startMove(w, f, 'dair');
    else if (ax > 0.3) startMove(w, f, a.x * f.facing > 0 ? 'fair' : 'bair');
    else startMove(w, f, 'nair');
    return true;
  }
  return pressed(f, Btn.JUMP) && airJump(w, f);
}

function airJump(w: World, f: Fighter): boolean {
  const s = f.def.stats;
  if (f.coyote > 0) {
    consume(f, Btn.JUMP); f.coyote = 0; f.vy = -jumpSpeed(f, s.jump); f.fastfall = false; setState(f, 'air');
    emit(w, { t: 'jump', f: f.id, kind: 'ground', x: f.x, y: f.y });
    return true;
  }
  if (f.wallTouch && !f.usedWallJump) {
    consume(f, Btn.JUMP); f.usedWallJump = true;
    f.vx = -f.wallTouch * G.wallJump.vx; f.vy = -jumpSpeed(f, G.wallJump.height); f.facing = -f.wallTouch as 1 | -1;
    f.fastfall = false; setState(f, 'air'); f.v.jumped = 1;
    emit(w, { t: 'jump', f: f.id, kind: 'wall', x: f.x, y: f.y - 40 });
    return true;
  }
  if (f.jumps <= 0) return false;
  consume(f, Btn.JUMP); f.jumps--;
  f.vy = -jumpSpeed(f, s.airJump); f.fastfall = false;
  f.vx = Math.abs(f.input.x) > 0.3 ? f.input.x * Math.max(s.airSpeed * 0.95, Math.min(Math.abs(f.vx), s.airSpeed) * (f.vx * f.input.x > 0 ? 1 : 0)) : f.vx * 0.5;
  setState(f, 'air'); f.v.jumped = 1;
  emit(w, { t: 'jump', f: f.id, kind: 'air', x: f.x, y: f.y });
  return true;
}

function airDodge(w: World, f: Fighter): void {
  const d = G.dodge.air, l = Math.hypot(f.input.x, f.input.y);
  // Aimed: a one-per-airtime burst. Neutral: a long, safe dodge that keeps your momentum and costs landing lag.
  if (l > 0.3) { setState(f, 'airdodge', d.dur); f.usedAirDodge = true; f.fastfall = false; f.vx = (f.input.x / l) * d.speed; f.vy = (f.input.y / l) * d.speed; f.v.dodgeDir = 1; }
  else { setState(f, 'airdodge', G.dodge.airNeutral.dur); f.v.dodgeDir = 0; }
  emit(w, { t: 'dodge', f: f.id, x: f.x, y: f.y - 60 });
}

/** `mul` scales how fast you steer, `top` how fast you can go. */
export function airDrift(f: Fighter, mul = 1, top = 1): void {
  const s = f.def.stats, x = f.input.x, cap = s.airSpeed * top;
  if (Math.abs(x) > 0.15) {
    const target = x * cap;
    // Above top speed in the same direction: keep momentum, bleed slowly.
    if (Math.abs(f.vx) > cap && f.vx * x > 0) f.vx = approach(f.vx, target, s.airFriction * 1.5);
    else f.vx = approach(f.vx, target, s.airAccel * mul);
  } else f.vx = approach(f.vx, 0, s.airFriction);
}
export function fastFallCheck(w: World, f: Fighter): void {
  if (!f.fastfall && f.flickY > 0 && f.flickY <= 6 && f.input.y > 0.6 && f.vy > -2.5 && !f.grounded) {
    f.fastfall = true; f.vy = f.def.stats.fastFall; f.flickY = 7;
    emit(w, { t: 'fastfall', f: f.id, x: f.x, y: f.y - 60 });
  }
}

// ───────────────────────────── per-tick update ─────────────────────────────

export function updateFighter(w: World, f: Fighter): void {
  f.px = f.x; f.py = f.y;
  if (f.state === 'dead') { f.sf++; if (f.stocks > 0 && f.sf >= G.respawn.delay) respawn(w, f); return; }
  if (f.hitstop > 0) {
    f.hitstop--;
    if (f.stopVictim) sdi(w, f);
    if (f.hitstop === 0 && f.pending) release(w, f);
    return;
  }
  f.sf++;
  if (f.invuln > 0 && --f.invuln === 0) f.v.safe = 0;
  if (f.ledgeLock > 0) f.ledgeLock--;
  if (f.dropThrough > 0) f.dropThrough--;
  if (f.coyote > 0) f.coyote--;
  if (f.v.regrab > 0) f.v.regrab--;
  if (f.v.jumped > 0) f.v.jumped = f.v.jumped > 24 ? 0 : f.v.jumped + 1;
  if (f.comboTimer > 0 && --f.comboTimer === 0) { f.combo = 0; f.comboDamage = 0; }
  if (f.state !== 'shield' && f.state !== 'shieldstun' && f.state !== 'dizzy') f.shield = Math.min(G.shield.max, f.shield + G.shield.regen);

  const s = f.def.stats, inp = f.input;
  const slideStop = () => { f.vx = approach(f.vx, 0, s.friction); };
  if (f.v.hop > 0) lateHop(f);

  switch (f.state) {
    case 'idle': case 'walk': case 'dash': case 'run': case 'brake': case 'crouch':
      if (!f.grounded) { setState(f, 'air'); break; }
      if (f.state === 'idle' && f.sf <= f.dur) { slideStop(); break; }
      groundMove(w, f);
      break;
    case 'jumpsquat': {
      slideStop();
      const sp = f.buf[Btn.SPECIAL], hv = f.buf[Btn.HEAVY];
      if (pressed(f, Btn.SPECIAL) && aim(f, Btn.SPECIAL).y < -0.35 && sp.age <= 4 && special(w, f, 'uspecial')) { consume(f, Btn.SPECIAL); break; }
      if (pressed(f, Btn.HEAVY) && aim(f, Btn.HEAVY).y < -0.35 && hv.age <= 4) { consume(f, Btn.HEAVY); startMove(w, f, 'uheavy'); break; }
      if (pressed(f, Btn.GRAB)) { consume(f, Btn.GRAB); startMove(w, f, 'grab'); break; }
      if (f.sf >= f.dur) {
        f.vy = -jumpSpeed(f, held(f, Btn.JUMP) ? s.jump : s.shortHop);
        f.v.hop = held(f, Btn.JUMP) ? G.input.hopGrace : 0; f.v.hopY = f.y;
        const cap = Math.max(s.airSpeed, s.run * G.input.runJumpCarry);
        f.vx = clamp(f.vx + inp.x * s.airSpeed * 0.55, -cap, cap);
        if (!onOwnStep(w, f)) f.jumps = s.airJumps;
        f.grounded = false; f.coyote = 0;
        setState(f, 'air');
        emit(w, { t: 'jump', f: f.id, kind: 'ground', x: f.x, y: f.y });
        airAction(w, f);
      }
      break;
    }
    case 'air':
      if (f.grounded) { setState(f, 'idle'); break; }
      if (f.sf <= f.dur) { airDrift(f, 0.5); break; }
      if (airAction(w, f)) break;
      airDrift(f); fastFallCheck(w, f);
      break;
    case 'helpless': airDrift(f, 0.75, G.helplessDrift); fastFallCheck(w, f); break;
    case 'taunt':
      slideStop();
      if (!f.grounded) { setState(f, 'air'); break; }
      if (f.sf >= G.taunt.cancel) {
        if (Math.abs(inp.x) > G.input.tiltThreshold || inp.y > 0.6) { setState(f, 'idle'); groundMove(w, f); break; }
        if (groundAction(w, f)) break;
      }
      // Seen through to the end it pays a little. The free hit it offers is the price.
      if (f.sf >= f.dur) { f.meter = Math.min(100, f.meter + G.taunt.meter); setState(f, 'idle'); }
      break;
    case 'land': slideStop(); if (f.sf >= f.dur) { setState(f, 'idle'); groundMove(w, f); } break;
    case 'attack': updateAttack(w, f); return; // runs physics itself
    case 'shield': {
      slideStop();
      f.shield -= G.shield.drain;
      if (f.shield <= 0) { f.shield = 0; emit(w, { t: 'shieldbreak', f: f.id, x: f.x, y: f.y - 60 }); setState(f, 'dizzy', G.shield.breakStun); f.grounded = false; f.vy = -G.shield.breakPop; break; }
      if (pressed(f, Btn.JUMP)) { startJump(f); break; }
      if (pressed(f, Btn.GRAB) || pressed(f, Btn.ATTACK)) { consume(f, Btn.GRAB); consume(f, Btn.ATTACK); startMove(w, f, 'grab'); break; }
      if (pressed(f, Btn.SPECIAL) && aim(f, Btn.SPECIAL).y < -0.35 && special(w, f, 'uspecial')) { consume(f, Btn.SPECIAL); break; }
      if (pressed(f, Btn.HEAVY) && aim(f, Btn.HEAVY).y < -0.35) { consume(f, Btn.HEAVY); startMove(w, f, 'uheavy'); break; }
      if (flicked(f)) { dodgeRoll(w, f, sgn(inp.x)); break; }
      if (f.flickY > 0 && f.flickY <= 3 && inp.y > 0.7) { setState(f, 'spotdodge', G.dodge.spot.dur); f.flickY = 9; emit(w, { t: 'dodge', f: f.id, x: f.x, y: f.y - 60 }); break; }
      if (!held(f, Btn.SHIELD) && f.sf >= 3) setState(f, 'idle', G.shield.drop);
      break;
    }
    case 'shieldstun': slideStop(); if (f.sf >= f.dur) { f.v.freshGuard = 0; setState(f, held(f, Btn.SHIELD) ? 'shield' : 'idle', held(f, Btn.SHIELD) ? 0 : 3); f.sf = held(f, Btn.SHIELD) ? 9 : 0; } break;
    case 'dizzy':
      slideStop();
      if (anyPress(f)) f.dur -= 4;
      if (f.grounded && f.sf >= f.dur) { f.shield = G.shield.afterBreak; setState(f, 'idle'); }
      break;
    case 'spotdodge': slideStop(); window(f, G.dodge.spot.from, G.dodge.spot.to); if (f.sf >= f.dur) setState(f, 'idle'); break;
    case 'roll': rollMove(f, G.dodge.roll.dist, G.dodge.roll.from, G.dodge.roll.to); if (f.sf >= f.dur) { f.vx = 0; setState(f, 'idle'); } break;
    case 'airdodge': {
      const d = G.dodge.air, n = G.dodge.airNeutral;
      if (!f.v.dodgeDir) { window(f, n.from, n.to); airDrift(f, 0.85); fastFallCheck(w, f); } else {
        window(f, d.from, d.to);
        if (f.sf <= d.drive) { f.vx *= 0.9; f.vy *= 0.9; } else airDrift(f, 0.6);
      }
      // The aimed burst is a commitment out there: spend it and miss the roof, and you are falling.
      if (f.sf >= f.dur) setState(f, f.v.dodgeDir && G.dodge.air.strand && offRoof(w, f) ? 'helpless' : 'air');
      break;
    }
    case 'hold': updateHold(w, f); break;
    case 'held': updateHeld(w, f); return;
    case 'hitstun': updateStun(w, f); return;
    case 'tumble':
      if (f.grounded) { setState(f, 'idle'); break; }
      if (airAction(w, f)) break;
      airDrift(f, 0.8); fastFallCheck(w, f);
      if (f.flickX === 1 && f.sf > 4) setState(f, 'air');
      break;
    case 'knockdown': {
      f.vx = approach(f.vx, 0, 0.6);
      const d = G.down;
      if (!f.grounded) { setState(f, 'tumble'); break; }
      if (f.sf < d.min) break;
      if (pressed(f, Btn.ATTACK) || pressed(f, Btn.HEAVY)) { consume(f, Btn.ATTACK); consume(f, Btn.HEAVY); getUpMove(w, f, 'getupattack'); break; }
      if (Math.abs(inp.x) > 0.6) { setState(f, 'getuproll', d.roll); f.v.rollDir = sgn(inp.x); break; }
      if (inp.y < -0.5 || pressed(f, Btn.JUMP) || held(f, Btn.SHIELD) || f.sf >= d.max) { consume(f, Btn.JUMP); setState(f, 'getup', d.getup); }
      break;
    }
    case 'getup': slideStop(); window(f, 0, G.down.getupInv); if (f.sf >= f.dur) setState(f, 'idle'); break;
    case 'getuproll': rollMove(f, G.down.rollDist, 0, G.down.rollInv); if (f.sf >= f.dur) { f.vx = 0; setState(f, 'idle'); } break;
    case 'tech': slideStop(); window(f, 0, G.down.techInv); if (f.sf >= f.dur) setState(f, 'idle'); break;
    case 'techroll': rollMove(f, G.down.techRollDist, 0, G.down.techRollInv); if (f.sf >= f.dur) { f.vx = 0; setState(f, 'idle'); } break;
    case 'ledge': updateLedge(w, f); return;
    case 'ledgeclimb': case 'ledgeroll': climb(w, f); return;
    case 'reel': if (f.sf > 70) { setState(f, f.grounded ? 'idle' : 'air'); f.vx = 0; } return;
    case 'respawn':
      f.vx = f.vy = 0; f.invuln = 2;
      if (f.sf >= G.respawn.hover || (f.sf > 18 && (Math.abs(inp.x) > 0.5 || Math.abs(inp.y) > 0.5 || anyPress(f)))) {
        setState(f, 'air'); f.invuln = G.respawn.invuln; f.v.safe = 1; f.jumps = s.airJumps; f.grounded = false;
        airAction(w, f);
      }
      return;
    case 'win': case 'lose': slideStop(); break;
  }
  physics(w, f);
}

const offRoof = (w: World, f: Fighter) => f.x <= w.stage.main.x1 || f.x >= w.stage.main.x2 || f.y > w.stage.main.y;
/** Short hop or full jump is settled a few ticks after take-off, so an ordinary tap is short. Letting go in time gives the exact short height. */
function lateHop(f: Fighter): void {
  f.v.hop--;
  const aerial = f.state === 'attack' && !!f.move && isAerial(f.move.slot);
  if (f.grounded || f.vy >= 0 || (f.state !== 'air' && !aerial)) { f.v.hop = 0; return; }
  if (held(f, Btn.JUMP)) return;
  f.v.hop = 0;
  f.vy = -Math.min(-f.vy, jumpSpeed(f, Math.max(8, f.def.stats.shortHop - (f.v.hopY - f.y))));
}

const window = (f: Fighter, a: number, b: number) => { if (f.sf >= a && f.sf <= b) f.invuln = Math.max(f.invuln, 1); };

function groundMove(w: World, f: Fighter): void {
  const s = f.def.stats, x = f.input.x, y = f.input.y, ax = Math.abs(x), I = G.input;
  if (groundAction(w, f)) return;
  if (y > 0.6 && ax < 0.7) {
    if (f.state !== 'crouch') setState(f, 'crouch');
    f.vx = approach(f.vx, 0, s.friction);
    if (f.platform !== -1 && y > 0.7 && f.flickY >= I.dropDelay && f.flickY < I.dropDelay + 5) {
      f.dropThrough = 8; f.grounded = false; f.y += 3; f.vy = 3; f.flickY = 20; setState(f, 'air');
    }
    return;
  }
  const wantDash = ax >= I.dashThreshold && !held(f, Btn.WALK) && !(f.state === 'walk' && f.flickX > 4);
  switch (f.state) {
    case 'dash':
      if (wantDash && x * f.facing < 0) { startDash(w, f, sgn(x)); return; }
      if (f.sf >= s.dashFrames) { setState(f, ax > 0.4 ? 'run' : 'brake'); return; }
      f.vx = f.facing * (s.dash + (s.run - s.dash) * (f.sf / s.dashFrames)) * (ax > 0.4 ? 1 : 0.82);
      return;
    case 'run':
      if (ax > 0.4 && x * f.facing > 0) f.vx = approach(f.vx, f.facing * s.run, s.accel);
      else setState(f, 'brake');
      return;
    case 'brake':
      f.vx = approach(f.vx, 0, s.friction * 1.3);
      if (wantDash && f.sf >= (x * f.facing < 0 ? 5 : 2)) { startDash(w, f, sgn(x)); return; }
      if (f.sf >= 9) setState(f, 'idle');
      return;
    default:
      if (wantDash) { startDash(w, f, sgn(x)); return; }
      if (ax > 0.2) {
        if (f.state !== 'walk') setState(f, 'walk');
        f.facing = sgn(x);
        f.vx = approach(f.vx, x * s.walk, s.accel);
      } else {
        if (f.state !== 'idle') setState(f, 'idle');
        f.vx = approach(f.vx, 0, s.friction);
      }
  }
}
function startDash(w: World, f: Fighter, dir: 1 | -1): void {
  f.facing = dir; setState(f, 'dash'); f.vx = dir * f.def.stats.dash;
  emit(w, { t: 'dash', f: f.id, x: f.x, y: f.y });
}

function dodgeRoll(w: World, f: Fighter, dir: 1 | -1): void {
  setState(f, 'roll', G.dodge.roll.dur); f.v.rollDir = dir; f.flickX = 9;
  emit(w, { t: 'dodge', f: f.id, x: f.x, y: f.y - 60 });
}
function rollMove(f: Fighter, dist: number, from: number, to: number): void {
  window(f, from, to);
  const t = f.sf / f.dur, dir = f.v.rollDir || 1;
  // Quick start, soft end; integrates to `dist`.
  f.vx = dir * (dist / f.dur) * Math.max(0, 1.7 - 1.4 * t);
  if (f.sf === f.dur - 1) f.facing = -dir as 1 | -1;
}

function updateAttack(w: World, f: Fighter): void {
  const m = f.move!, d = m.def, s = f.def.stats, script = MOVE_SCRIPTS[d.script ?? ''];
  if (d.charge && m.frame === d.charge.at) {
    const holding = m.v.c ? Math.abs(f.input.cx) > 0.5 || Math.abs(f.input.cy) > 0.5 : held(f, Btn.HEAVY);
    m.v.ch = m.v.ch || 0;
    if (holding && m.v.ch < d.charge.max) {
      if (m.v.ch === 0) emit(w, { t: 'charge', f: f.id });
      m.v.ch++; m.charging = true; m.charge = m.v.ch / d.charge.max;
      f.vx = approach(f.vx, 0, s.friction);
      physics(w, f);
      return;
    }
    m.charging = false;
  }
  m.frame++;
  if (f.grounded) f.vx = approach(f.vx, 0, s.friction * 0.8);
  else if (isAerial(m.slot)) { airDrift(f, 0.92); fastFallCheck(w, f); } else airDrift(f, 0.45, m.slot === 'uspecial' ? G.helplessDrift : 1);
  // Turn a special around during its first frames.
  if (isSpecial(m.slot) && m.frame <= 4 && f.input.x * f.facing < -0.5 && !m.v.turned) { f.facing = -f.facing as 1 | -1; m.v.turned = 1; if (m.slot !== 'uspecial') f.vx = -f.vx; }
  runMotion(f, m);
  script?.frame?.(w, f, m);
  if (f.move !== m || f.state !== 'attack') return; // the script took over
  if (d.invuln && m.frame >= d.invuln.from && m.frame <= d.invuln.to) f.invuln = Math.max(f.invuln, 1);
  if (m.hits.length && m.frame === m.hits[0].from) emit(w, { t: 'swing', f: f.id, slot: m.slot, from: m.from, weight: SWING_WEIGHT[m.slot] ?? 1 });
  if (isThrow(m.slot)) throwPose(w, f, m);

  if ((m.slot === 'jab' || m.slot === 'jab2') && m.frame >= (d.params?.chain ?? 8) && pressed(f, Btn.ATTACK) && f.grounded) {
    const a = aim(f, Btn.ATTACK);
    if (Math.abs(a.y) < 0.4 && a.x * f.facing > -0.3) { consume(f, Btn.ATTACK); startMove(w, f, m.slot === 'jab' ? 'jab2' : 'jab3'); physics(w, f); return; }
  }
  if (m.frame > m.total) { finishMove(w, f); physics(w, f); return; }
  if (d.cancel && m.frame >= d.cancel && !isThrow(m.slot)) {
    if (f.grounded ? groundAction(w, f) : airAction(w, f)) { physics(w, f); return; }
  }
  physics(w, f);
}

export function finishMove(w: World, f: Fighter): void {
  const m = f.move; f.move = null;
  if (m) MOVE_SCRIPTS[m.def.script ?? '']?.end?.(w, f, m, false);
  if (f.grabId >= 0) forceRelease(w, f, false);
  if (f.grounded) { setState(f, 'idle'); groundMove(w, f); } else setState(f, m?.def.helpless ? 'helpless' : 'air');
}
function getUpMove(w: World, f: Fighter, slot: MoveSlot): void { startMove(w, f, slot); f.invuln = Math.max(f.invuln, 1); }

function updateHold(w: World, f: Fighter): void {
  const v = f.grabId >= 0 ? w.fighters[f.grabId] : null;
  f.vx = approach(f.vx, 0, f.def.stats.friction);
  if (!v || v.state !== 'held') { f.grabId = -1; setState(f, 'idle'); return; }
  if (f.v.pummel > 0) f.v.pummel--;
  if (--f.grabTimer <= 0) { forceRelease(w, f, true); return; }
  if (f.sf < 6) return;
  const x = f.input.x, y = f.input.y;
  let slot: MoveSlot | null = null;
  if (Math.abs(y) > 0.5 && Math.abs(y) >= Math.abs(x)) slot = y < 0 ? 'uthrow' : 'dthrow';
  else if (Math.abs(x) > 0.5) slot = x * f.facing > 0 ? 'fthrow' : 'bthrow';
  // A direction still held from the dash-in must be re-pressed, unless they keep holding it.
  if (slot && (f.flickX < 12 || f.flickY < 12 || f.sf > 14)) { f.v.pummel = 0; startMove(w, f, slot); return; }
  if ((pressed(f, Btn.ATTACK) || pressed(f, Btn.GRAB)) && !(f.v.pummel > 0)) {
    consume(f, Btn.ATTACK); consume(f, Btn.GRAB);
    f.v.pummel = G.grab.pummelEvery;
    const h = f.def.moves.pummel.hits[0];
    v.damage = Math.round((v.damage + h.dmg) * 10) / 10; f.stats.dealt += h.dmg; v.stats.taken += h.dmg; f.meter = Math.min(100, f.meter + h.dmg);
    emit(w, { t: 'hit', x: v.x, y: v.y - 60, by: f.id, to: v.id, dmg: h.dmg, launch: 0, angle: 0, fx: h.fx ?? 'blunt', stop: 0, big: false, slot: 'pummel', projectile: false });
  }
}
function updateHeld(w: World, f: Fighter): void {
  const a = f.grabId >= 0 ? w.fighters[f.grabId] : null;
  if (!a || a.grabId !== f.id || (a.state !== 'hold' && !(a.state === 'attack' && a.move && isThrow(a.move.slot)))) {
    f.grabId = -1; setState(f, f.grounded ? 'idle' : 'air'); return;
  }
  if (anyPress(f)) a.grabTimer -= G.grab.mash;
  if (a.state === 'hold') { f.x = a.x + a.facing * (a.def.stats.width * 0.5 + f.def.stats.width * 0.5 + 6); f.y = a.y; f.grounded = a.grounded; f.platform = a.platform; }
}
function throwPose(w: World, f: Fighter, m: ActiveMove): void {
  const v = f.grabId >= 0 ? w.fighters[f.grabId] : null;
  const rel = m.def.release ?? 10;
  if (!v || v.state !== 'held') return;
  const t = clamp(m.frame / rel, 0, 1), e = t * t, gap = f.def.stats.width * 0.5 + v.def.stats.width * 0.5 + 6;
  const tx = m.slot === 'bthrow' ? -gap : m.slot === 'uthrow' ? 8 : m.slot === 'dthrow' ? gap * 0.8 : gap * 1.1;
  const ty = m.slot === 'uthrow' ? -70 : m.slot === 'bthrow' ? -Math.sin(t * Math.PI) * 60 : m.slot === 'dthrow' ? -Math.sin(t * Math.PI) * 40 : 0;
  v.x = f.x + f.facing * (gap + (tx - gap) * e); v.y = f.y + ty;
  if (m.frame >= rel) releaseThrow(w, f);
}

// ───────────────────────────── being hit ─────────────────────────────

function sdi(w: World, f: Fighter): void {
  if ((f.v.sdi || 0) >= G.launch.sdiMax || (f.flickX !== 1 && f.flickY !== 1)) return;
  const l = Math.hypot(f.input.x, f.input.y);
  if (l < 0.5) return;
  f.v.sdi = (f.v.sdi || 0) + 1;
  f.x += (f.input.x / l) * G.launch.sdiStep;
  if (!f.grounded) {
    const floor = floorBelow(w, f.x, f.y);
    f.y += (f.input.y / l) * G.launch.sdiStep * (f.input.y > 0 ? 0.5 : 1);
    if (floor !== null) f.y = Math.min(f.y, floor - 0.5);
  }
}

/** Hitstop is over: apply DI and go. */
function release(w: World, f: Fighter): void {
  const p = f.pending!, L = G.launch;
  f.pending = null; f.stopVictim = false;
  let ux = Math.cos(p.angle * DEG) * p.dir, uy = -Math.sin(p.angle * DEG);
  const l = Math.hypot(f.input.x, f.input.y);
  if (l > 0.3 && p.launch > 6 && !p.link) {
    const k = clamp((ux * f.input.y - uy * f.input.x) / Math.max(1, l), -1, 1) * L.diMax * DEG;
    const c = Math.cos(k), s = Math.sin(k);
    [ux, uy] = [ux * c - uy * s, ux * s + uy * c];
  }
  f.kx = ux * p.launch; f.ky = uy * p.launch;
  f.launched = p.launch; f.v.rush = 0; f.v.bounced = 0;
  if (f.grounded) {
    if (-f.ky > L.liftOff || p.launch >= L.tumbleAt) { f.grounded = false; if (f.ky > -L.liftOff) f.ky = -L.liftOff; } else f.ky = 0;
  }
  setState(f, 'hitstun', p.stun);
  f.facing = Math.abs(f.kx) > 1 ? (-sgn(f.kx) as 1 | -1) : f.facing;
  emit(w, { t: 'launch', f: f.id, launch: p.launch, angle: p.angle });
}

function updateStun(w: World, f: Fighter): void {
  const L = G.launch;
  let steps = 1;
  if (f.launched >= L.tumbleAt) {
    // Big launches play their first moments fast-forward: more violent, same distance.
    f.v.rush = (f.v.rush || 0) + L.rush * clamp((f.launched - L.tumbleAt) / 14, 0, 1) * Math.max(0, 1 - f.sf / Math.max(1, f.dur));
    if (f.v.rush >= 1) { f.v.rush -= 1; steps = 2; }
  }
  while (steps-- > 0 && f.state === 'hitstun') {
    if (steps > 0) f.sf++;
    if (f.sf >= f.dur) {
      if (f.grounded) setState(f, 'idle');
      else setState(f, f.launched >= L.tumbleAt ? 'tumble' : 'air');
      if ((f.state as string) === 'air') airAction(w, f);
    }
    if (f.grounded) f.vx = approach(f.vx, 0, f.def.stats.friction);
    physics(w, f);
  }
}

// ───────────────────────────── ledge ─────────────────────────────

/** Where the feet are while hanging. */
export function hangPos(w: World, f: Fighter, side: -1 | 1): { x: number; y: number } {
  const m = w.stage.main;
  return { x: (side < 0 ? m.x1 : m.x2) + side * f.def.stats.width * 0.42, y: m.y + f.def.stats.height * 0.98 };
}

export function grabLedge(w: World, f: Fighter, side: -1 | 1): boolean {
  if (f.ledgeGrabs >= G.ledge.grabs) return false;
  const occ = w.fighters.find((o) => o !== f && o.state === 'ledge' && o.ledgeSide === side);
  if (occ) {
    occ.ledgeSide = 0; occ.ledgeLock = 34; occ.invuln = 0; setState(occ, 'air', 8);
    occ.vx = side * G.ledge.trumpPop; occ.vy = -G.ledge.trumpPop;
  }
  if (f.move) { const m = f.move; f.move = null; MOVE_SCRIPTS[m.def.script ?? '']?.end?.(w, f, m, true); }
  const p = hangPos(w, f, side), s = f.def.stats;
  setState(f, 'ledge');
  f.x = p.x; f.y = p.y; f.vx = f.vy = f.kx = f.ky = 0;
  f.facing = -side as 1 | -1; f.ledgeSide = side; f.grounded = false; f.fastfall = false;
  // Long trips and healthy fighters earn a safer grab; none at all on a regrab.
  const L = G.ledge;
  f.invuln = f.ledgeGrabs === 0 ? Math.round(clamp(L.invuln - L.invulnPct * f.damage + L.invulnAir * (f.v.airTime || 0), L.invulnMin, L.invulnMax)) : 0;
  f.ledgeGrabs++;
  f.jumps = s.airJumps; f.usedUp = false; f.usedAirDodge = false; f.usedWallJump = false;
  emit(w, { t: 'ledge', f: f.id, x: side < 0 ? w.stage.main.x1 : w.stage.main.x2, y: w.stage.main.y });
  return true;
}

export function tryLedge(w: World, f: Fighter): void {
  const m = f.move;
  const canState = f.state === 'air' || f.state === 'helpless' || f.state === 'tumble' || (f.state === 'attack' && m && m.def.ledgeFrom && m.frame >= m.def.ledgeFrom);
  if (!canState || f.ledgeLock > 0 || f.grounded || f.input.y > 0.6) return;
  if (f.vy + f.ky < -1 && !(m?.def.ledgeFrom)) return;
  const L = G.ledge, main = w.stage.main, head = f.y - f.def.stats.height;
  for (const side of [-1, 1] as const) {
    const out = (f.x - (side < 0 ? main.x1 : main.x2)) * side; // distance outside the wall
    if (out < -4 || out > L.reach + f.def.stats.width / 2) continue;
    if (f.input.x * side > 0.6 && (f.state === 'air' || f.state === 'tumble')) continue; // steering away on purpose
    if (f.y < main.y + L.above || head > main.y + L.below) continue;
    if (grabLedge(w, f, side)) return;
  }
}

function updateLedge(w: World, f: Fighter): void {
  const L = G.ledge, side = f.ledgeSide as -1 | 1, x = f.input.x, y = f.input.y, s = f.def.stats;
  const drop = (lock: number) => { f.ledgeSide = 0; f.ledgeLock = lock; f.invuln = 0; setState(f, 'air'); f.vy = 0; };
  if (f.sf < L.delay) return;
  if (pressed(f, Btn.JUMP)) {
    consume(f, Btn.JUMP); drop(L.lock); f.invuln = 8;
    f.x = (side < 0 ? w.stage.main.x1 : w.stage.main.x2) + side * (s.width * 0.42 + 2);
    f.vy = -jumpSpeed(f, s.height + s.jump * 0.92); f.vx = -side * 2;
    emit(w, { t: 'jump', f: f.id, kind: 'ground', x: f.x, y: f.y - s.height });
    return;
  }
  if (pressed(f, Btn.ATTACK) || pressed(f, Btn.HEAVY)) {
    consume(f, Btn.ATTACK); consume(f, Btn.HEAVY);
    f.x = (side < 0 ? w.stage.main.x1 : w.stage.main.x2) - side * 30; f.y = w.stage.main.y; f.grounded = true; f.platform = -1; f.ledgeSide = 0;
    startMove(w, f, 'ledgeattack'); if (f.ledgeGrabs <= 1) f.invuln = Math.max(f.invuln, 1);
    f.ledgeGrabs = 0;
    return;
  }
  if (pressed(f, Btn.SHIELD) || pressed(f, Btn.GRAB)) { consume(f, Btn.SHIELD); consume(f, Btn.GRAB); setState(f, 'ledgeroll', L.roll); return; }
  const fresh = f.sf > 16 || f.flickX <= 6 || f.flickY <= 6;
  if (fresh && (y < -0.5 || x * -side > 0.6)) { setState(f, 'ledgeclimb', L.climb); return; }
  if (fresh && y > 0.5) { drop(L.lock); return; }
  if (fresh && x * side > 0.6) { drop(L.lock); f.vx = side * 3; return; }
  if (f.sf >= L.max) drop(70);
}

function climb(w: World, f: Fighter): void {
  const L = G.ledge, roll = f.state === 'ledgeroll', side = f.ledgeSide as -1 | 1, m = w.stage.main, t = f.sf / f.dur;
  if (f.sf <= (roll ? L.rollInv : L.climbInv)) f.invuln = Math.max(f.invuln, 1);
  const from = hangPos(w, f, side), edge = side < 0 ? m.x1 : m.x2, end = edge - side * (roll ? L.rollDist : 44);
  // Up first, then in.
  const up = clamp(t / (roll ? 0.35 : 0.6), 0, 1), inn = clamp((t - 0.2) / 0.8, 0, 1);
  f.y = from.y + (m.y - from.y) * (1 - (1 - up) * (1 - up));
  f.x = from.x + (end - from.x) * inn * inn * (3 - 2 * inn);
  if (f.sf >= f.dur) {
    f.x = end; f.y = m.y; f.grounded = true; f.platform = -1; f.ledgeSide = 0; f.vx = f.vy = 0; f.ledgeGrabs = 0;
    f.jumps = f.def.stats.airJumps;
    setState(f, 'idle');
  }
}

// ───────────────────────────── stocks ─────────────────────────────

export function respawn(w: World, f: Fighter): void {
  const r = w.stage.respawn;
  f.x = f.px = r.x + [-90, 90, -270, 270][f.id % 4]; f.y = f.py = r.y;
  f.vx = f.vy = f.kx = f.ky = 0; f.damage = 0; f.shield = G.shield.max; f.hitstop = 0; f.pending = null;
  f.jumps = f.def.stats.airJumps; f.usedUp = f.usedAirDodge = f.usedWallJump = false; f.ledgeGrabs = 0; f.ledgeSide = 0;
  f.grounded = false; f.fastfall = false; f.history = []; f.facing = f.x < 0 ? 1 : -1; f.stale = [];
  f.combo = 0; f.comboDamage = 0; f.comboTimer = 0;
  setState(f, 'respawn'); f.v.safe = 1;
  emit(w, { t: 'respawn', f: f.id, x: f.x, y: f.y });
}
