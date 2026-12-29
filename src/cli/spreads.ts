// Usage: npm run spreads -- teams/mine.txt [--foes 40] [--pool data/teams.json] [--part train|holdout|all]
// Suggests Stat Points and natures by damage math. Nothing is changed: confirm a spread with npm run compare.
import {parseArgs} from 'node:util';
import {commonFoes, searchSpreads, type Spread} from '../analyzer/spreads.ts';
import {loadPool, poolPart} from '../data/pool.ts';
import {loadTeam} from '../engine/team.ts';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    foes: {type: 'string', default: '40'}, pool: {type: 'string', default: 'data/teams.json'},
    part: {type: 'string', default: 'train'},
  },
});
const [path] = positionals;
if (!path) throw new Error('Give a team file: npm run spreads -- teams/mine.txt');
const foes = commonFoes(poolPart(loadPool(values.pool), values.part), Number(values.foes));

const percent = (x: number) => `${(100 * x).toFixed(0)}%`;
const line = (label: string, s: Spread) => {
  const points = Object.entries(s.evs).filter(([, v]) => v).map(([stat, v]) => `${v} ${stat}`).join('/');
  console.log(`  ${label.padEnd(10)} ${s.nature.padEnd(8)} ${points.padEnd(32)} ` +
    `first ${percent(s.first)} | one-hit KO ${percent(s.ko)} | survive ${percent(s.survive)}`);
};
for (const set of loadTeam(path)) {
  const {now, noLoss, best} = searchSpreads(set, foes);
  console.log(`\n${set.species}`);
  line('now', now);
  if (noLoss) line('no loss', noLoss);
  line('best sum', best);
}
