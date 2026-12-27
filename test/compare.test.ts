import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compare} from '../src/analyzer/compare.ts';
import {playMatchups} from '../src/analyzer/run.ts';
import {loadPool, poolPart} from '../src/data/pool.ts';
import {loadTeam} from '../src/engine/team.ts';

test('the held back part and the rest split the pool, and keep each six together', () => {
  const pool = loadPool();
  const [train, holdout] = [poolPart(pool, 'train'), poolPart(pool, 'holdout')];
  assert.equal(train.length + holdout.length, pool.length);
  assert.ok(Math.abs(holdout.length / pool.length - 0.25) < 0.03, `${holdout.length} of ${pool.length}`);
  const six = (t: {team: any[]}) => t.team.map(s => s.species).sort().join();
  const kept = new Set(train.map(six));
  assert.ok(!holdout.some(t => kept.has(six(t))));
});

test('two teams meet the same opponents, and a team does not differ from itself', async () => {
  const opponents = loadPool().slice(0, 50).map(t => t.team);
  const run = (path: string) =>
    playMatchups({bot: 'heuristic', team: loadTeam(path), opponents, seed: 3, varySpeed: true, bring: []}, 6);
  const [first, again, other] = await Promise.all(
    ['teams/charizard-rain.txt', 'teams/charizard-rain.txt', 'teams/las-vegas-mc.txt'].map(run));
  assert.deepEqual(other.map(m => m.opponent), first.map(m => m.opponent));
  assert.deepEqual(compare(first, again).difference, {rate: 0, margin: 0});
});
