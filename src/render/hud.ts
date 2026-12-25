/**
 * The damage number is the hero of each card: it stands in front of everything else and breaks the top of the plate.
 * Everything on the glass: player cards, match clock, combo counters, off-screen bubbles, head markers and the debug
 * overlay. Laid out in points (1 point = 1 px at 1280×720) and scaled as one, so it stays legible on a phone.
 * Stock icons are the fighter's own head; a lost one goes dark and is struck off. On a phone they are plain discs and hollow rings.
 */
import { CARD, cardRow } from './cards';
import { FIGHTERS, G } from '../data';
import { hitPos, hurtbox } from '../sim/combat';
import { score } from '../sim/world';
import type { Fighter, SpecialSlot, World } from '../sim/types';
import type { DrawPortrait, FighterView } from './api';
import { inPlay, type Camera } from './camera';
import { INK, mix } from './cel';
import { lotItem } from './entities';
import { CREAM, READ, SLOT_LABEL, clamp, colorsOf, easeBack, slab, text } from './fx';
import { PALETTES } from './palette';

type Ctx = CanvasRenderingContext2D;

/** Player tag colours, separate from costume colours so two of the same fighter never mix up. */
export const TAGS = ['#ff4d4d', '#3d8bff', '#ffc21f', '#35c25a'];
const CPU_TAG = '#8d8a9c', GOLD = '#ffc940';
/** cpu: 1 to 9 = a CPU's level, 0 = a person, -1 = the training dummy. */
export const tagOf = (f: Fighter) => (f.cpu > 0 ? 'CPU' : f.cpu < 0 ? 'DUMMY' : `P${f.id + 1}`);
export const tagColor = (f: Fighter) => (f.cpu !== 0 ? CPU_TAG : TAGS[f.id % 4]);

/** Damage ramp: white, yellow, orange, red, deep crimson at 150%, and almost black at 200%. */
const RAMP: [number, string][] = [[0, '#ffffff'], [30, '#ffe45c'], [65, '#ff9a2b'], [105, '#f2352b'], [150, '#a00c30'], [200, '#560820']];
export function damageColor(d: number): string {
  for (let i = 1; i < RAMP.length; i++) if (d < RAMP[i][0]) return mix(RAMP[i - 1][1], RAMP[i][1], (d - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]));
  return RAMP[RAMP.length - 1][1];
}

interface Card { shown: number; jolt: number; heal: number; meter: number; ready: number; fade: number; combo: number; comboDmg: number; comboAge: number; comboHold: number; lost: number; stocks: number; icon: HTMLCanvasElement | null; bubble: number }

export interface Hud {
  reset(world: World): void;
  tick(world: World): void;
  draw(ctx: Ctx, world: World, views: FighterView[], pos: Float32Array, cam: Camera, dt: number, time: number): void;
  markers(ctx: Ctx, world: World, views: FighterView[], pos: Float32Array, cam: Camera): void;
  debug(ctx: Ctx, world: World, cam: Camera): void;
}

