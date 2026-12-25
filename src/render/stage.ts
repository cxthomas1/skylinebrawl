/**
 * "The Cornice": the unfinished roof of the Meridian Exchange, Port Meridian, at last light.
 *
 * The sky is the match clock. `setTime(0..1)` asks for golden hour .. dusk .. night; layers are re-baked to offscreen
 * canvases for the new hour (one per frame, so no hitch) and cross-faded over three seconds.
 * Backdrop layers have no ink lines and step toward the sky colour. The building and platforms are play layer: inked.
 */
import type { StageDef } from '../sim/types';
import type { Camera } from './camera';
import { INK, cel, ink, mix, poly, type Mat } from './cel';
import { CREAM, DISPLAY, clamp, hash, lerp, text } from './fx';

type Ctx = CanvasRenderingContext2D;
type Look = Record<string, string>;

/** Ring 0 hugs the sun or moon, ring 7 is the far corner of the sky. */
const KEYS: [number, Look][] = [
  [0, {
    r0: '#fff0bd', r1: '#ffe2a3', r2: '#fbd092', r3: '#f0bb8c', r4: '#d9a78f', r5: '#b99a9c', r6: '#979bad', r7: '#7f9ab4',
    body: '#fffbe6', halo: '#fff3c6', cloud: '#fdeecb', cloud2: '#e3b9a0', star: '#cfd8ff',
    sea: '#d2a99a', sea2: '#b9969a', seaLit: '#ffeab8',
    farA: '#d9a996', farB: '#c79591', farW: '#cf9e94', farL: '#ffe9b4',
    midA: '#c3949a', midB: '#a97f90', midW: '#b48997', midL: '#ffdf9c', midT: '#cfa3a0',
    nearA: '#947495', nearB: '#7c6088', nearW: '#836790', nearL: '#ffd285', nearT: '#a5849f',
    banner: '#b8566a', bannerT: '#f3cfae',
    stone: '#f3dfb8', stoneS: '#c9a08f', recess: '#c8a294', recessS: '#a17c88',
    brass: '#f5b942', brassS: '#b7702f', brassL: '#ffe79d',
    steel: '#8b97a6', steelS: '#626a8c', deck: '#d9c2a4', deckS: '#a5848a', lip: '#fff6d8',
    glass: '#7f8fb0', glassS: '#5d6a94', glassL: '#e7d9c0', void: '#5e4a69', tarp: '#5f8f96', tarpS: '#456a80',
    prop: '#b08e93', propS: '#94768a', sign: '#33284a', bulb: '#ffe08a', shadow: '#8c6b7f',
  }],
  [0.5, {
    r0: '#ffc582', r1: '#fbab78', r2: '#ee907a', r3: '#d67a84', r4: '#b46a8f', r5: '#8c5d93', r6: '#68518e', r7: '#4e4781',
    body: '#fff0c0', halo: '#ffd994', cloud: '#f59d80', cloud2: '#a8638c', star: '#ffe6d0',
    sea: '#9c6692', sea2: '#7f588d', seaLit: '#ffc488',
    farA: '#b26f8e', farB: '#9b638c', farW: '#a4688d', farL: '#ffd08a',
    midA: '#8a5d92', midB: '#735086', midW: '#7a558a', midL: '#ffc877', midT: '#9b6a96',
    nearA: '#5f4783', nearB: '#4f3c76', nearW: '#54407a', nearL: '#ffbd66', nearT: '#70548f',
    banner: '#8f3f6c', bannerT: '#eeb493',
    stone: '#e7b8a0', stoneS: '#a9748d', recess: '#a27392', recessS: '#7f5a80',
    brass: '#f3a94a', brassS: '#a55c44', brassL: '#ffd98f',
    steel: '#817fa6', steelS: '#5a5587', deck: '#c79a9a', deckS: '#8c668a', lip: '#ffe6c4',
    glass: '#5b5b90', glassS: '#464479', glassL: '#f0a98a', void: '#46365f', tarp: '#4f7a93', tarpS: '#3c5a80',
    prop: '#8b648f', propS: '#745380', sign: '#2c2147', bulb: '#ffd977', shadow: '#6a4a72',
  }],
  [1, {
    r0: '#7190ba', r1: '#5f7dac', r2: '#506c9e', r3: '#445d91', r4: '#3a4f84', r5: '#324377', r6: '#2b396a', r7: '#25305e',
    body: '#f2f3e4', halo: '#93aecb', cloud: '#5f7bab', cloud2: '#41578b', star: '#e8efff',
    sea: '#3c5289', sea2: '#33467b', seaLit: '#b6cde6',
    farA: '#5870a6', farB: '#4e659b', farW: '#546ba1', farL: '#f3d7a0',
    midA: '#4a5e96', midB: '#40538a', midW: '#43568d', midL: '#e9bf86', midT: '#586da4',
    nearA: '#3a4a80', nearB: '#324073', nearW: '#334276', nearL: '#dcae70', nearT: '#3e4e83',
    banner: '#6b3565', bannerT: '#f0bd8f',
    stone: '#a9aed6', stoneS: '#7073a8', recess: '#666ba1', recessS: '#4f5287',
    brass: '#ecb458', brassS: '#93605f', brassL: '#ffe2a0',
    steel: '#6777a8', steelS: '#4a5588', deck: '#8e93c0', deckS: '#5f6399', lip: '#eef1ff',
    glass: '#38406f', glassS: '#2c325d', glassL: '#ffd27e', void: '#2c2a52', tarp: '#47719a', tarpS: '#365282',
    prop: '#525b93', propS: '#434a80', sign: '#251d44', bulb: '#fff0b0', shadow: '#363a6b',
  }],
];

function lookAt(t: number): Look {
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const [t0, a] = KEYS[i], [t1, b] = KEYS[i + 1], q = clamp((t - t0) / (t1 - t0), 0, 1), o: Look = {};
  for (const k in a) o[k] = mix(a[k], b[k], q);
  return o;
}

/** A pre-rendered picture covering a rect of its own layer space. */
interface Bake { c: HTMLCanvasElement; x: number; y: number; w: number; h: number }
type LayerName = 'far' | 'mid' | 'near' | 'rear' | 'main' | 'gond' | 'cat' | 'board';
const ORDER: LayerName[] = ['far', 'mid', 'near', 'rear', 'main', 'gond', 'cat', 'board'];
type BakeSet = Partial<Record<LayerName, Bake>> & { t: number; look: Look };

const AREA: Record<LayerName, [number, number, number, number]> = {
  far: [-1700, -520, 3400, 760], mid: [-1700, -800, 3400, 1200], near: [-1800, -240, 3600, 900],
  rear: [-600, -130, 1200, 132], main: [-616, -4, 1232, 700], gond: [-10, -64, 260, 130], cat: [-12, -30, 274, 130], board: [-12, -30, 274, 130],
};
/** Parallax factor, and how much a layer follows the zoom. */
const DEPTH: Record<string, [number, number]> = { sky: [0.03, 0.12], far: [0.1, 0.25], air: [0.16, 0.35], mid: [0.24, 0.45], near: [0.46, 0.68] };
const CAM_Y = -190;
const HORIZON = -64;
/** Lamp of the lighthouse on the skerry, in far-layer space. */
const LAMP = { x: -548, y: -176 };

