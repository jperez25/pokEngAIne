// Team sheets show the nature but not the Stat Points, so they have to be estimated.
// The scraper uses this to complete teams, and bots use it for opponents they cannot see into.
import {PS, FORMAT} from '../engine/ps.ts';

const dex = PS.Dex.forFormat(FORMAT);

export function guessSpread(species: string, natureName: string, moves: string[]) {
  const nature = dex.natures.get(natureName);
  const base = dex.species.get(species).baseStats;
  const attacks = moves.map(m => dex.moves.get(m)).filter(m => m.category !== 'Status');
  const physical = attacks.filter(m => m.category === 'Physical').length;
  const offense = physical * 2 >= attacks.length ? 'atk' : 'spa';
  const sp = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};
  const set = (a: keyof typeof sp, b: keyof typeof sp, rest: keyof typeof sp) => {
    sp[a] = 32;
    sp[b] = 32;
    sp[rest] = 2;
    return sp;
  };
  if (nature.plus === 'def') return set('hp', 'def', 'spd');
  if (nature.plus === 'spd') return set('hp', 'spd', 'def');
  if (nature.plus === 'spe') return attacks.length >= 3 ? set(offense, 'spe', 'hp') : set('hp', 'spe', 'def');
  // Attacking natures: fast Pokemon run Speed, slow ones run bulk.
  const fast = base.spe >= 80 && nature.minus !== 'spe';
  return fast ? set(offense, 'spe', 'hp') : set('hp', offense, 'def');
}
