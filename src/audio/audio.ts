/**
 * The game's sound desk. createAudio() is safe anywhere: without WebAudio, or before the first key press or tap, every
 * method quietly does nothing except remember what should be playing.
 *
 * Phones: the context is created and resumed inside touchend/click/keydown (iOS accepts nothing earlier), it is put to
 * sleep while the page is hidden, and it is woken again after a phone call or Siri ('interrupted').
 */
import type { Audio, MusicId } from '../app-types';
import type { FighterId, SimEvent, World } from '../sim/types';
import { COUNT_AT } from '../sim/world';
import { BANK_IDS, bankReady, bankSamples, whiteNoise, type BankId } from './bank';
import { createPlayer, getSong, type Player } from './player';
import { createRig, MUSIC_TRIM, SFX_TRIM, taper, type Rig } from './rig';
import { Sfx, WARM, hitPower, type MenuSound } from './sfx';
import { SONGS, SUDDEN } from './songs';

const LOOKAHEAD = 0.28;
const PUMP_MS = 60;
/** Seconds from the first count to "FIGHT!", and one bar of the battle track. */
const COUNTDOWN = (COUNT_AT[2] - COUNT_AT[0]) / 60;
const BATTLE_BAR = (60 / SONGS.battle.bpm) * 4;

type Ctor = new (o?: AudioContextOptions) => AudioContext;
/**
 * How close this match is to being decided, 0..1: whoever is nearest to losing sets the temperature. Works for any number
 * of fighters; those already out do not count. Timed matches warm up over their last minute instead of by stocks.
 */
export function matchHeat(w: World): number {
  if (w.sudden) return 1;
  const alive = w.fighters.filter((f) => f.stocks > 0);
  if (!alive.length) return 0;
  const clamp = (v: number): number => Math.min(1, Math.max(0, v));
  const hurt = clamp((Math.max(...alive.map((f) => f.damage)) - 25) / 115);
  const few = w.rules.training ? 0
    : w.rules.timed ? (w.clock < 0 ? 0 : clamp(1 - w.clock / 3600))
    : w.rules.stocks <= 1 ? 0.5
    : clamp(1 - (Math.min(...alive.map((f) => f.stocks)) - 1) / (w.rules.stocks - 1));
  return clamp(0.6 * few + 0.4 * hurt);
}

const GESTURES = ['touchend', 'pointerup', 'mousedown', 'click', 'keydown'] as const;