export interface Stage {
  /** Current hour, 0 golden .. 1 night. */
  time: number;
  look: Look;
  reset(def: StageDef, time: number): void;
  setTime(t: number): void;
  /** lite: skip star twinkle, gulls, beam and glitter, and bake backdrops at lower resolution. */
  resize(cam: Camera, lite: boolean): void;
  update(dt: number): void;
  drawBackdrop(ctx: Ctx, cam: Camera): void;
  /** World transform must be set. */
  /** `board`: how solid the lot board under the catwalk is, 0 to 1. */
  drawPlay(ctx: Ctx, cam: Camera, lot: string, board: number): void;
  /** Building and platforms as one flat colour, for the print flash. */
  drawFlat(ctx: Ctx, color: string): void;
  /** Surface under a point, for contact shadows. */
  floorBelow(x: number, y: number): number | null;
}

export function createStage(): Stage {
  let def: StageDef | null = null;
  let cur: BakeSet | null = null, next: BakeSet | null = null;
  let queue: LayerName[] = [];
  let fade = 1, target = 0, clock = 0;
  let sLayer = 0.8, sMain = 1.4;
  let lite = false;

  const s: Stage = {
    time: 0, look: lookAt(0),
    reset(d, t) {
      def = d; target = t; next = null; queue = []; fade = 1;
      if (!cur || Math.abs(cur.t - t) > 0.001) full(t);
      s.time = t; s.look = cur!.look;
    },
    setTime(t) { target = t; },
    resize(cam, low) {
      lite = low;
      const a = clamp(cam.ref * (low ? 0.8 : 1.05), 0.45, low ? 0.9 : 4096 / 3600), zoomMax = Math.min(cam.W / 1150, cam.H / 647), m = clamp(zoomMax, 0.7, 2.2);
      // Bakes are kept when the canvas shrinks (a quality drop must not cost a long frame); only growth or a huge change redraws them.
      if (cur && a < sLayer * 1.06 && a > sLayer * 0.45 && m < sMain * 1.06 && m > sMain * 0.45) return;
      sLayer = a; sMain = m;
      if (def) { next = null; queue = []; fade = 1; full(s.time); }
    },
    update, drawBackdrop, drawPlay, drawFlat, floorBelow,
  };

  // Signs are baked with the display font, so bake again once it has arrived.
  if (typeof document !== 'undefined' && document.fonts) {
    document.fonts.load(`40px ${DISPLAY.split(',')[0]}`).then(() => { if (def && cur) full(cur.t); }, () => {});
  }

  /** Give a retired set's pixels back at once: phones are slow to collect canvases. */
  function drop(b: typeof cur) { if (b) for (const n of ORDER) if (b[n]) b[n]!.c.width = 0; }

  function full(t: number) {
    const look = lookAt(t), old = cur;
    cur = { t, look };
    for (const n of ORDER) cur[n] = bake(n, look, t);
    s.look = look; drop(old);
  }

  function bake(n: LayerName, L: Look, t: number): Bake | undefined {
    // The bare roof has nothing hanging over it.
    if ((n === 'gond' || n === 'cat' || n === 'board') && !def!.platforms.length) return undefined;
    const [x, y, w, h] = AREA[n], sc = n === 'far' || n === 'mid' || n === 'near' ? sLayer : sMain;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * sc); c.height = Math.ceil(h * sc);
    const g = c.getContext('2d')!;
    g.setTransform(sc, 0, 0, sc, -x * sc, -y * sc);
    PAINT[n](g, L, t, def!);
    return { c, x, y, w, h };
  }

  function update(dt: number) {
    clock += dt;
    if (!cur) return;
    if (!next && Math.abs(target - cur.t) > 0.004) { next = { t: target, look: lookAt(target) }; queue = [...ORDER]; fade = 0; }
    if (next) {
      const n = queue.shift();
      if (n) next[n] = bake(n, next.look, next.t);
      else {
        fade = Math.min(1, fade + dt / 180);
        s.time = lerp(cur.t, next.t, fade);
        s.look = lookAt(s.time);
        if (fade >= 1) { drop(cur); cur = next; next = null; s.look = cur.look; }
      }
    }
  }

  // ── backdrop ──
  const depthPos = { x: 0, y: 0, z: 1 };
  function depth(cam: Camera, name: string) {
    const [p, q] = DEPTH[name];
    depthPos.z = cam.ref * Math.pow(cam.zoom / cam.ref, q);
    depthPos.x = cam.W / 2 - cam.x * p * depthPos.z + cam.sx * p;
    depthPos.y = cam.H * 0.53 - (CAM_Y + (cam.y - CAM_Y) * p) * depthPos.z + cam.sy * p;
    return depthPos;
  }
  function layer(ctx: Ctx, cam: Camera, name: 'far' | 'mid' | 'near') {
    const d = depth(cam, name);
    blit(ctx, cur![name], 1, d.x, d.y, d.z, cam);
    if (next && fade > 0 && next[name]) blit(ctx, next[name], fade, d.x, d.y, d.z, cam);
  }
  function blit(ctx: Ctx, b: Bake | undefined, a: number, ox: number, oy: number, z: number, cam: Camera) {
    if (!b) return;
    ctx.globalAlpha = a;
    const x = ox + b.x * z, y = oy + b.y * z, w = b.w * z, h = b.h * z;
    ctx.drawImage(b.c, x, y, w, h);
    // Tall screens see below the picture: stretch its last row, walls just keep going down.
    if (y + h < cam.H) ctx.drawImage(b.c, 0, b.c.height - 2, b.c.width, 1, x, y + h - 1, w, cam.H - y - h + 1);
    ctx.globalAlpha = 1;
  }

  function drawBackdrop(ctx: Ctx, cam: Camera) {
    const L = s.look, W = cam.W, H = cam.H, t = s.time;
    let d = depth(cam, 'sky');
    // One body: the sun sinks into the harbour, then the moon climbs out of it.
    const down = clamp(t / 0.62, 0, 1), up = clamp((t - 0.66) / 0.34, 0, 1);
    const bx = d.x + lerp(-455, -330, clamp((t - 0.6) / 0.08, 0, 1)) * d.z;
    const byL = t < 0.64 ? lerp(-330, 20, down * down * 0.55 + down * 0.45) : lerp(20, -420, up);
    const by = d.y + byL * d.z, R = (t < 0.64 ? 74 : 46) * d.z;
    const reach = 1700 * d.z;
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, reach);
    const EDGE = [0.085, 0.15, 0.235, 0.34, 0.47, 0.62, 0.8, 1];
    for (let i = 0; i < 8; i++) { g.addColorStop(i ? EDGE[i - 1] + 0.0009 : 0, L['r' + i]); g.addColorStop(EDGE[i], L['r' + i]); }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    if (t > 0.55 && !lite) {
      const a = clamp((t - 0.55) / 0.35, 0, 1);
      ctx.fillStyle = L.star; ctx.globalAlpha = a * 0.85;
      ctx.beginPath();
      for (let i = 0; i < 70; i++) {
        const x = d.x + (hash(i) * 2 - 1) * 1300 * d.z, y = d.y - (150 + hash(i + 200) * 620) * d.z, tw = 0.7 + 0.3 * Math.sin(clock * 0.05 + i * 2.1);
        const r = (1.3 + hash(i + 90) * 2.1) * d.z * tw;
        ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
      }
      ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.beginPath(); ctx.arc(bx, by, R * 1.22, 0, 7); ctx.fillStyle = L.halo; ctx.fill();
    ctx.beginPath(); ctx.arc(bx, by, R, 0, 7); ctx.fillStyle = L.body; ctx.fill();
    if (up > 0) { // moon: a hard terminator and two seas
      ctx.save(); ctx.beginPath(); ctx.arc(bx, by, R, 0, 7); ctx.clip();
      ctx.fillStyle = mix(L.body, L.r1, 0.42);
      ctx.beginPath(); ctx.arc(bx + R * 0.95, by + R * 0.8, R * 0.95, 0, 7); ctx.arc(bx - R * 0.25, by - R * 0.3, R * 0.2, 0, 7); ctx.fill();
      ctx.restore();
    }
    clouds(ctx, cam, L);

    d = depth(cam, 'far');
    const hy = d.y + HORIZON * d.z;
    if (hy < H) {
      ctx.fillStyle = L.sea; ctx.fillRect(0, hy, W, H - hy);
      ctx.fillStyle = L.sea2; ctx.fillRect(0, hy + 58 * d.z, W, H - hy);
      // Glitter path under the sun or moon.
      ctx.fillStyle = L.seaLit; ctx.beginPath();
      for (let i = 0; i < 13; i++) {
        const y = hy + (3 + i * i * 0.62 + i * 2.6) * d.z, sway = Math.sin(clock * 0.03 + i * 1.7), w = (62 - i * 2.4 + sway * 16) * d.z;
        ctx.rect(bx - w / 2 + Math.sin(clock * 0.021 + i * 2.3) * 9 * d.z, y, w, (1.6 + i * 0.26) * d.z);
      }
      ctx.fill();
    }
    if (!lite) lampBeam(ctx, d, L, t);
    layer(ctx, cam, 'far');
    if (!lite) lampFlash(ctx, depth(cam, 'far'), L);
    airship(ctx, cam, L);
    layer(ctx, cam, 'mid');
    beacons(ctx, cam, t);
    layer(ctx, cam, 'near');
    if (!lite) gulls(ctx, cam, L, t);
  }

  function clouds(ctx: Ctx, cam: Camera, L: Look) {
    const d = depth(cam, 'far');
    for (let i = 0; i < CLOUDS.length; i++) {
      const [cx, cy, sc, n] = CLOUDS[i], span = 2900;
      const x = ((((cx + clock * 0.035 * (0.6 + sc) + span / 2) % span) + span) % span) - span / 2;
      const px = d.x + x * d.z, py = d.y + cy * d.z, k = sc * d.z;
      // Streamlined deco cloud: stacked lozenges, shaded underneath.
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass ? L.cloud : L.cloud2; ctx.beginPath();
        for (let j = 0; j < n; j++) {
          const w = (250 - Math.abs(j - n * 0.55) * 74 + hash(i * 9 + j) * 60) * k, h = 21 * k, ox = (hash(i * 5 + j * 3) - 0.5) * 120 * k;
          const y = py + j * 17 * k;
          if (pass && j === n - 1) continue;
          ctx.roundRect(px + ox - w / 2 - (pass ? 5 * k : 0), y - (pass ? 5 * k : 0), w, h - (pass ? 3 * k : 0), h / 2);
        }
        ctx.fill();
      }
    }
  }

  const LAMP_TURN = 0.0125;
  function lampBeam(ctx: Ctx, d: { x: number; y: number; z: number }, L: Look, t: number) {
    const x = d.x + LAMP.x * d.z, y = d.y + LAMP.y * d.z, phi = clock * LAMP_TURN, c = Math.cos(phi);
    if (Math.abs(c) < 0.06) return;
    const len = 1900 * c * d.z, w = Math.abs(len) * 0.055;
    ctx.fillStyle = L.farL; ctx.globalAlpha = lerp(0.2, 0.26, t);
    ctx.beginPath(); ctx.moveTo(x, y - 2 * d.z); ctx.lineTo(x + len, y - w * 1.5); ctx.lineTo(x + len, y + w * 0.5); ctx.lineTo(x, y + 2 * d.z); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function lampFlash(ctx: Ctx, d: { x: number; y: number; z: number }, L: Look) {
    const x = d.x + LAMP.x * d.z, y = d.y + LAMP.y * d.z, front = Math.max(0, Math.sin(clock * LAMP_TURN));
    const r = (4 + (front > 0.93 ? (front - 0.93) * 260 : 0)) * d.z;
    ctx.fillStyle = L.farL; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.5, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.5, y); ctx.closePath();
    ctx.moveTo(x - r * 1.6, y); ctx.lineTo(x, y - r * 0.3); ctx.lineTo(x + r * 1.6, y); ctx.lineTo(x, y + r * 0.3); ctx.closePath(); ctx.fill();
  }

  function airship(ctx: Ctx, cam: Camera, L: Look) {
    const d = depth(cam, 'air'), span = 3000, x = ((clock * 0.16 + 1950) % span) - span / 2, y = -478 + Math.sin(clock * 0.011) * 6;
    ctx.save(); ctx.translate(d.x + x * d.z, d.y + y * d.z); ctx.scale(d.z * 0.92, d.z * 0.92);
    ctx.fillStyle = L.midB; ctx.beginPath(); ctx.moveTo(-86, -4); ctx.lineTo(-124, -34); ctx.lineTo(-104, 0); ctx.lineTo(-124, 34); ctx.closePath(); ctx.rect(-26, 32, 52, 13); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 104, 35, 0, 0, 7); ctx.fillStyle = L.midA; ctx.fill();
    ctx.save(); ctx.clip(); ctx.beginPath(); ctx.ellipse(-12, -15, 112, 34, 0, 0, 7); ctx.fillStyle = L.midT; ctx.fill(); ctx.restore();
    text(ctx, 'BID NOW', 0, 1, 23, L.banner, { align: 'center', base: 'middle' });
    ctx.restore();
  }

  function gulls(ctx: Ctx, cam: Camera, L: Look, t: number) {
    const d = depth(cam, 'mid');
    ctx.strokeStyle = t > 0.7 ? L.midT : CREAM; ctx.lineWidth = 2.6 * d.z; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = clock * 0.0052 + i * 0.5, x = d.x + (-560 + Math.cos(a) * (230 + i * 26)) * d.z, y = d.y + (-330 + Math.sin(a * 1.3) * 46 + i * 17) * d.z;
      const f = Math.sin(clock * 0.16 + i * 1.9) * 5 * d.z, w = (10 + i) * d.z;
      ctx.moveTo(x - w, y - f); ctx.quadraticCurveTo(x - w * 0.4, y - f * 0.6 - 4 * d.z, x, y); ctx.quadraticCurveTo(x + w * 0.4, y - f * 0.6 - 4 * d.z, x + w, y - f);
    }
    ctx.stroke();
  }

  /** Red aviation lights on the crane tips. */
  function beacons(ctx: Ctx, cam: Camera, t: number) {
    if (t < 0.25 || Math.sin(clock * 0.06) < 0.1) return;
    const d = depth(cam, 'mid');
    ctx.fillStyle = '#ff6a5c'; ctx.beginPath();
    for (const [x, y] of BEACONS) { const X = d.x + x * d.z, Y = d.y + y * d.z, r = 4.6 * d.z; ctx.moveTo(X, Y - r); ctx.lineTo(X + r, Y); ctx.lineTo(X, Y + r); ctx.lineTo(X - r, Y); }
    ctx.fill();
  }

  // ── play layer ──
  function put(ctx: Ctx, n: LayerName, x: number, y: number) {
    const b = cur![n]!;
    ctx.drawImage(b.c, x + b.x, y + b.y, b.w, b.h);
    const q = next?.[n];
    if (q && fade > 0) { ctx.globalAlpha = fade; ctx.drawImage(q.c, x + b.x, y + b.y, b.w, b.h); ctx.globalAlpha = 1; }
  }

  function drawPlay(ctx: Ctx, cam: Camera, lot: string, board: number) {
    if (!def || !cur) return;
    const L = s.look, m = def.main;
    // Cables run up out of frame.
    const top = Math.min(cam.t - 40, -900);
    ctx.strokeStyle = L.steelS; ctx.lineWidth = 3.4; ctx.beginPath();
    const cat = highest(def);
    def.platforms.forEach((p, i) => {
      if (i === cat) return;
      ctx.moveTo(p.x1 + 17, p.y); ctx.lineTo(p.x1 + 17, top); ctx.moveTo(p.x2 - 17, p.y); ctx.lineTo(p.x2 - 17, top);
    });
    ctx.stroke();
    if (cat >= 0) hook(ctx, def.platforms[cat], top, L);
    put(ctx, 'rear', 0, m.y);
    put(ctx, 'main', 0, m.y);
    const b = cur.main!;
    if (cam.b > b.y + b.h) { const y = b.y + b.h; ctx.drawImage(b.c, 0, b.c.height - 3, b.c.width, 1, b.x, y - 1, b.w, cam.b - y + 60); }
    def.platforms.forEach((p, i) => {
      if (i === cat && board > 0) { // put away, it slides up behind the deck
        const y = p.y - 100 * (1 - board);
        ctx.save(); ctx.beginPath(); ctx.rect(p.x1 - 12, p.y, p.x2 - p.x1 + 24, 110); ctx.clip();
        put(ctx, 'board', p.x1, y); text(ctx, lot, (p.x1 + p.x2) / 2, y + 56, 39, L.bulb, { align: 'center', base: 'middle' });
        ctx.restore();
      }
      put(ctx, i === cat ? 'cat' : 'gond', p.x1, p.y);
    });
    // Collision tops, drawn live so they are razor sharp at any zoom.
    edge(ctx, m.x1, m.x2, m.y, L);
    for (const p of def.platforms) edge(ctx, p.x1, p.x2, p.y, L);
  }

  function edge(ctx: Ctx, x1: number, x2: number, y: number, L: Look) {
    ctx.fillStyle = INK; ctx.fillRect(x1 - 2.5, y, x2 - x1 + 5, 4.5);
    ctx.fillStyle = L.lip; ctx.fillRect(x1 + 2.5, y + 4.5, x2 - x1 - 5, 5);
  }

  function hook(ctx: Ctx, p: { x1: number; x2: number; y: number }, top: number, L: Look) {
    const cx = (p.x1 + p.x2) / 2, hy = p.y - 250;
    ctx.beginPath(); ctx.moveTo(p.x1 + 14, p.y); ctx.lineTo(cx, hy); ctx.lineTo(p.x2 - 14, p.y); ctx.moveTo(cx, hy - 40); ctx.lineTo(cx, top); ctx.stroke();
    cel(ctx, poly([[cx - 17, hy - 52], [cx + 17, hy - 52], [cx + 21, hy - 20], [cx + 8, hy - 8], [cx - 8, hy - 8], [cx - 21, hy - 20]]), { base: L.brass, shade: L.brassS }, { depth: 7, line: 3 });
    ctx.beginPath(); ctx.arc(cx, hy - 30, 6, 0, 7); ctx.fillStyle = INK; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, hy + 2, 9, -1.2, 3.4); ctx.lineWidth = 9; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = L.steel; ctx.stroke();
  }

  function drawFlat(ctx: Ctx, color: string) {
    if (!def) return;
    ctx.fillStyle = color;
    ctx.fillRect(def.main.x1, def.main.y, def.main.x2 - def.main.x1, 2400);
    for (const p of def.platforms) ctx.fillRect(p.x1, p.y, p.x2 - p.x1, 18);
  }

  function floorBelow(x: number, y: number): number | null {
    if (!def) return null;
    let best: number | null = null;
    if (x > def.main.x1 && x < def.main.x2 && y <= def.main.y + 4) best = def.main.y;
    for (const p of def.platforms) if (x > p.x1 && x < p.x2 && y <= p.y + 4 && (best === null || p.y < best)) best = p.y;
    return best;
  }

  return s;
}

