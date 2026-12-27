// Usage: npm run bench -- heuristic max-damage [--games 2000] [--seed 1] [--pool data/teams.json]
import {existsSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {parseArgs} from 'node:util';
import {Worker} from 'node:worker_threads';
import {BOTS} from '../bots/index.ts';
import {loadPool} from '../data/pool.ts';
import {loadTeam} from '../engine/team.ts';
import type {Job} from '../bench/worker.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    games: {type: 'string', default: '1000'}, seed: {type: 'string', default: '1'}, pool: {type: 'string', default: 'data/teams.json'},
    'vary-speed': {type: 'boolean', default: false},
  },
});
const [botA = 'heuristic', botB = 'max-damage'] = positionals;
for (const bot of [botA, botB]) if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

const teams = existsSync(values.pool)
  ? loadPool(values.pool).map(t => t.team)
  : [loadTeam('teams/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];
const pairs = Math.ceil(Number(values.games) / 2);
const threads = Math.min(availableParallelism(), pairs);
const tally = {a: 0, b: 0, other: 0, turns: 0, errors: [] as string[]};
const start = performance.now();

await Promise.all(Array.from({length: threads}, (_, t) => new Promise<void>((resolve, reject) => {
  const job: Job = {botA, botB, teams, seed: Number(values.seed), varySpeed: values['vary-speed'], pairs: Array.from({length: pairs}, (_, i) => i).filter(i => i % threads === t)};
  const worker = new Worker(new URL('../bench/worker.ts', import.meta.url), {workerData: job});
  worker.on('message', m => {
    if (m.error) return tally.errors.push(m.error);
    if (m.winner === 0) tally.a++;
    else if (m.winner === 1) tally.b++;
    else tally.other++;
    tally.turns += m.turns;
  });
  worker.on('error', reject);
  worker.on('exit', () => resolve());
})));

const played = tally.a + tally.b + tally.other;
const rate = (tally.a + tally.other / 2) / played;
// 95% interval. Paired games are not fully independent, so treat it as approximate.
const margin = 1.96 * Math.sqrt((rate * (1 - rate)) / played);
console.log(`${botA} vs ${botB}: ${(100 * rate).toFixed(1)}% ± ${(100 * margin).toFixed(1)} for ${botA}`);
console.log(`${played} games on ${teams.length} teams, ${(tally.turns / played).toFixed(1)} turns, ` +
  `${(played / ((performance.now() - start) / 1000)).toFixed(0)} games/s on ${threads} threads`);
if (tally.errors.length) console.log(`${tally.errors.length} games failed. First:\n${tally.errors[0]}`);
