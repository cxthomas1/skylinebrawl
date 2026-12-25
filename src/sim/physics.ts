import { G } from '../data';
import { breakEntity } from './entities';
import { grabLedge, onOwnStep, tryLedge } from './fighter';
import { MOVE_SCRIPTS } from './scripts';
import { Btn, type Fighter, type World } from './types';
import { approach, clamp, consume, cue, emit, held, setState, sgn, slowOf, surfaceUnder, surfaces } from './util';

const FALLS_OFF = new Set(['walk', 'dash', 'run', 'hitstun', 'tumble', 'air']);

/** Gravity, integration and collision for one fighter, one tick. */
export function physics(w: World, f: Fighter): void {
  const s = f.def.stats, L = G.launch, stun = f.state === 'hitstun';
  const k = Math.hypot(f.kx, f.ky);
  if (k > 0) {
    const n = Math.max(0, k - L.drag * (f.grounded ? 1.8 : 1)) / k;
    f.kx *= n; f.ky *= n;
  }
  const slow = slowOf(f);
  if (!f.grounded) {
    let g = s.gravity, cap = f.fastfall ? s.fastFall : s.fall;
    if (stun) { g *= L.gravityScale; cap *= L.fallScale; } else {
      if (f.state === 'attack' && f.move) g *= f.move.v.g ?? f.move.def.gravity ?? 1;
      if (f.state === 'airdodge' && f.v.dodgeDir && f.sf <= G.dodge.air.drive) g = 0;
    }
    if (g > 0) f.vy = f.vy > cap ? approach(f.vy, cap, 1.2) : Math.min(cap, f.vy + g * slow);
  }
  const m = stun ? 1 : slow;
  const oy = f.y;
  f.wallTouch = 0;
  if (!f.grounded) f.v.airTime = Math.min(600, (f.v.airTime || 0) + 1);
  f.x += f.vx * m + f.kx;
  if (!f.grounded) f.y += f.vy * m + f.ky;

  if (f.grounded) stayOn(w, f);
  else {
    if (!walls(w, f)) land(w, f, oy);
    if (!f.grounded) tryLedge(w, f);
  }
}

function stayOn(w: World, f: Fighter): void {
  const p = surfaceUnder(w, f.platform);
  if (!p) { leave(f); return; }
  f.y = p.y;
  panes(w, f);
  if (f.x >= p.x1 && f.x <= p.x2) return;
  if (FALLS_OFF.has(f.state)) { leave(f); return; }
  // Everything else stops at the edge.
  f.x = clamp(f.x, p.x1, p.x2); f.vx = 0; f.kx = 0;
}
function leave(f: Fighter): void {
  f.grounded = false; f.vy = 0;
  if (f.state !== 'hitstun' && f.state !== 'tumble' && f.state !== 'attack') { setState(f, 'air'); f.coyote = G.input.coyote; }
}

function land(w: World, f: Fighter, oy: number): void {
  const vy = f.vy + f.ky;
  if (vy < 0) return;
  // Holding down passes through platforms, unless you are attacking or helpless.
  const pass = f.dropThrough > 0 || (f.input.y > 0.6 && (f.state === 'air' || f.state === 'airdodge'));
  for (const p of surfaces(w)) {
    if (p.id !== -1 && pass) continue;
    const lip = f.coyote > 0 ? 0 : 5; // someone who just walked off is not caught again
    if (oy > p.y + 0.5 || f.y < p.y || f.x < p.x1 - lip || f.x > p.x2 + lip) continue;
    f.y = p.y;
    touchDown(w, f, p.id, vy);
    return;
  }
}

function touchDown(w: World, f: Fighter, id: number, speed: number): void {
  const s = f.def.stats, hard = speed > s.fall * 1.15;
  const wasTumble = f.state === 'tumble' || (f.state === 'hitstun' && f.launched >= G.launch.tumbleAt);
  if (f.state === 'hitstun' && f.ky > 9 && !f.v.bounced && !tech(w, f, id)) {
    // Driven into the floor: bounce once and stay in hitstun.
    f.v.bounced = 1; f.ky = -f.ky * G.launch.groundBounce; f.vy = 0;
    emit(w, { t: 'knockdown', f: f.id, x: f.x, y: f.y });
    return;
  }
  const move = f.move, slot = move?.slot;
  f.grounded = true; f.platform = id; f.vy = 0; f.ky = 0;
  f.fastfall = false; f.v.airTime = 0;
  if (!onOwnStep(w, f)) { f.jumps = s.airJumps; f.usedUp = f.usedAirDodge = f.usedWallJump = false; f.ledgeGrabs = 0; }
  if (f.state === ('tech' as string) || f.state === ('techroll' as string)) return;
  if (wasTumble) {
    if (tech(w, f, id)) return;
    f.vx = f.kx * 0.5; f.kx = 0;
    setState(f, 'knockdown', G.down.max);
    emit(w, { t: 'knockdown', f: f.id, x: f.x, y: f.y });
    return;
  }
  const lag = (n: number) => { setState(f, 'land', n); emit(w, { t: 'land', f: f.id, hard: hard || n > 10, x: f.x, y: f.y }); };
  switch (f.state) {
    case 'air': lag(hard ? G.hardLand : G.landLag); break;
    case 'helpless': f.vx *= 0.4; lag(G.helplessLand); break;
    case 'airdodge': f.vx *= 0.95; f.invuln = 0; lag(f.v.dodgeDir ? G.dodge.air.land : G.dodge.airNeutral.land); break;
    case 'attack': {
      const d = move!.def;
      if (MOVE_SCRIPTS[d.script ?? '']?.land?.(w, f, move!)) break;
      if (d.autoCancel) {
        const inWindow = move!.frame >= d.autoCancel[0] && move!.frame <= d.autoCancel[1];
        f.move = null; lag(inWindow ? d.landLag ?? 10 : G.landLag);
      } else if (d.landLag && slot === 'uspecial') { f.move = null; f.vx *= 0.4; MOVE_SCRIPTS[d.script ?? '']?.end?.(w, f, move!, false); lag(d.landLag); }
      else emit(w, { t: 'land', f: f.id, hard: false, x: f.x, y: f.y });
      break;
    }
    case 'dizzy': case 'hitstun': emit(w, { t: 'land', f: f.id, hard: false, x: f.x, y: f.y }); break;
  }
}

