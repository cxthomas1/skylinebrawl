import type { BtnName, FighterId, InputFrame, World } from './sim/types';

/** 'kb1' WASD cluster, 'kb2' arrow cluster, 'touch' on-screen controls, 'pad0'..'pad3' gamepads, 'cpu', 'none'. */
export type DeviceId = 'kb1' | 'kb2' | 'touch' | 'pad0' | 'pad1' | 'pad2' | 'pad3' | 'cpu' | 'none';

/** 'brawl' is any match: 2 to 4 fighters, people and CPUs in any mix. */
export type Mode = 'brawl' | 'training' | 'demo';

export interface PlayerConfig { char: FighterId; palette: number; device: DeviceId; /** CPU level 1 (first-time player) to 9 (nemesis), default 1 for a newcomer. 0 when human. In training 0 with device 'none' = dummy. */ cpu: number }
/** 2 to 4 players, any mix of people and CPUs. `timed` = score match (KOs minus falls), stocks ignored. */
export interface MatchConfig { mode: Mode; players: PlayerConfig[]; stocks: number; time: number; timed?: boolean; /** Key of STAGES. Default 'cornice'; 'bareroof' is the same roof with no platforms. */ stage?: string }

export type KeyAction = 'left' | 'right' | 'up' | 'down' | BtnName;
/** KeyboardEvent.code lists per action. */
export type KeyMap = Record<KeyAction, string[]>;

export interface MenuEvent { device: DeviceId; action: 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'start' | 'alt' }

/** input/devices.ts → createDevices() */
export interface Devices {
  /** Poll gamepads. Call once per animation frame, right before the sim ticks. */
  poll(): void;
  /** Set by main.ts. */
  touch: TouchControls | null;
  /** Current state of one device as a sim input. */
  read(id: DeviceId): InputFrame;
  /** Edge-triggered (with key-repeat for directions) menu actions since the last call. */
  menu(): MenuEvent[];
  connected(): DeviceId[];
  label(id: DeviceId): string;
  getKeys(id: 'kb1' | 'kb2'): KeyMap;
  setKey(id: 'kb1' | 'kb2', action: KeyAction, code: string): void;
  resetKeys(): void;
  /** Tap-up-to-jump, per device. */
  tapJump: Record<string, boolean>;
  rumble(id: DeviceId, strength: number, ms: number): void;
  /** While true, keys do not produce menu events (rebinding). */
  capture: ((code: string) => void) | null;
}

/** input/touch.ts → createTouch(). On-screen controls for phones and tablets. Devices.read('touch') forwards to read(). */
export interface TouchControls {
  /** Build the controls inside this element (above the canvas, below menus). */
  mount(root: HTMLElement): void;
  setVisible(on: boolean): void;
  read(): InputFrame;
  /** Per frame: light up the ultimate button, show which specials are sold or cooling down. */
  sync(world: World, fighterId: number): void;
  /** Pulse one button, with an up arrow if `up`, until called with null. */
  highlight(btn: 'JUMP' | 'SPECIAL' | 'ATTACK' | null, up?: boolean): void;
  /** Fired by the on-screen pause button. */
  onPause: (() => void) | null;
}

/** 'outbid' = the results of a match a person lost to a CPU, or a draw. */
export type MusicId = 'menu' | 'battle' | 'results' | 'outbid';
/** 'slam' = bidding paddle hits the table (a pick). 'sweep' = the BIDDING OPEN ribbon, lands 0.3 s after the call. 'refuse' = 'error'. */
export type UiSound = 'move' | 'confirm' | 'back' | 'start' | 'ready' | 'error' | 'pause' | 'refuse' | 'slam' | 'sweep';
/** audio/audio.ts → createAudio() */
export interface Audio {
  /** Must be called from a user gesture at least once. Safe to call repeatedly. */
  unlock(): void;
  /** After every sim tick: turn world.events into sound. */
  tick(world: World): void;
  music(id: MusicId | null): void;
  /** 0 full stocks .. 1 last stocks: the battle track builds up. */
  intensity(v: number): void;
  /** `char`: whose voice goes with a 'slam'. */
  ui(s: UiSound, char?: FighterId): void;
  volume: { master: number; music: number; sfx: number };
  applyVolume(): void;
  /** Duck music while paused. */
  duck(on: boolean): void;
}

export interface Settings { master: number; music: number; sfx: number; shake: number; flash: boolean; stocks: number; /** Seconds for a stock match. */ time: number; /** Score match instead of stock. */ timed: boolean; /** Seconds for a score match. */ timedLength: number; /** Key of STAGES. */ stage: string; /** Last CPU level fought, 1 to 9. Starts at 1; the results screen offers the next one up or down. */ cpu: number; tapJump: boolean; /** Ink round the fighters. */ outline: 'thick' | 'thin' | 'off' }

/** game.ts. The UI drives this. */
export interface GameHandle {
  start(config: MatchConfig): void;
  /** Leave the match and go back to an idle canvas (the demo backdrop). */
  quit(): void;
  /** `delayMs`: hold the frozen picture that long before play goes on, so thumbs can find the buttons. */
  setPaused(p: boolean, delayMs?: number): void;
  readonly paused: boolean;
  /** Milliseconds of that delay still to go. */
  readonly resumeIn: number;
  /** Set while an opaque menu hides the canvas: the demo or finished match behind it stops and costs nothing. Ignored while a match is on. */
  covered: boolean;
  readonly world: World | null;
  readonly config: MatchConfig | null;
  /** Fired when a match is over and its end animation has played. */
  onEnd: ((world: World) => void) | null;
  /** The only person in this match now plays with this device. Does nothing with two or more people. */
  use(device: DeviceId): void;
  /** Fired when that person picked up another device in the middle of play. */
  onDevice: ((device: DeviceId) => void) | null;
  /** Fired when a player presses start / Esc in a match. */
  onPauseRequest: ((device: DeviceId) => void) | null;
  training: {
    dummy: 'stand' | 'jump' | 'shield' | 'cpu';
    hitboxes: boolean;
    infiniteMeter: boolean;
    slow: boolean;
    /** When set, the dummy's damage returns to this after each combo. */
    resetTo: number | null;
    resetPositions(): void;
    stepFrame(): void;
  };
}
/** ui/app.ts → createApp(root, deps). Owns all menus. */
export interface AppDeps { game: GameHandle; devices: Devices; audio: Audio; settings: Settings; saveSettings(): void }
