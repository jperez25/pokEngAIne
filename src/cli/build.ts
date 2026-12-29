// Usage: npm run build -- Zangoose [bot] [--teams 24] [--games 200] [--finals 2000] [--seed 1] [--out teams/zangoose-built.txt]
//        npm run build -- teams/my-zangoose.txt   (a paste with only the central Pokemon, to keep your own set)
// Screens candidate teams with a few games each, replays the best four with many more, and checks the
// winner on the held-back opponents, which played no part in choosing it.
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {candidates, partners, type Candidate} from '../analyzer/build.ts';
import {bringPlaces, playMatchups} from '../analyzer/run.ts';
import {summarize} from '../bench/stats.ts';
import {BOTS} from '../bots/index.ts';
import {loadPool, poolPart} from '../data/pool.ts';
import {PS} from '../engine/ps.ts';
import {checkTeam} from '../engine/team.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    teams: {type: 'string', default: '24'}, games: {type: 'string', default: '200'}, finals: {type: 'string', default: '2000'},
    seed: {type: 'string', default: '1'}, pool: {type: 'string', default: 'data/teams.json'}, out: {type: 'string'},
  },
});
const [central, bot = 'heuristic'] = positionals;
if (!central) throw new Error('Name the central Pokemon: npm run build -- Zangoose');
if (!BOTS[bot]) throw new Error(`Unknown bot ${bot}. Choose from: ${Object.keys(BOTS)}`);

let own: any;
if (central.endsWith('.txt')) {
  const sets = PS.Teams.import(readFileSync(central, 'utf8'));
  if (sets?.length !== 1) throw new Error(`${central}: give exactly one Pokemon`);
  own = sets[0];
  // A lone set is checked on its own; only the team-size complaint is expected.
  const problems = checkTeam(structuredClone(sets))?.filter(p => !/at least \d+ Pok/i.test(p));
  if (problems?.length) throw new Error(`${central}:\n  ${problems.join('\n  ')}`);
} else if (!PS.Dex.species.get(central).exists) throw new Error(`There is no Pokemon called ${central}`);
const species: string = own?.species ?? PS.Dex.species.get(central).name;

const seed = Number(values.seed);
const out = values.out ?? `teams/${PS.toID(species)}-built.txt`;
if (existsSync(out)) throw new Error(`${out} already exists. Choose another with --out.`);
const pool = loadPool(values.pool);
const train = poolPart(pool, 'train');
const found = candidates(train, species, Number(values.teams), own);
if (!found.length) throw new Error(`No legal team could be made around ${species}`);

const common = partners(train, species).slice(0, 8);
if (common.length) console.log(`Most often seen with ${species}: ${common.map(p => `${p.species} ${Math.round(100 * p.share)}%`).join(', ')}`);

/** Every candidate meets the same opponents. The central Pokemon is always among the four. */
async function rate(candidate: Candidate, part: string, seed: number, games: number) {
  const opponents = poolPart(pool, part).map(t => t.team);
  const bring = bringPlaces(candidate.team, species);
  const played = await playMatchups({bot, team: candidate.team, opponents, seed, varySpeed: true, bring}, Math.ceil(games / 2));
  return summarize(played.filter(m => m.games.length).map(m => m.games.reduce((a, g) => a + g.score, 0) / m.games.length));
}
const show = ({rate, margin}: {rate: number; margin: number}) => `${(100 * rate).toFixed(1)}% ± ${(100 * margin).toFixed(1)}`;
const names = (c: Candidate) => c.team.map(s => s.species).join(', ');

console.log(`\nScreening ${found.length} teams, ${values.games} games each`);
const screened = [];
for (const [i, candidate] of found.entries()) {
  const result = await rate(candidate, 'train', seed, Number(values.games));
  console.log(`  ${i + 1}/${found.length}  ${show(result)}  ${names(candidate)}  (${candidate.source})`);
  screened.push({candidate, result});
}
screened.sort((a, b) => b.result.rate - a.result.rate);

console.log(`\nFinal, ${values.finals} games each`);
const finals = [];
for (const {candidate} of screened.slice(0, 4)) {
  const result = await rate(candidate, 'train', seed + 1, Number(values.finals));
  console.log(`  ${show(result)}  ${names(candidate)}  (${candidate.source})`);
  finals.push({candidate, result});
}
finals.sort((a, b) => b.result.rate - a.result.rate);

const best = finals[0].candidate;
const check = await rate(best, 'holdout', seed + 2, Number(values.finals));
writeFileSync(out, PS.Teams.export(best.team));
console.log(`\nBest: ${names(best)}`);
console.log(`Against held-back opponents: ${show(check)}`);
console.log(`Saved to ${out}. Stat points from tournament sheets are guesses: tune them with npm run spreads.`);
