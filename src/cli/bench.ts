// Usage: npm run bench -- heuristic max-damage [--games 2000] [--seed 1] [--pool data/teams.json]
//        [--vary-speed] [--stop-early]  (--stop-early ends the run once one bot is clearly better)
import {existsSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {parseArgs} from 'node:util';
import {Worker} from 'node:worker_threads';
import {BOTS} from '../bots/index.ts';
import {loadPool} from '../data/pool.ts';
import {loadTeam} from '../engine/team.ts';
import type {Job, PairResult} from '../bench/worker.ts';
import {checkpoints, decided, summarize, EARLY_Z} from '../bench/stats.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    games: {type: 'string', default: '1000'}, seed: {type: 'string', default: '1'}, pool: {type: 'string', default: 'data/teams.json'},
    'vary-speed': {type: 'boolean', default: false}, 'stop-early': {type: 'boolean', default: false},
  },
});
const [botA = 'heuristic', botB = 'max-damage'] = positionals;
for (const bot of [botA, botB]) if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

const teams = existsSync(values.pool)
  ? loadPool(values.pool).map(t => t.team)
  : [loadTeam('teams/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];
const pairs = Math.ceil(Number(values.games) / 2);
const threads = Math.min(availableParallelism(), pairs);
/** One entry per finished matchup, by its place in the schedule. */
const results: PairResult[] = [];
const start = performance.now();
const workers: Worker[] = [];
const looks = values['stop-early'] ? checkpoints(pairs).slice(0, -1) : [];
let next = 0;
/** How many matchups are finished with none missing before them. */
let inOrder = 0;
let stoppedAt = 0;

const scoreOf = (r: PairResult) => (r.scores.length ? r.scores.reduce((a, b) => a + b, 0) / r.scores.length : null);
const games = (list: PairResult[]) => list.reduce((sum, r) => sum + r.scores.length, 0);
const percent = (x: number) => (100 * x).toFixed(1);
const duration = (ms: number) => (ms < 60000 ? `${Math.round(ms / 1000)}s` : `${Math.round(ms / 60000)}m`);

function progress() {
  const done = results.filter(Boolean);
  if (!done.length) return console.log(`0/${pairs * 2} games | ${duration(performance.now() - start)} elapsed`);
  const {rate, margin} = summarize(done.map(scoreOf));
  const elapsed = performance.now() - start;
  console.log(`${games(done)}/${pairs * 2} games | ${percent(rate)}% ± ${percent(margin)} | ` +
    `${duration(elapsed)} elapsed | about ${duration((elapsed * (pairs - done.length)) / done.length)} left`);
}
const timer = setInterval(progress, 30000);

function record(result: PairResult) {
  results[result.pair] = result;
  // Looks use the first matchups of the schedule, not the first to finish, which favours short games.
  while (!stoppedAt && results[inOrder]) {
    inOrder++;
    if (looks.includes(inOrder) && decided(results.slice(0, inOrder).map(scoreOf))) stoppedAt = inOrder;
  }
}

await Promise.all(Array.from({length: threads}, () => new Promise<void>((resolve, reject) => {
  const job: Job = {botA, botB, teams, seed: Number(values.seed), varySpeed: values['vary-speed']};
  const worker = new Worker(new URL('../bench/worker.ts', import.meta.url), {workerData: job});
  workers.push(worker);
  const assign = () => worker.postMessage(next < pairs ? next++ : null);
  worker.on('message', (result: PairResult) => {
    if (stoppedAt) return;
    record(result);
    if (stoppedAt) workers.forEach(w => void w.terminate());
    else assign();
  });
  worker.on('error', reject);
  worker.on('exit', () => resolve());
  assign();
})));
clearInterval(timer);

const counted = results.slice(0, stoppedAt || pairs).filter(Boolean);
const played = games(counted);
const {rate, margin} = summarize(counted.map(scoreOf), stoppedAt ? EARLY_Z : 1.96);
const turns = counted.reduce((sum, r) => sum + r.turns.reduce((a, b) => a + b, 0), 0);
const errors = counted.flatMap(r => r.errors);
console.log(`${botA} vs ${botB}: ${percent(rate)}% ± ${percent(margin)} for ${botA}`);
if (stoppedAt) console.log(`Stopped early at ${stoppedAt * 2} of ${pairs * 2} games. The true gap is likely smaller than shown.`);
console.log(`${played} games on ${teams.length} teams, ${(turns / played).toFixed(1)} turns, ` +
  `${(played / ((performance.now() - start) / 1000)).toFixed(2)} games/s on ${threads} threads`);
if (errors.length) console.log(`${errors.length} games failed. First:\n${errors[0]}`);
