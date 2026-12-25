/**
 * Shared contract for the whole game. The sim writes these, everything else reads them.
 * Units: 1 unit = 1px at zoom 1. y is DOWN. A fighter's x,y is the point between their feet.
 */

export type FighterId = 'fresnel' | 'ballast' | 'tourbillon' | 'gavel';
export const FIGHTER_IDS: FighterId[] = ['fresnel', 'ballast', 'tourbillon', 'gavel'];

// ───────────────────────────── input ─────────────────────────────

export const Btn = {
  JUMP: 1,
  ATTACK: 2,
  SPECIAL: 4,
  HEAVY: 8,
  SHIELD: 16,
  GRAB: 32,
  ULT: 64,
  WALK: 128,
  TAUNT: 256,
} as const;
export type BtnName = keyof typeof Btn;

/** One player's input for one tick. x: -1 left..1 right. y: -1 up..1 down. cx/cy: right stick (aimed heavy / aerial). */
export interface InputFrame {
  x: number;
  y: number;
  cx: number;
  cy: number;
  buttons: number;
}
export const NO_INPUT: InputFrame = { x: 0, y: 0, cx: 0, cy: 0, buttons: 0 };

// ───────────────────────────── move data (JSON) ─────────────────────────────

export type SpecialSlot = 'nspecial' | 'sspecial' | 'uspecial' | 'dspecial';
export type MoveSlot =
  | 'jab' | 'jab2' | 'jab3' | 'ftilt' | 'utilt' | 'dtilt' | 'dash'
  | 'fheavy' | 'uheavy' | 'dheavy'
  | 'nair' | 'fair' | 'bair' | 'uair' | 'dair'
  | 'grab' | 'pummel' | 'fthrow' | 'bthrow' | 'uthrow' | 'dthrow'
  | 'ledgeattack' | 'getupattack'
  | SpecialSlot | 'ultimate';

/** Look of the impact burst and family of the hit sound. */
export type HitFx = 'blunt' | 'slash' | 'light' | 'metal' | 'gear' | 'gavel' | 'water' | 'coin';

export interface HitDef {
  /** First and last active frame, inclusive. Frame 1 is the first frame of the move. */
  from: number;
  to: number;
  /** Centre offset from feet, facing right. y is negative upward. */
  x: number;
  y: number;
  r: number;
  /** Where the centre has travelled to by `to` (linear). */
  x2?: number;
  y2?: number;
  dmg: number;
  /** Degrees. 0 = straight away from the attacker, 90 up, 180 = pulls in, 270 down (spike). */
  angle: number;
  /** Launch speed at 0%, and what each 100% adds, for a weight-100 target. */
  kb: number;
  kbg: number;
  /** Hits in the same group connect once per target per move. Default 0. */
  group?: number;
  /** Re-hit the same target every N frames. */
  every?: number;
  /** Multipliers on hitstop, hitstun and shield damage. Default 1. */
  stop?: number;
  stun?: number;
  shield?: number;
  fx?: HitFx;
  /** 'grab' ignores shield and starts a hold. 'wind' pushes without stun. */
  type?: 'strike' | 'grab' | 'wind';
  /** One of a string of hits that should all connect: the victim cannot bend this launch with DI, and any later hit replaces it. */
  link?: boolean;
  /** Blind spot: passes over anyone whose centre is closer to the attacker than this. */
  near?: number;
  /** 'air' or 'ground' only. */
  only?: 'air' | 'ground';
}

export interface MotionDef {
  at: number;
  /** Set velocity (vx is relative to facing). Omitted axis is untouched. */
  vx?: number;
  vy?: number;
  /** Keep applying until this frame. */
  to?: number;
  only?: 'air' | 'ground';
}

/** How the move is drawn. See render/poses.ts for the clip list. */
export interface AnimDef {
  clip: string;
  /** What reaches for the hitbox during active frames. */
  limb: 'handF' | 'handB' | 'footF' | 'footB' | 'prop' | 'none';
  /** Full body turns over the active window. */
  spin?: number;
}

