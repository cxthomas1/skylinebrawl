import { spawn, expire, isProjectile } from '../entities';
import type { Entity, Fighter, HitDef, World } from '../types';
import { DEG, clamp, cue, sgn } from '../util';
import type { EntityScript, MoveScript } from './index';

const myPane = (w: World, f: Fighter) => w.entities.find((e) => e.kind === 'pane' && e.owner === f.id && !e.dead) ?? null;

export const pane: MoveScript = {
  ignoreCooldown: (w, f) => !!myPane(w, f),
  start(w, f, m) {
    if (!myPane(w, f)) return;
    m.v.shatter = 1; m.total = m.def.params!.shatterTotal; m.hits = [];
  },
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.v.shatter) {
      if (m.frame !== p.shatterAt) return;
      const e = myPane(w, f);
      if (!e) return;
      const dir = sgn(e.x - f.x) === 1 ? 1 : -1;
      cue(w, 'shatter', f.id, e.x, e.y - e.h / 2);
      expire(w, e, true);
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 15 * DEG;
        const h: HitDef = { from: 0, to: 99, x: 0, y: 0, r: 17, dmg: p.shardDmg, angle: 42, kb: p.shardKb, kbg: p.shardKbg, group: 0, fx: 'light', stop: 0.8 };
        spawn(w, f, 'shard', { x: e.x + dir * 8, y: e.y - e.h * (0.2 + i * 0.15), vx: Math.cos(a) * p.shardSpeed * dir, vy: Math.sin(a) * p.shardSpeed, life: p.shardLife, hits: [h], facing: dir as 1 | -1, slot: m.slot, data: { i } });
      }
      return;
    }
    if (m.frame !== p.at) return;
    const x = f.x + f.facing * p.x;
    spawn(w, f, 'pane', { x, y: f.y, w: p.w, h: p.h, hp: p.hp, life: p.life, solid: true, slot: m.slot, data: { cooldown: p.cooldown, r: p.h / 2 } });
    cue(w, 'chime', f.id, x, f.y - 80);
  },
};
export const paneEntity: EntityScript = {
  end(w, e) { const o = w.fighters[e.owner]; if (o.def.moves.nspecial.script !== 'pane') return; o.cooldown.nspecial = Math.max(o.cooldown.nspecial ?? 0, w.frame + (e.data.cooldown || 60)); },
};
export const shardEntity: EntityScript = {
  update(w, e) {
    e.x += e.vx; e.y += e.vy; e.vx *= 0.97;
    if (e.data.hit) expire(w, e, true);
  },
};

export const beam: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame !== p.at) return;
    const ox = f.x + f.facing * p.ox, oy = f.y + p.oy, dir = f.facing;
    let len = p.len, focusAt = -1, lens: Entity | null = null;
    // Another keeper's pane blocks it; your own focuses it.
    for (const e of w.entities) {
      if (e.dead || e.kind !== 'pane' || oy < e.y - e.h || oy > e.y) continue;
      const d = (e.x - ox) * dir;
      if (d < -60) continue;
      if (e.owner === f.id && d < p.len) { focusAt = Math.max(0, d); lens = e; }
    }
    if (focusAt >= 0) len = p.focusLen;
    // Focusing wears the glass: a fresh pane is good for three shots, fewer if it has been hit.
    if (lens && p.paneCost) { lens.hp -= p.paneCost; lens.data.shake = 6; if (lens.hp <= 0) expire(w, lens, true); }
    for (const e of w.entities) {
      if (e.dead || !e.solid || e.owner === f.id || oy < e.y - e.h || oy > e.y) continue;
      const d = (e.x - ox) * dir;
      if (d > 0 && d < len) { len = d; e.hp -= focusAt >= 0 ? p.focusDmg * 1.5 : p.dmg; e.data.shake = 6; if (e.hp <= 0) expire(w, e, true); }
    }
    const hits: HitDef[] = [];
    const near = focusAt >= 0 ? Math.min(focusAt, len) : len;
    if (focusAt >= 0 && len > focusAt) hits.push({ from: 1, to: p.active, x: focusAt, y: 0, x2: len, y2: 0, r: p.focusThick, dmg: p.focusDmg, angle: p.angle, kb: p.focusKb, kbg: p.focusKbg, fx: 'light' });
    if (near > 0) hits.push({ from: 1, to: p.active, x: 0, y: 0, x2: near, y2: 0, r: p.thick, dmg: p.dmg, angle: p.angle, kb: p.kb, kbg: p.kbg, fx: 'light' });
    spawn(w, f, 'beam', { x: ox, y: oy, life: p.life, hits, slot: m.slot, data: { seg: 1, len, focus: focusAt >= 0 ? 1 : 0, focusAt: Math.max(0, focusAt), thick: p.thick, focusThick: p.focusThick, dir } });
    cue(w, focusAt >= 0 ? 'focus' : 'beam', f.id, ox, oy);
    f.vx -= dir * (focusAt >= 0 ? 4 : 2);
  },
};

