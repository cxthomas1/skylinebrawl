/** Puts the frame together. Owns nothing but order: see camera, stage, entities, fx, hud, announce for the drawing. */
import type { Entity, Fighter, World } from '../sim/types';
import { ENTER, entering, type FighterView, type Renderer } from './api';
import { createAnnouncer } from './announce';
import { createCamera, inPlay } from './camera';
import { INK, star } from './cel';
import { chainLinks, createEntities, type Scene } from './entities';
import { createFighterView } from './fighter-view';
import { CREAM, clamp, colorsOf, createFx, easeIn, easeInOut, easeOut, glint, goodbye, hash, lerp } from './fx';
import { createHud } from './hud';
import { PALETTES } from './palette';
import { drawPortrait } from './portrait';
import { createStage } from './stage';

/** Above this many pixels a 2D canvas stops being cheap; big hi-dpi screens render slightly under native. */
const MAX_PIXELS = 2560 * 1440;

const CUE_SHAKE: Record<string, number> = { splash: 0.75, slam: 0.5, timestop: 0.55, timestart: 0.6, wallhit: 0.25, shatter: 0.2, clash: 0.25 };

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const cam = createCamera(), stage = createStage(), ents = createEntities(), fx = createFx();
  const hud = createHud(drawPortrait), say = createAnnouncer(drawPortrait);
  const pos = new Float32Array(16);
  let views: FighterView[] = [], cast = '', time = 0;
  const order: number[] = [];
  /** Exact ticks since each fighter's entrance cue for the frame being drawn; Infinity when they are simply there. */
  const act: number[] = [];
  const here = (f: Fighter) => act[f.id] >= 0;
  let quality = 1, touch = false;
  /** Fighters on their way out over the skyline or against the lens. */
  let leaving: { kind: 'far' | 'lens'; a: number; f: Fighter; v: FighterView; x: number }[] = [];
  /** How far the lot board hangs out, 0 to 1. */
  let board = 1;

  const r: Renderer = {
    settings: { shake: 1, flash: true, hitboxes: false, hud: true, quality: 1, touch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches },
    reset, tick, draw, resize,
  };

  function castOf(w: World) { return w.stage.id + w.fighters.map((f) => f.char + f.palette).join(); }

  function reset(world: World) {
    cast = castOf(world);
    views = world.fighters.map((f) => createFighterView(f.char, f.palette));
    resize();
    cam.reset(world);
    stage.reset(world.stage, hour(world)); board = cam.compact ? 0 : 1;
    ents.reset(world, (f) => createFighterView(f.char, f.palette));
    fx.reset(world); hud.reset(world); say.reset(); leaving = [];
  }

  /** 0 at full stocks, 1 when it is last stock for everyone. A lopsided match darkens too, just less. */
  function hour(w: World): number {
    const per = w.rules.stocks, n = w.fighters.length;
    if (w.sudden) return 1;
    if (w.rules.training) return 0;
    if (w.rules.timed) return w.rules.time > 0 ? clamp(Math.floor((1 - w.clock / (w.rules.time * 60)) * 5) / 4, 0, 1) : 0; // five steps: each change re-bakes the skyline
    if (per <= 0) return 0;
    if (per === 1) return 0.62;
    let left = 0, low = per;
    for (const f of w.fighters) { const s = clamp(f.stocks, 1, per); left += s; low = Math.min(low, s); }
    return 0.5 * (1 - (left - n) / (n * per - n)) + 0.5 * (1 - (low - 1) / (per - 1));
  }

  function resize() {
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    quality = clamp(r.settings.quality, 0.5, 1);
    let k = Math.min(2, window.devicePixelRatio || 1);
    k = Math.min(k, Math.sqrt(MAX_PIXELS / Math.max(1, w * h))) * quality;
    const W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    touch = r.settings.touch;
    const compact = touch || (Math.min(w, h) < 540 && window.matchMedia('(pointer: coarse)').matches);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    if (cam.W !== W || cam.H !== H || cam.compact !== compact || cam.thumbs !== touch || cam.px !== k) cam.resize(W, H, k, compact, touch);
    const css = getComputedStyle(document.documentElement), edge = (v: string) => (parseFloat(css.getPropertyValue(v)) || 0) * k;
    cam.insetL = edge('--sl'); cam.insetR = edge('--sr');
    stage.resize(cam, quality < 0.8);
  }

  function tick(world: World) {
    if (castOf(world) !== cast) reset(world);
    fx.allowFlash = r.settings.flash; cam.shake = r.settings.shake;
    fx.tick(world); hud.tick(world); say.tick(world);
    for (const e of world.events) {
      switch (e.t) {
        case 'hit': {
          const p = clamp(e.launch / 36, 0, 1.2), v = world.fighters[e.to], d = v && world.fighters[e.by] && v.x < world.fighters[e.by].x ? -1 : 1, a = (e.angle * Math.PI) / 180;
          cam.hit(0.1 + p * 0.5 + (e.big ? 0.12 : 0), Math.cos(a) * d * p * 15, -Math.sin(a) * p * 15);
          break;
        }
        case 'parry': cam.hit(0.32); break;
        case 'shieldbreak': cam.hit(0.6); break;
        case 'ko': {
          const kind = goodbye(world, e), f = world.fighters[e.f];
          if (kind) leaving.push({ kind, a: 0, f: { ...f, state: 'tumble', x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, kx: 6, ky: -6, hitstop: 0, invuln: 0, move: null }, v: createFighterView(f.char, f.palette), x: cam.toX(e.x) / cam.W });
          else cam.ko(e.x, e.y, e.last);
          break;
        }
        // Everyone has been moved: new views, so no cape or walk cycle stretches across the roof, and the camera starts over.
        case 'sudden': fx.reset(world); leaving = []; views = world.fighters.map((f) => createFighterView(f.char, f.palette)); cam.reset(world); break;
        case 'land': if (e.hard) cam.hit(0.14, 0, 3); break;
        case 'knockdown': cam.hit(0.2, 0, 4); break;
        case 'cue': if (e.name === 'gavel') { if ((e.n ?? 0) > 1) cam.hit(0.7, 0, 15); } else if (CUE_SHAKE[e.name]) cam.hit(CUE_SHAKE[e.name], 0, CUE_SHAKE[e.name] * 14); break;
        default: break;
      }
    }
    for (const f of world.fighters) {
      const t = entering(world, f.id);
      if (t === null || t < 0 || t > ENTER.len) continue;
      fx.enter(f, t, f.x, f.y, views[f.id].joint('prop'));
      if (f.char === 'ballast' && t === ENTER.land.ballast) cam.hit(0.24, 0, 9);
      else if (f.char === 'gavel' && t === ENTER.rap) cam.hit(0.12, 0, 3);
    }
    stage.setTime(hour(world));
  }

  /**
   * Where a fighter is drawn and what they are doing `t` ticks after their cue. Moves pos[] and returns a stand-in for the view.
   * By ENTER.len all of them stand on their real spot.
   */
  function entrance(f: Fighter, t: number, done: boolean): Fighter {
    const g: Fighter = { ...f, state: 'win' }, d = f.facing, i = f.id * 2, land = ENTER.land[f.char];
    let from = land; // the tick the current state began
    if (f.char === 'fresnel') { // steps out of a flash and walks on
      if (t < land) { const at = Math.max(0, t - 4) / (land - 4); g.state = 'walk'; from = 0; g.vx = 5 * d; pos[i] -= 150 * (1 - at) * d; }
    } else if (f.char === 'ballast') { // rides his own chain down
      if (t < land) { const q = t / land; g.state = 'respawn'; from = 0; g.grounded = false; g.vy = 24; pos[i + 1] -= 560 * (1 - q * q); }
      else if (t < land + 9) { g.state = 'land'; g.dur = 9; } else from = land + 9;
    } else if (f.char === 'tourbillon') { // slides in backwards, as if it had already happened
      if (t < land) { g.state = 'brake'; from = 0; pos[i] += slideAt(t) * d; }
    } else { from = 4; pos[i + 1] += liftAt(t); if (t < from) { g.state = 'respawn'; from = 0; } } // comes up through the roof on his podium
    if (done) { g.state = 'idle'; from = ENTER.ready - ENTER.first - f.id * ENTER.gap; }
    g.sf = Math.max(1, Math.floor(t) - from + 1);
    return g;
  }
  const slideAt = (t: number) => 210 * Math.pow(1 - clamp(t / ENTER.land.tourbillon, 0, 1), 2);
  /** The podium's top against the roof: from 170 below to 40 above, then flush again. */
  const PODIUM = 40;
  const liftAt = (t: number) => (t < ENTER.sink ? lerp(170, -PODIUM, easeOut(clamp(t / ENTER.land.gavel, 0, 1))) : lerp(-PODIUM, 0, easeInOut(clamp((t - ENTER.sink) / 9, 0, 1))));
  /** Whatever a fighter arrives on. Returns true if the figure itself has to be cut off at roof level. */
  function ride(f: Fighter, t: number, s: Scene): boolean {
    const x = pos[f.id * 2], y = pos[f.id * 2 + 1];
    if (f.char === 'ballast' && t < 44) {
      const up = t - ENTER.land.ballast - 5, foot = y + 2 - (up > 0 ? up * up * 5 : 0), cx = x - 20 * f.facing;
      if (foot < cam.t) return false;
      chainLinks(ctx, cx, foot - 1022, cx, foot - 6, 0, PALETTES.ballast[f.palette]?.m.metal2 ?? PALETTES.ballast[0].m.metal2, 11);
      if (up < 0) { ctx.fillStyle = INK; ctx.fillRect(x - 46, y - 1, 92, 15); ctx.fillStyle = stage.look.brass; ctx.fillRect(x - 42, y + 3, 84, 4); ctx.fillStyle = stage.look.brassS; ctx.fillRect(x - 42, y + 7, 84, 3); }
    } else if (f.char === 'tourbillon' && t < ENTER.land.tourbillon + 5) {
      const c = colorsOf(f);
      for (const k of [7, 3.5]) {
        const off = (slideAt(t - k) - slideAt(t)) * f.facing;
        if (Math.abs(off) > 12) { ctx.save(); ctx.translate(off, 0); views[f.id].draw(ctx, { flat: c.accent, alpha: 0.35 }); ctx.restore(); }
      }
    } else if (f.char === 'gavel' && t < ENTER.sink + 9) {
      ctx.save(); ctx.beginPath(); ctx.rect(x - 200, f.y - 900, 400, 900); ctx.clip();
      const e: Entity = { id: -1, kind: 'podium', owner: f.id, x, y: y + PODIUM, px: x, py: y + PODIUM, vx: 0, vy: 0, facing: f.facing, age: 60, life: 200, hp: 1, w: 0, h: PODIUM - 10, solid: false, hits: [], log: {}, hitstop: 0, slot: 'uspecial', from: f.char, data: {}, dead: false };
      ents.back(ctx, { ...s, world: { ...s.world, entities: [e] } });
      return true;
    }
    return false;
  }

  function draw(world: World, alpha: number, dt: number) {
    if (castOf(world) !== cast) reset(world);
    if (r.settings.quality !== quality || r.settings.touch !== touch) resize();
    time += dt;
    cam.shake = r.settings.shake; fx.allowFlash = r.settings.flash;
    for (const f of world.fighters) {
      pos[f.id * 2] = lerp(f.px, f.x, alpha); pos[f.id * 2 + 1] = lerp(f.py, f.y, alpha);
    }
    cam.update(world, pos, dt);
    for (const f of world.fighters) {
      const cue = entering(world, f.id), t = act[f.id] = cue === null ? Infinity : cue - 1 + alpha;
      if (t >= 0) views[f.id].update(cue === null ? f : entrance(f, t, world.phaseFrame >= ENTER.ready), world, pos[f.id * 2], pos[f.id * 2 + 1], dt);
    }
    stage.update(dt);
    // The lot board is put away for the winner's picture, and on phones the clock hangs where it would be.
    board += clamp((cam.compact || world.phase === 'end' ? 0 : 1) - board, -dt / 14, dt / 14);
    for (const g of leaving) { const was = g.a; g.a += dt; g.v.update(g.f, world, 0, 0, dt); if (g.kind === 'lens' && was < 7 && g.a >= 7) cam.hit(0.62, 0, 10); }
    if (leaving.length) leaving = leaving.filter((g) => g.a < 50);
    fx.update(world, pos, dt);
    const s: Scene = { world, views, pos, alpha, dt, time, cam, floor: stage.floorBelow };

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    const print = fx.print.ticks > 0 && r.settings.flash;
    if (print) printFrame(world);
    else {
      stage.drawBackdrop(ctx, cam);
      for (const g of leaving) if (g.kind === 'far') far(g);
      cam.apply(ctx);
      ents.backstage(ctx, s);
      stage.drawPlay(ctx, cam, sign(world), board);
      shadows(world);
      ents.back(ctx, s);
      fx.drawBehind(ctx);
      fighters(world, s);
      ents.front(ctx, s);
      fx.drawFront(ctx, world, pos);
      ents.veil(ctx, s);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      fx.drawScreen(ctx, cam.W, cam.H, cam.toX, cam.toY);
      for (const g of leaving) if (g.kind === 'lens') lens(g);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    if (r.settings.hitboxes) { cam.apply(ctx); hud.debug(ctx, world, cam); }
    if (!world.cinematic && r.settings.hud) {
      // A tag goes up once there is someone under it, and after the bell only the winner keeps theirs.
      const up = world.phase === 'intro' ? world.fighters.filter((f) => act[f.id] >= ENTER.land[f.char]) : world.phase === 'end' && world.winner >= 0 ? [world.fighters[world.winner]] : world.fighters;
      hud.markers(ctx, up.length < world.fighters.length ? { ...world, fighters: up } : world, views, pos, cam);
    }
    if (!print) { cam.apply(ctx); fx.drawWords(ctx, cam.l, cam.r, cam.t + (cam.compact ? (world.fighters.length > 2 ? 146 : 112) * cam.px : 0) / cam.zoom); } // clear of cards and clock
    // The clock steps aside for the auctioneer: under three or four cards on a phone it hangs where he speaks, on a desktop SOLD! ends up over it.
    const hush = say.busy && (cam.compact ? world.fighters.length > 2 : world.phase === 'end' && world.phaseFrame > (world.clock === 0 ? 96 : 34));
    if (r.settings.hud) hud.draw(ctx, hush ? { ...world, clock: -1 } : world, views, pos, cam, dt, time);
    if (r.settings.flash) curtain(world, alpha);
    if (r.settings.hud) say.draw(ctx, world, cam.W, cam.H, dt, cam.compact);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** FINAL BID moves everyone at once: a slanted panel closes over the last of TIME!, the cut happens under it, and it opens again. */
  const CUT_IN = 52, CUT_OUT = 12;
  let cutAt = 0;
  function curtain(world: World, alpha: number) {
    const t = world.phaseFrame - 1 + alpha;
    let a: number, b: number; // covered part of the screen, 0..1
    if (world.phase === 'time' && t > CUT_IN) { cutAt = -1; a = 0; b = clamp((t - CUT_IN) / 7, 0, 1); }
    else if (world.phase === 'intro' && world.sudden) { if (cutAt < 0) cutAt = world.phaseFrame; a = easeIn(clamp((t - cutAt) / CUT_OUT, 0, 1)); b = 1; } else return;
    if (a >= 1) return;
    const W = cam.W, H = cam.H, k = H * 0.22, X = (q: number) => lerp(-k - 20, W + k + 20, q);
    const panel = (l: number, q: number, col: string) => { ctx.beginPath(); ctx.moveTo(l + k / 2, 0); ctx.lineTo(q + k / 2, 0); ctx.lineTo(q - k / 2, H); ctx.lineTo(l - k / 2, H); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
    const e = H * 0.012; ctx.setTransform(1, 0, 0, 1, 0, 0);
    panel(X(a) - e * 3, X(b) + e * 3, INK); panel(X(a) - e * 2, X(b) + e * 2, '#ffc940'); panel(X(a) - e, X(b) + e, INK); panel(X(a), X(b), '#8e1238');
  }

  // Both goodbyes are over inside 50 ticks, before the fighter can be back on the crane (respawn delay is 55).
  type Leaving = (typeof leaving)[number];
  function figure(g: Leaving, x: number, y: number, z: number, rot: number, sx = 1, sy = 1) {
    const cs = Math.cos(rot) * z, sn = Math.sin(rot) * z;
    ctx.setTransform(cs * sx, sn * sx, -sn * sy, cs * sy, x, y); ctx.translate(0, g.f.def.stats.height * 0.5);
    g.v.draw(ctx);
  }
  /** Flung out past the city: smaller and smaller, then a star. Drawn behind the roof. */
  function far(g: Leaving) {
    const u = cam.H / 720, side = g.x < 0.5 ? -1 : 1, x0 = cam.W * (0.5 + side * 0.13), x1 = cam.W * (0.5 + side * 0.25), y1 = cam.H * (cam.compact ? 0.42 : 0.29), q = clamp(g.a / 32, 0, 1), c = colorsOf(g.f);
    const at = (k: number): [number, number] => { const e = easeOut(k); return [lerp(x0, x1, e), lerp(-cam.H * 0.12, y1, e) - Math.sin(k * Math.PI) * cam.H * 0.05]; };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (q < 1) {
      ctx.fillStyle = c.pale; ctx.beginPath();
      for (let i = 1; i < 9; i++) { const k = q - i * 0.045; if (k <= 0) break; const [x, y] = at(k), rr = (1 - k) * 7 * u * (1 - i / 10) + 1; ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, 7); }
      ctx.fill();
      const [x, y] = at(q); figure(g, x, y, lerp(0.62, 0.05, easeOut(q)) * u, g.a * 0.42 * side);
      return;
    }
    const t = (g.a - 32) / 17, R = (t < 0.3 ? 0.4 + t * 2 : 1 - (t - 0.3) / 0.7) * 46 * u;
    if (R < 1) return;
    ctx.beginPath(); glint(ctx, x1, y1, R, 0.13); ctx.lineJoin = 'round'; ctx.lineWidth = 5 * u; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = CREAM; ctx.fill();
    ctx.beginPath(); glint(ctx, x1, y1, R * 0.5, 0.3); ctx.fillStyle = c.accent; ctx.fill();
  }
  /** Straight into the camera: thud, cracks, a short slide, and off the bottom. */
  function lens(g: Leaving) {
    const u = cam.H / 720, x = clamp(g.x, 0.3, 0.7) * cam.W, big = (cam.H * 0.37) / g.f.def.stats.height, a = g.a, on = a >= 7, drop = Math.max(0, a - 25);
    const y = cam.H * 0.4 + (on ? (a - 7) * 1.1 * u : 0) + drop * drop * 1.75 * u, tilt = (hash(g.f.id + 3) - 0.5) * 0.7;
    if (on && a < 42) {
      const k = a < 9 ? 0.6 : a > 32 ? 1 - (a - 32) / 10 : 1; ctx.setTransform(1, 0, 0, 1, x, cam.H * 0.4); ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const an = (i / 9) * Math.PI * 2 + hash(i) * 0.5, L = (150 + hash(i + 20) * 130) * u * k, b = an + (hash(i + 40) - 0.5) * 0.5;
        ctx.moveTo(Math.cos(an) * 40 * u, Math.sin(an) * 40 * u); ctx.lineTo(Math.cos(b) * L * 0.6, Math.sin(b) * L * 0.6); ctx.lineTo(Math.cos(an) * L, Math.sin(an) * L);
        ctx.moveTo(Math.cos(b) * L * 0.6, Math.sin(b) * L * 0.6); ctx.lineTo(Math.cos(b + 0.4) * L * 0.86, Math.sin(b + 0.4) * L * 0.86);
      }
      ctx.lineJoin = 'miter'; ctx.lineCap = 'butt'; ctx.lineWidth = 7 * u; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 2.8 * u; ctx.strokeStyle = CREAM; ctx.stroke();
    }
    const z = on ? big : big * lerp(0.12, 1, easeIn(a / 7)), sq = on ? Math.max(0, 1 - (a - 7) / 6) : 0;
    figure(g, x, y, z, on ? tilt : tilt + (7 - a) * 0.5, 1 + sq * 0.22, 1 - sq * 0.16);
  }

  /** The catwalk sign counts what has been sold so far. */
  function sign(world: World): string {
    let lost = 0;
    for (const f of world.fighters) lost += world.rules.timed ? f.stats.falls : Math.max(0, world.rules.stocks - f.stocks);
    return `LOT ${world.rules.training ? 1 : lost + 1}`;
  }

  /** Flat contact shadow on whatever is under each fighter: tells you how high you are. */
  function shadows(world: World) {
    ctx.fillStyle = INK;
    for (const f of world.fighters) {
      if (!inPlay(f) || f.state === 'ledge' || !here(f)) continue;
      const x = pos[f.id * 2], y = pos[f.id * 2 + 1], fl = stage.floorBelow(x, y);
      if (fl === null) continue;
      const h = fl - y, w = f.def.stats.width * 0.62 * clamp(1 - h / 620, 0.3, 1);
      ctx.globalAlpha = 0.34 * clamp(1 - h / 900, 0.35, 1);
      ctx.beginPath(); ctx.ellipse(x, fl + 6, w, 4.6, 0, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function fighters(world: World, s: Scene) {
    // Whoever is striking goes on top; whoever is being held or hit goes underneath.
    order.length = 0;
    for (const f of world.fighters) order.push(f.id);
    const rank = (i: number) => { const f = world.fighters[i]; return world.phase === 'end' && i === world.winner ? 3 : f.state === 'attack' || f.state === 'hold' ? 2 : f.state === 'hitstun' || f.state === 'tumble' || f.state === 'held' ? 0 : 1; };
    order.sort((a, b) => rank(a) - rank(b) || a - b);
    for (const i of order) {
      const f = world.fighters[i], v = views[i];
      if ((!inPlay(f) && f.state !== 'win' && f.state !== 'lose') || !here(f)) continue;
      if (f.state === 'respawn') pallet(f.id);
      const cut = act[i] < ENTER.len && ride(f, act[i], s);
      v.draw(ctx);
      if (cut) ctx.restore();
      if (f.state === 'shield' || f.state === 'shieldstun') bubble(i, world);
      if (f.state === 'dizzy') gulls(i);
    }
  }

  /** Respawn ride: a crate pallet lowered on a crane cable. */
  function pallet(i: number) {
    const x = pos[i * 2], y = pos[i * 2 + 1], L = stage.look;
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(x - 50, y + 4); ctx.lineTo(x, y - 210); ctx.lineTo(x + 50, y + 4); ctx.moveTo(x, y - 210); ctx.lineTo(x, cam.t - 40); ctx.stroke();
    ctx.fillStyle = INK; ctx.fillRect(x - 62, y - 1, 124, 20);
    ctx.fillStyle = L.lip; ctx.fillRect(x - 58, y + 3, 116, 5);
    ctx.fillStyle = L.brassS; ctx.fillRect(x - 58, y + 8, 116, 7);
    ctx.fillStyle = L.brass; for (let k = 0; k < 4; k++) ctx.fillRect(x - 54 + k * 29, y + 8, 21, 7);
  }

  function bubble(i: number, world: World) {
    const f = world.fighters[i], c = colorsOf(f), k = clamp(f.shield / 100, 0, 1), h = f.def.stats.height, x = pos[i * 2], y = pos[i * 2 + 1] - h * 0.5;
    const pop = f.state === 'shield' && f.sf < 4 ? 1.14 - f.sf * 0.035 : 1, stun = f.state === 'shieldstun';
    const R = h * (0.36 + 0.36 * k) * pop, low = k < 0.3 && Math.floor(time / 4) % 2 === 0;
    const jx = stun && f.hitstop > 0 ? Math.sin(time * 2.3) * 4 : 0;
    const P = (a: number, q = 1): [number, number] => [x + jx + Math.cos(a) * R * q * 0.94, y + Math.sin(a) * R * q * 1.06];
    ctx.lineJoin = 'round';
    // Six flat facets around a smaller hexagon, each its own tone like cut glass.
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2 - Math.PI / 2, b = a + Math.PI / 3, lit = s === 5 || s === 4 ? 0.5 : s === 1 || s === 2 ? 0.3 : 0.38;
      ctx.beginPath(); ctx.moveTo(...P(a)); ctx.lineTo(...P(b)); ctx.lineTo(...P(b, 0.62)); ctx.lineTo(...P(a, 0.62)); ctx.closePath();
      ctx.globalAlpha = stun ? 0.72 : lit; ctx.fillStyle = stun ? c.pale : s === 5 || s === 4 ? c.pale : s === 1 || s === 2 ? c.accentShade : c.accent; ctx.fill();
    }
    ctx.globalAlpha = 0.16; ctx.fillStyle = c.accent; ctx.beginPath(); for (let s = 0; s < 6; s++) ctx.lineTo(...P((s / 6) * Math.PI * 2 - Math.PI / 2, 0.62)); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    const hex = (q: number) => { ctx.beginPath(); for (let s = 0; s < 6; s++) ctx.lineTo(...P((s / 6) * Math.PI * 2 - Math.PI / 2, q)); ctx.closePath(); };
    hex(1); ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 3.4; ctx.strokeStyle = low ? '#ff5f57' : c.accent; ctx.stroke();
    ctx.beginPath(); for (let s = 0; s < 6; s++) { const a = (s / 6) * Math.PI * 2 - Math.PI / 2; ctx.moveTo(...P(a)); ctx.lineTo(...P(a, 0.62)); } ctx.lineWidth = 2; ctx.strokeStyle = c.pale; ctx.globalAlpha = 0.8; ctx.stroke(); hex(0.62); ctx.stroke(); ctx.globalAlpha = 1;
  }

  /** Seeing gulls. */
  function gulls(i: number) {
    const h = views[i].joint('head');
    for (let k = 0; k < 3; k++) {
      const a = time * 0.09 + (k / 3) * Math.PI * 2, x = h.x + Math.cos(a) * 44, y = h.y - 34 + Math.sin(a) * 11, f = Math.sin(time * 0.4 + k * 2) * 7;
      ctx.beginPath(); ctx.moveTo(x - 14, y - f); ctx.quadraticCurveTo(x - 6, y - 6, x, y + 2); ctx.quadraticCurveTo(x + 6, y - 6, x + 14, y - f);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 9; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#fff4dc'; ctx.stroke();
    }
  }

  /** The two-tone print: one frame of pure ink on one flat colour. */
  function printFrame(world: World) {
    const p = fx.print;
    ctx.fillStyle = p.paper; ctx.fillRect(0, 0, cam.W, cam.H);
    cam.apply(ctx);
    ctx.fillStyle = '#fff4dc'; ctx.fill(star(p.x, p.y, p.s * 2.6, p.s * 0.8, 11, time, 0.35, 17));
    ctx.fillStyle = p.paper; ctx.fill(star(p.x, p.y, p.s * 0.95, p.s * 0.45, 9, time * 2, 0.2, 5));
    stage.drawFlat(ctx, INK);
    for (const f of world.fighters) if (inPlay(f)) views[f.id].draw(ctx, { flat: INK });
    ctx.beginPath(); glint(ctx, p.x, p.y, p.s * 0.6, 0.1); ctx.fillStyle = '#ffffff'; ctx.fill();
  }

  return r;
}