export interface MoveDef {
  name: string;
  /** Last frame of the move. The fighter can act on the next one. */
  total: number;
  /** First frame the move can be cancelled into anything. */
  cancel?: number;
  hits: HitDef[];
  anim: AnimDef;
  motion?: MotionDef[];
  /** Heavies: hold the button on this frame to charge. */
  charge?: { at: number; max: number; dmg: number; kb: number };
  /** Aerials: landing lag, and the window [a,b] in which it applies. Outside it, normal landing. */
  landLag?: number;
  autoCancel?: [number, number];
  /** Shrugs off hits whose launch is below `launch`. */
  armor?: { from: number; to: number; launch: number };
  invuln?: { from: number; to: number };
  /** Air use ends in special fall. */
  helpless?: boolean;
  /** Ledge can be grabbed from this frame even while rising. */
  ledgeFrom?: number;
  /** Frames before the special can be used again (counted from use). */
  cooldown?: number;
  /** Gravity multiplier while the move runs in the air (default 1). */
  gravity?: number;
  /** Throws: frame the victim is released. */
  release?: number;
  /** Behaviour in sim/scripts, tuned by params. */
  script?: string;
  params?: Record<string, number>;
  /** One-line description for the move list. */
  desc?: string;
}

export interface FighterStats {
  weight: number;
  height: number;
  /** Hurtbox width. */
  width: number;
  walk: number;
  dash: number;
  dashFrames: number;
  run: number;
  accel: number;
  friction: number;
  airSpeed: number;
  airAccel: number;
  airFriction: number;
  gravity: number;
  fall: number;
  fastFall: number;
  /** Heights in units; the sim converts them to velocity using gravity. */
  jump: number;
  shortHop: number;
  airJump: number;
  airJumps: number;
  jumpsquat: number;
}

export interface FighterDef {
  id: FighterId;
  name: string;
  realName: string;
  title: string;
  side: 'hero' | 'villain';
  bio: string;
  /** Three short tips for the select screen. */
  tips: string[];
  /** 1..5 bars for the select screen. */
  bars: { power: number; speed: number; range: number; weight: number };
  stats: FighterStats;
  moves: Record<MoveSlot, MoveDef>;
}

// ───────────────────────────── stage data (JSON) ─────────────────────────────

export interface PlatformDef { x1: number; x2: number; y: number }
export interface StageDef {
  id: string;
  name: string;
  /** Solid building: top at y, walls at x1/x2 going down forever. Its top corners are the ledges. */
  main: PlatformDef;
  /** Pass-through platforms. */
  platforms: PlatformDef[];
  blast: { left: number; right: number; top: number; bottom: number };
  spawns: { x: number; y: number }[];
  respawn: { x: number; y: number };
}

// ───────────────────────────── live state ─────────────────────────────

export type FighterState =
  | 'idle' | 'walk' | 'dash' | 'run' | 'brake' | 'crouch'
  | 'jumpsquat' | 'air' | 'land' | 'helpless'
  | 'attack'            // see `move`
  | 'shield' | 'shieldstun' | 'dizzy'
  | 'spotdodge' | 'roll' | 'airdodge'
  | 'hold' | 'held'     // grabbing / being grabbed
  | 'hitstun' | 'tumble' | 'knockdown' | 'getup' | 'getuproll' | 'tech' | 'techroll'
  | 'ledge' | 'ledgeclimb' | 'ledgeroll'
  | 'reel'              // being pulled by an anchor (own or enemy)
  | 'respawn' | 'dead'
  | 'taunt'             // on the ground, for show; full length pays a little meter (global.json taunt)
  | 'win' | 'lose';

export interface ActiveMove {
  slot: MoveSlot;
  def: MoveDef;
  /** Current frame, 1-based. */
  frame: number;
  /** Live last frame and live hitboxes. Normally def.total / def.hits; scripts may change them mid-move. READ THESE, not def. */
  total: number;
  hits: HitDef[];
  /** 0..1 heavy charge, and whether it is being held right now. */
  charge: number;
  charging: boolean;
  /** Set once the move has touched anything. */
  connected: boolean;
  /** victimId:group → frame last hit. */
  log: Record<string, number>;
  /** Whether the move started in the air. */
  airborne: boolean;
  /** Fighter whose move this is (differs from self for a bought move). */
  from: FighterId;
  /** Scratch space for the move's script. */
  v: Record<string, number>;
}

export interface Fighter {
  id: number;
  char: FighterId;
  def: FighterDef;
  palette: number;
  cpu: number; // 1 to 9 = a CPU at that level, 0 = a person, -1 = the training dummy

  x: number; y: number;
  /** Position at the previous tick, for render interpolation. */
  px: number; py: number;
  vx: number; vy: number;
  /** Launch velocity, separate from self movement. Loses `drag` per frame. */
  kx: number; ky: number;
  facing: 1 | -1;
  grounded: boolean;
  /** -1 = main roof, 0.. = platform index, 1000+id = standing on that entity. Only valid when grounded. */
  platform: number;

  state: FighterState;
  /** Ticks spent in this state (does not advance in hitstop). */
  sf: number;
  /** Length of the current timed state (land, roll, hitstun...). */
  dur: number;
  move: ActiveMove | null;