const highest = (d: StageDef) => { let k = -1; d.platforms.forEach((p, i) => { if (k < 0 || p.y < d.platforms[k].y) k = i; }); return k; };

// ───────────────────────────── painters ─────────────────────────────

/** x, y, scale, stripes. */
const CLOUDS: [number, number, number, number][] = [
  [-640, -318, 0.8, 2], [-250, -505, 1.15, 3], [420, -590, 1.35, 4], [880, -430, 1, 3], [-1120, -470, 1.2, 3], [1240, -620, 1.1, 3], [120, -395, 0.6, 2],
];
const BEACONS: [number, number][] = [[-962, -330], [-1196, -262], [428, -742], [1010, -430]];

type Paint = (g: Ctx, L: Look, t: number, def: StageDef) => void;

/** How many windows are lit at this hour. */
const litAt = (t: number) => (t < 0.5 ? lerp(0.03, 0.17, t * 2) : lerp(0.17, 0.27, t * 2 - 1));

interface Tone { a: string; b: string; w: string; l: string; t: string }
type Crown = 'steps' | 'spire' | 'fan' | 'dome' | 'flat' | 'needle' | 'clock' | 'prow';

/** One deco tower: setbacks climbing to a crown, lit face, hard shade face on the right, slot windows. */
function tower(g: Ctx, c: Tone, x: number, w: number, top: number, crown: Crown, seed: number, lit: number, windows = true) {
  const steps = crown === 'flat' ? [1] : crown === 'prow' ? [0.62, 1] : crown === 'needle' ? [0.3, 0.52, 0.78, 1] : [0.46, 0.72, 1];
  const drop = crown === 'needle' ? w * 0.7 : w * 0.46;
  const bottom = 900;
  let y = top;
  const tops: number[] = [];
  steps.forEach((_, i) => { tops.push(y); y += drop * (0.8 + i * 0.35); });
  // Crown first, so the body covers its base.
  const cw = w * steps[0];
  g.fillStyle = c.a;
  if (crown === 'spire' || crown === 'needle') {
    const h = w * (crown === 'needle' ? 1.5 : 0.85);
    g.beginPath(); g.moveTo(x - cw * 0.3, top); g.lineTo(x, top - h); g.lineTo(x + cw * 0.3, top); g.fill();
    g.fillStyle = c.b; g.beginPath(); g.moveTo(x + cw * 0.06, top); g.lineTo(x, top - h); g.lineTo(x + cw * 0.3, top); g.fill();
  } else if (crown === 'fan') {
    for (let i = 0; i < 3; i++) { g.fillStyle = i % 2 ? c.t : i ? c.b : c.a; g.beginPath(); g.arc(x, top + 2, cw * (0.5 - i * 0.14), Math.PI, 0); g.fill(); }
  } else if (crown === 'dome') {
    g.beginPath(); g.ellipse(x, top + 1, cw * 0.5, cw * 0.62, 0, Math.PI, 0); g.fill(); g.fillRect(x - 2, top - cw * 0.95, 4, cw * 0.5);
    g.fillStyle = c.b; g.beginPath(); g.ellipse(x, top + 1, cw * 0.5, cw * 0.62, 0, -Math.PI * 0.42, 0); g.lineTo(x, top + 1); g.fill();
  } else if (crown === 'prow') {
    g.beginPath(); g.moveTo(x - cw / 2, top); g.lineTo(x + cw / 2, top - w * 0.5); g.lineTo(x + cw / 2, top); g.fill();
  } else if (crown === 'steps') {
    g.fillRect(x - cw * 0.28, top - w * 0.16, cw * 0.56, w * 0.2); g.fillRect(x - cw * 0.1, top - w * 0.42, cw * 0.2, w * 0.3);
  }
  for (let i = 0; i < steps.length; i++) {
    const ww = w * steps[i], l = x - ww / 2, sh = ww * 0.3;
    g.fillStyle = c.a; g.fillRect(l, tops[i], ww, bottom - tops[i]);
    g.fillStyle = c.b; g.fillRect(l + ww - sh, tops[i], sh, bottom - tops[i]);
    g.fillStyle = c.t; g.fillRect(l - 2, tops[i], ww - sh + 2, 4);
    if (i && tops[i] > tops[i - 1]) { // the block above throws a hard shadow on this step
      const aw = w * steps[i - 1]; g.fillStyle = c.b; g.beginPath(); g.moveTo(x + aw / 2, tops[i]); g.lineTo(x + aw / 2 + 14, tops[i]); g.lineTo(x + aw / 2, tops[i] - 0); g.fill();
    }
  }
  if (crown === 'clock') {
    const r = cw * 0.34, cy = top + cw * 0.5; g.fillStyle = c.l; g.beginPath(); g.arc(x, cy, r, 0, 7); g.fill();
    g.strokeStyle = c.b; g.lineWidth = 3; g.beginPath(); g.moveTo(x, cy); g.lineTo(x, cy - r * 0.75); g.moveTo(x, cy); g.lineTo(x + r * 0.5, cy + r * 0.2); g.stroke();
  }
  if (!windows) return;
  const dark = new Path2D(), light = new Path2D();
  for (let i = 0; i < steps.length; i++) {
    const ww = w * steps[i], y0 = tops[i] + 15 + (crown === 'clock' && i === 0 ? cw * 0.85 : 0), y1 = i < steps.length - 1 ? tops[i + 1] - 6 : 560;
    const cols = Math.max(1, Math.floor((ww - 12) / 17)), gx = (ww - cols * 17) / 2 + 5;
    for (let cx = 0; cx < cols; cx++) for (let yy = y0, k = 0; yy < y1; yy += 23, k++) {
      const h = hash(seed * 97 + i * 31 + cx * 7.3 + k * 1.91);
      (h < lit ? light : dark).rect(x - ww / 2 + gx + cx * 17, yy, 7, 13);
    }
  }
  g.fillStyle = c.w; g.fill(dark); g.fillStyle = c.l; g.fill(light);
}

