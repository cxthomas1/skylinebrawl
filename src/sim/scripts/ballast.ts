import { G } from '../../data';
import { strike } from '../combat';
import { expire, spawn } from '../entities';
import { finishMove, grabLedge, hangPos, interrupt } from '../fighter';
import { Btn, type Entity, type Fighter, type HitDef, type World } from '../types';
import { approach, clamp, cue, emit, floorBelow, held, other, setState, sgn } from '../util';
import type { EntityScript, MoveScript } from './index';

const LIVE = { from: 0, to: 9999, x: 0, y: 0 };

export const haul: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.v.flown) return;
    if (m.frame < p.loop) return;
    m.v.t = (m.v.t || 0) + 1;
    const a = (m.v.t / p.period) * Math.PI * 2;
    m.v.spin = a;
    m.frame = p.loop;
    // One real anchor on one real orbit, and it swings wide of anyone chest to chest with him: that is what his reach costs.
    m.hits = [{ from: 0, to: 999, x: Math.cos(a) * p.orbit, y: p.cy + Math.sin(a) * 16, r: p.r, dmg: p.dmg, angle: p.angle, kb: p.kb, kbg: p.kbg, every: p.every, near: p.blind, fx: 'metal', stop: 0.7 }];
    if (m.v.t % 11 === 1) cue(w, 'whirl', f.id, f.x, f.y - 80);
    if (f.grounded) f.vx = approach(f.vx, f.input.x * f.def.stats.walk * p.walk, 0.6);
    if ((held(f, Btn.SPECIAL) || m.v.t < p.min) && m.v.t < p.max) return;
    const c = clamp(m.v.t / p.max, 0, 1);
    if (Math.abs(f.input.x) > 0.4) f.facing = sgn(f.input.x);
    m.v.flown = 1; m.frame = p.loop + 1; m.total = p.loop + p.after; m.hits = [];
    const h: HitDef = { ...LIVE, r: p.flyR, dmg: p.flyDmg + p.flyBonus * c, angle: 38, kb: p.flyKb, kbg: p.flyKbg + p.flyBonusKbg * c, fx: 'metal' };
    const e = spawn(w, f, 'anchor', { x: f.x + f.facing * p.orbit, y: f.y - 78, vx: p.speed * f.facing, life: 90, hits: [h], slot: m.slot, data: { mode: 0, range: p.range * (0.65 + 0.35 * c), sx: f.x, charge: c } });
    m.v.anchor = e.id;
    cue(w, 'throwchain', f.id, f.x, f.y - 78);
  },
  end: dropAnchor,
};
function dropAnchor(w: World, f: Fighter): void {
  for (const e of w.entities) if (e.kind === 'anchor' && e.owner === f.id && !e.dead && !e.data.pull && !e.data.latched) { e.hits = []; e.data.back = 1; e.data.loose = 1; }
}

export const cast: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame !== p.at) return;
    const h: HitDef = { ...LIVE, r: p.r, dmg: p.dmg, angle: 60, kb: 5, kbg: 0, fx: 'metal' };
    const off = !f.grounded && (f.x < w.stage.main.x1 || f.x > w.stage.main.x2);
    const e = spawn(w, f, 'anchor', { x: f.x + f.facing * 50, y: f.y - 84, vx: p.speed * f.facing, vy: off ? -p.airUp : 0, life: 120, hits: [h], slot: m.slot, data: { mode: 1, range: p.range, sx: f.x, off: off ? 1 : 0 } });
    m.v.anchor = e.id;
    cue(w, 'throwchain', f.id, f.x, f.y - 84);
  },
  end: dropAnchor,
};

export const weigh: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (!f.grounded && m.frame < p.climb) { f.vy *= 0.8; f.vx *= 0.92; }
    if (m.frame === p.at) {
      const h: HitDef = { ...LIVE, r: p.r, dmg: p.dmg, angle: 84, kb: p.kb, kbg: p.kbg, fx: 'metal' };
      spawn(w, f, 'anchor', { x: f.x, y: f.y - 120, vy: -p.speed, life: 34, hits: [h], slot: m.slot, data: { mode: 2, top: f.y - 120 - p.up } });
      cue(w, 'throwchain', f.id, f.x, f.y - 120);
    }
    if (m.frame === p.climb) {
      if (Math.abs(f.input.x) > 0.3) f.facing = sgn(f.input.x);
      f.grounded = false; f.fastfall = false; m.v.g = 1;
      f.vy = p.vy; f.vx = f.input.x * p.vx;
      cue(w, 'climb', f.id, f.x, f.y - 60);
    }
  },
};

