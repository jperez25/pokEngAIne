// Iterative deepening: judges this turn like search_3.0, then looks further ahead one turn at a time,
// starting with the choices that look best, until the time is up.
import type {Bot} from './types.ts';
import {heuristicBot, sensibleChoices} from './heuristic.ts';
import {advance, judge, shortlist, simulate, SEARCH, type Dice} from './search.ts';
import {solveMatrix} from './matrix.ts';
import {evaluatePosition} from './position.ts';
import {budgetMs, timedBot, type Table} from './timed.ts';
import {snapshotBattle} from '../engine/battle.ts';
import {legalChoices} from '../engine/choices.ts';

export const DEEP = {
  mine: 8, theirs: 6,
  /** Dice rolls per pair on the first turn, and before looking past a later one. */
  samples: 3, branches: 2,
  /** Size of the tables on later turns. */
  next: 4,
  /** How many of our choices are looked at further, and how far at most. */
  beam: 4, depth: 3,
};

class OutOfTime extends Error {}

export function deepBot(seed: number, budget = budgetMs(), depth = DEEP.depth): Bot {
  const rules = heuristicBot(seed + 2);
  return timedBot('search_deep', seed, budget, DEEP, (_, table) => plan(table, rules, depth));
}

function plan(table: Table, rules: Bot, depth: number): string {
  const {side, mine, theirs, likely, deadline} = table;
  const snapshot = snapshotBattle(table.world);
  // The same dice for every choice at each turn, so that differences come from the choices.
  const dice = Array.from({length: depth}, () => Array.from({length: DEEP.samples}, table.dice));
  const shallow = mine.map(own => theirs.map(reply =>
    dice[0].reduce((sum, d) => sum + simulate(snapshot, d, side, own, reply), 0) / DEEP.samples));
  const first = judge(shallow, likely).scores;
  let order = mine.map((_, i) => i).sort((a, b) => first[b] - first[a]).slice(0, DEEP.beam);
  let best = order[0];

  const search: Search = {side, rules, dice, deadline};
  try {
    for (let turns = 2; turns <= depth; turns++) {
      const rows: number[][] = [];
      const done: number[] = [];
      for (const i of order) {
        rows.push(theirs.map(reply => pairValue(search, snapshot, mine[i], reply, 0, turns)));
        done.push(i);
        // Only choices looked at equally far are compared, the previous best among them.
        if (done.length > 1) {
          const {scores} = judge(rows, likely);
          best = done[scores.indexOf(Math.max(...scores))];
        }
      }
      const {scores} = judge(rows, likely);
      order = done.map((i, row) => ({i, score: scores[row]})).sort((a, b) => b.score - a.score).map(e => e.i);
    }
  } catch (error) {
    if (!(error instanceof OutOfTime)) throw error;
  }
  return mine[best];
}

interface Search {
  side: number;
  rules: Bot;
  dice: Dice[][];
  deadline: number;
}

/** What one pair of choices is worth, looking `turns` turns ahead counting this one. */
function pairValue(search: Search, snapshot: string, own: string, reply: string, ply: number, turns: number): number {
  if (performance.now() > search.deadline) throw new OutOfTime();
  const last = ply === turns - 1;
  const rolls = search.dice[ply].slice(0, last ? 1 : DEEP.branches);
  return rolls.reduce((sum, dice) => {
    const {battle, accepted} = advance(snapshot, dice, search.side, own, reply);
    if (!accepted) return sum + evaluatePosition(battle, search.side) - 1;
    return sum + (last ? evaluatePosition(battle, search.side) : positionValue(search, battle, ply + 1, turns));
  }, 0) / rolls.length;
}

/** What a later position is worth when both sides choose well from it. */
function positionValue(search: Search, battle: any, ply: number, turns: number): number {
  const {side, rules} = search;
  replace(battle, rules);
  if (battle.ended || battle.requestState !== 'move') return evaluatePosition(battle, side);
  const options = [side, 1 - side].map(i => {
    const legal = legalChoices(battle, i);
    return legal.length ? shortlist(battle, i, sensibleChoices(battle, i, legal), DEEP.next).slice(0, DEEP.next) : [];
  });
  const [mine, theirs] = options;
  if (!mine.length || !theirs.length) return evaluatePosition(battle, side);
  const snapshot = snapshotBattle(battle);
  const payoff = mine.map(m => theirs.map(t => pairValue(search, snapshot, m.choice, t.choice, ply, turns)));
  return tableValue(payoff, theirs.map(t => Math.exp((t.score - theirs[0].score) * 3)));
}

/** The worth of a table: partly against the expected reply, partly against the worst one. */
export function tableValue(payoff: number[][], likely: number[]): number {
  const mix = solveMatrix(payoff);
  const against = likely.map((_, j) => payoff.reduce((sum, row, i) => sum + row[j] * mix[i], 0));
  const total = likely.reduce((a, b) => a + b, 0);
  const expected = against.reduce((sum, v, j) => sum + (v * likely[j]) / total, 0);
  return SEARCH.predictable * expected + (1 - SEARCH.predictable) * Math.min(...against);
}

/** Sends in replacements for knocked out Pokemon, chosen by the L2 rules. */
function replace(battle: any, rules: Bot): void {
  while (!battle.ended && battle.requestState === 'switch') {
    const picks = [0, 1].map(i => {
      const legal = legalChoices(battle, i);
      return legal.length ? rules.choose(battle, i, legal) : null;
    });
    let moved = false;
    picks.forEach((pick, i) => {
      if (pick) moved = battle.choose(battle.sides[i].id, pick) || moved;
    });
    if (!moved) break;
  }
}
