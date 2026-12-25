import { updateEntities } from '../sim/entities';
import { readInput, updateFighter } from '../sim/fighter';
import { Btn, type Fighter, type InputFrame, type SpecialSlot, type World } from '../sim/types';

/**
 * A private copy of the world holding only my own fighter, run with the real sim code. The CPU uses it to ask
 * "if I press this, where do I end up?" so recovery follows the move data with nothing hardcoded per fighter.
 */
export function copyWorld(w: World, id: number): World {
  const f = w.fighters[id];
  const buf: Fighter['buf'] = {};
  for (const k in f.buf) buf[k] = { ...f.buf[k] };
  const me: Fighter = {
    ...f, buf, v: { ...f.v }, cooldown: { ...f.cooldown }, sold: { ...f.sold }, stats: { ...f.stats }, stale: [],
    history: f.history.slice(), owned: f.owned ? { ...f.owned } : null,
    move: f.move ? { ...f.move, v: { ...f.move.v }, log: {} } : null,
  };
  const fighters = w.fighters.map((o) => (o === f ? me : { ...o, state: 'dead' as const, x: 1e5, move: null, v: {} }));
  const entities = w.entities.filter((e) => e.kind === 'step' || (e.solid && e.owner !== id)).map((e) => ({ ...e, data: { ...e.data } }));
  return { ...w, fighters, entities, events: [], timestop: null, cinematic: null };
}

export function tickCopy(w: World, id: number, inp: InputFrame): Fighter {
  const f = w.fighters[id];
  w.events = []; w.frame++;
  readInput(f, inp);
  f.history.push({ x: f.x, y: f.y, facing: f.facing, jumps: f.jumps, usedUp: f.usedUp ? 1 : 0 });
  if (f.history.length > 90) f.history.shift();
  updateFighter(w, f);
  updateEntities(w);
  return f;
}

/** One button press at a given tick of a sequence. The stick is pushed for the first ticks, then drifts. */
export interface Press { at: number; btn: number; x: number; y: number; hold: number }

export function seqInput(seq: Press[], t: number, drift: number): InputFrame {
  const out: InputFrame = { x: drift, y: 0, cx: 0, cy: 0, buttons: 0 };
  for (const p of seq) {
    if (t < p.at) continue;
    if (t < p.at + p.hold) out.buttons |= p.btn;
    if (t < p.at + 2) { out.x = p.x; out.y = p.y; }
  }
  return out;
}

// ───────────────────────────── recovery ─────────────────────────────

export interface Plan { seq: Press[]; track: { x: number; y: number }[]; ok: boolean; score: number }

export const offStage = (w: World, f: { x: number; y: number }, pad = 0) =>
  f.x < w.stage.main.x1 - pad || f.x > w.stage.main.x2 + pad || f.y > w.stage.main.y + 4;
const home = (w: World, f: Fighter) => {
  const m = w.stage.main, side = f.x < (m.x1 + m.x2) / 2 ? 1 : -1;
  return Math.abs(f.x - (side > 0 ? m.x1 : m.x2)) < 40 && f.y < m.y - 30 && f.x > m.x1 && f.x < m.x2 ? side * 0.6 : side;
};
export const homeStick = (w: World, f: Fighter) => (f.x > w.stage.main.x1 + 60 && f.x < w.stage.main.x2 - 60 && f.y < w.stage.main.y ? 0 : home(w, f));

/** Play a sequence from here and see whether it ends on the roof or on a ledge. */
export function tryPlan(w: World, id: number, seq: Press[], max = 170): Plan {
  const c = copyWorld(w, id), f = c.fighters[id], m = c.stage.main, b = c.stage.blast;
  const track: Plan['track'] = [];
  let best = 1e9;
  for (let t = 0; t < max; t++) {
    tickCopy(c, id, seqInput(seq, t, homeStick(c, f)));
    track.push({ x: f.x, y: f.y });
    if (f.state === 'ledge' || (f.grounded && f.state !== 'hitstun')) return { seq, track, ok: true, score: 0 };
    const edge = f.x < 0 ? m.x1 : m.x2;
    best = Math.min(best, Math.max(0, Math.abs(f.x) - Math.abs(edge)) + Math.max(0, f.y - m.y - 100) * 1.3);
    if (f.y - f.def.stats.height / 2 > b.bottom - 6 || f.x < b.left + 6 || f.x > b.right - 6) break;
  }
  return { seq, track, ok: false, score: best };
}

const press = (at: number, btn: number, x: number, y: number, hold = 2): Press => ({ at, btn, x, y, hold });

/**
 * Find a way home. Cheapest tools first (just drift, then the air jump), and each tool as late as is still safe.
 * `roll` is a random 0..1 used to vary the route, `nerve` 0..1 is how late it dares to act.
 */
