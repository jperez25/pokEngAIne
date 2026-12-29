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
import {parseChoice, withSpeedBounds} from './view.ts';
import {speedBounds} from './memory.ts';

export const SEARCH = {
  mine: 8, theirs: 6, samples: 3,
  /** How much the opponent is assumed to play by the L2 rules instead of perfectly. */
  predictable: 0.5,
  /** After one try of everything, only choices scoring this close to the best are tried again. */
  contention: 0.3,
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

export function searchBot(seed: number, contention = SEARCH.contention): Bot {
  const random = seededRandom(seed);
  const rules = heuristicBot(seed + 1);
  return {
    name: 'search_3.0',
    choose(battle, side, legal) {
      const request = battle.sides[side].activeRequest;
      return withSpeedBounds(speedBounds(battle, side).bounds, () => {
        if (request.teamPreview || request.forceSwitch || legal.length === 1) return rules.choose(battle, side, legal);
        return plan(battle, side, legal, random, contention);
      });
    },
  };
}

function plan(battle: any, side: number, legal: string[], random: () => number, contention: number): string {
  const foe = 1 - side;
  const mine = shortlist(battle, side, sensibleChoices(battle, side, legal), SEARCH.mine).map(c => c.choice);
  const world = imagine(battle, side, random);
  const bench = world.sides[foe].pokemon;
  // We cannot plan around a switch to a Pokemon we have not seen.
  const replies = legalChoices(world, foe).filter(choice =>
    parseChoice(world, foe, choice).every(a => a.kind !== 'switch' || revealed(a.pokemon)));
  if (!bench.length || !replies.length) return mine[0];
  const theirs = shortlist(world, foe, replies, SEARCH.theirs);

  // Each sample is its own guess at the hidden information, with the same dice for every pair so
  // that differences come from the choices. It is only set up if some pair needs it.
  const trials: {snapshot: string; dice: [number, number, number, number]}[] = [];
  const trial = (sample: number) => trials[sample] ??= {
    snapshot: snapshotBattle(sample ? imagine(battle, side, random) : world),
    dice: [1, 2, 3, 4].map(() => Math.floor(random() * 65536)) as [number, number, number, number],
  };
  const top = theirs[0].score;
  const {best} = choose(mine.length, theirs.map(t => Math.exp((t.score - top) * 3)), (sample, i, j) => {
    const {snapshot, dice} = trial(sample);
    return simulate(snapshot, dice, side, mine[i], theirs[j].choice);
  }, contention);
  return mine[best];
}

/**
 * Picks a row of the payoff table, simulating as it goes. Every pair is tried once; the remaining
 * samples go only to the rows still in contention, and the answer is one of those.
 * `likely` says how probable each reply is, and `cell` plays out one pair once.
 */
export function choose(
  rows: number, likely: number[], cell: (sample: number, row: number, column: number) => number,
  contention = SEARCH.contention,
): {best: number; tries: number} {
  const payoff = Array.from({length: rows}, (_, i) => likely.map((_, j) => cell(0, i, j)));
  let tries = rows * likely.length;
  let {scores, mix} = judge(payoff, likely);
  const highest = Math.max(...scores);
  const contenders = scores.flatMap((score, i) => (score >= highest - contention || mix[i] > 0.1 ? [i] : []));
  // With one contender left there is nothing to decide.
  if (contenders.length > 1) {
    for (let sample = 1; sample < SEARCH.samples; sample++) {
      for (const i of contenders) {
        likely.forEach((_, j) => (payoff[i][j] += (cell(sample, i, j) - payoff[i][j]) / (sample + 1)));
      }
      tries += contenders.length * likely.length;
    }
    ({scores} = judge(payoff, likely));
  }
  return {best: contenders.reduce((a, b) => (scores[b] > scores[a] ? b : a)), tries};
}

/** Favours what does well against the likely reply, without being easy to punish. */
export function judge(payoff: number[][], likely: number[]): {scores: number[]; mix: number[]} {
  const mix = solveMatrix(payoff);
  // Against the opponent we expect: better replies (by the rules) are more likely.
  const sum = likely.reduce((a, b) => a + b, 0);
  const value = Math.min(...likely.map((_, j) => payoff.reduce((a, row, i) => a + row[j] * mix[i], 0)));
  const scores = payoff.map((row, i) => {
    const expected = row.reduce((a, v, j) => a + (v * likely[j]) / sum, 0);
    const safety = mix[i] > 0.1 ? value : Math.min(...row);
    return SEARCH.predictable * expected + (1 - SEARCH.predictable) * (safety + mix[i] * 0.5);
  });
  return {scores, mix};
}

export type Dice = [number, number, number, number];

/** Plays one pair of choices on a copy of the position. `accepted` is false if the game refused one. */
export function advance(snapshot: string, dice: Dice, side: number, own: string, reply: string) {
  const battle = restoreBattle(snapshot, dice);
  const accepted = battle.choose(battle.sides[side].id, own) && battle.choose(battle.sides[1 - side].id, reply);
  if (!accepted) return {battle, accepted};
  // Finish switches in the middle of a turn (U-turn, Parting Shot) with the first option.
  while (!battle.ended && battle.requestState === 'switch' && battle.midTurn) {
    let moved = false;
    for (const i of [0, 1]) {
      const [first] = legalChoices(battle, i);
      if (first) moved = battle.choose(battle.sides[i].id, first) || moved;
    }
    if (!moved) break;
  }
  return {battle, accepted};
}

export function simulate(snapshot: string, dice: Dice, side: number, own: string, reply: string): number {
  const {battle, accepted} = advance(snapshot, dice, side, own, reply);
  // A refusal means hidden trapping or disabling.
  return evaluatePosition(battle, side) - (accepted ? 0 : 1);
}
