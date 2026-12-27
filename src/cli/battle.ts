// Usage: npm run battle -- [teamA] [teamB] [--games N] [--seed N]
import {mkdirSync, writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {loadTeam} from '../engine/team.ts';
import {createBattle, playGame, type Seed} from '../engine/battle.ts';
import {randomBot} from '../bots/random.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {games: {type: 'string', default: '1'}, seed: {type: 'string', default: '1'}},
});
const [pathA = 'teams/charizard-trickroom.txt', pathB = 'teams/charizard-rain.txt'] = positionals;
const teams: [any[], any[]] = [loadTeam(pathA), loadTeam(pathB)];
const games = Number(values.games);
const first = Number(values.seed);
const wins = [0, 0, 0];
let turns = 0;
const start = performance.now();
let lastLog: string[] = [];
for (let seed = first; seed < first + games; seed++) {
  const battleSeed: Seed = [seed, seed >>> 16, 7, 11];
  const result = playGame(createBattle(teams, battleSeed, [pathA, pathB]), [randomBot(seed * 2), randomBot(seed * 2 + 1)]);
  wins[result.winner ?? 2]++;
  turns += result.turns;
  lastLog = result.log;
}
const seconds = (performance.now() - start) / 1000;
mkdirSync('logs', {recursive: true});
writeFileSync('logs/last-battle.log', lastLog.join('\n'));
console.log(`${pathA}: ${wins[0]}  ${pathB}: ${wins[1]}  ties/unfinished: ${wins[2]}`);
console.log(`${games} game(s), ${(turns / games).toFixed(1)} turns on average, ${(games / seconds).toFixed(1)} games/s`);
console.log('Last game log: logs/last-battle.log');
