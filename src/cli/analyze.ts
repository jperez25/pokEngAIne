// Usage: npm run analyze -- teams/mine.txt [bot] [--games 2000] [--seed 1] [--pool data/teams.json] [--vary-speed]
//        [--part all|train|holdout]  [--losses 5]  (save that many lost games as transcripts)
//        [--bring Farigiraf,Torkoal]  (always among the four, to test a Pokemon the bot leaves home)
// Plays the team against random tournament teams, one bot on both sides, and writes a report to logs/analysis/.
import {mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {basename, extname} from 'node:path';
import {parseArgs} from 'node:util';
import {describe} from '../analyzer/opponent.ts';
import {report, type Matchup} from '../analyzer/report.ts';
import {bringPlaces, playMatchups} from '../analyzer/run.ts';
import {BOTS} from '../bots/index.ts';
import {loadPool, poolPart} from '../data/pool.ts';
import {loadTeam} from '../engine/team.ts';
import {transcript} from '../ui/transcript.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    games: {type: 'string', default: '2000'}, seed: {type: 'string', default: '1'},
    pool: {type: 'string', default: 'data/teams.json'}, part: {type: 'string', default: 'all'}, 'vary-speed': {type: 'boolean', default: false}, bring: {type: 'string'}, losses: {type: 'string', default: '0'},
  },
});
const [path, bot = 'heuristic'] = positionals;
if (!path) throw new Error('Give a team file: npm run analyze -- teams/mine.txt');
if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

const team = loadTeam(path);
const opponents = poolPart(loadPool(values.pool), values.part).map(t => t.team);
const pairs = Math.ceil(Number(values.games) / 2);
const matchups: Matchup[] = [];
const bring = bringPlaces(team, values.bring);
const forced = bring.map(place => team[place].species);
const job = {bot, team, opponents, seed: Number(values.seed), varySpeed: values['vary-speed'], bring, logs: Number(values.losses) > 0};
const opposing = opponents.map(describe);
const out = `logs/analysis/${basename(path, extname(path))}-${bot}${forced.length ? `-bring-${forced.join('-').toLowerCase()}` : ''}.md`;
mkdirSync('logs/analysis', {recursive: true});

/** Writes the report on the games finished so far. */
function save(progress = ''): string {
  const note = `Team: ${path}. Bot: ${bot} on both sides. Opponents: random teams from ${values.pool}${values.part === 'all' ? '' : ` (${values.part})`}` +
    `${values['vary-speed'] ? ', Speed points re-rolled' : ', guessed spreads'}. Seed ${values.seed}.${forced.length ? ` Always brought: ${forced.join(', ')}.` : ''}${progress}`;
  const text = report(team.map((s: any) => s.species), matchups, opposing, note);
  writeFileSync(out, text);
  return text;
}
const start = performance.now();
// Saved along the way, so that a long run that is cut short still leaves a report.
const timer = setInterval(() => {
  // Matchups finish out of order, so count them rather than take the length.
  const done = matchups.filter(Boolean).length;
  if (!done) return;
  save(` Unfinished: ${done * 2} of ${pairs * 2} games.`);
  const left = ((performance.now() - start) * (pairs - done)) / done / 60000;
  console.error(`${done * 2}/${pairs * 2} games, about ${Math.round(left)}m left`);
}, 60000);

await playMatchups(job, pairs, matchups);
clearInterval(timer);

console.log(save());
console.log(`Saved to ${out}`);

if (Number(values.losses) > 0) {
  // The first losses in schedule order, so that they are not picked for being unusual.
  const lost = matchups.flatMap(m => m.games.map((game, place) => ({game, place, foe: opposing[m.opponent]})))
    .filter(({game}) => game.score === 0).slice(0, Number(values.losses));
  const folder = out.replace(/\.md$/, '-losses');
  rmSync(folder, {recursive: true, force: true});
  mkdirSync(folder, {recursive: true});
  for (const [i, {game, place, foe}] of lost.entries()) {
    const brought = game.brought.map(n => team[n].species).join(', ');
    writeFileSync(`${folder}/${i + 1}.txt`, `Your four, leads first: ${brought}\nFoe's six: ${foe.species.join(', ')}\n\n` +
      transcript(game.log!, place ? 'p2' : 'p1'));
  }
  console.log(`Saved ${lost.length} lost games to ${folder}/`);
}
