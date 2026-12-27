// The difference in win rate between two teams that played the same schedule.
import {summarize} from '../bench/stats.ts';
import type {Matchup} from './report.ts';

const score = (m: Matchup) => m.games.reduce((sum, g) => sum + g.score, 0) / m.games.length;

/**
 * Matchups are compared one by one, so an opponent that is hard for both teams adds no noise.
 * Those where either team has a failed game are left out.
 */
export function compare(first: Matchup[], second: Matchup[]) {
  const kept = first.map((a, i) => [a, second[i]]).filter(pair => pair.every(m => m.games.length === 2));
  const differences = kept.map(([a, b]) => score(b) - score(a));
  const {rate, margin} = summarize(differences);
  return {
    first: summarize(kept.map(([a]) => score(a))),
    second: summarize(kept.map(([, b]) => score(b))),
    /** Second minus first. */
    difference: {rate: differences.length ? rate : 0, margin},
    games: kept.length * 2,
    dropped: first.length - kept.length,
  };
}