function crane(g: Ctx, col: string, x: number, base: number, top: number, jib: number, back: number) {
  g.strokeStyle = col; g.lineWidth = 3; g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x - 7, base); g.lineTo(x - 7, top); g.moveTo(x + 7, base); g.lineTo(x + 7, top);
  for (let y = top; y < base; y += 18) { g.moveTo(x - 7, y); g.lineTo(x + 7, y + 9); g.lineTo(x - 7, y + 18); }
  g.moveTo(x, top - 42); g.lineTo(x + jib, top + 2); g.moveTo(x, top - 42); g.lineTo(x - back, top + 2);
  g.moveTo(x - 7, top); g.lineTo(x, top - 42); g.lineTo(x + 7, top);
  g.stroke();
  g.lineWidth = 6; g.beginPath(); g.moveTo(x - back, top + 2); g.lineTo(x + jib, top + 2); g.stroke();
  g.fillStyle = col; g.fillRect(x - Math.sign(jib) * back - 11, top, 22, 24);
  g.lineWidth = 2; g.beginPath(); g.moveTo(x + jib * 0.72, top); g.lineTo(x + jib * 0.72, top + 74); g.stroke(); g.fillRect(x + jib * 0.72 - 8, top + 74, 16, 11);
}

function placard(g: Ctx, L: Look, s: string, x: number, y: number, w: number, h: number, vertical: boolean) {
  g.fillStyle = L.banner; g.fillRect(x - w / 2, y, w, h);
  if (vertical) { g.beginPath(); g.moveTo(x - w / 2, y + h - 1); g.lineTo(x, y + h + w * 0.3); g.lineTo(x + w / 2, y + h - 1); g.fill(); }
  g.save(); g.translate(x, y + h / 2); if (vertical) g.rotate(Math.PI / 2);
  const len = vertical ? h : w, th = vertical ? w : h;
  text(g, s, 0, th * 0.04, Math.min(th * 0.62, (len / s.length) * 1.22), L.bannerT, { align: 'center', base: 'middle' });
  g.restore();
}

