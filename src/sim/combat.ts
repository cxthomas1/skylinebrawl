import { G } from '../data';
import { breakEntity, isProjectile } from './entities';
import { forceRelease, interrupt } from './fighter';
import { MOVE_SCRIPTS } from './scripts';
import type { ActiveMove, Entity, Fighter, HitDef, HitFx, MoveSlot, World } from './types';
import { DEG, boostOf, clamp, cue, emit, setState, sgn } from './util';

export interface Capsule { ax: number; ay: number; bx: number; by: number; r: number }

/** The hurtbox, as a capsule in world space. */
export function hurtbox(f: Fighter): Capsule {
  const s = f.def.stats;
  if (f.state === 'knockdown') {
    const r = s.width * 0.36, half = s.height * 0.34;
    return { ax: f.x - half, ay: f.y - r, bx: f.x + half, by: f.y - r, r };
  }
  let h = s.height;
  const slot = f.state === 'attack' ? f.move?.slot : undefined;
  if (f.state === 'crouch' || f.state === 'roll' || f.state === 'techroll' || f.state === 'getuproll') h *= 0.66;
  else if (slot === 'dtilt' || slot === 'dheavy') h *= 0.76;
  else if (f.state === 'land' || f.state === 'jumpsquat' || f.state === 'shield') h *= 0.9;
  const r = s.width / 2;
  return { ax: f.x, ay: f.y - r, bx: f.x, by: f.y - Math.max(h - r, r + 1), r };
}

