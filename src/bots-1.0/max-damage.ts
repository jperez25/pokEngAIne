// L1: every turn take the choice with the most immediate damage and knockouts.
import type {Bot} from './types.ts';
import {seededRandom} from './random.ts';
import {active, bestAttack, estimator, parseChoice, targetsOf, type Action, type Estimate} from './view.ts';

export function maxDamageBot(seed: number): Bot {
  const random = seededRandom(seed);
  return {
    name: 'max-damage',
    choose(battle, side, legal) {
      if (battle.sides[side].activeRequest.teamPreview) return legal[Math.floor(random() * legal.length)];
      const estimate = estimator(battle, side);
      return pickBest(legal, choice => parseChoice(battle, side, choice)
        .reduce((sum, action) => sum + score(battle, side, estimate, action), 0), random);
    },
  };
}

export function pickBest(legal: string[], score: (choice: string) => number, random: () => number): string {
  let best = legal[0];
  let bestScore = -Infinity;
  for (const choice of legal) {
    const value = score(choice) + random() * 1e-6; // random tie-break
    if (value > bestScore) [best, bestScore] = [choice, value];
  }
  return best;
}

function score(battle: any, side: number, estimate: Estimate, action: Action): number {
  if (action.kind === 'pass') return 0;
  if (action.kind === 'switch') {
    const offence = active(battle, 1 - side)
      .reduce((sum, foe) => sum + bestAttack(battle, estimate, action.pokemon, foe).fraction, 0);
    // Only matters for forced replacements: a voluntary switch always scores below attacking.
    return -1 + offence * 0.1;
  }
  const attacker = battle.sides[side].active[action.slot];
  let total = action.mega ? 0.01 : 0;
  for (const {p, ally} of targetsOf(battle, side, action.slot, action.move, action.target)) {
    const hit = estimate(attacker, p, action.move, action.mega);
    total += (ally ? -1.5 : 1) * (Math.min(hit.fraction, 1) + 0.5 * hit.ko);
  }
  return total;
}