export const anchorEntity: EntityScript = {
  end(w, e) {
    letGo(w.fighters[e.owner]);
    const v = e.data.pull ? w.fighters[e.data.vic] : null;
    if (v?.state === 'reel') setState(v, 'air');
  },
  update(w, e) {
    const o = w.fighters[e.owner];
    if (o.state === 'dead') { expire(w, e); return; }
    const hx = o.x + o.facing * 34, hy = o.y - 84;
    if (e.data.mode === 2) {
      e.y = Math.max(e.data.top, e.y + e.vy);
      if (e.y <= e.data.top) { e.vy = 0; e.hits = []; }
      if (o.y < e.y + 150 || (e.age > 22)) expire(w, e);
      return;
    }
    if (e.data.latched) { reelToLedge(w, e, o); return; }
    if (e.data.pull) { reelVictim(w, e, o); return; }
    if (e.data.hit === 1 && e.data.mode === 1) { hook(w, e, o); return; }
    if (e.data.back) {
      const d = Math.hypot(hx - e.x, hy - e.y), s = Math.min(d, 34);
      if (d < 40) { expire(w, e); return; }
      e.x += ((hx - e.x) / d) * s; e.y += ((hy - e.y) / d) * s;
      return;
    }
    e.x += e.vx; e.y += e.vy;
    if (e.data.off) e.vy += 0.5;
    const m = w.stage.main;
    // Bites into the building when thrown from off stage.
    if (e.data.mode === 1 && !o.grounded && o.y > m.y - 170 && e.y > m.y - 150 && e.y < m.y + 260 && o.ledgeGrabs < G.ledge.grabs) {
      const side = o.x < m.x1 ? -1 : o.x > m.x2 ? 1 : 0;
      if (side && (side < 0 ? e.x >= m.x1 - 12 : e.x <= m.x2 + 12)) {
        e.x = side < 0 ? m.x1 : m.x2; e.y = Math.max(m.y + 4, e.y); e.data.latched = side; e.hits = []; e.data.r = 0;
        interrupt(w, o); setState(o, 'reel'); o.vx = o.vy = 0; o.fastfall = false;
        cue(w, 'hook', o.id, e.x, e.y);
        return;
      }
    }
    if (e.y > m.y - 4 && e.x > m.x1 && e.x < m.x2 && e.py <= m.y) { e.y = m.y - 6; e.vy = 0; }
    if (Math.abs(e.x - e.data.sx) >= e.data.range || (e.data.hit && e.data.mode === 0) || e.data.hit === 2) { e.data.back = 1; e.hits = []; }
  },
};
function hook(w: World, e: Entity, o: Fighter): void {
  const v = w.fighters.find((f) => f.id !== o.id && e.log[`${f.id}:0`] !== undefined);
  e.hits = [];
  if (!v || o.state !== 'attack' || v.state === 'dead') { e.data.back = 1; e.data.hit = 0; return; }
  if (w.timestop) { e.data.back = 1; e.data.hit = 0; return; }
  v.pending = null; v.hitstop = 0; v.stopVictim = false; v.vx = v.vy = v.kx = v.ky = 0; v.grounded = false;
  setState(v, 'reel'); v.facing = sgn(o.x - v.x);
  e.data.pull = 1; e.data.vic = v.id;
  o.hitstop = 0;
  if (o.move) o.move.total = 999;
  cue(w, 'hook', o.id, e.x, e.y);
}
/** However a pull ends, Ballast gets his arms back. */
function letGo(o: Fighter): void { if (o.move && o.move.total === 999) o.move.total = o.move.frame + 11; }
function reelVictim(w: World, e: Entity, o: Fighter): void {
  const v = w.fighters[e.data.vic], p = o.def.moves.sspecial.params?.reelSpeed ? o.def.moves.sspecial.params! : null;
  const speed = p?.reelSpeed ?? 28;
  if (v.state !== 'reel' || o.state !== 'attack') {
    if (v.state === 'reel') setState(v, 'air');
    letGo(o);
    e.data.pull = 0; e.data.back = 1; e.data.hit = 0; e.data.loose = 1; return;
  }
  const gap = (o.def.stats.width + v.def.stats.width) * 0.5 + 14, tx = o.x + o.facing * gap, ty = o.y - 6;
  const d = Math.hypot(tx - v.x, ty - v.y);
  v.px = v.x; v.py = v.y;
  if (d <= speed || e.data.pullT > 26) {
    v.x = tx; v.y = Math.min(ty, v.y + speed);
    if (o.move) { o.move.total = o.move.frame + (p?.popLag ?? 14); o.move.v.flown = 1; }
    const popKb = p?.popKb ?? 11, popKbg = p?.popKbg ?? 3;
    const h: HitDef = { ...LIVE, r: 20, dmg: p?.popDmg ?? 3, angle: p?.popAngle ?? 76, kb: popKb, kbg: popKbg, fx: 'metal' };
    setState(v, 'hitstun', 1);
    strike(w, { att: o, ent: null, hit: h, vic: v, x: v.x, y: v.y - 60, dir: o.facing, slot: e.slot, dmgMul: e.data.mul || 1, kbMul: 1 });
    expire(w, e);
    return;
  }
  e.data.pullT = (e.data.pullT || 0) + 1;
  v.x += ((tx - v.x) / d) * speed; v.y += ((ty - v.y) / d) * speed;
  e.x = v.x; e.y = v.y - 60;
}
function reelToLedge(w: World, e: Entity, o: Fighter): void {
  const side = e.data.latched as -1 | 1, t = hangPos(w, o, side), d = Math.hypot(t.x - o.x, t.y - o.y), speed = 26;
  if (o.state !== 'reel') { expire(w, e); return; }
  if (d <= speed) {
    if (!grabLedge(w, o, side)) setState(o, 'air');
    expire(w, e);
    return;
  }
  o.x += ((t.x - o.x) / d) * speed; o.y += ((t.y - o.y) / d) * speed;
}