const PAINT: Record<LayerName, Paint> = {
  far(g, L, t) {
    const c: Tone = { a: L.farA, b: L.farB, w: L.farW, l: L.farL, t: L.farA }, lit = litAt(t) * 0.7;
    // Headland, then the skerry and its light.
    g.fillStyle = L.farB; g.beginPath(); g.moveTo(-1700, HORIZON); g.lineTo(-1700, -104); g.quadraticCurveTo(-1400, -150, -1180, -96); g.quadraticCurveTo(-1060, -72, -960, HORIZON + 1); g.fill();
    g.fillStyle = L.farB; g.beginPath(); g.moveTo(-628, HORIZON + 6); g.lineTo(-598, -84); g.lineTo(-566, -96); g.lineTo(-528, -92); g.lineTo(-500, -76); g.lineTo(-468, HORIZON + 6); g.fill();
    g.fillStyle = mix(L.farA, L.cloud, 0.62); g.beginPath(); g.moveTo(-560, -92); g.lineTo(-555, -166); g.lineTo(-541, -166); g.lineTo(-536, -92); g.fill();
    g.fillStyle = L.farB; g.beginPath(); g.moveTo(-547, -92); g.lineTo(-546, -166); g.lineTo(-541, -166); g.lineTo(-536, -92); g.fill();
    g.fillStyle = L.banner; g.fillRect(-557.5, -142, 19, 16);
    g.fillStyle = L.farB; g.fillRect(-559, -169, 22, 4); g.fillRect(-553, -182, 10, 3); g.beginPath(); g.moveTo(-555, -181); g.lineTo(-548, -192); g.lineTo(-541, -181); g.fill();
    g.fillStyle = L.farL; g.fillRect(-553, -179, 10, 10);
    // Far shore: a long low city, denser to the right.
    for (let i = 0; i < 44; i++) {
      const x = -330 + i * 47 + hash(i) * 22, k = clamp((x + 420) / 900, 0, 1), h = 30 + hash(i + 50) * 60 + k * k * 170 * (0.55 + hash(i + 9) * 0.6);
      tower(g, c, x, 36 + hash(i + 20) * 34, HORIZON - h, (['steps', 'flat', 'spire', 'fan', 'flat', 'dome'] as Crown[])[i % 6], i, lit, h > 90);
    }
    g.clearRect(-1700, HORIZON + 14, 3400, 400);
    // Waterfront strip and its reflection.
    g.fillStyle = L.farB; g.fillRect(-360, HORIZON - 4, 2100, 16);
    g.fillStyle = mix(L.sea, L.farB, 0.45); for (let i = 0; i < 26; i++) g.fillRect(-350 + i * 84 + hash(i) * 40, HORIZON + 16 + (i % 3) * 7, 50 + hash(i + 7) * 40, 4);
    // Two freighters at anchor.
    for (const [x, k] of [[-840, 1], [-218, 0.72]]) {
      g.fillStyle = L.farB; g.beginPath(); g.moveTo(x - 62 * k, HORIZON - 4); g.lineTo(x + 66 * k, HORIZON - 8 * k); g.lineTo(x + 54 * k, HORIZON + 10 * k); g.lineTo(x - 54 * k, HORIZON + 10 * k); g.fill();
      g.fillRect(x - 50 * k, HORIZON - 26 * k, 22 * k, 24 * k); g.fillRect(x - 44 * k, HORIZON - 38 * k, 8 * k, 14 * k); g.fillStyle = L.farA; g.fillRect(x - 14 * k, HORIZON - 16 * k, 58 * k, 10 * k);
    }
  },

  mid(g, L, t) {
    const c: Tone = { a: L.midA, b: L.midB, w: L.midW, l: L.midL, t: L.midT }, lit = litAt(t);
    // Left: docks, low, so the harbour and the sun have room. Right: the city piles up.
    crane(g, L.midB, -962, 60, -286, 190, 74); crane(g, L.midB, -1196, 60, -218, -170, 66);
    g.fillStyle = L.midB; g.fillRect(-1700, 16, 1130, 900); g.fillStyle = L.midA; g.fillRect(-1700, 16, 1130, 12);
    for (let i = 0; i < 9; i++) { const x = -1660 + i * 118; g.fillStyle = L.midA; g.beginPath(); g.moveTo(x, 18); g.lineTo(x, -28 - (i % 3) * 16); g.lineTo(x + 46, -48 - (i % 3) * 16); g.lineTo(x + 92, -28 - (i % 3) * 16); g.lineTo(x + 92, 18); g.fill(); g.fillStyle = L.midB; g.fillRect(x + 62, -28 - (i % 3) * 16, 30, 60); }
    const T: [number, number, number, Crown][] = [
      [-1560, 150, -240, 'fan'], [-1400, 110, -120, 'steps'], [-700, 92, -96, 'flat'], [-600, 84, -46, 'steps'],
      [-330, 96, -70, 'flat'], [-214, 112, -128, 'dome'], [-92, 86, -78, 'flat'], [20, 118, -166, 'steps'], [138, 92, -104, 'flat'],
      [262, 136, -262, 'fan'], [428, 176, -500, 'needle'], [588, 126, -318, 'prow'], [716, 150, -402, 'clock'], [868, 116, -228, 'dome'],
      [1010, 168, -346, 'steps'], [1168, 128, -204, 'flat'], [1310, 160, -300, 'spire'], [1470, 140, -180, 'fan'], [1620, 150, -250, 'steps'],
    ];
    const back = T.filter((_, i) => i % 2 === 0), front = T.filter((_, i) => i % 2);
    for (const o of [...back, ...front]) tower(g, c, o[0], o[1], o[2], o[3], o[0] * 0.13, lit);
    // What has already gone under the hammer.
    placard(g, L, 'SOLD', 262, -176, 44, 150, true);
    placard(g, L, 'SOLD', 1010, -214, 50, 168, true);
    placard(g, L, 'LOT 9', 700, -196, 118, 40, false);
    placard(g, L, 'SOLD', -1560, -140, 48, 150, true);
  },

  near(g, L, t) {
    const c: Tone = { a: L.nearA, b: L.nearB, w: L.nearW, l: L.nearL, t: L.nearT }, lit = litAt(t) * 0.8;
    const T: [number, number, number, Crown][] = [
      [-1680, 230, -30, 'steps'], [-1440, 210, 60, 'flat'], [-1215, 200, -8, 'fan'], [-1010, 190, 190, 'flat'], [-830, 170, 128, 'steps'], [-660, 180, 262, 'flat'],
      [640, 190, 226, 'flat'], [820, 180, 120, 'dome'], [1010, 190, 206, 'flat'], [1200, 200, 30, 'steps'], [1420, 220, 96, 'flat'], [1660, 240, -50, 'spire'],
    ];
    for (const o of T) tower(g, c, o[0], o[1], o[2], o[3], o[0] * 0.07, lit);
    g.fillStyle = L.nearB; g.fillRect(-600, 330, 1200, 600);
    // Rooftop water tanks and a hoarding.
    for (const [x, y] of [[-1010, 190], [1010, 206], [-1440, 60]]) {
      g.fillStyle = L.nearB; g.fillRect(x - 24, y - 26, 5, 28); g.fillRect(x + 19, y - 26, 5, 28);
      g.fillStyle = L.nearA; g.fillRect(x - 30, y - 74, 60, 50); g.beginPath(); g.moveTo(x - 34, y - 74); g.lineTo(x, y - 94); g.lineTo(x + 34, y - 74); g.fill();
      g.fillStyle = L.nearB; g.fillRect(x + 8, y - 74, 22, 50);
    }
    g.fillStyle = L.nearB; g.fillRect(1376, 40, 6, 58); g.fillRect(1460, 40, 6, 58); placard(g, L, 'FOR SALE', 1420, 0, 160, 46, false);
    placard(g, L, 'SOLD', -660, 292, 116, 42, false);
  },

  rear(g, L) {
    // Building site clutter behind the fight. No ink, low contrast: it must never read as a surface.
    g.fillStyle = L.propS; g.fillRect(-566, -14, 1132, 16);
    g.fillStyle = L.prop; g.fillRect(-566, -14, 1132, 5);
    const rebar = (x: number, n: number, h: number) => {
      g.fillStyle = L.prop; g.fillRect(x - 5, -30, n * 11 + 8, 30); g.fillStyle = L.propS; g.fillRect(x - 5 + (n * 11 + 8) * 0.66, -30, (n * 11 + 8) * 0.34, 30);
      g.strokeStyle = L.propS; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < n; i++) { g.moveTo(x + 4 + i * 11, -28); g.lineTo(x + 4 + i * 11, -h + (hash(i + x) - 0.5) * 16); } g.stroke();
    };
    rebar(-556, 4, 72); rebar(-250, 3, 60); rebar(196, 3, 64);
    // Column stub with flanges.
    for (const x of [-120, 508]) { g.fillStyle = L.prop; g.fillRect(x - 15, -86, 30, 86); g.fillStyle = L.propS; g.fillRect(x - 5, -86, 10, 86); g.fillRect(x - 19, -92, 38, 7); }
    // Lots under dust sheets.
    g.fillStyle = L.prop; g.beginPath(); g.moveTo(330, 0); g.lineTo(337, -52); g.lineTo(360, -64); g.lineTo(404, -58); g.lineTo(416, 0); g.fill();
    g.fillStyle = L.propS; g.beginPath(); g.moveTo(388, 0); g.lineTo(383, -61); g.lineTo(404, -58); g.lineTo(416, 0); g.fill(); g.beginPath(); g.moveTo(352, 0); g.lineTo(360, -40); g.lineTo(364, 0); g.fill();
    g.fillStyle = L.prop; g.beginPath(); g.moveTo(-416, 0); g.lineTo(-408, -36); g.lineTo(-352, -40); g.lineTo(-340, 0); g.fill(); g.fillStyle = L.propS; g.beginPath(); g.moveTo(-366, 0); g.lineTo(-370, -39); g.lineTo(-352, -40); g.lineTo(-340, 0); g.fill();
  },

  main(g, L, t, def) {
    const x0 = def.main.x1, x1 = def.main.x2, H = 700;
    const stone: Mat = { base: L.stone, shade: L.stoneS }, brass: Mat = { base: L.brass, shade: L.brassS, lit: L.brassL }, steel: Mat = { base: L.steel, shade: L.steelS };
    const lit = litAt(t) * 1.5;
    g.fillStyle = L.recess; g.fillRect(x0, 0, x1 - x0, H);
    const FLOOR = 136, TOP = 150;
    const bays: number[] = []; for (let x = x0 + 60; x < x1 - 60; x += 120) bays.push(x);
    const raw = (x: number) => x >= 180; // right third is still bare steel
    // Windows and bare floors.
    for (const bx of bays) for (let f = 0; f < 5; f++) {
      const y = TOP + f * FLOOR;
      if (raw(bx)) {
        g.fillStyle = L.void; g.fillRect(bx, y - 18, 120, FLOOR);
        g.fillStyle = L.recessS; g.beginPath(); g.moveTo(bx, y - 18); g.lineTo(bx + 120, y - 18); g.lineTo(bx + 120, y + 6); g.lineTo(bx, y + 34); g.fill();
        cel(g, poly([[bx - 2, y + 100], [bx + 122, y + 100], [bx + 122, y + 114], [bx - 2, y + 114]]), steel, { depth: 5, line: 2.4 });
        continue;
      }
      for (let k = 0; k < 2; k++) {
        const wx = bx + 24 + k * 40, on = hash(bx * 0.31 + f * 7 + k * 3) < lit;
        g.fillStyle = on ? L.glassL : L.glass; g.fillRect(wx, y, 32, 84);
        if (!on) { g.fillStyle = L.glassS; g.beginPath(); g.moveTo(wx, y); g.lineTo(wx + 32, y); g.lineTo(wx + 32, y + 26); g.lineTo(wx, y + 58); g.fill(); }
        else { g.fillStyle = L.brassS; g.fillRect(wx, y + 52, 32, 32); g.fillStyle = L.glassL; g.fillRect(wx + 4, y + 52, 10, 32); }
        g.strokeStyle = INK; g.lineWidth = 2.6; g.strokeRect(wx, y, 32, 84); g.lineWidth = 1.8; g.beginPath(); g.moveTo(wx, y + 40); g.lineTo(wx + 32, y + 40); g.stroke();
      }
      // Spandrel chevrons.
      g.fillStyle = L.recessS; g.fillRect(bx + 20, y + 92, 80, 30);
      g.strokeStyle = L.brass; g.lineWidth = 4; g.beginPath(); for (let k = 0; k < 2; k++) { g.moveTo(bx + 30, y + 104 + k * 10); g.lineTo(bx + 60, y + 95 + k * 10); g.lineTo(bx + 90, y + 104 + k * 10); } g.stroke();
    }
    // Piers.
    const pier = (x: number, w: number, y: number, m: Mat) => {
      g.fillStyle = m.base; g.fillRect(x, y, w, H - y); g.fillStyle = m.shade; g.fillRect(x + w * 0.66, y, w * 0.34, H - y);
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, H); g.moveTo(x + w, y); g.lineTo(x + w, H); g.stroke();
      if (w > 30) { g.strokeStyle = m.shade; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w * 0.24, y + 8); g.lineTo(x + w * 0.24, H); g.moveTo(x + w * 0.45, y + 8); g.lineTo(x + w * 0.45, H); g.stroke(); }
    };
    for (const bx of bays) if (bx > x0 + 60) pier(bx - 13, 26, 66, raw(bx) ? steel : stone);
    // Dust sheet over the bare floors.
    const tarp = new Path2D('M 262 96 L 470 96 L 462 210 Q 440 236 424 214 Q 396 246 366 220 Q 330 250 300 216 Q 280 232 266 206 Z');
    cel(g, tarp, { base: L.tarp, shade: L.tarpS }, { depth: 9, line: 3 });
    g.strokeStyle = L.tarpS; g.lineWidth = 5; g.beginPath(); for (const x of [306, 352, 398, 436]) { g.moveTo(x, 104); g.lineTo(x - 6 + (x % 3) * 4, 206); } g.stroke();
    // Scaffold.
    const pole = (ax: number, ay: number, bx: number, by: number, w = 5) => { g.lineCap = 'butt'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineWidth = w + 4.5; g.strokeStyle = INK; g.stroke(); g.lineWidth = w; g.strokeStyle = L.brassS; g.stroke(); g.lineWidth = w * 0.4; g.strokeStyle = L.brass; g.stroke(); };
    for (const y of [248, 384, 520, 656]) { pole(214, y - 136 + 6, 520, y, 3.5); pole(520, y - 136 + 6, 214, y, 3.5); }
    for (const x of [214, 316, 418, 520]) pole(x, 74, x, H);
    for (const y of [248, 384, 520, 656]) cel(g, poly([[200, y], [534, y], [534, y + 11], [200, y + 11]]), { base: L.deck, shade: L.deckS }, { depth: 4, line: 3 });
    // Corner piers: the walls you kick off.
    for (const sd of [-1, 1]) {
      const x = sd < 0 ? x0 : x1 - 60;
      pier(x, 60, 40, stone);
      g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); for (let y = 118; y < H; y += 68) { g.moveTo(x, y); g.lineTo(x + 60, y); } g.stroke();
      g.lineWidth = 5; g.beginPath(); g.moveTo(sd < 0 ? x0 : x1, 20); g.lineTo(sd < 0 ? x0 : x1, H); g.stroke();
    }
    // Hard shadow the cornice throws down the facade.
    g.save(); g.beginPath(); g.rect(x0 + 60, 66, x1 - x0 - 120, 40); g.clip();
    g.globalAlpha = 0.45; g.fillStyle = L.shadow; g.beginPath(); g.moveTo(x0, 60); g.lineTo(x1, 60); g.lineTo(x1, 92); g.lineTo(x0 + 60, 92); g.fill(); g.restore();
    // Cornice: slab, bead, frieze, dentils.
    cel(g, poly([[x0 + 4, 48], [x1 - 4, 48], [x1 - 22, 70], [x0 + 22, 70]]), stone, { depth: 0, line: 3 });
    g.fillStyle = L.stoneS; g.beginPath(); for (let x = x0 + 74; x < x1 - 74; x += 20) g.rect(x, 53, 11, 14); g.fill();
    cel(g, poly([[x0, 0], [x1, 0], [x1, 48], [x0, 48]]), stone, { depth: 0, line: 4 });
    g.fillStyle = L.stoneS; g.fillRect(x0, 40, x1 - x0, 8);
    g.fillStyle = L.deck; g.fillRect(x0, 4, x1 - x0, 12); g.fillStyle = L.deckS; g.fillRect(x0, 12, x1 - x0, 5);
    g.strokeStyle = INK; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x0, 17); g.lineTo(x1, 17); g.stroke();
    // Fan frieze.
    for (let x = x0 + 96; x <= x1 - 96; x += 48) {
      g.fillStyle = L.stoneS; g.beginPath(); g.arc(x, 40, 19, Math.PI, 0); g.fill();
      g.fillStyle = L.stone; g.beginPath(); g.arc(x, 40, 13, Math.PI, 0); g.fill();
      g.fillStyle = L.brassS; g.beginPath(); g.arc(x, 40, 7, Math.PI, 0); g.fill();
    }
    // Name plate: carved into the wall and faded, because the cards' status chips sit in front of it.
    const slate = mix(L.sign, L.stoneS, 0.6), cut = mix(L.brass, slate, 0.55);
    g.fillStyle = slate; g.fill(poly([[-216, 78], [146, 78], [154, 86], [154, 122], [146, 130], [-216, 130], [-224, 122], [-224, 86]]));
    g.strokeStyle = cut; g.lineWidth = 2; g.strokeRect(-215, 85, 360, 38);
    g.font = '400 26px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = cut; g.fillText('MERIDIAN EXCHANGE', -35, 106);
    // Gilded corners: the ledges. Brightest solid things in the frame, on purpose.
    for (const sd of [-1, 1]) {
      const X = (v: number) => (sd < 0 ? x0 + v : x1 - v);
      const cap = poly([[X(-5), 0], [X(74), 0], [X(74), 20], [X(58), 40], [X(34), 52], [X(-5), 58]]);
      cel(g, cap, brass, { depth: 8, rim: 4, line: 5 });
      g.save(); g.clip(cap); g.strokeStyle = L.brassS; g.lineWidth = 4; g.beginPath();
      for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI * 0.5; g.moveTo(X(4 + Math.cos(a) * 15), 14 + Math.sin(a) * 12); g.lineTo(X(4 + Math.cos(a) * 90), 14 + Math.sin(a) * 70); } g.stroke(); g.restore();
      g.fillStyle = L.brassL; g.fillRect(sd < 0 ? x0 - 2 : x1 - 70, 9, 72, 5);
      ink(g, cap, 5);
    }
  },

  gond(g, L, _t, def) {
    const k = highest(def), p = def.platforms.find((_, i) => i !== k) ?? def.platforms[0], w = p.x2 - p.x1;
    const steel: Mat = { base: L.steel, shade: L.steelS }, deck: Mat = { base: L.deck, shade: L.deckS }, brass: Mat = { base: L.brass, shade: L.brassS };
    // Guard rail, behind anyone standing here: thin and quiet.
    g.strokeStyle = L.steelS; g.lineWidth = 3; g.beginPath(); g.moveTo(8, -44); g.lineTo(w - 8, -44); g.moveTo(8, -24); g.lineTo(w - 8, -24);
    for (let x = 17; x <= w - 16; x += (w - 34) / 4) { g.moveTo(x, -44); g.lineTo(x, 2); } g.stroke();
    // Bucket and squeegee hang underneath.
    g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(62, 22); g.lineTo(56, 38); g.moveTo(62, 22); g.lineTo(70, 38); g.moveTo(w - 70, 22); g.lineTo(w - 70, 48); g.stroke();
    cel(g, poly([[52, 37], [74, 37], [71, 57], [55, 57]]), brass, { depth: 5, line: 2.6 });
    cel(g, poly([[w - 84, 46], [w - 56, 46], [w - 56, 53], [w - 84, 53]]), steel, { depth: 3, line: 2.4 });
    cel(g, poly([[14, 16], [w - 14, 16], [w - 26, 27], [26, 27]]), steel, { depth: 5, line: 3 });
    cel(g, poly([[0, 0], [w, 0], [w, 19], [0, 19]]), deck, { depth: 6, line: 4 });
    for (const x of [6, w - 30]) cel(g, poly([[x, 9], [x + 24, 9], [x + 24, 32], [x, 32]]), brass, { depth: 6, line: 3 });
    g.fillStyle = L.deckS; for (let x = 44; x < w - 40; x += 19) g.fillRect(x, 11, 3, 6);
  },

  cat(g, L, _t, def) {
    const p = def.platforms[Math.max(0, highest(def))], w = p.x2 - p.x1, deck: Mat = { base: L.deck, shade: L.deckS };
    cel(g, poly([[0, 0], [w, 0], [w, 17], [0, 17]]), deck, { depth: 6, line: 4 });
    g.fillStyle = L.deckS; for (let x = 12; x < w - 8; x += 13) g.fillRect(x, 10, 6, 4);
  },

  /** The board under the catwalk: the lot number is painted live on top. */
  board(g, L, t, def) {
    const p = def.platforms[Math.max(0, highest(def))], w = p.x2 - p.x1, brass: Mat = { base: L.brass, shade: L.brassS, lit: L.brassL };
    g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); for (const x of [30, w - 30]) { g.moveTo(x, 14); g.lineTo(x, 32); } g.stroke();
    cel(g, poly([[14, 26], [w - 14, 26], [w - 6, 34], [w - 6, 78], [w - 14, 86], [14, 86], [6, 78], [6, 34]]), brass, { depth: 6, line: 4 });
    g.fillStyle = L.sign; g.fillRect(17, 35, w - 34, 42); g.strokeStyle = INK; g.lineWidth = 2.4; g.strokeRect(17, 35, w - 34, 42);
    g.fillStyle = t > 0.3 ? L.bulb : L.brassL; g.beginPath(); for (let x = 22; x < w - 14; x += 15) { g.moveTo(x + 2.4, 30.5); g.arc(x, 30.5, 2.4, 0, 7); g.moveTo(x + 2.4, 81.5); g.arc(x, 81.5, 2.4, 0, 7); } g.fill();
  },
};
