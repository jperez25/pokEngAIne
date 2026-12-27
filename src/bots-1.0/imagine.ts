// A copy of the battle containing only what a player could know, for simulating ahead.
import {cloneBattle, type Seed} from '../engine/battle.ts';
import {guessSpread} from '../data/spread.ts';
import {speedPointOdds} from './view.ts';

/** Has this Pokemon been on the field, so that the opponent knows it was brought? */
export const revealed = (p: any): boolean => p.isActive || p.previouslySwitchedIn > 0;

/**
 * Replaces the opponent's hidden information with estimates. Speed points are drawn from their odds,
 * so different samples disagree about who is faster in proportion to how uncertain that is.
 */
export function imagine(battle: any, viewer: number, random: () => number): any {
  const seed = (): number => Math.floor(random() * 65536);
  const copy = cloneBattle(battle, [seed(), seed(), seed(), seed()] as Seed);
  for (const p of copy.sides[1 - viewer].pokemon) {
    const evs = guessSpread(p.set.species, p.set.nature, p.set.moves);
    let roll = random();
    const [points] = speedPointOdds(copy, p).find(([, weight]) => (roll -= weight) <= 0) ?? [evs.spe];
    evs.spe = points;
    p.set.evs = evs; // in place: the simulator saves this object as a reference into the team
    const stats = copy.spreadModify(p.species.baseStats, p.set);
    for (const stat of ['atk', 'def', 'spa', 'spd', 'spe']) p.storedStats[stat] = p.baseStoredStats[stat] = stats[stat];
    const maxhp = copy.dex.species.get(p.set.species).baseStats.hp + evs.hp + 75;
    // Only the percentage is visible, and nothing at all about a Pokemon still in the back.
    const percent = revealed(p) ? Math.ceil((100 * p.hp) / p.maxhp) : 100;
    p.hp = p.hp ? Math.max(1, Math.round((percent / 100) * maxhp)) : 0;
    p.maxhp = p.baseMaxhp = maxhp;
    p.speed = p.storedStats.spe;
  }
  return copy;
}
