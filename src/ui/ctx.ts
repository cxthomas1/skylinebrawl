import type { AppDeps, DeviceId, MatchConfig, MenuEvent, Mode, UiSound } from '../app-types';
import type { FighterId, World } from '../sim/types';
import type { Seat } from './match';
import type { DevicesPlus } from '../input/devices';

export interface Screen {
  el: HTMLElement;
  onEvent(ev: MenuEvent): void;
  /** Every animation frame while on top. t in seconds. */
  tick?(t: number): void;
  /** Shown for the first time, or again after something above it closed. */
  onShow?(): void;
  onClose?(): void;
  /** The player switched to another keyboard half, gamepad, or to touch. */
  onDevice?(d: DeviceId): void;
}

/** Small things the UI remembers for itself. Shared settings live in deps.settings. */
export interface Prefs { padTap: boolean; /** Four seats, as they were in the last match started from fighter select. */ lineup: Seat[] }

export interface Ctx {
  deps: AppDeps;
  devices: DevicesPlus;
  prefs: Prefs;
  savePrefs(): void;
  /** Device behind the last menu action. Prompts are written for it. */
  device: DeviceId;
  /** Devices worth offering: leaves out keyboards on a phone that has none. */
  offered(): DeviceId[];
  sound(s: UiSound, char?: FighterId): void;
  push(s: Screen): void;
  pop(): void;
  goMain(): void;
  goSelect(mode: Exclude<Mode, 'demo'>): void;
  goOptions(page?: 'sound' | 'picture' | 'controls'): void;
  goHowTo(page?: string): void;
  goMoves(chars: FighterId[], device: DeviceId): void;
  startMatch(cfg: MatchConfig): void;
  resume(): void;
  results(world: World, cfg: MatchConfig): void;
  toast(text: string): void;
}
