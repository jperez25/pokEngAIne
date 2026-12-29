// Many worlds: solves this turn over many guesses of the hidden information and many dice, and picks
// the one choice that does best across all of them. Choices that fall clearly behind are dropped.
import type {Bot} from './types.ts';
import {imagine} from './imagine.ts';
import {judge, simulate} from './search.ts';
import {budgetMs, timedBot, type Table} from './timed.ts';
import {snapshotBattle} from '../engine/battle.ts';

export const WORLDS = {
  mine: 10, theirs: 8,
  /** No choice is dropped before this many worlds. */
  least: 8,
  most: 400,
  /** A choice is dropped once it trails the leader by this many standard errors. */
  sure: 2.5,
};

export function worldsBot(seed: number, budget = budgetMs(), most = WORLDS.most): Bot {
  return timedBot('search_worlds', seed, budget, WORLDS, (battle, table) => plan(battle, table, most));
}

function plan(battle: any, table: Table, most: number): string {
  const {side, mine, theirs, likely, random, deadline} = table;
  let alive = mine.map((_, i) => i);
  const totals = mine.map(() => theirs.map(() => 0));
  /** Each world's score for each choice, to tell how sure the lead is. */
  const scores: number[][] = mine.map(() => []);
  let worlds = 0;
  let best = 0;
  while (worlds < most && alive.length > 1) {
    const snapshot = snapshotBattle(worlds ? imagine(battle, side, random) : table.world);
    const dice = table.dice(); // the same for every pair, so differences come from the choices
    const payoff: number[][] = [];
    for (const i of alive) {
      // A world counts only if every choice was tried in it. The first one is always finished.
      if (worlds && performance.now() > deadline) return mine[best];
      payoff.push(theirs.map(reply => simulate(snapshot, dice, side, mine[i], reply)));
    }
    const single = judge(payoff, likely).scores;
    alive.forEach((i, row) => {
      scores[i].push(single[row]);
      payoff[row].forEach((value, j) => (totals[i][j] += value));
    });
    worlds++;
    const overall = judge(alive.map(i => totals[i].map(total => total / worlds)), likely).scores;
    best = alive[overall.indexOf(Math.max(...overall))];
    if (worlds >= WORLDS.least) {
      alive = alive.filter(i => i === best || !behind(scores[best], scores[i]));
    }
  }
  return mine[best];
}

/** Is the second choice worse than the first by more than luck would explain? */
export function behind(first: number[], second: number[]): boolean {
  const gaps = first.map((value, i) => value - second[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const variance = gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / Math.max(1, gaps.length - 1);
  // The small floor drops choices that are all but identical and never catch up.
  return mean > WORLDS.sure * Math.sqrt(variance / gaps.length) && mean > 0.02;
}
