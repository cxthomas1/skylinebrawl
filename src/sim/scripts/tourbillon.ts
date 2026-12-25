import { FIGHTERS } from '../../data';
import { hurl, launchSpeed } from '../combat';
import { expire, spawn } from '../entities';
import type { Fighter, HitDef, World } from '../types';
import { cue, emit, sgn } from '../util';
import type { EntityScript, MoveScript } from './index';

const LIVE = { from: 0, to: 9999, x: 0, y: 0 };

export const escapement: MoveScript = {
  refuse: (w, f) => w.entities.some((e) => e.kind === 'gear' && e.owner === f.id && !e.dead),
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame !== p.at) return;
    const h: HitDef = { ...LIVE, r: p.r, dmg: p.dmg, angle: p.angle, kb: p.kb, kbg: p.kbg, fx: 'gear' };
    spawn(w, f, 'gear', {
      x: f.x + f.facing * p.x, y: f.y + p.y, hp: p.hp, hits: [h], slot: m.slot,
      data: { r: p.r, step: p.step, move: p.move, rest: p.rest, ticks: p.ticks, tick: 0, t: 0, back: 0, n: 0 },
    });
  },
};
export const gearEntity: EntityScript = {
  update(w, e) {
    const d = e.data;
    d.t++;
    if (d.t <= d.move) {
      if (d.t === 1) { e.log = {}; d.hit = 0; d.tick++; cue(w, 'tick', e.owner, e.x, e.y, d.tick); }
      e.vx = (d.step / d.move) * e.facing * (d.back ? -1 : 1) * (d.reflected ? 1.2 : 1);
      e.x += e.vx;
    }
    if (d.t >= d.move + d.rest) {
      d.t = 0; d.n++;
      if (!d.back && d.n >= d.ticks) { d.back = 1; d.n = 0; } else if (d.back && d.n >= d.ticks) expire(w, e);
    }
  },
};

export const secondhand: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame !== p.at) return;
    f.fastfall = false;
    spawn(w, f, 'echo', { x: f.x, y: f.y, life: p.fuse + p.strike + 4, slot: m.slot, data: { fuse: p.fuse, strikeFor: p.strike, strike: 0, speed: p.speed } });
  },
};
export const echoEntity: EntityScript = {
  update(w, e) {
    const d = e.data;
    if (d.fuse > 0) { d.fuse--; if (d.fuse === 10) cue(w, 'tick', e.owner, e.x, e.y - 60, 9); return; }
    if (!d.strike) {
      d.strike = 1; d.n = 0;
      const p = FIGHTERS.tourbillon.moves.sspecial.params!; // hers even when Gavel bought it
      e.hits = [{ ...LIVE, x: 74, y: -64, r: p.r, dmg: p.dmg, angle: p.angle, kb: p.kb, kbg: p.kbg, fx: 'slash' }];
      cue(w, 'echo', e.owner, e.x, e.y - 60);
    }
    if (d.n++ < d.strikeFor) { e.vx = d.speed * e.facing; e.x += e.vx; } else { e.hits = []; d.strike = 2; }
  },
};

export const mainspring: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame < p.at) { if (!f.grounded) { f.vy *= 0.7; f.vx *= 0.88; m.v.g = 0.2; } return; }
    if (m.frame !== p.at) return;
    m.v.g = 1;
    if (Math.abs(f.input.x) > 0.3) f.facing = sgn(f.input.x);
    f.grounded = false; f.fastfall = false;
    f.vy = p.vy; f.vx = f.input.x * p.vx;
    cue(w, 'spring', f.id, f.x, f.y);
  },
};

export const rewind: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (m.frame < p.at) { if (!f.grounded) { f.vy *= 0.8; f.vx *= 0.9; } return; }
    if (m.frame !== p.at) return;
    const h = f.history[0];
    if (!h) return;
    cue(w, 'rewind', f.id, f.x, f.y - 60);
    f.x = f.px = h.x; f.y = f.py = h.y; f.vx = f.vy = f.kx = f.ky = 0;
    f.facing = h.facing; f.fastfall = false;
    // She gets back exactly the jumps she had then: no more, no less.
    f.jumps = h.jumps; f.usedUp = !!h.usedUp;
    f.grounded = false; f.history = [];
    m.hits = [{ from: p.at + 1, to: p.at + 4, x: 0, y: -58, r: p.hitR, dmg: p.dmg, angle: p.angle, kb: p.kb, kbg: p.kbg, fx: 'gear' }];
    cue(w, 'arrive', f.id, h.x, h.y - 60);
  },
};
/** The ghost is simply where Rewind would go. It exists whenever Rewind is ready, for everyone to see. */
export function updateGhosts(w: World): void {
  for (const f of w.fighters) {
    const own = f.def.moves.dspecial.script === 'rewind' && (f.cooldown.dspecial ?? 0) <= w.frame && !((f.sold.dspecial ?? 0) > w.frame);
    const bought = f.owned?.from === 'tourbillon' && f.owned.slot === 'dspecial';
    const ready = (own || bought) && f.state !== 'dead' && f.state !== 'respawn' && f.history.length > 10;
    let g = w.entities.find((e) => e.kind === 'ghost' && e.owner === f.id && !e.dead);
    if (!ready) { if (g) expire(w, g); continue; }
    const h = f.history[0];
    if (!g) g = spawn(w, f, 'ghost', { x: h.x, y: h.y, slot: 'dspecial', from: 'tourbillon' });
    g.px = g.x; g.py = g.y; g.x = h.x; g.y = h.y; g.facing = h.facing; g.data.facing = h.facing;
  }
}

export const thirteenth: MoveScript = {
  frame(w, f, m) {
    const p = m.def.params!;
    if (!f.grounded) f.vy = 0;
    if (m.frame !== p.at) return;
    f.v.tsCap = p.maxDmg;
    w.timestop = { owner: f.id, ticks: p.ticks, total: p.ticks };
    for (const v of w.fighters) if (v.id !== f.id) { v.v.tsHits = 0; v.v.tsKb = 0; v.v.tsKbg = 0; v.v.tsDmg = 0; } // a launch already on its way waits, it is not cancelled
    cue(w, 'timestop', f.id, f.x, f.y);
  },
};
export function endTimestop(w: World): void {
  const f: Fighter = w.fighters[w.timestop!.owner], p = f.def.moves.ultimate.params!;
  w.timestop = null;
  cue(w, 'timestart', f.id, f.x, f.y);
  for (const v of w.fighters) {
    if (v.id === f.id || !v.v.tsHits || v.state === 'dead') continue;
    const launch = launchSpeed(v.v.tsKb + (p.bonusKb ?? 6), v.v.tsKbg + (p.bonusKbg ?? 5), v.damage, v.def.stats.weight);
    emit(w, { t: 'hit', x: v.x, y: v.y - 60, by: f.id, to: v.id, dmg: 0, launch, angle: v.v.tsAngle, fx: 'gear', stop: 16, big: true, slot: 'ultimate', projectile: false });
    // Spikes banked in stopped time still launch upward: a guaranteed meteor would be no fun to lose to.
    const a = v.v.tsAngle > 180 ? 50 : v.v.tsAngle;
    if (!v.pending || v.pending.launch < launch) { v.lastHitBy = f.id; hurl(w, v, launch, a, sgn(v.v.tsDir || 1), 16); }
    v.v.tsHits = 0;
  }
}
