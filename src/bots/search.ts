// L3: simulates this turn for the most promising choices of both sides and solves them as a
// simultaneous-move game. Team preview and replacements reuse the L2 rules.
import type {Bot} from './types.ts';
import {seededRandom} from './random.ts';
import {heuristicBot, moveScorer, sensibleChoices} from './heuristic.ts';
import {imagine, revealed} from './imagine.ts';
import {solveMatrix} from './matrix.ts';
import {evaluatePosition} from './position.ts';
import {restoreBattle, snapshotBattle} from '../engine/battle.ts';
import {legalChoices} from '../engine/choices.ts';
import {parseChoice} from './view.ts';

export const SEARCH = {
  mine: 8, theirs: 6, samples: 3,
  /** How much the opponent is assumed to play by the L2 rules instead of perfectly. */
  predictable: 0.5,
};

/**
 * The highest-scoring choices, plus the best choice containing each action either Pokemon has.
 * The quick scoring misjudges moves such as Fake Out, so every one of them gets simulated.
 */
export function shortlist(battle: any, side: number, legal: string[], size: number) {
  const score = moveScorer(battle, side);
  const ranked = legal.map(choice => ({choice, score: score(choice)})).sort((a, b) => b.score - a.score);
  const picked = new Set(ranked.slice(0, size));
  const covered = new Set<string>();
  // Targets count as different actions; Mega Evolving does not.
  const actions = (choice: string) => choice.split(', ').map((part, slot) => `${slot} ${part.replace(' mega', '')}`);
  for (const entry of picked) actions(entry.choice).forEach(a => covered.add(a));
  for (const entry of ranked) {
    const fresh = actions(entry.choice).filter(a => !covered.has(a) && !a.includes('switch'));
    if (!fresh.length) continue;
    picked.add(entry);
    actions(entry.choice).forEach(a => covered.add(a));
  }
  return ranked.filter(entry => picked.has(entry));
}

export function searchBot(seed: number): Bot {
  const random = seededRandom(seed);
  const rules = heuristicBot(seed + 1);
  return {
    name: 'search_3.0',
    choose(battle, side, legal) {
      const request = battle.sides[side].activeRequest;
      if (request.teamPreview || request.forceSwitch || legal.length === 1) return rules.choose(battle, side, legal);
      return plan(battle, side, legal, random);
    },
  };
}

function plan(battle: any, side: number, legal: string[], random: () => number): string {
  const foe = 1 - side;
  const mine = shortlist(battle, side, sensibleChoices(battle, side, legal), SEARCH.mine).map(c => c.choice);
  const world = imagine(battle, side, random);
  const bench = world.sides[foe].pokemon;
  // We cannot plan around a switch to a Pokemon we have not seen.
  const replies = legalChoices(world, foe).filter(choice =>
    parseChoice(world, foe, choice).every(a => a.kind !== 'switch' || revealed(a.pokemon)));
  if (!bench.length || !replies.length) return mine[0];
  const theirs = shortlist(world, foe, replies, SEARCH.theirs);

  const payoff = mine.map(() => theirs.map(() => 0));
  for (let sample = 0; sample < SEARCH.samples; sample++) {
    const snapshot = snapshotBattle(sample ? imagine(battle, side, random) : world);
    const dice = [1, 2, 3, 4].map(() => Math.floor(random() * 65536)) as [number, number, number, number];
    mine.forEach((own, i) => theirs.forEach((reply, j) => {
      // The same dice for every pair, so that differences come from the choices.
      payoff[i][j] += simulate(snapshot, dice, side, own, reply.choice) / SEARCH.samples;
    }));
  }

  const mix = solveMatrix(payoff);
  // Against the opponent we expect: better replies (by the rules) are more likely.
  const top = theirs[0].score;
  const weight = theirs.map(t => Math.exp((t.score - top) * 3));
  const sum = weight.reduce((a, b) => a + b, 0);
  const expected = payoff.map(row => row.reduce((a, v, j) => a + (v * weight[j]) / sum, 0));
  const worst = theirs.map((_, j) => payoff.reduce((a, row, i) => a + row[j] * mix[i], 0));
  const value = Math.min(...worst);
  // Favour what does well against the likely reply, without being easy to punish.
  let best = 0;
  let bestScore = -Infinity;
  payoff.forEach((row, i) => {
    const safety = mix[i] > 0.1 ? value : Math.min(...row);
    const score = SEARCH.predictable * expected[i] + (1 - SEARCH.predictable) * (safety + mix[i] * 0.5);
    if (score > bestScore) [best, bestScore] = [i, score];
  });
  return mine[best];
}

function simulate(
  snapshot: string, dice: [number, number, number, number], side: number, own: string, reply: string,
): number {
  const battle = restoreBattle(snapshot, dice);
  const accepted = battle.choose(battle.sides[side].id, own) && battle.choose(battle.sides[1 - side].id, reply);
  if (!accepted) return evaluatePosition(battle, side) - 1; // hidden trapping or disabling
  // Finish switches in the middle of a turn (U-turn, Parting Shot) with the first option.
  while (!battle.ended && battle.requestState === 'switch' && battle.midTurn) {
    let moved = false;
    for (const i of [0, 1]) {
      const [first] = legalChoices(battle, i);
      if (first) moved = battle.choose(battle.sides[i].id, first) || moved;
    }
    if (!moved) break;
  }
  return evaluatePosition(battle, side);
}