  damage: number;
  stocks: number;
  /** Ultimate meter 0..100. */
  meter: number;
  shield: number;

  hitstop: number;
  /** True when this hitstop came from being hit (shake) and not from hitting. */
  stopVictim: boolean;
  invuln: number;
  /** Launch speed of the last hit, for smoke trails. */
  launched: number;
  /** Launch waiting for hitstop to end. */
  pending: { launch: number; angle: number; dir: 1 | -1; stun: number; link?: boolean } | null;

  jumps: number;
  fastfall: boolean;
  usedUp: boolean;
  usedAirDodge: boolean;
  usedWallJump: boolean;
  ledgeGrabs: number;
  ledgeLock: number;
  ledgeSide: -1 | 0 | 1;
  coyote: number;
  dropThrough: number;
  wallTouch: -1 | 0 | 1;

  /** Who holds me / whom I hold. -1 = nobody. */
  grabId: number;
  grabTimer: number;

  /** Ticks since press; 99 = consumed or never. Keyed by Btn value. Stick at the time of the press is kept too. */
  buf: Record<number, { age: number; x: number; y: number }>;
  input: InputFrame;
  prevInput: InputFrame;
  /** Frames since the stick was last near neutral on each axis (flick detection). */
  flickX: number; flickY: number;

  /** Recently landed moves, newest first (staling). */
  stale: MoveSlot[];
  lastSpecial: SpecialSlot | null;
  /** Special slots bought by Gavel → tick at which they return. */
  sold: Partial<Record<SpecialSlot, number>>;
  /** Gavel only: the lot he owns. */
  owned: { from: FighterId; slot: SpecialSlot; uses: number; until: number } | null;
  /** Slot → tick at which it is ready. */
  cooldown: Partial<Record<MoveSlot, number>>;
  /** Tourbillon: ring buffer of recent positions, newest last. */
  history: { x: number; y: number; facing: 1 | -1; jumps: number; usedUp: number }[];
  /** Persistent script variables (Gavel's lot rotation etc.). */
  v: Record<string, number>;

  lastHitBy: number;
  combo: number;
  comboTimer: number;
  comboDamage: number;
  stats: { dealt: number; taken: number; kos: number; falls: number; maxCombo: number; ults: number; buys: number; /** Falls nobody caused. */ slips: number; /** Hits taken on the shield. */ shields: number };
}

export type EntityKind =
  | 'pane'        // Fresnel wall. solid. w,h centred on x, bottom at y. hp/maxHp in data
  | 'shard'       // pane shards
  | 'beam'        // Fresnel side special. x,y = origin, data.len = length, data.focus = 1 when focused. facing
  | 'step'        // Stairlight step. standable. w wide, top at y
  | 'landfall'    // ult: data.angle sweep, data.t 0..1 progress
  | 'anchor'      // Ballast's flying anchor (haul release / cast / weigh). data.mode 0 fling, 1 cast, 2 weigh. chain to owner's handF
  | 'flood'       // ult: data.level = water surface y
  | 'greatanchor' // ult: falling anchor
  | 'gear'        // Escapement. data.tick counts ticks, data.back = 1 when returning
  | 'echo'        // Second Hand echo: ghost repeats the thrust. facing, data.fuse = frames until it strikes, data.strike = 1 while active
  | 'ghost'       // Rewind marker: where Tourbillon will reappear. data.facing. Always present while rewind is ready
  | 'lot'         // Lot Toss. data.type 0 vase, 1 painting, 2 safe
  | 'podium'      // Rising Bid podium, cosmetic
  | 'greatgavel'  // ult: falling gavel. data.n = 1,2,3 which fall, data.fall 0..1
  | 'shock';      // travelling ground shockwave. facing

export interface Entity {
  id: number;
  kind: EntityKind;
  owner: number;
  x: number; y: number;
  px: number; py: number;
  vx: number; vy: number;
  facing: 1 | -1;
  /** Ticks alive, and ticks until it expires (-1 = script decides). */
  age: number;
  life: number;
  hp: number;
  /** Size for solids. */
  w: number; h: number;
  /** Solid to everyone except the owner. */
  solid: boolean;
  hits: HitDef[];
  log: Record<string, number>;
  hitstop: number;
  /** Move slot and fighter it came from. */
  slot: MoveSlot;
  from: FighterId;
  data: Record<string, number>;
  dead: boolean;
}

/** 'time' = the match ended level: everything holds still for a second before the tie-break. */
export type Phase = 'intro' | 'fight' | 'time' | 'end';

