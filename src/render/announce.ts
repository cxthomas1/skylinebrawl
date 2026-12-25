/**
 * The auctioneer's voice in type: countdown, SOLD!, NO SALE, TIME!, and the ultimate cut-in.
 * One line at a time, slammed in, held, thrown out.
 */
import type { World } from '../sim/types';
import type { DrawPortrait } from './api';
import { INK, mix } from './cel';
import { CREAM, READ, clamp, colorsOf, easeBack, easeIn, easeOut, hash, lerp, slab, text } from './fx';
import { tagOf } from './hud';

type Ctx = CanvasRenderingContext2D;

/** count: said while people fight or are about to, so it stays clear of them. verdict: slams across the middle, then makes room for the winner. */
interface Line { s: string; sub: string; at: number; phase: World['phase']; verdict: boolean; life: number; size: number; fill: string; drop: string; band: string; tilt: number; stamp: boolean }

export interface Announcer {
  reset(): void;
  tick(world: World): void;
  /** Something is being said, or about to be. */
  readonly busy: boolean;
  /** low: the HUD is along the top, so everything said sits lower. */
  draw(ctx: Ctx, world: World, W: number, H: number, dt: number, low: boolean): void;
}

/** Splash canvas is this much wider than tall, so raised weapons are not cut off at its edge. */
const WIDE = 2.2;

