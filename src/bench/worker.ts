import {parentPort, workerData} from 'node:worker_threads';
import {createBattle, playGame} from '../engine/battle.ts';
import {BOTS} from '../bots/index.ts';
import {seededRandom} from '../bots/random.ts';

export interface Job {
  botA: string;
  botB: string;
  teams: any[][];
  /** If set, `teams` meet these instead of each other, and the score is the win rate of `teams`. */
  against?: any[][];
  seed: number;
  /** Re-roll Speed points so that estimates of the opponent can be wrong, as in real play. */
  varySpeed: boolean;
}

const {botA, botB, teams, against, seed, varySpeed} = workerData as Job;

/** Random Speed points, trading with HP first and then other stats to stay within 66. */
function rerollSpeed(team: any[], random: () => number): any[] {
  return team.map(set => {
    const evs = {...set.evs};
    const next = Math.floor(random() * 33);
    evs.hp = Math.max(0, Math.min(32, evs.hp - (next - evs.spe)));
    evs.spe = next;
    for (const stat of ['def', 'spd', 'atk', 'spa']) {
      const over = Object.values<number>(evs).reduce((a, b) => a + b, 0) - 66;
      if (over > 0) evs[stat] = Math.max(0, evs[stat] - over);
    }
    return {...set, evs};
  });
}
export interface PairResult {
  pair: number;
  /** Bot A's score in each finished game: 1 win, 0 loss, 0.5 tie. */
  scores: number[];
  turns: number[];
  errors: string[];
}

/** Plays one matchup each time the main thread asks, and stops when sent null. */
parentPort!.on('message', (pair: number | null) => {
  if (pair === null) return parentPort!.close();
  const random = seededRandom(seed * 100003 + pair);
  const pick = (from = teams) => {
    const team = from[Math.floor(random() * from.length)];
    return varySpeed ? rerollSpeed(team, random) : team;
  };
  const matchup: [any[], any[]] = [pick(), pick(against ?? teams)];
  const scores: number[] = [];
  const turns: number[] = [];
  const errors: string[] = [];
  // Each matchup is played twice with the bots trading teams, so team strength cancels out.
  for (const swapped of [false, true]) {
    const sides: [any[], any[]] = swapped ? [matchup[1], matchup[0]] : matchup;
    const battle = createBattle(sides, [seed & 0xffff, pair & 0xffff, pair >>> 16, swapped ? 2 : 1]);
    try {
      const result = playGame(battle, [BOTS[botA](pair * 4 + 1), BOTS[botB](pair * 4 + 2)]);
      turns.push(result.turns);
      // The side to score: bot A's, or whichever side the first team is on.
      const scored = against && swapped ? 1 : 0;
      scores.push(result.winner === null ? 0.5 : result.winner === scored ? 1 : 0);
    } catch (error) {
      errors.push(`pair ${pair}: ${(error as Error).stack}`);
    }
  }
  parentPort!.postMessage({pair, scores, turns, errors} satisfies PairResult);
});