export const stairlight: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame < p.at) { if (!f.grounded) { f.vy *= 0.75; f.vx *= 0.9; m.v.g = 0.2; } return; }
    if (m.frame !== p.at) return;
    m.v.g = 1;
    if (Math.abs(f.input.x) > 0.3) f.facing = sgn(f.input.x);
    if (!f.grounded) spawn(w, f, 'step', { x: f.x, y: f.y + 6, w: p.w, h: 14, life: p.life, slot: m.slot });
    f.grounded = false; f.fastfall = false;
    f.vy = p.vy; f.vx = f.input.x * p.vx;
    cue(w, 'chime', f.id, f.x, f.y, 1);
  },
};

export const reflect: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (!f.grounded && m.frame < p.from + 4) f.vy = Math.min(f.vy, 2.5);
    if (m.frame < p.from || m.frame > p.to) return;
    for (const e of w.entities) {
      if (e.dead || e.owner === f.id || !isProjectile(e)) continue;
      if (Math.hypot(e.x - f.x, e.y - (f.y - 66)) > p.r + (e.hits[0]?.r ?? 10)) continue;
      cue(w, 'reflect', f.id, e.x, e.y);
      if (e.kind === 'anchor') { expire(w, e, true); continue; } // tied to its owner's arm: knock it down instead
      e.owner = f.id; e.log = {}; e.age = 0; e.data.hit = 0;
      e.vx = -(e.vx || -f.facing * 8) * p.speed; e.facing = -e.facing as 1 | -1; e.data.mul = (e.data.mul || 1) * p.dmg; e.data.reflected = 1;
    }
  },
};

export const landfall: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (!f.grounded) f.vy = 0;
    if (m.frame !== p.at) return;
    // The beam starts behind her and sweeps toward where she faces.
    const dir = f.facing;
    spawn(w, f, 'landfall', {
      x: 0, y: p.lampY, life: p.rise + p.out + p.back + 30, slot: 'ultimate', facing: 1,
      data: { seg: 1, sweep: dir, angle: dir > 0 ? p.to : p.from, t: 0, len: p.len, thick: p.thick, on: 0 },
    });
  },
};
export const landfallEntity: EntityScript = {
  update(w, e) {
    const p = w.fighters[e.owner].def.moves.ultimate.params!;
    const t1 = e.age - p.rise, total = p.rise + p.out + p.back;
    e.data.t = clamp(e.age / total, 0, 1);
    const a0 = e.data.sweep > 0 ? p.to : p.from, a1 = e.data.sweep > 0 ? p.from : p.to;
    const ease = (t: number) => t * t * (3 - 2 * t);
    let hit: HitDef | null = null, dir = e.data.sweep;
    if (t1 >= 0 && t1 < p.out) {
      e.data.on = 1; e.data.angle = a0 + (a1 - a0) * ease(t1 / p.out);
      hit = { from: 0, to: 9999, x: 0, y: 0, r: p.thick * 0.6, dmg: p.dmg, angle: 58, kb: p.kb, kbg: p.kbg, every: p.every, fx: 'light', stop: 0.5 };
    } else if (t1 >= p.out && t1 < p.out + p.back) {
      e.data.on = 2; dir = -dir; e.data.angle = a1 + (a0 - a1) * ease((t1 - p.out) / p.back);
      hit = { from: 0, to: 9999, x: 0, y: 0, r: p.thick, dmg: p.endDmg, angle: p.endAngle, kb: p.endKb, kbg: p.endKbg, group: 9, fx: 'light' };
    } else e.data.on = 0;
    if (!hit) { e.hits = []; return; }
    hit.x2 = Math.cos(e.data.angle * DEG) * p.len; hit.y2 = Math.sin(e.data.angle * DEG) * p.len;
    e.hits = [hit]; e.data.dir = dir;
  },
};