/** Squared distance between two segments. */
function segDist2(p1x: number, p1y: number, q1x: number, q1y: number, p2x: number, p2y: number, q2x: number, q2y: number): number {
  const d1x = q1x - p1x, d1y = q1y - p1y, d2x = q2x - p2x, d2y = q2y - p2y, rx = p1x - p2x, ry = p1y - p2y;
  const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
  let s = 0, t = 0;
  if (a <= 1e-6 && e <= 1e-6) return rx * rx + ry * ry;
  if (a <= 1e-6) t = clamp(f / e, 0, 1);
  else {
    const c = d1x * rx + d1y * ry;
    if (e <= 1e-6) s = clamp(-c / a, 0, 1);
    else {
      const b = d1x * d2x + d1y * d2y, den = a * e - b * b;
      s = den > 1e-6 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  const dx = p1x + d1x * s - (p2x + d2x * t), dy = p1y + d1y * s - (p2y + d2y * t);
  return dx * dx + dy * dy;
}

/** Hitbox centre at a frame, relative to the feet, facing right. */
export function hitPos(h: HitDef, frame: number): { x: number; y: number } {
  if (h.x2 === undefined && h.y2 === undefined) return { x: h.x, y: h.y };
  const t = h.to > h.from ? clamp((frame - h.from) / (h.to - h.from), 0, 1) : 1;
  return { x: h.x + ((h.x2 ?? h.x) - h.x) * t, y: h.y + ((h.y2 ?? h.y) - h.y) * t };
}

/** Knockback before weight-independent modifiers. The one formula everything uses. */
export function launchSpeed(kb: number, kbg: number, percent: number, weight: number): number {
  return Math.min(G.launch.maxLaunch, ((kb + (kbg * percent) / 100) * 200) / (100 + weight));
}
export const hitstopFor = (dmg: number, mul = 1) =>
  mul === 0 ? 0 : Math.round(clamp((G.hitstop.base + dmg * G.hitstop.perDmg) * mul, G.hitstop.min * Math.min(1, mul), G.hitstop.max));

export function staleMul(f: Fighter, slot: MoveSlot): number {
  let n = 0;
  for (const s of f.stale) if (s === slot) n++;
  return Math.max(G.stale.min, 1 - n * G.stale.perRepeat);
}

export function addMeter(f: Fighter, v: number): void { f.meter = clamp(f.meter + v, 0, 100); }

export interface Strike {
  att: Fighter;
  ent: Entity | null;
  hit: HitDef;
  vic: Fighter;
  x: number; y: number;
  dir: 1 | -1;
  slot: MoveSlot;
  dmgMul: number;
  kbMul: number;
}

/** Land one hit on one fighter: guard, armor, stances, damage, launch. Returns what happened. */
export function strike(w: World, s: Strike): 'hit' | 'guard' | 'armor' | 'none' {
  const { att, ent, hit, vic, x, y, dir, slot } = s;
  if (vic.state === 'dead' || vic.invuln > 0) return 'none';
  const wind = hit.type === 'wind';
  const stale = slot === 'ultimate' || ent?.kind === 'echo' ? 1 : staleMul(att, slot);
  const dmg = Math.round(hit.dmg * s.dmgMul * stale * 10) / 10;

  // Stances such as Reserve Price may eat the hit.
  const vm = vic.move;
  if (vm && !wind && MOVE_SCRIPTS[vm.def.script ?? '']?.incoming?.(w, vic, vm, { ...s, dmg })) return 'guard';

  if (!wind && (vic.state === 'shield' || vic.state === 'shieldstun')) {
    const stop = hitstopFor(dmg, (hit.stop ?? 1) * 0.8);
    if (vic.state === 'shield' && vic.sf <= G.shield.parry && vic.v.freshGuard) {
      emit(w, { t: 'parry', x, y, by: att.id, to: vic.id });
      vic.hitstop = 6; vic.stopVictim = false;
      vic.invuln = Math.max(vic.invuln, 3); // a perfect guard covers you against a second attacker too
      setState(vic, 'idle');
      addMeter(vic, 4);
      if (!ent) { att.hitstop = 6 + G.shield.parryPunish; if (!att.pending) att.stopVictim = false; } else ent.hitstop = 6;
      return 'guard';
    }
    vic.shield -= dmg * G.shield.perDmg * (hit.shield ?? 1);
    vic.stats.shields++;
    emit(w, { t: 'shieldhit', x, y, by: att.id, to: vic.id, dmg });
    vic.vx = dir * (2.4 + dmg * G.shield.push);
    if (!ent) {
      att.hitstop = Math.max(att.hitstop, stop); if (!att.pending) att.stopVictim = false;
      if (att.grounded) att.vx -= dir * (1 + dmg * 0.14);
    } else ent.hitstop = Math.min(4, stop);
    vic.hitstop = stop; vic.stopVictim = false;
    if (vic.shield <= 0) breakShield(w, vic);
    else setState(vic, 'shieldstun', Math.round(G.shield.stunBase + dmg * G.shield.stunPerDmg));
    return 'guard';
  }

  const pctAfter = vic.damage + dmg;
  // Repeating a move costs damage first and only a little of its knockback, so a finisher still finishes.
  let launch = launchSpeed(hit.kb, hit.kbg * (1 - (1 - stale) * G.stale.kbShare), pctAfter, vic.def.stats.weight) * s.kbMul;
  if (vic.move?.charging) launch *= G.launch.chargePenalty;
  if (vic.state === 'crouch') launch *= G.launch.crouchCancel;

  if (wind) { vic.kx += Math.cos(hit.angle * DEG) * dir * hit.kb * 0.2; if (!vic.grounded) vic.ky -= Math.sin(hit.angle * DEG) * hit.kb * 0.2; return 'none'; }

  const frozen = w.timestop && w.timestop.owner !== vic.id;
  const comboing = frozen || vic.hitstop > 0 || vic.state === 'hitstun' || vic.state === 'held' || vic.state === 'reel' || vic.state === 'dizzy';
  const dealt = frozen ? stopDamage(w, vic, dmg) : dmg;
  vic.damage = Math.min(999, Math.round((vic.damage + dealt) * 10) / 10);
  att.stats.dealt += dealt; vic.stats.taken += dealt;
  if (slot !== 'ultimate') addMeter(att, dealt * G.meter.dealt);
  addMeter(vic, dealt * G.meter.taken);
  att.stale.unshift(slot);
  if (att.stale.length > G.stale.queue) att.stale.pop();
  // Someone else's tap during hitstop must not steal or cancel a launch that is already on its way.
  const outranked = !!vic.pending && !vic.pending.link && vic.pending.launch > launch;
  if (!outranked) vic.lastHitBy = att.id;

  att.combo = comboing ? att.combo + 1 : 1;
  att.comboDamage = comboing ? att.comboDamage + dealt : dealt;
  att.comboTimer = 75;
  att.stats.maxCombo = Math.max(att.stats.maxCombo, att.combo);

  const fx: HitFx = hit.fx ?? 'blunt';
  const armored = vm?.def.armor && vm.frame >= vm.def.armor.from && vm.frame <= vm.def.armor.to && launch < vm.def.armor.launch;
  let stop = hitstopFor(dmg, hit.stop ?? 1);
  if (launch > 30) stop += G.hitstop.koBonus * clamp((launch - 30) / 12, 0, 1) | 0;
  emit(w, { t: 'hit', x, y, by: att.id, to: vic.id, dmg: dealt, launch, angle: hit.angle, fx, stop, big: launch >= 26, slot, projectile: !!ent });

  if (frozen) {
    // Thirteenth Hour: bank the hit, pay out when time resumes.
    vic.v.tsHits = (vic.v.tsHits || 0) + 1;
    if (hit.kb + hit.kbg > (vic.v.tsKb || 0) + (vic.v.tsKbg || 0)) { vic.v.tsKb = hit.kb; vic.v.tsKbg = hit.kbg; vic.v.tsAngle = hit.angle; }
    vic.v.tsDir = dir;
    if (!ent) { att.hitstop = Math.min(stop, 5); if (!att.pending) att.stopVictim = false; }
    return 'hit';
  }
  if (!ent) { att.hitstop = Math.max(att.hitstop, stop); if (!att.pending) att.stopVictim = false; } else ent.hitstop = Math.min(5, stop);
  if (armored) {
    emit(w, { t: 'armor', f: vic.id, x, y });
    vic.hitstop = Math.max(vic.hitstop, Math.round(stop * 0.7)); vic.stopVictim = false;
    return 'armor';
  }

  if (outranked) vic.hitstop = Math.max(vic.hitstop, stop);
  else hurl(w, vic, launch, hit.angle, dir, stop, hit.stun ?? 1, hit.link);
  return 'hit';
}

/** Put a fighter into hitstop with a launch waiting at the end of it. */
export function hurl(w: World, vic: Fighter, launch: number, angle: number, dir: 1 | -1, stop: number, stunMul = 1, link = false): void {
  interrupt(w, vic);
  let a = ((angle % 360) + 360) % 360;
  if (vic.grounded && a > 180 && a < 360) {
    // Spiked into the floor: bounce up, a little weaker.
    a = 360 - a; launch *= G.launch.groundBounce;
  }
  vic.hitstop = stop; vic.stopVictim = true;
  vic.v.steady = 0; vic.v.sdi = 0; vic.v.techAge = 99; vic.v.mash = 0;
  vic.pending = { launch, angle: a, dir, stun: Math.max(G.launch.minStun, Math.floor(launch * G.launch.stunPerLaunch * stunMul)), link };
  vic.vx = vic.vy = vic.kx = vic.ky = 0;
  vic.fastfall = false;
  vic.ledgeGrabs = 0; vic.usedUp = false;
  // A hit gives back the up special and the air dodge, never the jump: a spent jump is what makes edge-guarding worth the trip.
  vic.usedAirDodge = false;
  setState(vic, 'hitstun', vic.pending.stun);
}

/** Damage inside a time stop is capped so the ultimate is a big hit, not a deleted stock. */
function stopDamage(w: World, vic: Fighter, dmg: number): number {
  const cap = w.fighters[w.timestop!.owner].v.tsCap || 40;
  const used = vic.v.tsDmg || 0;
  const full = Math.min(dmg, Math.max(0, cap - used));
  const d = Math.round((full + (dmg - full) * 0.2) * 10) / 10;
  vic.v.tsDmg = used + d;
  return d;
}

export function breakShield(w: World, f: Fighter): void {
  f.shield = 0;
  emit(w, { t: 'shieldbreak', f: f.id, x: f.x, y: f.y - f.def.stats.height / 2 });
  setState(f, 'dizzy', G.shield.breakStun);
  f.grounded = false; f.vy = -G.shield.breakPop; f.vx = 0;
}

interface Contact { move: ActiveMove | null; s: Strike; log: Record<string, number>; key: string; ent: Entity | null; stamp: number }

function direction(cx: number, off: number, facing: 1 | -1, vic: Fighter): 1 | -1 {
  const dx = vic.x - cx;
  // Hits placed clearly in front launch forward unless the victim is clearly behind.
  if (Math.abs(off) > 30) return Math.abs(dx) > 14 ? sgn(dx) : ((sgn(off) * facing) as 1 | -1);
  return Math.abs(dx) > 8 ? sgn(dx) : facing;
}

export function resolveCombat(w: World): void {
  const strikes: Contact[] = [], grabs: Contact[] = [];

  for (const a of w.fighters) {
    const m = a.move;
    if (!m || a.state !== 'attack' || a.hitstop > 0 || m.charging || isThrow(m.slot)) continue;
    if (w.timestop && w.timestop.owner !== a.id) continue;
    const ch = m.def.charge;
    const dmgMul = (ch ? 1 + (ch.dmg - 1) * m.charge : 1) * boostOf(a, m.from), kbMul = ch ? 1 + (ch.kb - 1) * m.charge : 1;
    for (const h of m.hits) {
      if (m.frame < h.from || m.frame > h.to) continue;
      if (h.only && (h.only === 'air') === a.grounded) continue;
      const p = hitPos(h, m.frame), q = m.frame > h.from ? hitPos(h, m.frame - 1) : p;
      const cx = a.x + p.x * a.facing, cy = a.y + p.y;
      const qx = (m.frame > h.from ? a.px : a.x) + q.x * a.facing, qy = (m.frame > h.from ? a.py : a.y) + q.y;
      for (const v of w.fighters) {
        if (v === a || v.state === 'dead' || v.invuln > 0) continue;
        if (h.near && Math.abs(v.x - a.x) < h.near) continue;
        const key = `${v.id}:${h.group ?? 0}`;
        if (!canHit(m.log, key, h, a.sf) || strikes.some((c) => c.log === m.log && c.key === key)) continue;
        const b = hurtbox(v), rr = b.r + h.r;
        if (segDist2(qx, qy, cx, cy, b.ax, b.ay, b.bx, b.by) > rr * rr) continue;
        if (h.type === 'grab' && (v.state === 'held' || (v.v.regrab || 0) > 0 || v.hitstop > 0)) continue;
        const c: Contact = {
          s: { att: a, ent: null, hit: h, vic: v, x: (cx + clamp(cx, v.x - b.r, v.x + b.r)) / 2, y: clamp(cy, b.by - b.r, b.ay + b.r), dir: direction(a.x, h.x, a.facing, v), slot: m.slot, dmgMul, kbMul },
          move: m, log: m.log, key, ent: null, stamp: a.sf, // a clock that stops during hitstop
        };
        (h.type === 'grab' ? grabs : strikes).push(c);
      }
      if (h.type === 'grab') continue;
      for (const e of w.entities) {
        if (e.dead || e.owner === a.id || e.hp <= 0) continue;
        const key = `e${e.id}`;
        if (m.log[key] !== undefined) continue;
        const inside = e.solid
          ? cx > e.x - e.w / 2 - h.r && cx < e.x + e.w / 2 + h.r && cy > e.y - e.h - h.r && cy < e.y + h.r
          : Math.hypot(cx - e.x, cy - e.y) < h.r + (e.data.r || 24);
        if (!inside) continue;
        m.log[key] = w.frame;
        const dmg = h.dmg * dmgMul;
        e.hp -= dmg;
        const ex = clamp(cx, e.x - e.w / 2, e.x + e.w / 2);
        emit(w, { t: 'clank', x: ex, y: cy });
        a.hitstop = Math.max(a.hitstop, 4); a.stopVictim = false;
        if (e.hp <= 0) breakEntity(w, e);
      }
    }
  }

  for (const e of w.entities) {
    if (e.dead || !e.hits.length || e.hitstop > 0) continue;
    if (w.timestop && w.timestop.owner !== e.owner) continue;
    const a = w.fighters[e.owner];
    for (const h of e.hits) {
      if (h.from > e.age || h.to < e.age) continue;
      const seg = e.data.seg === 1;
      const cx = e.x + (seg ? (h.x2 ?? h.x) : h.x) * e.facing, cy = e.y + (seg ? (h.y2 ?? h.y) : h.y);
      const qx = seg ? e.x + h.x * e.facing : e.px + h.x * e.facing, qy = seg ? e.y + h.y : e.py + h.y;
      for (const v of w.fighters) {
        if (v.id === e.owner || v.state === 'dead' || v.invuln > 0) continue;
        const key = `${v.id}:${h.group ?? 0}`;
        if (!canHit(e.log, key, h, e.age) || strikes.some((c) => c.log === e.log && c.key === key)) continue;
        const b = hurtbox(v), rr = b.r + h.r;
        if (segDist2(qx, qy, cx, cy, b.ax, b.ay, b.bx, b.by) > rr * rr) continue;
        const dir = e.data.dir ? sgn(e.data.dir) : e.vx ? sgn(e.vx) : e.data.radial ? direction(e.x, 0, e.facing, v) : e.facing;
        strikes.push({
          s: { att: a, ent: e, hit: h, vic: v, x: seg ? v.x : (cx + v.x) / 2, y: seg ? clamp((qy + cy) / 2, b.by, b.ay) : clamp(cy, b.by - b.r, b.ay + b.r), dir, slot: e.slot, dmgMul: e.data.mul || 1, kbMul: 1 },
          move: null, log: e.log, key, ent: e, stamp: e.age,
        });
      }
    }
  }

  // Strikes resolve together so trades are fair, then grabs that survived. Nearest first, so player numbers decide nothing.
  const gap = (c: Contact) => Math.abs(c.s.vic.x - (c.ent ?? c.s.att).x);
  strikes.sort((a, b) => gap(a) - gap(b)); grabs.sort((a, b) => gap(a) - gap(b));
  for (const c of strikes) {
    const r = strike(w, c.s);
    if (r === 'none') continue;
    c.log[c.key] = c.stamp;
    if (c.ent) c.ent.data.hit = r === 'guard' ? 2 : 1;
    else if (c.move) {
      // The stored move, not the current one: in a trade the attacker may already have been knocked out of it.
      c.move.connected = true;
      if (r === 'hit') MOVE_SCRIPTS[c.move.def.script ?? '']?.hit?.(w, c.s.att, c.move, c.s.vic);
    }
  }
  for (const c of grabs) {
    const a = c.s.att, v = c.s.vic;
    if (a.state !== 'attack' || v.state === 'held' || v.state === 'hold' || a.state === ('held' as never) || a.hitstop > 0 || v.hitstop > 0) continue;
    if (v.state === 'dead' || v.invuln > 0) continue;
    if (v.state === 'attack' && v.move?.slot === 'grab' && grabs.some((g) => g.s.att === v && g.s.vic === a)) {
      // Both reached at once: push off.
      for (const p of [a, v]) { interrupt(w, p); setState(p, 'land', 16); p.vx = -p.facing * 7; }
      emit(w, { t: 'clank', x: (a.x + v.x) / 2, y: a.y - 70 });
      continue;
    }
    interrupt(w, v);
    a.move = null;
    setState(a, 'hold'); a.grabId = v.id; a.grabTimer = G.grab.base + v.damage * G.grab.perDmg; a.vx *= 0.3;
    setState(v, 'held'); v.grabId = a.id; v.vx = v.vy = v.kx = v.ky = 0; v.fastfall = false;
    v.facing = -a.facing as 1 | -1;
    emit(w, { t: 'grab', f: a.id, to: v.id, x: c.s.x, y: c.s.y });
  }
}

function canHit(log: Record<string, number>, key: string, h: HitDef, frame: number): boolean {
  const last = log[key];
  return last === undefined || (h.every !== undefined && frame - last >= h.every);
}

export const isThrow = (s: MoveSlot) => s === 'fthrow' || s === 'bthrow' || s === 'uthrow' || s === 'dthrow';

/** Throw release: launches the held fighter with the throw's own hit data. */
export function releaseThrow(w: World, a: Fighter): void {
  const v = a.grabId >= 0 ? w.fighters[a.grabId] : null, m = a.move!;
  if (!v || v.state !== 'held') return;
  forceRelease(w, a, false);
  v.v.regrab = G.grab.regrabLock;
  const h = m.hits[0];
  const dir = (m.slot === 'bthrow' ? -a.facing : a.facing) as 1 | -1;
  v.invuln = 0;
  v.grounded = false;
  emit(w, { t: 'throw', f: a.id, to: v.id, x: v.x, y: v.y - 60 });
  strike(w, { att: a, ent: null, hit: h, vic: v, x: v.x, y: v.y - v.def.stats.height / 2, dir, slot: m.slot, dmgMul: 1, kbMul: 1 });
}

/** Attack-vs-projectile shield: a pane or reflector asks which entities it affects. */
export { isProjectile };
export function clashCue(w: World, x: number, y: number): void { cue(w, 'clash', -1, x, y); }
