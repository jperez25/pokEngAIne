// Usage: npm run analyze -- teams/mine.txt [bot] [--games 2000] [--seed 1] [--pool data/teams.json] [--vary-speed]
//        [--bring Farigiraf,Torkoal]  (always among the four, to test a Pokemon the bot leaves home)
// Plays the team against random tournament teams, one bot on both sides, and writes a report to logs/analysis/.
import {mkdirSync, writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {basename, extname} from 'node:path';
import {parseArgs} from 'node:util';
import {Worker} from 'node:worker_threads';
import {describe} from '../analyzer/opponent.ts';
import {report, type Matchup} from '../analyzer/report.ts';
import type {Job} from '../analyzer/worker.ts';
import {BOTS} from '../bots/index.ts';
import {loadPool} from '../data/pool.ts';
import {loadTeam} from '../engine/team.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    games: {type: 'string', default: '2000'}, seed: {type: 'string', default: '1'},
    pool: {type: 'string', default: 'data/teams.json'}, 'vary-speed': {type: 'boolean', default: false}, bring: {type: 'string'},
  },
});
const [path, bot = 'heuristic'] = positionals;
if (!path) throw new Error('Give a team file: npm run analyze -- teams/mine.txt');
if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

const team = loadTeam(path);
const opponents = loadPool(values.pool).map(t => t.team);
const pairs = Math.ceil(Number(values.games) / 2);
const matchups: Matchup[] = [];
let next = 0;
let done = 0;
const forced = values.bring?.split(',').map(name => name.trim()) ?? [];
const bring = forced.map(name => {
  const place = team.findIndex((s: any) => s.species.toLowerCase() === name.toLowerCase());
  if (place < 0) throw new Error(`${name} is not on the team: ${team.map((s: any) => s.species).join(', ')}`);
  return place;
});
if (bring.length > 4) throw new Error('At most four can be brought.');
const opposing = opponents.map(describe);
const out = `logs/analysis/${basename(path, extname(path))}-${bot}${forced.length ? `-bring-${forced.join('-').toLowerCase()}` : ''}.md`;
mkdirSync('logs/analysis', {recursive: true});

/** Writes the report on the games finished so far. */
function save(progress = ''): string {
  const note = `Team: ${path}. Bot: ${bot} on both sides. Opponents: random teams from ${values.pool}` +
    `${values['vary-speed'] ? ', Speed points re-rolled' : ', guessed spreads'}. Seed ${values.seed}.${forced.length ? ` Always brought: ${forced.join(', ')}.` : ''}${progress}`;
  const text = report(team.map((s: any) => s.species), matchups, opposing, note);
  writeFileSync(out, text);
  return text;
}
const start = performance.now();
// Saved along the way, so that a long run that is cut short still leaves a report.
const timer = setInterval(() => {
  if (!done) return;
  save(` Unfinished: ${done * 2} of ${pairs * 2} games.`);
  const left = ((performance.now() - start) * (pairs - done)) / done / 60000;
  console.error(`${done * 2}/${pairs * 2} games, about ${Math.round(left)}m left`);
}, 60000);

await Promise.all(Array.from({length: Math.min(availableParallelism(), pairs)}, () => new Promise<void>((resolve, reject) => {
  const job: Job = {bot, team, opponents, seed: Number(values.seed), varySpeed: values['vary-speed'], bring};
  const worker = new Worker(new URL('../analyzer/worker.ts', import.meta.url), {workerData: job});
  let pair = 0;
  const assign = () => worker.postMessage(next < pairs ? (pair = next++) : null);
  // Kept in schedule order, so that the same seed gives the same report.
  worker.on('message', (matchup: Matchup) => {
    matchups[pair] = matchup;
    done++;
    assign();
  });
  worker.on('error', reject);
  worker.on('exit', () => resolve());
  assign();
})));
clearInterval(timer);

console.log(save());
console.log(`Saved to ${out}`);
