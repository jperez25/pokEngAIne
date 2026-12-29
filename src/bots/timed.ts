// What the bots that think against a clock share: the time limit and the table they start from.
import type {Bot} from './types.ts';
import {seededRandom} from './random.ts';
import {heuristicBot, sensibleChoices} from './heuristic.ts';
import {imagine, revealed} from './imagine.ts';
import {shortlist, type Dice} from './search.ts';
import {legalChoices} from '../engine/choices.ts';
import {parseChoice, withSpeedBounds} from './view.ts';
import {speedBounds} from './memory.ts';

/** Seconds per decision. Set BOT_SECONDS to change it, for example to a fraction for benchmarks. */
export const budgetMs = (): number => 1000 * (Number(process.env.BOT_SECONDS) || 25);

export interface Table {
  side: number;
  /** Our choices, best first by the quick rules. */
  mine: string[];
  theirs: string[];
  /** How probable each reply is. */
  likely: number[];
  /** A first guess at the hidden information. */
  world: any;
  random: () => number;
  dice: () => Dice;
  deadline: number;
}

/** A bot that runs `plan` for turns with a real choice, and the L2 rules for everything else. */
export function timedBot(name: string, seed: number, budget: number, size: {mine: number; theirs: number},
  plan: (battle: any, table: Table) => string): Bot {
  const random = seededRandom(seed);
  const rules = heuristicBot(seed + 1);
  return {
    name,
    choose(battle, side, legal) {
      const deadline = performance.now() + budget;
      const request = battle.sides[side].activeRequest;
      return withSpeedBounds(speedBounds(battle, side).bounds, () => {
        if (request.teamPreview || request.forceSwitch || legal.length === 1) return rules.choose(battle, side, legal);
        const foe = 1 - side;
        const mine = shortlist(battle, side, sensibleChoices(battle, side, legal), size.mine).map(c => c.choice);
        const world = imagine(battle, side, random);
        // We cannot plan around a switch to a Pokemon we have not seen.
        const replies = legalChoices(world, foe).filter(choice =>
          parseChoice(world, foe, choice).every(a => a.kind !== 'switch' || revealed(a.pokemon)));
        if (mine.length === 1 || !replies.length) return mine[0];
        const theirs = shortlist(world, foe, replies, size.theirs);
        const likely = theirs.map(t => Math.exp((t.score - theirs[0].score) * 3));
        const dice = () => [1, 2, 3, 4].map(() => Math.floor(random() * 65536)) as Dice;
        return plan(battle, {side, mine, theirs: theirs.map(t => t.choice), likely, world, random, dice, deadline});
      });
    },
  };
}