export const deadweight: MoveScript = {
  start(_w, f, m) { if (!f.grounded) { m.total = 9999; f.vx *= 0.3; } },
  frame(w, f, m) {
    const p = m.def.params!;
    if (!m.airborne) {
      // The waves start a tick after the stomp and skip whoever it caught, or the weak wave would replace the strong launch.
      if (m.frame === 17) { for (const s of shocks(w, f, p)) { s.data.stomp = 1; s.hits[0].from = 2; } cue(w, 'slam', f.id, f.x, f.y); }
      return;
    }
    if (f.grounded) return;
    if (m.frame <= p.hang) { f.vy = m.frame < 6 ? -2 : 0; f.vx *= 0.85; m.v.g = 0; return; }
    f.vy = p.fall; m.v.g = 0; f.vx = approach(f.vx, f.input.x * 2, 0.4); f.fastfall = true;
    if (m.frame > p.hang + p.bail) finishMove(w, f);
  },
  land(w, f, m) {
    if (!m.airborne) return false;
    const p = m.def.params!;
    f.move = null; f.vx = 0;
    setState(f, 'land', p.landLag);
    emit(w, { t: 'land', f: f.id, hard: true, x: f.x, y: f.y });
    cue(w, 'slam', f.id, f.x, f.y);
    const h: HitDef = { from: 1, to: 3, x: 0, y: -24, r: p.landR, dmg: p.landDmg, angle: p.landAngle, kb: p.landKb, kbg: p.landKbg, fx: 'metal' };
    const burst = spawn(w, f, 'shock', { x: f.x, y: f.y, life: 5, hits: [h], slot: m.slot, from: m.from, data: { burst: 1, radial: 1 } });
    // One landing, one hit: the waves start a tick later and skip whoever the burst already caught.
    for (const s of shocks(w, f, p)) { s.data.with = burst.id; s.hits[0].from = 2; }
    return true;
  },
};
function shocks(w: World, f: Fighter, p: Record<string, number>): Entity[] {
  const out: Entity[] = [];
  for (const dir of [-1, 1] as const) {
    const h: HitDef = { ...LIVE, y: -18, r: 22, dmg: p.shockDmg, angle: 70, kb: p.shockKb, kbg: p.shockKbg, fx: 'metal' };
    out.push(spawn(w, f, 'shock', { x: f.x + dir * 60, y: f.y, vx: dir * p.shockSpeed, life: p.shockLife, hits: [h], facing: dir, slot: 'dspecial' }));
  }
  return out;
}
export const shockEntity: EntityScript = {
  update(w, e) {
    if (e.data.burst) return;
    const m = w.fighters[e.owner].move;
    if (e.data.stomp && m?.def.script === 'deadweight') Object.assign(e.log, m.log);
    if (e.data.with) for (const b of w.entities) if (b.id === e.data.with) Object.assign(e.log, b.log);
    e.x += e.vx; e.vx *= 0.95;
    const fl = floorBelow(w, e.x, e.y - 4);
    if (fl === null || Math.abs(fl - e.y) > 6) expire(w, e);
  },
};

