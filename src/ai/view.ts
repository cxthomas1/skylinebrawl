import { G } from '../data';
import type { Entity, Fighter, FighterDef, FighterState, HitDef, MoveSlot, SpecialSlot, World } from '../sim/types';
import { approach, clamp, surfaces, type Surface } from '../sim/util';

/** What the opponent looked like on one tick. Only things a player can see on screen. */
export interface Snap {
  def: FighterDef;
  x: number; y: number; vx: number; vy: number; kx: number; ky: number;
  facing: 1 | -1; grounded: boolean; platform: number; fastfall: boolean;
  state: FighterState; sf: number; dur: number; rollDir: number;
  slot: MoveSlot | null; mframe: number; mtotal: number; hits: HitDef[]; script: string; charging: boolean; mdmg: number;
  damage: number; stocks: number; shield: number; invuln: number; hitstop: number; jumps: number; usedUp: boolean;
  lastSpecial: SpecialSlot | null; launched: number;
  /** Counts up with every new attack, so one attack gets one reaction. */
  attackId: number;
}
export interface SeenEntity { kind: Entity['kind']; owner: number; x: number; y: number; vx: number; vy: number; facing: 1 | -1; w: number; h: number; hp: number; hits: HitDef[]; age: number; data: Record<string, number>; life: number }
interface Frame { snaps: Snap[]; ents: SeenEntity[] }

const POINTS = 110;

/** The CPU's eyes: everything about the others and flying objects arrives `delay` ticks late. It watches one opponent at a time. */
export class Eyes {
  private ring: Frame[] = [];
  /** Per fighter: attacks counted so far, and the last one seen. */
  private log: { n: number; slot: MoveSlot | null; frame: number }[] = [];
  private since = 0;
  /** Who it is fighting right now. */
  target = -1;
  private path: { x: number; y: number }[] = [];
  private walk: Snap | null = null;
  private floors: Surface[] = [];
  age = 0;
  /** Time is stopped for them: they stay exactly where they are. */
  still = false;
  snap!: Snap;
  ents: SeenEntity[] = [];
  constructor(private delay: number) {}

  observe(w: World, id: number, frozen: boolean): boolean {
    this.choose(w, id);
    if (this.target < 0) return false;
    if (!frozen) {
      const snaps = w.fighters.map((o, i) => {
        const m = o.move, l = (this.log[i] ??= { n: 0, slot: null, frame: 0 });
        if (m && (m.slot !== l.slot || m.frame < l.frame)) l.n++;
        l.slot = m?.slot ?? null; l.frame = m?.frame ?? 0;
        return snapshot(o, i * 1e6 + l.n);
      });
      this.ring.push({ snaps, ents: w.entities.filter((e) => !e.dead).map(seen) });
      // A delay of 16.4 is 16 ticks most of the time and 17 now and then, so skill has no steps in it.
      const late = Math.floor(this.delay) + ((Math.floor(w.frame / 30) * 0.618) % 1 < this.delay % 1 ? 1 : 0);
      while (this.ring.length > late + 1) this.ring.shift();
    }
    if (!this.ring.length) return false;
    this.snap = this.ring[0].snaps[this.target]; this.ents = this.ring[0].ents;
    this.age = this.ring.length - 1;
    this.path = []; this.walk = null; this.floors = surfaces(w);
    return true;
  }

  /** The nearest opponent in play, with some loyalty: it only turns away for someone clearly closer, and not every moment. */
  private choose(w: World, id: number): void {
    const me = w.fighters[id], now = w.fighters[this.target];
    const cost = (o: Fighter) => Math.hypot(o.x - me.x, (o.y - me.y) * 1.3) + (o.state === 'respawn' || o.invuln > 40 ? 900 : 0) - Math.min(120, o.damage) * 0.8;
    let best = -1, low = Infinity;
    for (const o of w.fighters) if (o.id !== id && o.stocks > 0 && o.state !== 'dead' && cost(o) < low) { low = cost(o); best = o.id; }
    // Nobody up right now: keep looking at whoever will be back.
    if (best < 0) best = now && now.stocks > 0 ? now.id : w.fighters.find((o) => o.id !== id && o.stocks > 0)?.id ?? w.fighters.find((o) => o.id !== id)?.id ?? -1;
    if (best === this.target) return;
    const lost = !now || now.state === 'dead' || now.stocks <= 0 || (me.lastHitBy === best && me.state === 'hitstun');
    if (lost || (w.frame - this.since > 45 && low < cost(now) - 90)) { this.target = best; this.since = w.frame; }
  }

