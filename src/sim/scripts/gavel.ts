import { FIGHTERS } from '../../data';
import { addMeter, strike } from '../combat';
import { ballistic, expire, spawn } from '../entities';
import type { Fighter, HitDef, SpecialSlot, World } from '../types';
import { clamp, cue, emit, floorBelow, other, sgn } from '../util';
import type { EntityScript, MoveScript } from './index';

const LIVE = { from: 0, to: 9999, x: 0, y: 0 };
const SLOT_FALLBACK: SpecialSlot[] = ['nspecial', 'sspecial', 'dspecial'];

/** What the paddle would buy right now: the last special used, never a recovery, never another paddle. */
export function onOffer(v: Fighter): SpecialSlot {
  const ok = (s: SpecialSlot) => s !== 'uspecial' && FIGHTERS[v.char].moves[s].script !== 'buy';
  if (v.lastSpecial && ok(v.lastSpecial)) return v.lastSpecial;
  return SLOT_FALLBACK.find(ok)!;
}

export const buy: MoveScript = {
  hit(w, f, m, v) {
    if (m.v.bought) return; // one swing, one purchase: the nearest seller
    m.v.bought = 1;
    const p = m.def.params!, slot = onOffer(v);
    v.sold[slot] = w.frame + p.lock;
    f.owned = { from: v.char, slot, uses: p.uses, until: w.frame + p.keep };
    // The seller gets paid. That is the whole price of this move, so it has to be real.
    addMeter(v, p.price);
    f.stats.buys++;
    emit(w, { t: 'buy', by: f.id, from: v.id, slot, price: p.price, x: v.x, y: v.y - 80 });
  },
};

export const lot: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame !== p.at) return;
    const type = (f.v.lotNext || 0) % 3, k = ['vase', 'paint', 'safe'][type];
    f.v.lotNext = (type + 1) % 3;
    const h: HitDef = { ...LIVE, r: p[k + 'R'], dmg: p[k + 'Dmg'], angle: p[k + 'Angle'], kb: p[k + 'Kb'], kbg: p[k + 'Kbg'], fx: type === 2 ? 'metal' : type === 1 ? 'slash' : 'blunt' };
    spawn(w, f, 'lot', { x: f.x + f.facing * 40, y: f.y - 96, vx: p[k + 'Vx'] * f.facing, vy: p[k + 'Vy'], hits: [h], hp: type === 2 ? 12 : 1, life: type === 1 ? p.paintLife : 200, slot: m.slot, data: { type, g: p[k + 'G'], r: p[k + 'R'], spin: 0 } });
    cue(w, 'toss', f.id, f.x, f.y - 90, type);
  },
};
export const lotEntity: EntityScript = {
  update(w, e) {
    if (e.data.hit) { expire(w, e, true); return; }
    e.data.spin += e.vx * 0.012;
    if (ballistic(w, e, e.data.g)) expire(w, e, true);
  },
};

export const risingbid: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame < p.at) { if (!f.grounded) { f.vy *= 0.7; f.vx *= 0.88; m.v.g = 0.2; } return; }
    if (m.frame !== p.at) return;
    m.v.g = 1;
    if (Math.abs(f.input.x) > 0.3) f.facing = sgn(f.input.x);
    spawn(w, f, 'podium', { x: f.x, y: f.y, life: 34, w: 64, h: 70, slot: m.slot });
    f.grounded = false; f.fastfall = false;
    f.vy = p.vy; f.vx = f.input.x * p.vx;
    cue(w, 'gavel', f.id, f.x, f.y, 1);
  },
};

export const reserve: MoveScript = {
  frame(_w, f, m) { if (!f.grounded && m.frame < 10) f.vy = Math.min(f.vy, 2); },
  incoming(w, f, m, s) {
    if (w.timestop && w.timestop.owner !== f.id) return false; // he is frozen too
    const p = m.def.params!;
    if (m.frame < p.from || m.frame > p.to || s.hit.type === 'grab' || s.slot === 'ultimate') return false;
    if (s.dmg >= p.reserve) return false; // meets the reserve: sold, he takes it in full
    cue(w, 'refuse', f.id, s.x, s.y);
    if (s.ent) { s.ent.data.hit = 2; }
    f.hitstop = 8; f.stopVictim = false; f.invuln = 14;
    m.frame = Math.max(m.frame, p.to); m.total = p.to + 12;
    const a = s.att, dx = a.x - f.x;
    f.facing = sgn(dx || f.facing);
    if (a.state === 'dead' || a.invuln > 0 || Math.hypot(dx, a.y - f.y) > p.reach) return true;
    const dmg = Math.max(p.minDmg, s.dmg * p.mult);
    const h: HitDef = { ...LIVE, r: 20, dmg, angle: p.angle, kb: p.kb, kbg: p.kbg, fx: 'gavel' };
    strike(w, { att: f, ent: null, hit: h, vic: a, x: (a.x + f.x) / 2, y: a.y - 70, dir: sgn(dx || f.facing), slot: m.slot, dmgMul: 1, kbMul: 1 });
    f.hitstop = Math.max(8, a.hitstop);
    return true;
  },
};

export const going: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (!f.grounded) f.vy = 0;
    if (m.frame !== p.at) return;
    for (let n = 1; n <= 3; n++) spawn(w, f, 'greatgavel', { x: 0, y: -900, slot: 'ultimate', data: { n, wait: p.first + (n - 1) * p.gap, warn: p.warn, drop: p.fall, fall: 0, radial: 1, show: 0, r: p.r }, life: p.first + (n - 1) * p.gap + p.warn + p.fall + 22 });
  },
};
export const greatGavelEntity: EntityScript = {
  update(w, e) {
    const o = w.fighters[e.owner], p = o.def.moves.ultimate.params!, d = e.data, t = e.age - d.wait;
    if (t < 0) return;
    const v = other(w, o);
    if (t === 0) { d.show = 1; e.x = e.px = v?.x ?? 0; d.ty = v ? floorBelow(w, v.x, v.y - 10) ?? v.y + 40 : 0; }
    if (t <= d.warn) {
      if (v && t < d.warn - 10) { e.x += clamp(v.x - e.x, -9, 9); d.ty = floorBelow(w, v.x, v.y - 10) ?? v.y + 40; }
      return;
    }
    const k = clamp((t - d.warn) / d.drop, 0, 1);
    d.fall = k; e.y = -900 + (d.ty + 900) * k * k;
    if (!e.hits.length && !d.done) {
      const last = d.n === 3;
      e.hits = [{ ...LIVE, y: -40, r: p.r, dmg: d.n === 1 ? p.dmg1 : d.n === 2 ? p.dmg2 : p.dmg3, angle: last ? p.angle3 : 86, kb: last ? p.kb3 : p.kb1, kbg: last ? p.kbg3 : p.kbg1, fx: 'gavel' }];
    }
    if (k >= 1 && !d.landed) { d.landed = 1; d.at = w.frame; cue(w, 'gavel', e.owner, e.x, d.ty, d.n + 1); }
    if (d.landed && w.frame - d.at > 3) { e.hits = []; d.done = 1; }
  },
};