export function createAnnouncer(portrait: DrawPortrait): Announcer {
  let queue: Line[] = [], age = 0, clock = 0;
  /** The last five seconds, each numeral bigger than the one before. */
  let last = 0, lastAge = 99;
  let splash: { key: string; c: HTMLCanvasElement } | null = null;

  /** Ticks TIME! holds before the verdict follows it. */
  const TIME = 62;

  const say = (w: World, l: Partial<Line> & { s: string }, now = true) => {
    const line: Line = { sub: '', at: w.phaseFrame, phase: w.phase, verdict: false, life: 56, size: 92, fill: CREAM, drop: '#d42f45', band: '#251b34', tilt: -0.05, stamp: false, ...l };
    if (now) { queue = [line]; age = 0; } else queue.push(line);
  };

  function tick(world: World) {
    for (const e of world.events) {
      if (e.t === 'count') {
        if (e.n === 1) say(world, { s: 'GOING ONCE', life: 50, size: 76, drop: '#8d5a3a' });
        else if (e.n === 2) world.sudden || say(world, { s: 'GOING TWICE', life: 50, size: 84, drop: '#c2622f' });
        else say(world, { s: 'FIGHT!', life: 30, size: 112, fill: '#ffe08a', band: '#d42f45', drop: INK });
      } else if (e.t === 'last') { last = e.n; lastAge = 0; } else if (e.t === 'timeup') {
        lastAge = 99; say(world, { s: e.double ? 'DRAW!' : 'TIME!', size: 140, fill: '#ffe08a' });
      } else if (e.t === 'sudden') {
        lastAge = 99;
        // Takes the place of GOING TWICE: the start call follows 90 ticks after this.
        say(world, { s: 'FINAL BID', sub: 'ONE STOCK EACH  300%', life: 86, size: 134, fill: '#ffe08a', band: '#8e1238', drop: INK, stamp: true });
      } else if (e.t === 'end') {
        const w = world.fighters[e.winner]; lastAge = 99;
        const verdict: Partial<Line> & { s: string } = w
          ? { s: 'SOLD!', sub: `TO ${tagOf(w)}  ${w.def.name}`, life: 170, size: 170, fill: CREAM, band: '#d42f45', drop: INK, stamp: true, verdict: true }
          : { s: 'NO SALE', sub: 'THE LOT IS WITHDRAWN', life: 170, size: 130, fill: CREAM, band: '#4a4462', drop: INK, stamp: true, verdict: true };
        // A FINAL BID won by a knockout also ends with reason 'time': only an empty clock gets the call.
        if (world.clock === 0) { say(world, { s: 'TIME!', life: TIME, size: 140, fill: '#ffe08a' }); say(world, { ...verdict, at: world.phaseFrame + TIME }, false); }
        else say(world, verdict);
      }
    }
  }

  function draw(ctx: Ctx, world: World, W: number, H: number, dt: number, low: boolean) {
    clock += dt;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (world.cinematic) cutIn(ctx, world, W, H);
    if (lastAge < 54) numeral(ctx, W, H, dt, low);
    const l = queue[0];
    if (!l) return;
    // Kept on the sim's clock, so slow motion and dropped frames cannot push a line over the winner.
    age += dt;
    if (world.phase === l.phase) { const t = world.phaseFrame - l.at; age = clamp(age, t, t + 1); }
    if (age >= l.life) { queue.shift(); age = 0; return; }
    const s = Math.min(W / 1280, H / 720) * Math.min(1.35, Math.max(1, (W / H) < 1 ? 1.3 : 1)), cx = W / 2;
    const q = l.verdict ? easeOut(clamp((age - 34) / 10, 0, 1)) : 0, bare = low && !l.verdict;
    const cy = H * (l.verdict ? lerp(low ? 0.44 : 0.33, low ? 0.3 : 0.12, q) : low ? 0.3 : 0.2), size = l.size * (bare ? 0.6 : lerp(1, 0.42, q)), tilt = l.tilt * (1 - q);
    const outT = clamp((age - (l.life - 9)) / 9, 0, 1), wipe = easeOut(clamp(age / 9, 0, 1));
    // Band: a slanted strip that whips across, letters slam onto it.
    const bh = bare ? 0 : size * 1.02 * s * (1 - easeIn(outT));
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(tilt);
    const L = W * 0.75;
    if (bh > 1) {
      ctx.fillStyle = INK; ctx.fillRect(-L, -bh * 0.62, L * 2 * wipe, bh * 1.24);
      ctx.fillStyle = l.band; ctx.fillRect(-L, -bh * 0.55, L * 2 * wipe, bh * 1.1);
      ctx.fillStyle = mix(l.band, INK, 0.45); ctx.fillRect(-L, bh * 0.38, L * 2 * wipe, bh * 0.17);
      ctx.fillStyle = l.drop === INK ? '#ffc940' : l.drop; ctx.fillRect(-L, -bh * 0.55, L * 2 * wipe, 5 * s);
    }
    const t = l.stamp ? clamp((age - 5) / 6, 0, 1) : clamp(age / 8, 0, 1);
    if (t > 0) {
      const sc = l.stamp ? lerp(2.7, 1, easeIn(t)) * (age > 11 && age < 17 ? 1 + (17 - age) * 0.012 : 1) : lerp(0.3, 1, easeBack(t));
      const n = l.s.length, slide = easeIn(outT) * W * 0.8;
      ctx.translate(slide, 0);
      ctx.font = `400 ${l.size * s}px Bungee, Impact, sans-serif`;
      // Letters land one after another.
      let total = 0; const ws: number[] = []; for (const ch of l.s) { const w = ctx.measureText(ch).width; ws.push(w); total += w; }
      const fit = Math.min(1, (W * 0.92) / total), ink = l.size * s * 0.28, k = Math.min(sc * fit * (size / l.size), (W * 0.95) / (total + ink)); ctx.scale(k, k); // ink: outline and drop
      for (let pass = 0; pass < 3; pass++) {
        let x = -total / 2;
        for (let i = 0; i < n; i++) {
          const d = l.stamp ? 1 : clamp((age - i * 0.8) / 6, 0, 1), y = (1 - easeBack(d)) * -60 * s + (l.stamp ? 0 : Math.sin(clock * 0.12 + i * 0.7) * 2 * s), r = l.stamp ? 0 : (hash(i + n) - 0.5) * 0.09;
          ctx.save(); ctx.translate(x + ws[i] / 2, y + l.size * s * 0.03); ctx.rotate(r);
          ctx.font = `400 ${l.size * s}px Bungee, Impact, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
          const k = l.size * s * 0.075;
          if (pass === 0) { ctx.lineWidth = l.size * s * 0.2; ctx.strokeStyle = INK; ctx.strokeText(l.s[i], k, k); ctx.strokeText(l.s[i], 0, 0); }
          else if (pass === 1) { ctx.fillStyle = l.drop === INK ? '#8e1238' : l.drop; ctx.fillText(l.s[i], k, k); }
          else { ctx.lineWidth = l.size * s * 0.045; ctx.strokeStyle = INK; ctx.strokeText(l.s[i], 0, 0); ctx.fillStyle = l.fill; ctx.fillText(l.s[i], 0, 0); }
          ctx.restore();
          x += ws[i];
        }
      }
    }
    ctx.restore();
    if (l.sub && age > 16) {
      const p = easeOut(clamp((age - 16) / 8, 0, 1)) * (1 - easeIn(outT)), fs = 34 * s * lerp(1, 0.7, q);
      ctx.save(); ctx.translate(cx, cy + l.size * s * (bare ? 0.68 : lerp(0.98, 0.42, q))); ctx.rotate(tilt); ctx.font = `600 ${fs}px ${READ}`;
      const w = ctx.measureText(l.sub).width + 48 * s;
      slab(ctx, -w / 2, -fs * 0.72, w * p, fs * 1.36, 10 * s); ctx.fillStyle = CREAM; ctx.fill(); ctx.lineWidth = 6 * s; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.clip(); text(ctx, l.sub, 4 * s, fs * 0.02, fs, INK, { font: READ, weight: 600, align: 'center', base: 'middle' });
      ctx.restore();
    }
  }

  const HEAT = ['#f2352b', '#ff6a2b', '#ffa02b', '#ffe45c', '#ffffff'];
  function numeral(ctx: Ctx, W: number, H: number, dt: number, low: boolean) {
    lastAge += dt;
    const s = Math.min(W / 1280, H / 720), size = (150 + (5 - last) * 44) * s * (low ? 0.8 : 1), t = clamp(lastAge / 7, 0, 1), k = lerp(1.8, 1, easeIn(t)) * (1 - easeIn(clamp((lastAge - 44) / 10, 0, 1)));
    if (k < 0.03) return;
    ctx.save(); ctx.translate(W / 2, H * (low ? 0.24 : 0.03) + size * 0.5); ctx.rotate((last % 2 ? 1 : -1) * 0.05); ctx.scale(k, k);
    text(ctx, String(last), 0, 0, size, HEAT[last - 1] ?? CREAM, { align: 'center', base: 'middle', strokeW: size * 0.14, drop: INK, dropX: size * 0.05, dropY: size * 0.06 });
    ctx.restore();
  }

  /** Ultimate splash: a slanted panel tears across the middle, figure on one side, title on the other. */
  function cutIn(ctx: Ctx, world: World, W: number, H: number) {
    const cin = world.cinematic!, f = world.fighters[cin.owner]; if (!f) return;
    const c = colorsOf(f), a = cin.total - cin.ticks, inn = easeOut(clamp(a / 9, 0, 1)), out = easeIn(clamp((8 - cin.ticks) / 8, 0, 1)), k = inn * (1 - out);
    const left = f.id % 2 === 0, dir = left ? 1 : -1, s = Math.min(W / 1280, H / 720);
    ctx.globalAlpha = 0.62 * k; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    const h = Math.min(H * 0.58, W * 0.62) * k, y = H * 0.45, sl = H * 0.07 * dir;
    if (h < 2) return;
    const band = (m: number, col: string) => { ctx.beginPath(); ctx.moveTo(-20, y - h / 2 - m + sl); ctx.lineTo(W + 20, y - h / 2 - m - sl); ctx.lineTo(W + 20, y + h / 2 + m - sl); ctx.lineTo(-20, y + h / 2 + m + sl); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
    band(16 * s, INK); band(9 * s, CREAM); band(3 * s, INK); band(0, c.main);
    ctx.save(); band(0, c.main); ctx.clip();
    // Wedges of light burst from behind the figure and crawl outward.
    const px = left ? W * 0.27 : W * 0.73, R = Math.hypot(W, H);
    ctx.fillStyle = c.shade; ctx.beginPath();
    for (let i = 0; i < 14; i++) { const q = (i / 14) * Math.PI * 2 + clock * 0.004 * dir, w = 0.1 + hash(i) * 0.07; ctx.moveTo(px, y); ctx.lineTo(px + Math.cos(q) * R, y + Math.sin(q) * R); ctx.lineTo(px + Math.cos(q + w) * R, y + Math.sin(q + w) * R); }
    ctx.fill();
    ctx.fillStyle = c.accent; ctx.beginPath(); ctx.moveTo(px - 0.24 * W, y + h); ctx.lineTo(px - 0.06 * W, y - h); ctx.lineTo(px + 0.24 * W, y - h); ctx.lineTo(px + 0.06 * W, y + h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.pale; ctx.beginPath(); for (let i = 0; i < 9; i++) { const q = ((clock * (26 + hash(i) * 26) * s + hash(i + 5) * W * 1.6) % (W * 1.6)) - W * 0.3, yy = y - h / 2 + hash(i + 11) * h, l = (120 + hash(i + 2) * 180) * s, xx = left ? q : W - q; ctx.moveTo(xx, yy); ctx.lineTo(xx + l * dir, yy + 3 * s - l * dir * 0.02); ctx.lineTo(xx, yy + 6 * s); } ctx.fill();
    // Figure slides with a slow drift so the freeze never looks like a stall.
    const ph = H * 0.72, pw = ph * WIDE, drift = (a - cin.total / 2) * 0.55 * s * dir, slide = (1 - inn) * -W * 0.5 * dir;
    const cv = splashOf(f.char, f.palette, left ? 1 : -1, Math.round(ph));
    ctx.drawImage(cv, px - pw / 2 + drift + slide, y - ph * 0.5, pw, ph);
    ctx.restore();
    // Title.
    const name = f.def.moves.ultimate?.name ?? 'ULTIMATE', tx = left ? W * 0.71 : W * 0.29, words = breakTitle(name), maxW = W * 0.5;
    let size = 96 * s; ctx.font = `400 ${size}px Bungee, Impact, sans-serif`;
    const widest = Math.max(...words.map((q) => ctx.measureText(q).width)); size *= Math.min(1, maxW / widest);
    const t = easeBack(clamp((a - 4) / 9, 0, 1)) * (1 - out);
    if (t > 0.01) {
      ctx.save(); ctx.translate(tx - drift * 0.6, y); ctx.rotate(-0.055 * dir); ctx.scale(t, t);
      words.forEach((q, i) => text(ctx, q, 0, (i - (words.length - 1) / 2) * size * 0.98 + size * 0.04, size, CREAM, { align: 'center', base: 'middle', strokeW: size * 0.17, drop: c.accent === c.main ? c.shade : c.accentShade, dropX: size * 0.06, dropY: size * 0.07 }));
      ctx.restore();
      ctx.save(); ctx.translate(tx - drift * 0.6, y + (words.length * 0.5 + 0.42) * size); ctx.rotate(-0.055 * dir);
      const fs = 28 * s, lbl = `${tagOf(f)}  ${f.def.name}`; ctx.font = `600 ${fs}px ${READ}`; const w = (ctx.measureText(lbl).width + 40 * s) * clamp((a - 10) / 7, 0, 1);
      if (w > 4) { slab(ctx, -w / 2, -fs * 0.7, w, fs * 1.4, 8 * s * dir); ctx.fillStyle = INK; ctx.fill(); if (a > 16) text(ctx, lbl, 3 * s, 1, fs, c.pale, { font: READ, weight: 600, align: 'center', base: 'middle' }); }
      ctx.restore();
    }
  }

  function splashOf(char: World['fighters'][number]['char'], palette: number, facing: 1 | -1, px: number): HTMLCanvasElement {
    const key = `${char}${palette}${facing}${px}`;
    if (splash?.key === key) return splash.c;
    const c = splash?.c ?? document.createElement('canvas'); c.height = Math.max(8, px); c.width = Math.round(c.height * WIDE);
    portrait(c.getContext('2d')!, char, c.width, c.height, { palette, pose: 'splash', facing });
    splash = { key, c };
    return c;
  }

  return { reset() { queue = []; age = 0; lastAge = 99; }, get busy() { return queue.length > 0; }, tick, draw };
}

/** Two or three balanced lines for long titles. */
function breakTitle(s: string): string[] {
  const w = s.split(' ');
  if (w.length <= 1 || s.length < 9) return [s];
  if (w.length === 2) return w;
  return w;
}
