import {parentPort, workerData} from 'node:worker_threads';
import {createBattle, playGame} from '../engine/battle.ts';
import {BOTS} from '../bots/index.ts';
import type {Bot} from '../bots/types.ts';
import {seededRandom} from '../bots/random.ts';
import {rerollSpeed} from '../bench/speed.ts';
import {publicLog} from '../ui/game.ts';
import {readLog} from './record.ts';
import {alwaysBring} from './bring.ts';
import type {Matchup} from './report.ts';

export interface Job {
  bot: string;
  team: any[];
  opponents: any[][];
  seed: number;
  /** Re-roll the opponent's Speed points. The analyzed team's spread is left as written. */
  varySpeed: boolean;
  /** Places in the analyzed team that must be among the four. */
  bring: number[];
  /** Keep each game's public events, for transcripts. */
  logs?: boolean;
}

const {bot, team, opponents, seed, varySpeed, bring, logs} = workerData as Job;

/** Plays one matchup, once on each side of the field, each time the main thread asks. */
parentPort!.on('message', (pair: number | null) => {
  if (pair === null) return parentPort!.close();
  const random = seededRandom(seed * 100003 + pair);
  const opponent = Math.floor(random() * opponents.length);
  const foe = varySpeed ? rerollSpeed(opponents[opponent], random) : opponents[opponent];
  const result: Matchup = {opponent, games: [], errors: []};
  for (const place of [0, 1]) {
    const battle = createBattle(place ? [foe, team] : [team, foe], [seed & 0xffff, pair & 0xffff, pair >>> 16, place + 1]);
    // Read before play, while the simulator still holds the Pokemon in team order.
    const names: string[] = battle.sides[place].pokemon.map((p: any) => p.name);
    try {
      const bots: [Bot, Bot] = [BOTS[bot](pair * 4 + 1), BOTS[bot](pair * 4 + 2)];
      if (bring.length) bots[place] = alwaysBring(bots[place], bring);
      const played = playGame(battle, bots);
      result.games.push({
        score: played.winner === null ? 0.5 : played.winner === place ? 1 : 0,
        turns: played.turns,
        brought: [...played.choices[place][0].split(' ')[1]].map(n => Number(n) - 1),
        mons: readLog(played.log, place ? 'p2' : 'p1', names),
        ...(logs && {log: publicLog(battle.log)}),
      });
    } catch (error) {
      result.errors.push(`pair ${pair}: ${(error as Error).stack}`);
    }
  }
  parentPort!.postMessage(result);
});
