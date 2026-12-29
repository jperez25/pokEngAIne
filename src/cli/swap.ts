// Usage: npm run swap -- teams/mine.txt changes.txt [bot] [--games 4000] [--seed 1] [--out teams/mine-swapped.txt]
// Tries each change in turn against the best team so far, and keeps it if the gain is larger than the margin.
// Each round has a new seed. A team that changed is then checked once on the held-back opponents.
// Every run is added to tuning/<team>.md.
import {appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, extname} from 'node:path';
import {parseArgs} from 'node:util';
import {applyChange, describeChange, parseChanges} from '../analyzer/change.ts';
import {compare} from '../analyzer/compare.ts';
import {playMatchups} from '../analyzer/run.ts';
import {BOTS} from '../bots/index.ts';
import {loadPool, poolPart} from '../data/pool.ts';
import {PS} from '../engine/ps.ts';
import {loadTeam} from '../engine/team.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    games: {type: 'string', default: '4000'}, seed: {type: 'string', default: '1'},
    pool: {type: 'string', default: 'data/teams.json'}, out: {type: 'string'},
  },
});
const [path, changesPath, bot = 'heuristic'] = positionals;
if (!path || !changesPath) throw new Error('Give a team and a list of changes: npm run swap -- teams/mine.txt changes.txt');
if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

const name = basename(path, extname(path));
const out = values.out ?? `teams/${name}-swapped.txt`;
if (existsSync(out)) throw new Error(`${out} already exists. Choose another with --out.`);
const start = loadTeam(path);
const changes = parseChanges(readFileSync(changesPath, 'utf8'));
const pool = loadPool(values.pool);
const pairs = Math.ceil(Number(values.games) / 2);
const seed = Number(values.seed);

async function versus(first: any[], second: any[], part: string, seed: number, pairs: number) {
  const opponents = poolPart(pool, part).map(t => t.team);
  const run = (team: any[]) => playMatchups({bot, team, opponents, seed, varySpeed: true, bring: []}, pairs);
  const result = compare(await run(first), await run(second));
  const {rate, margin} = result.difference;
  const points = (x: number) => (100 * x).toFixed(1);
  return {
    better: rate > margin,
    text: `${points(result.first.rate)}% -> ${points(result.second.rate)}%, ${rate > 0 ? '+' : ''}${points(rate)} ± ${points(margin)}`,
  };
}

mkdirSync('tuning', {recursive: true});
const journal = `tuning/${name}.md`;
const log = (line: string) => {
  console.log(line);
  appendFileSync(journal, `${line}\n`);
};
log(`\n## ${new Date().toISOString().slice(0, 10)}: ${path}, ${bot}, ${pairs * 2} games, seed ${seed}\n`);

let best = start;
for (const [round, change] of changes.entries()) {
  let candidate;
  try {
    candidate = applyChange(best, change);
  } catch (error) {
    log(`- ${describeChange(change)}: skipped, ${(error as Error).message}`);
    continue;
  }
  const {better, text} = await versus(best, candidate, 'train', seed + round, pairs);
  log(`- ${describeChange(change)}: ${text}, ${better ? 'kept' : 'not kept'}`);
  if (better) best = candidate;
}

if (best === start) log('\nNo change was kept.');
else {
  // Twice the games, on opponents and a seed that played no part in choosing.
  const {better, text} = await versus(start, best, 'holdout', seed + changes.length, pairs * 2);
  writeFileSync(out, PS.Teams.export(best));
  log(`\nHeld-back check, all kept changes together: ${text}, ${better ? 'confirmed' : 'NOT confirmed'}.`);
  log(`Saved to ${out}`);
}