export const crush: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (!f.grounded) f.vy = 0;
    if (m.frame === p.at) spawn(w, f, 'flood', { x: 0, y: w.stage.blast.bottom, life: p.rise + p.hold + 46, slot: 'ultimate', data: { level: w.stage.blast.bottom, dir: 0 } });
  },
};
export const floodEntity: EntityScript = {
  update(w, e) {
    const o = w.fighters[e.owner], p = o.def.moves.ultimate.params!, bottom = w.stage.blast.bottom;
    const up = clamp(e.age / p.rise, 0, 1), down = clamp((e.age - p.rise - p.hold) / 46, 0, 1);
    const k = up * up * (3 - 2 * up) * (1 - down * down);
    e.data.level = bottom + (p.level - bottom) * k;
    for (const f of w.fighters) if (f.id !== e.owner && f.y > e.data.level) f.v.slow = p.slow;
    if (e.age === p.first || e.age === p.second) {
      const t = other(w, o), big = e.age === p.second;
      spawn(w, o, 'greatanchor', { x: t?.x ?? 0, y: -900, life: p.warn + p.fall + 30, slot: 'ultimate', data: { warn: p.warn, fall: p.fall, radial: 1, ty: t ? floorBelow(w, t.x, t.y - 10) ?? 700 : 0, tid: t?.id ?? -1, big: big ? 1 : 0, r: p.r }, hits: [] });
    }
  },
};
export const greatAnchorEntity: EntityScript = {
  update(w, e) {
    const p = w.fighters[e.owner].def.moves.ultimate.params!, t = w.fighters[e.data.tid];
    if (e.age <= e.data.warn) {
      // Tracks slowly until the last moments, then commits.
      if (t && t.state !== 'dead' && e.age < e.data.warn - 12) { e.x += clamp(t.x - e.x, -7, 7); e.data.ty = floorBelow(w, e.x, t.y - 10) ?? 700; }
      e.px = e.x; e.data.fall01 = 0;
      return;
    }
    const k = clamp((e.age - e.data.warn) / e.data.fall, 0, 1);
    e.data.fall01 = k; e.y = -900 + (e.data.ty + 900) * k * k;
    if (e.data.done) return;
    if (!e.hits.length) {
      const big = !!e.data.big;
      e.hits = [{ ...LIVE, y: -40, r: p.r, dmg: big ? p.dmg2 : p.dmg1, angle: big ? 64 : 82, kb: big ? p.kb2 : p.kb1, kbg: big ? p.kbg2 : p.kbg1, fx: 'metal' }];
    }
    if (k >= 1) { if (!e.data.landed) { e.data.landed = w.frame; cue(w, 'splash', e.owner, e.x, e.data.ty); } else if (w.frame - e.data.landed > 3) { e.data.done = 1; e.hits = []; } }
  },
};