export function createHud(portrait: DrawPortrait): Hud {
  let cards: Card[] = [];
  let clockJolt = 0, clockFade = 1, lastSec = -1;

  /** Device px per HUD point. Desktop: a 1280×720 layout that never gets smaller than readable. Phone: CSS px. */
  const scale = (cam: Camera) => (cam.compact ? cam.px * clamp(Math.min(cam.W, cam.H) / cam.px / 390, 0.9, 1.35) : Math.max(0.72 * cam.px, Math.min(cam.W / 1280, cam.H / 720)));

  function reset(world: World) {
    cards = world.fighters.map((f) => ({ shown: f.damage, jolt: 0, heal: 0, meter: f.meter, ready: 0, fade: 1, combo: 0, comboDmg: 0, comboAge: 99, comboHold: 0, lost: 0, stocks: f.stocks, icon: null, bubble: 0 }));
    clockJolt = 0; lastSec = -1;
  }

  function tick(world: World) {
    for (const e of world.events) {
      if (e.t === 'hit' && cards[e.to]) cards[e.to].jolt = Math.min(1.4, cards[e.to].jolt + 0.35 + e.dmg / 14);
      else if (e.t === 'ko' && cards[e.f]) cards[e.f].lost = 1;
    }
    for (const f of world.fighters) {
      const c = cards[f.id];
      if (c && f.combo >= 3) { if (f.combo !== c.combo) c.comboAge = 0; c.combo = f.combo; c.comboDmg = f.comboDamage; c.comboHold = 54; }
    }
    const sec = Math.ceil(world.clock / 60);
    if (world.clock >= 0 && sec !== lastSec) { if (sec <= 10) clockJolt = 1; lastSec = sec; }
  }

  // ── cards ──
  interface Lay {
    w: number; h: number;
    /** Portrait x, y, size · damage right edge, baseline, digit size, % size · name plate x, y, w, h · meter x, y, w, h, shout. */
    face: number[]; dmg: number[]; plate: number[]; meter: number[];
    font: number; tower: number; chips: number[];
  }
  const DESK: Lay = { ...CARD.desk, face: [6, 30, 48], dmg: [216, 73, 72, 30], plate: [8, 78, 244, 21], meter: [14, 103, 234, 8], font: 16, tower: 15, chips: [62, -22, 1.35] };
  const PHONE: Lay = { ...CARD.phone, face: [4, 9, 31], dmg: [132, 41, 46, 18], plate: [3, 44, 154, 17], meter: [6, 65, 147, 9], font: 12.5, tower: 13, chips: [4, 81, 0.95] };

  function draw(ctx: Ctx, world: World, views: FighterView[], pos: Float32Array, cam: Camera, dt: number, time: number) {
    if (cards.length !== world.fighters.length) reset(world);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const s = scale(cam), n = world.fighters.length, W = cam.W / s, H = cam.H / s;
    const small = cam.compact, L = small ? PHONE : DESK;
    const iR = cam.insetR / s, { row, fit, cw, ch, mid, y, x: at } = cardRow(n, W, H, small, cam.insetL / s, iR);
    world.fighters.forEach((f, i) => {
      const c = cards[i], x = at(i);
      const k = Math.min(dt, 3);
      c.jolt = Math.max(0, c.jolt - 0.085 * k);
      c.shown = f.damage < c.shown - 0.5 ? Math.max(f.damage, c.shown - Math.max(2, (c.shown - f.damage) * 0.2) * k) : f.damage;
      c.meter += clamp(f.meter - c.meter, -4 * k, 1.6 * k);
      c.ready = f.meter >= 100 ? c.ready + k : 0;
      c.lost = Math.max(0, c.lost - 0.02 * k); c.comboAge += k; if (c.comboHold > 0) c.comboHold -= k; else c.combo = 0;
      // Step aside when someone is fighting behind the card.
      let hidden = false;
      for (const g of world.fighters) {
        if (!inPlay(g)) continue;
        const gx = cam.toX(pos[g.id * 2]) / s, gy = cam.toY(pos[g.id * 2 + 1]) / s, gh = 130 * cam.zoom / s;
        if (gx > x - 30 && gx < x + cw + 30 && gy > y - 4 && gy - gh < y + ch + (small ? 0 : 60)) hidden = true;
      }
      c.fade += clamp((hidden ? 0.42 : 1) - c.fade, -0.08 * k, 0.05 * k);
      ctx.save(); ctx.scale(s, s); ctx.translate(x, y); ctx.scale(fit, fit);
      card(ctx, f, c, world, L, i >= n / 2, time, s * fit);
      ctx.restore();
    });
    ctx.save(); ctx.scale(s, s); ctx.translate(row || small ? mid : W - iR - 86, row ? 9 + 100 * fit + 18 : small ? 23 : 32); if (small) ctx.scale(row ? 0.62 : 0.76, row ? 0.62 : 0.76);
    if (row) { // it hangs lower there, so it thins out while someone is behind it
      const cy = 9 + 100 * fit + 18, near = world.fighters.some((g) => { const gy = cam.toY(pos[g.id * 2 + 1]) / s; return inPlay(g) && Math.abs(cam.toX(pos[g.id * 2]) / s - mid) < 74 && gy > cy - 10 && gy - 150 * cam.zoom / s < cy + 16; });
      clockFade += clamp((near ? 0.42 : 1) - clockFade, -0.08 * dt, 0.05 * dt); ctx.globalAlpha = clockFade;
    }
    clock(ctx, world, dt, time);
    ctx.restore();
  }

  function head(ctx: Ctx, img: HTMLCanvasElement, x: number, y: number, d: number, col: ReturnType<typeof colorsOf>, gone: boolean) {
    const r = d / 2;
    if (d < 14.5) { // too small for a face: a full disc or an empty ring
      ctx.beginPath(); ctx.arc(x, y, r * (gone ? 0.72 : 0.9), 0, 7); ctx.lineWidth = gone ? 5.6 : 4; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = gone ? INK : col.accent; ctx.fill();
      ctx.lineWidth = gone ? 2 : 1.6; ctx.strokeStyle = gone ? '#a99bbd' : CREAM; ctx.stroke(); return;
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.lineWidth = d * 0.24; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = gone ? '#4a3f5c' : col.accent; ctx.fill();
    if (!gone) { ctx.save(); ctx.clip(); ctx.drawImage(img, x - r * 1.05, y - r * 1.05, d * 1.1, d * 1.1); ctx.restore(); }
    else { ctx.beginPath(); ctx.moveTo(x - r * 0.6, y + r * 0.6); ctx.lineTo(x + r * 0.6, y - r * 0.6); ctx.lineWidth = d * 0.16; ctx.strokeStyle = '#e2384d'; ctx.stroke(); }
  }

  function icon(f: Fighter, s: number): HTMLCanvasElement {
    const c = cards[f.id], px = Math.ceil(104 * Math.min(2.2, Math.max(1, s)));
    if (c.icon && Math.abs(c.icon.width - px) < 3) return c.icon;
    const cv = c.icon ?? document.createElement('canvas'); cv.width = px; cv.height = px;
    const g = cv.getContext('2d')!; g.setTransform(px / 104, 0, 0, px / 104, 0, 0);
    portrait(g, f.char, 104, 104, { palette: f.palette, pose: 'icon', facing: 1 });
    c.icon = cv;
    return cv;
  }

  function card(ctx: Ctx, f: Fighter, c: Card, world: World, L: Lay, right: boolean, time: number, s: number) {
    const col = colorsOf(f), out = f.stocks <= 0, small = L === PHONE;
    ctx.globalAlpha = c.fade * (out ? 0.5 : 1); ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
    // A low ink shelf for the number to stand on, then the name plate in the fighter's colour.
    const [px, py, pw, ph] = L.plate, sh = L.dmg[2] * 0.5;
    slab(ctx, px + L.face[2] * 0.6, py - sh, pw - L.face[2] * 0.6 - 4, sh + 2, sh * 0.2); ctx.fillStyle = '#251b34'; ctx.fill(); ctx.lineWidth = small ? 3 : 4; ctx.stroke();
    slab(ctx, px, py, pw, ph, ph * 0.2); ctx.fillStyle = col.main; ctx.fill(); ctx.stroke();
    // Portrait: small, behind the number.
    const [qx, qy, q] = L.face, tile = () => slab(ctx, qx, qy, q, q, q * 0.18);
    ctx.save(); tile(); ctx.fillStyle = col.accent; ctx.fill(); ctx.stroke(); ctx.clip();
    ctx.fillStyle = col.accentShade; ctx.beginPath(); ctx.moveTo(qx + q * 1.3, qy + q * 0.3); ctx.lineTo(qx + q * 1.3, qy + q * 1.2); ctx.lineTo(qx + q * 0.2, qy + q * 1.2); ctx.fill();
    ctx.drawImage(icon(f, s), qx - q * 0.02, qy - q * 0.06, q * 1.2, q * 1.2);
    if (c.jolt > 0.5) { ctx.fillStyle = '#ffffff'; ctx.globalAlpha *= 0.55; ctx.fillRect(qx - 5, qy - 5, q * 1.5, q * 1.3); }
    ctx.restore();
    tile(); ctx.lineWidth = small ? 3 : 4; ctx.strokeStyle = INK; ctx.stroke();
    if (f.owned) { ctx.lineWidth = small ? 7 : 9; ctx.stroke(); ctx.lineWidth = small ? 3 : 4; ctx.strokeStyle = GOLD; ctx.stroke(); } // holding something he bought
    // Tag, name, and the stocks in one row.
    const tag = tagOf(f), fs = L.font, tw = fs * (tag.length > 3 ? 3 : tag.length > 2 ? 2.1 : 1.6), by = py + ph / 2 + fs * 0.34;
    slab(ctx, px + 4, py + 2.5, tw, ph - 5, 2.5); ctx.fillStyle = tagColor(f); ctx.fill();
    text(ctx, tag, px + 5.5 + tw / 2, by, fs * 0.92, INK, { font: READ, weight: 600, align: 'center' });
    text(ctx, f.def.name, px + tw + fs * 0.7, by, fs, CREAM, { font: READ, weight: 600 });
    const total = Math.max(world.rules.stocks, f.stocks), hd = L.tower, ex = px + pw - 4, hy = py + ph / 2, img = icon(f, s);
    if (world.rules.timed && !world.sudden) {
      const pts = score(f);
      text(ctx, `${pts > 0 ? '+' : ''}${pts}`, ex - 3, by + 1, fs * 1.1, pts < 0 ? '#ffb0a4' : '#ffe45c', { align: 'right', strokeW: fs * 0.3 });
    } else if (!world.rules.training) {
      if (total <= 4) for (let i = 0; i < total; i++) head(ctx, img, ex - (total - i - 0.5) * (hd + 2.5), hy, hd, col, i >= f.stocks);
      else { text(ctx, `×${f.stocks}`, ex - 2, by, fs, CREAM, { align: 'right' }); head(ctx, img, ex - fs * 1.9 - hd / 2, hy, hd, col, false); }
    }
    meter(ctx, c, f, col, time, L.meter[0], L.meter[1], L.meter[2], L.meter[3], small ? 12 : 19);
    damage(ctx, c, L.dmg[0], L.dmg[1], L.dmg[2], L.dmg[3]);
    ctx.save(); const tight = small && world.fighters.length > 2, z = tight ? 0.88 : L.chips[2]; // four on a phone: icons before words, so a row never reaches the clock
    ctx.translate(L.chips[0], L.chips[1]); ctx.scale(z, z); chips(ctx, f, world, time, (L.w - L.chips[0]) / z + (small ? 0 : 24), small ? 1 : -1, tight); ctx.restore();
    if (c.combo >= 3) { ctx.save(); if (small) { const n = world.fighters.length, row = n > 2; ctx.translate(right === row ? 116 : 34, row && f.id * 2 === n - 1 ? 162 : 130); ctx.scale(0.72, 0.72); } /* a full row turns its counts away from the clock */ else ctx.translate(right ? 30 : 214, -34); comboTag(ctx, c, col, 0, 0); ctx.restore(); }
    ctx.globalAlpha = 1;
  }

  function damage(ctx: Ctx, c: Card, x: number, y: number, base: number, pct: number) {
    const d = c.shown, whole = String(Math.floor(d)), col = damageColor(d), j = c.jolt;
    const size = base * (1 + Math.min(0.22, j * 0.2)), u = base / 72;
    ctx.save(); ctx.translate(x, y);
    // Each digit is thrown a different way and drops back.
    ctx.font = `400 ${size}px Bungee, Impact, sans-serif`;
    let w = 0; for (const ch of whole) w += ctx.measureText(ch).width;
    let px = -w;
    // Past red the digits get dark, so a pale line keeps them off the ink.
    const edge = d >= 105 ? '#ffd9c8' : INK;
    for (let pass = 0; pass < 2; pass++) {
      px = -w;
      for (let i = 0; i < whole.length; i++) {
        const cw = ctx.measureText(whole[i]).width, a = Math.sin(i * 2.4 + j * 13) * Math.min(1, j);
        ctx.save(); ctx.translate(px + cw / 2 + a * 5 * u, Math.cos(i * 3.1 + j * 15) * Math.min(1, j) * -8 * u); ctx.rotate(a * 0.08);
        ctx.font = `400 ${size}px Bungee, Impact, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
        if (!pass) { ctx.lineWidth = 5 + 10 * u; ctx.strokeStyle = INK; ctx.strokeText(whole[i], 0, 0); if (edge !== INK) { ctx.lineWidth = 2 + 4 * u; ctx.strokeStyle = edge; ctx.strokeText(whole[i], 0, 0); } }
        else { ctx.fillStyle = col; ctx.fillText(whole[i], 0, 0); }
        ctx.restore();
        px += cw;
      }
    }
    if (edge !== INK) text(ctx, '%', 3 * u + 1, 0, pct, edge, { strokeW: 6 + 5 * u });
    text(ctx, '%', 3 * u + 1, 0, pct, col, { strokeW: edge === INK ? 4 + 4 * u : 1.5 + 2.5 * u, stroke: edge });
    ctx.restore();
  }

  function meter(ctx: Ctx, c: Card, f: Fighter, col: ReturnType<typeof colorsOf>, time: number, x: number, y: number, w: number, h: number, shout: number) {
    const q = clamp(c.meter / 100, 0, 1), full = f.meter >= 100;
    slab(ctx, x, y, w, h, 4); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = '#3b2e4e'; ctx.fill();
    if (q > 0.01) {
      slab(ctx, x, y, w * q, h, 4); ctx.fillStyle = full ? (Math.floor(time / 7) % 2 ? CREAM : col.accent) : col.accent; ctx.fill();
      if (!full) { slab(ctx, x + 1, y + h * 0.58, w * q - 1, h * 0.42, 1.6); ctx.fillStyle = col.accentShade; ctx.fill(); }
      else { ctx.save(); slab(ctx, x, y, w, h, 4); ctx.clip(); ctx.fillStyle = col.accentShade; ctx.beginPath(); for (let i = (time * 1.4) % 24 - 24; i < w; i += 24) { ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + 9, y); ctx.lineTo(x + i + 17, y); ctx.lineTo(x + i + 8, y + h); } ctx.fill(); ctx.restore(); }
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(x + (w * i) / 4 + 4, y); ctx.lineTo(x + (w * i) / 4, y + h); } if (!full) ctx.stroke();
    if (full) {
      const p = easeBack(clamp(c.ready / 14, 0, 1)), b = 1 + 0.045 * Math.sin(time * 0.22);
      ctx.save(); ctx.translate(x + w / 2 + 4, y + h * 0.6); ctx.rotate(-0.035); ctx.scale(p * b, p * b);
      text(ctx, 'ULTIMATE!', 0, shout * 0.28, shout, CREAM, { align: 'center', strokeW: shout * 0.34, drop: col.accent, dropX: 2, dropY: 2.5 });
      ctx.restore();
    }
  }

  /** Small status plates above the card (below it on a phone). A row that would run past `room` breaks and carries on in direction `grow`. */
  function chips(ctx: Ctx, f: Fighter, world: World, time: number, room: number, grow: 1 | -1, tight: boolean) {
    let x = 0, y = 0; const now = world.frame;
    const plate = (w: number, fill: string, edge = '') => {
      if (x > 0 && x + w > room) { x = 0; y += 26 * grow; }
      slab(ctx, x, y, w, 19, 4); ctx.lineJoin = 'round'; ctx.lineWidth = edge ? 7 : 4; ctx.strokeStyle = INK; ctx.stroke();
      if (edge) { ctx.lineWidth = 3.6; ctx.strokeStyle = edge; ctx.stroke(); }
      ctx.fillStyle = fill; ctx.fill();
    };
    const label = (s: string, ox: number, col: string) => text(ctx, s, x + ox, y + 14.5, 15, col, { font: READ, weight: 600 });
    if (f.char === 'fresnel') { // her pane: gold while it stands, hollow when she can set one, dark while it recharges
      const n = world.entities.filter((e) => e.kind === 'pane' && e.owner === f.id && !e.dead).length, cd = (f.cooldown.nspecial ?? 0) - now, up = n > 0 || cd <= 0;
      plate(30, '#251b34');
      ctx.beginPath(); ctx.moveTo(x + 11, y - 3); ctx.lineTo(x + 23, y); ctx.lineTo(x + 19, y + 22); ctx.lineTo(x + 7, y + 19); ctx.closePath();
      ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = n ? '#ffc847' : up ? '#4b3767' : '#3b2e4e'; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = up ? CREAM : '#7d6f92'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 14, y + 3); ctx.lineTo(x + 11.5, y + 15); ctx.lineWidth = 2; ctx.stroke();
      x += 38;
    } else if (f.char === 'tourbillon') {
      const until = f.cooldown.dspecial ?? 0, left = until - now, total = f.def.moves.dspecial?.cooldown || 240, k = left > 0 ? 1 - clamp(left / total, 0, 1) : 1, on = left <= 0 && !f.sold.dspecial;
      const pw = tight ? (on ? 28 : 40) : on ? 74 : 84; plate(pw, on ? '#8d3479' : '#251b34');
      const cx = x + 14, cy = y + 9.5; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 7); ctx.fillStyle = '#4b3767'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.closePath(); ctx.fillStyle = '#7ff2c4'; ctx.fill();
      if (!tight) label('REWIND', 25, on ? '#d8ffef' : '#a99bbd'); if (!on) label(String(Math.ceil(Math.max(0, left) / 60)), pw - 15, '#7ff2c4');
      x += pw + 8;
    } else if (f.char === 'gavel') { // the next lot itself, standing proud of its plate
      const next = Math.floor(f.v.lotNext ?? 0) % 3;
      plate(34, '#251b34');
      ctx.save(); ctx.translate(x + 17, y + 9); lotItem(ctx, next, 15, PALETTES.gavel[0].m.metal, colorsOf(f), 2); ctx.restore();
      x += 42;
      const o = f.owned;
      if (o) {
        const def = world.fighters.find((q) => q.char === o.from)?.def ?? f.def, nm = def.moves[o.slot].name.toUpperCase(), t = Math.ceil(Math.max(0, o.until - now) / 60);
        ctx.font = `600 15px ${READ}`; const w = ctx.measureText(nm).width + (tight ? 38 : 64);
        plate(w, '#d42f45', GOLD); label(nm, 9, CREAM); label(`×${o.uses}`, tight ? w - 23 : w - 50, '#ffe08a'); if (!tight) label(`${t}s`, w - 25, CREAM); x += w + 9;
      }
    }
    const lock = FIGHTERS.gavel.moves.nspecial.params?.lock ?? 600;
    for (const k of Object.keys(f.sold) as SpecialSlot[]) {
      const left = (f.sold[k] ?? 0) - now; if (left <= 0) continue;
      const nm = SLOT_LABEL[k]; ctx.font = `600 15px ${READ}`; const w = ctx.measureText(nm).width + 84, wob = left < 90 ? Math.sin(time * 0.6) * 1.2 : 0;
      ctx.save(); ctx.translate(0, wob); plate(w, '#fff4dc', '#d42f45');
      ctx.save(); slab(ctx, x, y, w, 19, 4); ctx.clip(); ctx.fillStyle = '#f0b9a4'; ctx.fillRect(x, y, w * clamp(left / lock, 0, 1) + 4, 19); ctx.fillStyle = '#d42f45'; ctx.fillRect(x, y, 41, 19); ctx.restore();
      label('SOLD', 7, CREAM); label(nm, 47, INK); text(ctx, String(Math.ceil(left / 60)), x + w - 8, y + 14.5, 15, '#b01c3c', { font: READ, weight: 600, align: 'right' }); ctx.restore(); x += w + 9;
    }
  }

  function comboTag(ctx: Ctx, c: Card, col: ReturnType<typeof colorsOf>, x: number, y: number) {
    const p = c.comboAge < 7 ? 1 + (1 - c.comboAge / 7) * 0.5 : 1, out = clamp(c.comboHold / 8, 0, 1);
    ctx.save(); ctx.translate(x, y - (1 - out) * 10); ctx.rotate(-0.06); ctx.scale(p * out, p * out);
    text(ctx, String(c.combo), 0, 6, 50, col.accent, { align: 'right', strokeW: 11, drop: INK, dropX: 3, dropY: 3 });
    text(ctx, 'HITS', 6, -12, 20, CREAM, { strokeW: 7 });
    text(ctx, `${Math.round(c.comboDmg)}%`, 6, 7, 18, damageColor(c.comboDmg * 2), { strokeW: 6 });
    ctx.restore();
  }

  function clock(ctx: Ctx, world: World, dt: number, time: number) {
    if (world.clock < 0) return;
    clockJolt = Math.max(0, clockJolt - 0.06 * dt);
    const sec = Math.ceil(world.clock / 60), hot = sec <= 30, t = world.rules.timed && !world.sudden && world.clock <= 600 ? (world.clock / 60).toFixed(2) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, k = 1 + clockJolt * 0.22;
    ctx.scale(k, k);
    ctx.beginPath(); ctx.moveTo(-62, -22); ctx.lineTo(62, -22); ctx.lineTo(54, 14); ctx.lineTo(40, 22); ctx.lineTo(-40, 22); ctx.lineTo(-54, 14); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = hot ? '#8e1238' : '#251b34'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = hot ? '#ff8a6a' : '#ffc940'; ctx.stroke();
    text(ctx, t, 0, 10, 27, hot && Math.floor(time / 15) % 2 ? '#ffe08a' : CREAM, { align: 'center' });
  }

  // ── in the world ──
  function markers(ctx: Ctx, world: World, views: FighterView[], pos: Float32Array, cam: Camera) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const s = scale(cam);
    for (const f of world.fighters) {
      if (!inPlay(f)) continue;
      const x = cam.toX(pos[f.id * 2]), y = cam.toY(pos[f.id * 2 + 1]), h = f.def.stats.height * cam.zoom;
      const cy = y - h * 0.5, m = h * 0.12;
      if (x < m || x > cam.W - m || cy < h * 0.1 || cy > cam.H - h * 0.1) { bubble(ctx, f, views[f.id], pos, cam, s, x, cy); continue; }
      const ty = y - h - 26 * s, w = 8.5 * s;
      if (ty < 4) continue;
      ctx.beginPath(); ctx.moveTo(x - w, ty); ctx.lineTo(x + w, ty); ctx.lineTo(x, ty + w * 1.25); ctx.closePath();
      ctx.lineJoin = 'round'; ctx.lineWidth = 5.5 * s; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = tagColor(f); ctx.fill();
      text(ctx, tagOf(f), x, ty - 5 * s, 14 * s, tagColor(f), { align: 'center', strokeW: 5 * s });
    }
  }

  function bubble(ctx: Ctx, f: Fighter, v: FighterView, pos: Float32Array, cam: Camera, s: number, x: number, y: number) {
    // On phones keep bubbles off the thumbs: sides only in the upper half, falls only near the middle.
    const R = (cam.compact ? 32 : 44) * s, pad = R * 1.36 + 7 * s, low = cam.compact && y > cam.H, side = low ? cam.W * 0.34 : pad;
    const bx = clamp(x, side, cam.W - side), by = clamp(y, pad + (cam.compact ? 66 : 0) * s, cam.compact ? (low ? cam.H - pad : cam.H * 0.5) : cam.H - pad - 112 * s), a = Math.atan2(y - by, x - bx), c = colorsOf(f);
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.arc(bx, by, R, a + 0.42, a - 0.42 + Math.PI * 2); ctx.lineTo(bx + Math.cos(a) * R * 1.36, by + Math.sin(a) * R * 1.36); ctx.closePath();
    ctx.lineWidth = 9 * s; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = tagColor(f); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(bx, by, R * 0.86, 0, 7); ctx.fillStyle = mix(c.accent, CREAM, 0.72); ctx.fill(); ctx.clip();
    const z = (R * 1.35) / 130; ctx.translate(bx, by); ctx.scale(z, z); ctx.translate(-pos[f.id * 2], -pos[f.id * 2 + 1] + f.def.stats.height * 0.5);
    v.draw(ctx); ctx.restore();
    ctx.beginPath(); ctx.arc(bx, by, R * 0.86, 0, 7); ctx.lineWidth = 3 * s; ctx.strokeStyle = INK; ctx.stroke();
    // How far out, in metres: 40 units to a metre puts a fighter at about three.
    const d = Math.hypot(x - clamp(x, 0, cam.W), y - clamp(y, 0, cam.H)) / cam.zoom;
    text(ctx, `${Math.max(1, Math.round(d / 40))}m`, bx, by + R + (by + R + 22 * s > cam.H - (cam.compact ? 0 : 90) * s ? -R * 2 - 8 * s : 15 * s), 16 * s, CREAM, { align: 'center', strokeW: 6 * s });
  }

  // ── debug ──
  const GROUPS = ['#ff3b3b', '#ff9d2e', '#ffe23b', '#ff5fd0'];
  function debug(ctx: Ctx, world: World, cam: Camera) {
    const st = world.stage, L = G.ledge;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#38e8ff'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
    for (const sd of [-1, 1]) { const lx = sd < 0 ? st.main.x1 : st.main.x2; ctx.strokeRect(sd < 0 ? lx - L.reach : lx, st.main.y - L.above, L.reach, L.above + L.below); }
    ctx.setLineDash([]); ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 4; ctx.strokeRect(st.blast.left, st.blast.top, st.blast.right - st.blast.left, st.blast.bottom - st.blast.top);
    for (const e of world.entities) {
      if (e.dead) continue;
      if (e.solid || e.w > 0) { ctx.strokeStyle = '#38e8ff'; ctx.lineWidth = 2.5; ctx.strokeRect(e.x - e.w / 2, e.kind === 'step' ? e.y : e.y - e.h, e.w, Math.max(e.h, 4)); }
      for (const h of e.hits) {
        if (e.age < h.from || e.age > h.to) continue;
        const col = GROUPS[(h.group ?? 0) % 4], x0 = e.x + h.x * e.facing, y0 = e.y + h.y;
        if (e.data.seg) band(ctx, x0, y0, e.x + (h.x2 ?? h.x) * e.facing, e.y + (h.y2 ?? h.y), h.r, col, 0.38); else disc(ctx, x0, y0, h.r, col);
      }
    }
    for (const f of world.fighters) {
      if (!inPlay(f)) continue;
      const b = hurtbox(f), m = f.move;
      band(ctx, b.ax, b.ay, b.bx, b.by, b.r, f.invuln > 0 ? '#5f8dff' : '#4dff7a', 0.22);
      if (m && !m.charging) for (const hb of m.hits) if (m.frame >= hb.from && m.frame <= hb.to) { const p = hitPos(hb, m.frame); disc(ctx, f.x + p.x * f.facing, f.y + p.y, hb.r, hb.type === 'grab' ? '#c77dff' : GROUPS[(hb.group ?? 0) % 4]); }
      const px = 15 / cam.zoom * Math.max(0.8, cam.H / 720), t = m ? `${m.slot} ${m.frame}/${m.total}` : `${f.state} ${f.sf}${f.dur ? '/' + f.dur : ''}`;
      text(ctx, t, f.x, f.y + px * 1.3, px, CREAM, { font: READ, weight: 600, align: 'center', strokeW: px * 0.3 });
      text(ctx, `v ${(f.vx + f.kx).toFixed(1)}, ${(f.vy + f.ky).toFixed(1)}${f.hitstop ? '  stop ' + f.hitstop : ''}`, f.x, f.y + px * 2.3, px * 0.85, '#bfe8ff', { font: READ, weight: 600, align: 'center', strokeW: px * 0.3 });
    }
  }
  /** Capsule: how fighters' hurtboxes and beams really are in the sim. */
  function band(ctx: Ctx, ax: number, ay: number, bx: number, by: number, r: number, c: string, fill: number) {
    const g = Math.atan2(by - ay, bx - ax);
    ctx.beginPath(); ctx.arc(ax, ay, r, g + Math.PI / 2, g - Math.PI / 2); ctx.arc(bx, by, r, g - Math.PI / 2, g + Math.PI / 2); ctx.closePath();
    ctx.globalAlpha = fill; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 2.5; ctx.strokeStyle = c; ctx.stroke();
  }
  function disc(ctx: Ctx, x: number, y: number, r: number, c: string) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.globalAlpha = 0.38; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 2.5; ctx.strokeStyle = c; ctx.stroke();
  }

  return { reset, tick, draw, markers, debug };
}
