// Usage: npm run compare -- teams/old.txt teams/new.txt [bot] [--games 4000] [--seed 1] [--pool data/teams.json]
//        [--part train|holdout|all] [--vary-speed] [--bring Zangoose]  (--bring applies to both teams)
// Both teams meet the same opponents, so the difference is measured more closely than by two analyzer runs.
import {parseArgs} from 'node:util';
import {compare} from '../analyzer/compare.ts';
import {bringPlaces, playMatchups} from '../analyzer/run.ts';
import {BOTS} from '../bots/index.ts';
import {loadPool, poolPart} from '../data/pool.ts';
import {loadTeam} from '../engine/team.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    games: {type: 'string', default: '4000'}, seed: {type: 'string', default: '1'},
    pool: {type: 'string', default: 'data/teams.json'}, part: {type: 'string', default: 'train'},
    'vary-speed': {type: 'boolean', default: false}, bring: {type: 'string'},
  },
});
const [firstPath, secondPath, bot = 'heuristic'] = positionals;
if (!firstPath || !secondPath) throw new Error('Give two team files: npm run compare -- teams/old.txt teams/new.txt');
if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

const opponents = poolPart(loadPool(values.pool), values.part).map(t => t.team);
const pairs = Math.ceil(Number(values.games) / 2);
const [first, second] = [loadTeam(firstPath), loadTeam(secondPath)];
const jobs = [first, second].map(team => ({
  bot, team, opponents, seed: Number(values.seed), varySpeed: values['vary-speed'], bring: bringPlaces(team, values.bring),
}));
const results = [await playMatchups(jobs[0], pairs), await playMatchups(jobs[1], pairs)];
const result = compare(results[0], results[1]);

const percent = (x: number) => (100 * x).toFixed(1);
const signed = (x: number) => `${x > 0 ? '+' : ''}${percent(x)}`;
const {rate, margin} = result.difference;
console.log(`${firstPath}: ${percent(result.first.rate)}% ± ${percent(result.first.margin)}`);
console.log(`${secondPath}: ${percent(result.second.rate)}% ± ${percent(result.second.margin)}`);
console.log(`second minus first: ${signed(rate)} ± ${percent(margin)} points, ` +
  (Math.abs(rate) > margin ? `the ${rate > 0 ? 'second' : 'first'} team does better` : 'no clear difference'));
console.log(`${result.games} games each against ${opponents.length} opponents (${values.part}), ${bot} on both sides` +
  `${result.dropped ? `, ${result.dropped} matchups dropped for failed games` : ''}`);
