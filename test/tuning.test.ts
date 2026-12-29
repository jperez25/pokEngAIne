import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyChange, parseChanges} from '../src/analyzer/change.ts';
import {playMatchups} from '../src/analyzer/run.ts';
import {commonFoes, searchSpreads} from '../src/analyzer/spreads.ts';
import {loadPool} from '../src/data/pool.ts';
import {loadTeam} from '../src/engine/team.ts';
import {transcript} from '../src/ui/transcript.ts';

const team = () => loadTeam('teams/zangoose-salamence.txt');

test('changes are read from lines and made on a copy of the team', () => {
  const [move, item] = parseChanges('# moves\nZangoose: Protect -> Knock Off\n\nZangoose: Toxic Orb -> Focus Sash\n');
  const before = team();
  const after = applyChange(applyChange(before, move), item);
  assert.ok(after[0].moves.includes('Knock Off') && !after[0].moves.includes('Protect'));
  assert.equal(after[0].item, 'Focus Sash');
  assert.deepEqual(before, team());
});

test('a change that does not fit or is illegal is refused', () => {
  const change = (line: string) => () => applyChange(team(), parseChanges(line)[0]);
  assert.throws(change('Pikachu: Protect -> Knock Off'), /not on the team/);
  assert.throws(change('Zangoose: Surf -> Knock Off'), /has no move/);
  assert.throws(change('Zangoose: Protect -> Spore'));
  assert.throws(() => parseChanges('Zangoose Protect'), /Cannot read/);
});

test('the spread search never offers a loss as "no loss"', () => {
  const {now, noLoss, best} = searchSpreads(team()[0], commonFoes(loadPool(), 8));
  assert.ok(noLoss && noLoss.first >= now.first - 1e-9 && noLoss.ko >= now.ko - 1e-9 && noLoss.survive >= now.survive - 1e-9);
  assert.ok(best.first + best.ko + best.survive >= now.first + now.ko + now.survive);
});

test('game logs are kept only when asked, and read from the side the team played', async () => {
  const opponents = loadPool().slice(0, 20).map(t => t.team);
  const job = {bot: 'heuristic', team: team(), opponents, seed: 1, varySpeed: false, bring: []};
  assert.equal((await playMatchups(job, 1))[0].games[0].log, undefined);
  const [first, second] = (await playMatchups({...job, logs: true}, 1))[0].games;
  assert.match(transcript(first.log!, 'p1'), /Your /);
  assert.match(transcript(second.log!, 'p2'), /Your /);
});