/** Shield pressed just before impact cancels the knockdown. */
function tech(w: World, f: Fighter, id: number): boolean {
  if (f.buf[Btn.SHIELD].age > G.input.tech || f.v.mash) return false;
  consume(f, Btn.SHIELD);
  f.kx = f.ky = f.vx = f.vy = 0; f.grounded = true; f.platform = id;
  if (Math.abs(f.input.x) > 0.5) { setState(f, 'techroll', G.down.techRoll); f.v.rollDir = sgn(f.input.x); } else setState(f, 'tech', G.down.tech);
  f.invuln = 2;
  emit(w, { t: 'tech', f: f.id, x: f.x, y: f.y });
  return true;
}

/** Building sides. Returns true if the fighter was set on the roof. */
function walls(w: World, f: Fighter): boolean {
  const m = w.stage.main, hw = f.def.stats.width * 0.4;
  panes(w, f);
  if (f.y <= m.y + 2 || f.x + hw <= m.x1 || f.x - hw >= m.x2) return false;
  if (f.py <= m.y + 1 && f.x > m.x1 - 5 && f.x < m.x2 + 5) return false; // coming from above: land() handles it
  const side = f.px < (m.x1 + m.x2) / 2 ? -1 : 1, edge = side < 0 ? m.x1 : m.x2;
  // Clipping the lip on the way in: forgive it.
  if (f.y <= m.y + 20 && f.vx * side < 0 && f.vy > -6 && f.state !== 'hitstun') {
    f.y = m.y; f.x = edge - side * 3; touchDown(w, f, -1, 0);
    return true;
  }
  f.x = edge + side * hw;
  hitWall(w, f, -side as 1 | -1);
  return false;
}

/** Solid light panes belong to everyone but their maker. */
function panes(w: World, f: Fighter): void {
  for (const e of w.entities) {
    if (!e.solid || e.dead || e.owner === f.id) continue;
    const hw = f.def.stats.width * 0.4 + e.w / 2;
    if (Math.abs(f.x - e.x) >= hw && (f.px - e.x) * (f.x - e.x) > 0) continue;
    if (f.y <= e.y - e.h + 6 || f.y - f.def.stats.height >= e.y) continue;
    const side = f.px < e.x ? -1 : 1;
    const speed = Math.abs(f.kx);
    f.x = e.x + side * hw;
    if (f.state === 'hitstun' && speed > 7) { e.hp -= speed * 0.55; e.data.shake = 6; if (e.hp <= 0) breakEntity(w, e); }
    hitWall(w, f, -side as 1 | -1);
  }
}

/** dir: where the wall is relative to the fighter. */
function hitWall(w: World, f: Fighter, dir: 1 | -1): void {
  if (f.kx * dir > 7 && f.state === 'hitstun') {
    if (f.buf[Btn.SHIELD].age <= G.input.tech && !f.v.mash) {
      consume(f, Btn.SHIELD);
      f.kx = f.ky = f.vx = 0; f.vy = -4; f.invuln = 14; setState(f, 'air');
      emit(w, { t: 'tech', f: f.id, x: f.x + dir * 20, y: f.y - 60 });
      return;
    }
    f.kx *= -G.launch.wallBounce;
    cue(w, 'wallhit', f.id, f.x + dir * f.def.stats.width * 0.4, f.y - 60, Math.abs(f.kx));
    return;
  }
  if (f.kx * dir > 0) f.kx = 0;
  if (f.vx * dir > 0) f.vx = 0;
  if (!f.grounded) f.wallTouch = dir;
}

/** Standing fighters shoulder each other apart instead of overlapping. */
export function separate(w: World): void {
  if (w.timestop) return;
  const fs = w.fighters;
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
    const a = fs[i], b = fs[j];
    if (!a.grounded || !b.grounded || a.hitstop > 0 || b.hitstop > 0 || Math.abs(a.y - b.y) > 20) continue;
    if (soft(a) || soft(b)) continue;
    const min = (a.def.stats.width + b.def.stats.width) * 0.36, dx = b.x - a.x;
    if (Math.abs(dx) >= min) continue;
    const push = Math.min(2.4, (min - Math.abs(dx)) / 2) * (dx === 0 ? (a.id < b.id ? 1 : -1) : sgn(dx));
    nudge(w, a, -push); nudge(w, b, push);
  }
}
const soft = (f: Fighter) => ['dead', 'held', 'hold', 'roll', 'techroll', 'getuproll', 'spotdodge', 'ledgeclimb', 'ledgeroll', 'reel', 'respawn'].includes(f.state);
function nudge(w: World, f: Fighter, dx: number): void {
  const p = surfaceUnder(w, f.platform);
  f.x = p ? clamp(f.x + dx, p.x1, p.x2) : f.x + dx;
}
export { grabLedge, held };