export function planRecovery(w: World, id: number, roll: number, nerve: number, ghostSafe: boolean): Plan {
  const f = w.fighters[id], dir = f.x < 0 ? 1 : -1, moves = f.def.moves;
  let fallback: Plan | null = null;
  const attempt = (seq: Press[]) => {
    const p = tryPlan(w, id, seq);
    if (!p.ok && (!fallback || p.score < fallback.score)) fallback = p;
    return p;
  };
  /** Of a tool used at several times, the latest that works with a little room to spare. */
  const latest = (make: (t: number) => Press[], times: number[]): Plan | null => {
    const ok: Plan[] = [];
    for (const t of times) { const p = attempt(make(t)); if (p.ok) ok.push(p); else if (ok.length) break; }
    return ok.length ? ok[Math.max(0, Math.min(ok.length - 2, Math.round((ok.length - 1) * nerve)))] : null;
  };
  const plain = attempt([]);
  if (plain.ok || f.state === 'helpless') return plain;

  const ready = (s: SpecialSlot) => (f.sold[s] ?? 0) <= w.frame && (f.cooldown[s] ?? 0) <= w.frame;
  const J = (t: number) => press(t, Btn.JUMP, dir, 0), U = (t: number) => press(t, Btn.SPECIAL, dir, -1);
  const S = (t: number) => press(t, Btn.SPECIAL, dir, 0), D = (t: number) => press(t, Btn.SPECIAL, 0, 1);
  const A = (t: number) => press(t, Btn.SHIELD, dir * 0.7, -0.7);
  const T = [0, 6, 12, 18, 25, 33, 42, 52];
  const up = !f.usedUp, jump = f.jumps > 0 || (!f.usedWallJump);
  const sideHelps = ready('sspecial') && (moves.sspecial.script === 'cast' || moves.sspecial.script === 'secondhand');
  const rewind = moves.dspecial.script === 'rewind' && ready('dspecial') && ghostSafe;
  const tools: (() => Plan | null)[] = [];
  if (jump) tools.push(() => latest((t) => [J(t)], T));
  if (rewind) tools.push(() => latest((t) => [D(t)], [0]));
  if (sideHelps) tools.push(() => latest((t) => [S(t)], T));
  if (up) tools.push(() => latest((t) => [U(t)], T));
  // Now and then lead with a different tool, so the way home is not always the same.
  if (roll < 0.35 && tools.length > 1) tools.unshift(tools.splice(1 + Math.floor((roll / 0.35) * (tools.length - 1)), 1)[0]);
  for (const t of tools) { const p = t(); if (p) return p; }

  const pairs: ((a: number) => (t: number) => Press[])[] = [];
  if (jump && up) pairs.push((a) => (t) => [J(a), U(a + 10 + t)]);
  if (jump && sideHelps) pairs.push((a) => (t) => [J(a), S(a + 10 + t)]);
  if (sideHelps && up) pairs.push((a) => (t) => [S(a), U(a + moves.sspecial.total + 1 + t)]);
  for (const mk of pairs) for (const a of nerve > 0.5 ? [14, 0] : [0]) { const p = latest(mk(a), T); if (p) return p; }
  if (jump && sideHelps && up) { const p = latest((t) => [J(0), S(16 + t), U(16 + t + moves.sspecial.total + 1)], [0, 8, 16, 24]); if (p) return p; }
  if (jump && up) { const p = latest((t) => [J(0), J(18 + t), U(44 + t)], [0, 8, 16]); if (p) return p; }
  if (!f.usedAirDodge) {
    const last: ((t: number) => Press[])[] = [(t) => [A(t)]];
    if (jump) last.push((t) => [J(0), A(14 + t)]);
    if (up) last.push((t) => [A(t), U(t + 36)]);
    if (jump && up) last.push((t) => [J(0), A(14 + t), U(50 + t)]);
    for (const mk of last) { const p = latest(mk, [0, 8, 16, 24]); if (p) return p; }
  }
  return fallback ?? plain;
}

/** Quick yes or no: could I still get back from this state? Used before leaving the roof on purpose. */
export function canReturn(w: World, id: number): boolean {
  const f = w.fighters[id], d = f.x < 0 ? 1 : -1;
  const J = (t: number) => press(t, Btn.JUMP, d, 0), U = (t: number) => press(t, Btn.SPECIAL, d, -1);
  const tries: Press[][] = [[]];
  if (f.jumps > 0) tries.push([J(4)], [J(10)]);
  if (!f.usedUp) { tries.push([U(8)]); if (f.jumps > 0) tries.push([J(6), U(34)], [J(6), U(48)]); }
  return tries.some((s) => tryPlan(w, id, s).ok);
}