  /** Ticks (from now) until the opponent can act again, as far as can be told. 0 = free. */
  busy(): number {
    const s = this.snap;
    let r = 0;
    switch (s.state) {
      case 'attack': r = Math.min(70, s.mtotal - s.mframe) + (s.charging ? 12 : 0); break;
      case 'hitstun': case 'land': case 'roll': case 'spotdodge': case 'airdodge': case 'getup': case 'getuproll': case 'tech': case 'techroll':
      case 'shieldstun': case 'dizzy': r = s.dur - s.sf; break;
      case 'knockdown': r = Math.max(0, G.down.min - s.sf); break;
      case 'helpless': r = 40; break;
      case 'held': case 'reel': r = 12; break;
    }
    return Math.max(0, r + s.hitstop - this.age);
  }

  /** Where the opponent will probably be `n` ticks from now, if they keep doing what was seen. */
  at(n: number): { x: number; y: number } {
    if (this.still) return this.snap;
    const want = Math.min(POINTS - 1, Math.max(0, Math.round(n) + this.age));
    if (!this.walk) { this.walk = { ...this.snap }; this.path = [{ x: this.snap.x, y: this.snap.y }]; }
    while (this.path.length <= want) { advance(this.walk, this.path.length, this.floors); this.path.push({ x: this.walk.x, y: this.walk.y }); }
    return this.path[want];
  }
}

function seen(e: Entity): SeenEntity {
  return { kind: e.kind, owner: e.owner, x: e.x, y: e.y, vx: e.vx, vy: e.vy, facing: e.facing, w: e.w, h: e.h, hp: e.hp, hits: e.hits, age: e.age, data: { ...e.data }, life: e.life };
}
function snapshot(f: Fighter, attackId: number): Snap {
  const m = f.move;
  return {
    def: f.def, x: f.x, y: f.y, vx: f.vx, vy: f.vy, kx: f.kx, ky: f.ky, facing: f.facing, grounded: f.grounded, platform: f.platform, fastfall: f.fastfall,
    state: f.state, sf: f.sf, dur: f.dur, rollDir: f.v.rollDir || 0,
    slot: m?.slot ?? null, mframe: m?.frame ?? 0, mtotal: m?.total ?? 0, hits: m?.hits ?? [], script: m?.def.script ?? '', charging: !!m?.charging,
    mdmg: m ? Math.max(0, ...m.hits.map((h) => h.dmg)) : 0,
    damage: f.damage, stocks: f.stocks, shield: f.shield, invuln: f.invuln, hitstop: f.hitstop, jumps: f.jumps, usedUp: f.usedUp,
    lastSpecial: f.lastSpecial, launched: f.launched, attackId,
  };
}

/** One tick of educated guesswork about the opponent's motion. */
function advance(s: Snap, t: number, floors: Surface[]): void {
  if (s.hitstop > 0) { s.hitstop--; return; }
  const st = s.def.stats;
  s.sf++;
  if (s.state === 'ledge' || s.state === 'respawn' || s.state === 'dead' || s.state === 'held' || s.state === 'reel') return;
  const k = Math.hypot(s.kx, s.ky), stun = s.state === 'hitstun' && s.sf < s.dur;
  if (k > 0) { const n = Math.max(0, k - G.launch.drag * (s.grounded ? 1.8 : 1)) / k; s.kx *= n; s.ky *= n; }
  if (s.grounded) {
    if (s.state === 'roll' || s.state === 'techroll' || s.state === 'getuproll') {
      const d = G.dodge.roll.dist;
      s.vx = s.sf < s.dur ? s.rollDir * (d / s.dur) * Math.max(0, 1.7 - 1.4 * (s.sf / s.dur)) : 0;
    } else if (!((s.state === 'run' || s.state === 'dash' || s.state === 'walk') && t < 22)) s.vx = approach(s.vx, 0, st.friction);
    s.x += s.vx + s.kx;
    const p = floors.find((q) => q.id === s.platform);
    if (p) s.x = clamp(s.x, p.x1, p.x2);
    return;
  }
  const g = st.gravity * (stun ? G.launch.gravityScale : 1), cap = (s.fastfall ? st.fastFall : st.fall) * (stun ? G.launch.fallScale : 1);
  s.vy = Math.min(cap, s.vy + g);
  const oy = s.y;
  s.x += s.vx + s.kx; s.y += s.vy + s.ky;
  if (s.vy + s.ky < 0) return;
  for (const p of floors) {
    if (oy > p.y + 0.5 || s.y < p.y || s.x < p.x1 || s.x > p.x2) continue;
    s.y = p.y; s.grounded = true; s.platform = p.id; s.vy = s.ky = 0; s.vx *= 0.3;
    return;
  }
}
