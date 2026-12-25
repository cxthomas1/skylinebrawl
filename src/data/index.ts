import type { FighterDef, FighterId, StageDef } from '../sim/types';
import globals from './global.json';
import fresnel from './fighters/fresnel.json';
import ballast from './fighters/ballast.json';
import tourbillon from './fighters/tourbillon.json';
import gavel from './fighters/gavel.json';
import bareroof from './stages/bareroof.json';
import cornice from './stages/cornice.json';

export const G = globals;
export const FIGHTERS: Record<FighterId, FighterDef> = {
  fresnel: fresnel as unknown as FighterDef,
  ballast: ballast as unknown as FighterDef,
  tourbillon: tourbillon as unknown as FighterDef,
  gavel: gavel as unknown as FighterDef,
};
export const STAGES: Record<string, StageDef> = { cornice: cornice as StageDef, bareroof: bareroof as StageDef };

// Dev only: editing a data file changes the running match. Patched in place because live fighters hold references.
if (import.meta.hot) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const patch = (target: object) => (m: any) => { if (m?.default) Object.assign(target, m.default); };
  import.meta.hot.accept('./global.json', patch(G));
  import.meta.hot.accept('./fighters/fresnel.json', patch(FIGHTERS.fresnel));
  import.meta.hot.accept('./fighters/ballast.json', patch(FIGHTERS.ballast));
  import.meta.hot.accept('./fighters/tourbillon.json', patch(FIGHTERS.tourbillon));
  import.meta.hot.accept('./fighters/gavel.json', patch(FIGHTERS.gavel));
}
