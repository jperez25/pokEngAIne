// Usage: npm run bench -- heuristic max-damage [--games 2000] [--seed 1] [--pool data/teams.json]
//        [--vary-speed] [--stop-early]  (--stop-early ends the run once one bot is clearly better)
//        npm run bench -- search_3.0 --strong-weak
//        One bot plays both sides: how often do teams with good tournament records beat poor ones?
//        npm run bench -- search_3.0 --team champion|teams/mine.txt
//        One bot plays both sides: how often does this team beat random tournament teams?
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
    'vary-speed': {type: 'boolean', default: false}, 'stop-early': {type: 'boolean', default: false}, 'strong-weak': {type: 'boolean', default: false}, team: {type: 'string'},
  },
});
const strongWeak = values['strong-weak'];
/** One bot on both sides, so that the result is about the teams. */
const teamTest = strongWeak || values.team !== undefined;
const [botA = 'heuristic', botB = teamTest ? botA : 'max-damage'] = positionals;
for (const bot of [botA, botB]) if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

/** Teams with at least 8 tournament games, split by how many of them they won. */
function byRecord() {
  const known = loadPool(values.pool).filter(t => t.wins + t.losses >= 8);
  const rate = (t: {wins: number; losses: number}) => t.wins / (t.wins + t.losses);
  return {
    strong: known.filter(t => rate(t) >= 0.7).map(t => t.team),
    weak: known.filter(t => rate(t) <= 0.35).map(t => t.team),
  };
}
/** The tournament-winning team with the most game wins, or the team in a paste file, against everyone. */
function oneTeam(name: string) {
  const pool = loadPool(values.pool);
  const champion = pool.filter(t => t.bestPlacing === 1).sort((a, b) => b.wins - a.wins)[0];
  const team = name === 'champion' ? champion.team : loadTeam(name);
  console.log(`team: ${team.map((s: any) => s.species).join(', ')}` +
    (name === 'champion' ? ` (won a tournament; ${champion.wins}-${champion.losses} overall)` : ''));
  return {strong: [team], weak: pool.filter(t => t.team !== champion.team).map(t => t.team)};
}
const groups = strongWeak ? byRecord() : values.team !== undefined ? oneTeam(values.team) : null;
const teams = groups ? groups.strong : existsSync(values.pool)
  ? loadPool(values.pool).map(t => t.team)
  : [loadTeam('teams/charizard-trickroom.txt'), loadTeam('teams/charizard-rain.txt')];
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
  const job: Job = {botA, botB, teams, against: groups?.weak, seed: Number(values.seed), varySpeed: values['vary-speed']};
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
console.log(values.team !== undefined
  ? `this team vs random teams, both played by ${botA}: ${percent(rate)}% ± ${percent(margin)} for this team`
  : groups
  ? `strong teams vs weak teams, both played by ${botA}: ${percent(rate)}% ± ${percent(margin)} for the strong teams`
  : `${botA} vs ${botB}: ${percent(rate)}% ± ${percent(margin)} for ${botA}`);
if (stoppedAt) console.log(`Stopped early at ${stoppedAt * 2} of ${pairs * 2} games. The true gap is likely smaller than shown.`);
console.log(`${played} games on ${groups ? `${teams.length} against ${groups.weak.length}` : teams.length} teams, ${(turns / played).toFixed(1)} turns, ` +
  `${(played / ((performance.now() - start) / 1000)).toFixed(2)} games/s on ${threads} threads`);
if (errors.length) console.log(`${errors.length} games failed. First:\n${errors[0]}`);
