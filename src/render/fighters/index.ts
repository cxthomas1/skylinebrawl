import type { FighterId } from '../../sim/types';
import { ballast } from './ballast';
import { fresnel } from './fresnel';
import { gavel } from './gavel';
import type { FighterArt } from './parts';
import { tourbillon } from './tourbillon';

export const ART: Record<FighterId, FighterArt> = { fresnel, ballast, tourbillon, gavel };