export function createAudio(): Audio {
  const win = typeof window === 'undefined' ? undefined : (window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor });
  const Ctx = win?.AudioContext ?? win?.webkitAudioContext;

  let ctx: AudioContext | null = null;
  let rig: Rig | null = null;
  let sfx: Sfx | null = null;
  let player: Player | null = null;
  let playing: MusicId | null = null;
  let wanted: MusicId | null = null;
  let startedAt = -10;
  /** What game.ts asked for, what the world says, and what the band is playing. */
  let asked = 0;
  let heat = 0;
  let sudden = false;
  let ducked = false;
  let muffle = 20000;
  let dipUntil = 0;
  let dipDepth = 1;
  let seen: SimEvent[] | null = null;
  // Watchdog: iOS can report 'running' after a call while the clock stands still.
  let lastCtxTime = -1;
  let stuckSince = 0;

  if (Ctx && typeof document !== 'undefined') {
    warmUp();
    // Kept for good: after an interruption only a fresh gesture may restart sound.
    for (const g of GESTURES) document.addEventListener(g, () => { if (!ctx || (ctx.state as string) !== 'running') api.unlock(); }, { passive: true, capture: true });
    document.addEventListener('visibilitychange', sleepOrWake);
    window.addEventListener('pageshow', sleepOrWake);
    window.addEventListener('pagehide', () => { void ctx?.suspend().catch(() => {}); });
  }

  /** Build the sample bank in 5 ms slices while the title screen is up. */
  function warmUp(): void {
    const jobs: (() => void)[] = [];
    const add = (id: BankId): void => { jobs.push(() => { if (!bankReady(id)) bankSamples(id); }); };
    WARM.forEach(add);
    jobs.push(() => getSong(SONGS.menu), () => getSong(SONGS.battle), () => getSong(SONGS.results), () => getSong(SONGS.outbid), whiteNoise);
    BANK_IDS.forEach(add);
    const step = (): void => {
      const t0 = performance.now();
      while (jobs.length && performance.now() - t0 < 5) jobs.shift()!();
      if (jobs.length) setTimeout(step, 24);
    };
    setTimeout(step, 60);
  }

  function boot(): void {
    if (ctx || !Ctx) return;
    try {
      ctx = new Ctx({ latencyHint: 'interactive' });
      const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      rig = createRig(ctx, phone);
      sfx = new Sfx(rig);
    } catch {
      ctx = null; rig = null; sfx = null;
      return;
    }
    for (const [g, v] of levels()) g.gain.value = v;
    ctx.onstatechange = () => { if (ctx && (ctx.state as string) === 'interrupted') sfx?.silence(); else pump(); };
    setInterval(pump, PUMP_MS);
  }

  /** A hidden tab starves timers, which would tear holes in the music. Stop the clock instead and pick up mid-bar. */
  function sleepOrWake(): void {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else void ctx.resume().then(pump).catch(() => {}); // refused on iOS: the next tap does it
  }

  function levels(): [GainNode, number][] {
    const { master, music, sfx: fx } = api.volume;
    return [
      [rig!.master, taper(master)],
      [rig!.musicVol, taper(music) * MUSIC_TRIM * (ducked ? 0.45 : 1)],
      [rig!.sfxVol, taper(fx) * SFX_TRIM],
    ];
  }

  function pump(): void {
    if (!ctx || !rig || ctx.state !== 'running') return;
    const now = performance.now();
    if (ctx.currentTime !== lastCtxTime) { lastCtxTime = ctx.currentTime; stuckSince = now; }
    else if (now - stuckSince > 1500) { stuckSince = now; void ctx.suspend().then(() => ctx?.resume()).catch(() => {}); return; }
    if (wanted !== playing) change();
    player?.pump(ctx.currentTime + LOOKAHEAD);
  }

  function change(): void {
    if (!ctx || !rig) return;
    const now = ctx.currentTime;
    const had = player !== null;
    player?.stop(now, wanted === 'battle' ? 0.25 : 0.55);
    player = null;
    playing = wanted;
    // A new song never starts inside the hole the last KO left.
    dipUntil = 0;
    dipDepth = 1;
    rig.dip.gain.cancelScheduledValues(now);
    rig.dip.gain.setTargetAtTime(1, now, 0.05);
    if (playing) begin(now + (had ? 0.16 : 0.06), had ? 0.12 : 0.03);
  }

  function begin(at: number, fade: number): void {
    if (!rig || !playing) return;
    player = createPlayer(rig, sudden && playing === 'battle' ? SUDDEN : SONGS[playing], at, fade);
    player.intensity(Math.max(asked, heat), true);
    player.pump(at + LOOKAHEAD);
    startedAt = at;
  }

  /** The battle intro is one bar, then a crash. Slide it so that the crash and "FIGHT!" are the same moment. */
  function alignToCountdown(): void {
    if (!ctx || playing !== 'battle' || !player) return;
    const now = ctx.currentTime;
    const ideal = now + COUNTDOWN - BATTLE_BAR;
    if (!sudden && Math.abs(startedAt - ideal) < 0.02) return;
    // Also the way back to the top of the song for a rematch.
    sudden = false;
    player.stop(now, 0.08);
    begin(ideal, 0.01);
  }

  /** FINAL BID: the band stops dead, and comes back on "FIGHT!", `sec` from now, with everything but the pulse gone. */
  function goSudden(sec: number): void {
    if (!ctx || playing !== 'battle') return;
    sudden = true;
    const now = ctx.currentTime;
    player?.stop(now, 0.06);
    begin(now + sec, 0.005);
  }

  /** Pull the music down to `depth` for `hold` seconds. A shallower dip never cancels a deeper one. */
  function dip(depth: number, hold: number, release: number): void {
    if (!ctx || !rig) return;
    const now = ctx.currentTime;
    if (now < dipUntil && depth >= dipDepth) return;
    dipDepth = depth;
    dipUntil = now + hold;
    const g = rig.dip.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(depth, now, 0.012);
    g.setTargetAtTime(1, now + hold, release);
  }

  function setMuffle(f: number): void {
    if (!ctx || !rig || f === muffle) return;
    muffle = f;
    rig.tone.frequency.cancelScheduledValues(ctx.currentTime);
    rig.tone.frequency.setTargetAtTime(f, ctx.currentTime, f > 5000 ? 0.12 : 0.05);
  }

  function mixFor(e: SimEvent, w: World): void {
    switch (e.t) {
      case 'hit': { const p = hitPower(e.launch); if (p > 0.45) dip(1 - 0.5 * p, 0.09 + 0.12 * p, 0.12); break; }
      case 'ko': if (e.last) dip(0.03, 2.3, 0.9); else dip(0.4, 0.35, 0.35); break;
      case 'end': dip(0.03, 2.1, 0.9); break;
      case 'ult': dip(0.3, 1.1, 0.4); break;
      case 'parry': dip(0.55, 0.14, 0.15); break;
      case 'count': if (e.n === 1) alignToCountdown(); break;
      case 'timeup': dip(0.03, 1.1, 0.3); break;
      case 'sudden': goSudden((COUNT_AT[2] - w.phaseFrame) / 60); break;
    }
  }

  const api: Audio = {
    volume: { master: 0.8, music: 0.8, sfx: 0.8 },

    unlock() {
      boot();
      if (!ctx) return;
      if (ctx.state === 'running') pump();
      else if (typeof document === 'undefined' || !document.hidden) void ctx.resume().then(pump).catch(() => {});
    },

    tick(world: World) {
      if (!ctx || !sfx || ctx.state !== 'running') return;
      // The sim makes a new array every tick, so seeing the same one again means nothing new happened.
      if (world.events !== seen) {
        seen = world.events;
        for (const e of world.events) { sfx.event(e, world); mixFor(e, world); }
        sfx.state(world);
        const h = matchHeat(world);
        // Small steps are not worth an automation event sixty times a second.
        if (Math.abs(h - heat) > 0.04 || (h !== heat && (h === 0 || h === 1))) { heat = h; player?.intensity(Math.max(asked, heat)); }
      }
      setMuffle(ducked ? 750 : world.timestop ? 480 : 20000);
    },

    music(id: MusicId | null) {
      // Asking for 'battle' again after sudden death means a new match: back to the full arrangement.
      if (sudden) { sudden = false; playing = null; if (ctx) player?.stop(ctx.currentTime, 0.4); player = null; }
      wanted = id;
      if (id !== 'battle') { heat = 0; sfx?.silence(); }
      pump();
    },

    intensity(v: number) {
      // A floor: tick() raises it with the match itself, see matchHeat.
      asked = Math.min(1, Math.max(0, v));
      if (asked === 0) heat = 0;
      player?.intensity(Math.max(asked, heat));
    },

    ui(s: MenuSound, char?: FighterId) {
      if (ctx?.state === 'running') sfx?.ui(s, char);
    },

    applyVolume() {
      if (!ctx || !rig) return;
      for (const [g, v] of levels()) g.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
    },

    duck(on: boolean) {
      if (on === ducked) return;
      ducked = on;
      if (on) sfx?.silence();
      setMuffle(on ? 750 : 20000);
      api.applyVolume();
    },
  };
  return api;
}