export interface MatchRules {
  stocks: number;
  /** Seconds. 0 = no limit. */
  time: number;
  training: boolean;
  /** Score match: nobody runs out of stocks; most KOs minus falls when the clock stops wins. */
  timed?: boolean;
}

export interface World {
  frame: number;
  /** True once a tied match has gone to its tie-break. */
  sudden: boolean;
  /** Who fights it out, set when the match ends level. */
  tied: number[];
  phase: Phase;
  phaseFrame: number;
  /** Ticks left on the match clock (-1 = no limit). */
  clock: number;
  rules: MatchRules;
  stage: StageDef;
  fighters: Fighter[];
  entities: Entity[];
  /** Everything that happened during the last tick. Cleared at the start of each tick. */
  events: SimEvent[];
  /** Thirteenth Hour: everyone but the owner is frozen while ticks > 0. */
  timestop: { owner: number; ticks: number; total: number } | null;
  /** Ultimate start freeze: whole world pauses while the splash plays. */
  cinematic: { owner: number; ticks: number; total: number } | null;
  rng: number;
  nextId: number;
  /** Fighter id, -1 while undecided, -2 for a draw ("no sale"). */
  winner: number;
}

export type SimEvent =
  | { t: 'hit'; x: number; y: number; by: number; to: number; dmg: number; launch: number; angle: number; fx: HitFx; stop: number; big: boolean; slot: MoveSlot; projectile: boolean }
  | { t: 'shieldhit'; x: number; y: number; by: number; to: number; dmg: number }
  | { t: 'parry'; x: number; y: number; by: number; to: number }
  | { t: 'shieldbreak'; f: number; x: number; y: number }
  | { t: 'armor'; f: number; x: number; y: number }
  | { t: 'clank'; x: number; y: number }
  | { t: 'launch'; f: number; launch: number; angle: number }
  | { t: 'jump'; f: number; kind: 'ground' | 'air' | 'wall'; x: number; y: number }
  | { t: 'land'; f: number; hard: boolean; x: number; y: number }
  | { t: 'dash'; f: number; x: number; y: number }
  | { t: 'fastfall'; f: number; x: number; y: number }
  /** First active frame of any attack, hit or miss. weight 0 light, 1 medium, 2 heavy. */
  | { t: 'swing'; f: number; slot: MoveSlot; from: FighterId; weight: 0 | 1 | 2 }
  | { t: 'charge'; f: number }
  | { t: 'dodge'; f: number; x: number; y: number }
  | { t: 'shieldup'; f: number }
  | { t: 'grab'; f: number; to: number; x: number; y: number }
  | { t: 'throw'; f: number; to: number; x: number; y: number }
  | { t: 'ledge'; f: number; x: number; y: number }
  | { t: 'knockdown'; f: number; x: number; y: number }
  | { t: 'tech'; f: number; x: number; y: number }
  /** A special or ultimate begins. */
  | { t: 'special'; f: number; slot: MoveSlot; from: FighterId; x: number; y: number }
  | { t: 'ult'; f: number; from: FighterId }
  | { t: 'spawn'; kind: EntityKind; id: number; owner: number; x: number; y: number }
  | { t: 'expire'; kind: EntityKind; id: number; owner: number; x: number; y: number; broken: boolean }
  /** One-off script moments: 'rewind', 'tick', 'chime', 'refuse', 'hook', 'focus', 'shatter', 'reflect', 'splash', 'gavel' */
  | { t: 'cue'; name: string; f: number; x: number; y: number; n?: number }
  | { t: 'buy'; by: number; from: number; slot: SpecialSlot; price: number; x: number; y: number }
  | { t: 'returned'; f: number; slot: SpecialSlot }
  | { t: 'ko'; f: number; by: number; x: number; y: number; side: 'left' | 'right' | 'top' | 'bottom'; last: boolean }
  | { t: 'respawn'; f: number; x: number; y: number }
  /** Auction countdown: n = 1 going once, 2 going twice, 3 FIGHT! */
  | { t: 'count'; n: 1 | 2 | 3 }
  /** The match ended level and phase 'time' begins: the clock ran out, or (`double`) the last stocks went on the same tick. `sudden` follows a second later. */
  | { t: 'timeup'; double?: boolean }
  /** The tied fighters start again at a very high percent, one stock each. */
  | { t: 'sudden'; ids: number[] }
  /** n = how many times this fighter has taunted since the match began, from 1. */
  | { t: 'taunt'; f: number; n: number }
  /** Final countdown: 5, 4, 3, 2, 1. */
  | { t: 'last'; n: number }
  | { t: 'end'; winner: number; reason: 'stocks' | 'time' };
