import type { ActiveMove, Entity, EntityKind, Fighter, World } from '../types';
import type { Strike } from '../combat';
import * as ballast from './ballast';
import * as fresnel from './fresnel';
import * as gavel from './gavel';
import * as tourbillon from './tourbillon';

/** Behaviour behind a special move. All tuning numbers come from the move's `params`. */
export interface MoveScript {
  start?(w: World, f: Fighter, m: ActiveMove): void;
  /** Every tick, after the frame counter advanced. */
  frame?(w: World, f: Fighter, m: ActiveMove): void;
  /** Touched ground mid-move. Return true to take over the landing. */
  land?(w: World, f: Fighter, m: ActiveMove): boolean;
  /** This move's own hitbox landed clean (not on shield). */
  hit?(w: World, f: Fighter, m: ActiveMove, victim: Fighter): void;
  /** Something is about to hit the user. Return true to cancel it. */
  incoming?(w: World, f: Fighter, m: ActiveMove, s: Strike & { dmg: number }): boolean;
  end?(w: World, f: Fighter, m: ActiveMove, interrupted: boolean): void;
  ignoreCooldown?(w: World, f: Fighter): boolean;
  /** Return true to refuse the press before anything is spent. */
  refuse?(w: World, f: Fighter): boolean;
}
export interface EntityScript {
  update?(w: World, e: Entity): void;
  end?(w: World, e: Entity, broken: boolean): void;
}

export const MOVE_SCRIPTS: Record<string, MoveScript | undefined> = {
  get pane() { return fresnel.pane; }, get beam() { return fresnel.beam; }, get stairlight() { return fresnel.stairlight; },
  get reflect() { return fresnel.reflect; }, get landfall() { return fresnel.landfall; },
  get haul() { return ballast.haul; }, get cast() { return ballast.cast; }, get weigh() { return ballast.weigh; },
  get deadweight() { return ballast.deadweight; }, get crush() { return ballast.crush; },
  get escapement() { return tourbillon.escapement; }, get secondhand() { return tourbillon.secondhand; }, get mainspring() { return tourbillon.mainspring; },
  get rewind() { return tourbillon.rewind; }, get thirteenth() { return tourbillon.thirteenth; },
  get buy() { return gavel.buy; }, get lot() { return gavel.lot; }, get risingbid() { return gavel.risingbid; },
  get reserve() { return gavel.reserve; }, get going() { return gavel.going; },
};
export const ENTITY_SCRIPTS: Partial<Record<EntityKind, EntityScript>> = {
  get pane() { return fresnel.paneEntity; }, get shard() { return fresnel.shardEntity; }, get landfall() { return fresnel.landfallEntity; },
  get anchor() { return ballast.anchorEntity; }, get flood() { return ballast.floodEntity; }, get greatanchor() { return ballast.greatAnchorEntity; }, get shock() { return ballast.shockEntity; },
  get gear() { return tourbillon.gearEntity; }, get echo() { return tourbillon.echoEntity; },
  get lot() { return gavel.lotEntity; }, get greatgavel() { return gavel.greatGavelEntity; },
};
