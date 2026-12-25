import type { Entity, EntityKind, Fighter, FighterId, HitDef, MoveSlot, World } from './types';
import { ENTITY_SCRIPTS } from './scripts';
import { boostOf, cue, emit, floorBelow } from './util';

export interface SpawnOpts {
  x: number; y: number; vx?: number; vy?: number; life?: number; hp?: number; w?: number; h?: number;
  solid?: boolean; hits?: HitDef[]; data?: Record<string, number>; facing?: 1 | -1; slot: MoveSlot; from?: FighterId;
}
export function spawn(w: World, owner: Fighter, kind: EntityKind, o: SpawnOpts): Entity {
  const e: Entity = {
    id: w.nextId++, kind, owner: owner.id, x: o.x, y: o.y, px: o.x, py: o.y, vx: o.vx ?? 0, vy: o.vy ?? 0,
    facing: o.facing ?? owner.facing, age: 0, life: o.life ?? -1, hp: o.hp ?? 0, w: o.w ?? 0, h: o.h ?? 0,
    solid: !!o.solid, hits: o.hits ?? [], log: {}, hitstop: 0, slot: o.slot, from: o.from ?? owner.move?.from ?? owner.char,
    data: { ...o.data }, dead: false,
  };
  if (o.hp) e.data.maxHp = o.hp;
  const boost = boostOf(owner, e.from);
  if (boost !== 1) e.data.mul = (e.data.mul || 1) * boost;
  w.entities.push(e);
  emit(w, { t: 'spawn', kind, id: e.id, owner: owner.id, x: e.x, y: e.y });
  return e;
}

export function expire(w: World, e: Entity, broken = false): void {
  if (e.dead) return;
  e.dead = true;
  emit(w, { t: 'expire', kind: e.kind, id: e.id, owner: e.owner, x: e.x, y: e.y, broken });
  ENTITY_SCRIPTS[e.kind]?.end?.(w, e, broken);
}
export const breakEntity = (w: World, e: Entity) => expire(w, e, true);

const PROJECTILES: EntityKind[] = ['shard', 'gear', 'lot', 'shock'];
export const isProjectile = (e: Entity) => PROJECTILES.includes(e.kind) || (e.kind === 'anchor' && e.data.mode < 2);

export function updateEntities(w: World): void {
  for (const e of w.entities) {
    if (e.dead) continue;
    if (w.timestop && w.timestop.owner !== e.owner) { e.px = e.x; e.py = e.y; continue; }
    e.px = e.x; e.py = e.y;
    if (e.data.shake > 0) e.data.shake--;
    if (e.hitstop > 0) { e.hitstop--; continue; }
    e.age++;
    ENTITY_SCRIPTS[e.kind]?.update?.(w, e);
    if (e.dead) continue;
    if (e.life > 0 && e.age >= e.life) { expire(w, e); continue; }
    if (isProjectile(e) && !e.data.pull) paneBlock(w, e);
    const b = w.stage.blast;
    if (isProjectile(e) && (e.x < b.left - 200 || e.x > b.right + 200 || e.y > b.bottom + 200)) expire(w, e);
  }
}

/** Projectiles stop at someone else's pane and chip it. */
function paneBlock(w: World, e: Entity): void {
  const r = e.hits[0]?.r ?? 18;
  for (const p of w.entities) {
    if (p.dead || !p.solid || p.owner === e.owner) continue;
    const lo = Math.min(e.x, e.px) - r, hi = Math.max(e.x, e.px) + r;
    if (hi < p.x - p.w / 2 || lo > p.x + p.w / 2 || e.y < p.y - p.h || e.y - r > p.y) continue;
    p.hp -= (e.hits[0]?.dmg ?? 4) * 1.4; p.data.shake = 6;
    emit(w, { t: 'clank', x: p.x, y: e.y });
    if (p.hp <= 0) expire(w, p, true);
    expire(w, e, true);
    return;
  }
}

/** Shared ballistic step. Returns true when it touched a floor. */
export function ballistic(w: World, e: Entity, g: number): boolean {
  e.vy += g;
  const floor = floorBelow(w, e.x, e.y);
  e.x += e.vx; e.y += e.vy;
  const m = w.stage.main;
  if (e.y > m.y + 6 && e.x > m.x1 && e.x < m.x2) return true; // building side
  if (floor !== null && e.vy > 0 && e.y >= floor) { e.y = floor; return true; }
  return false;
}
export { cue };
