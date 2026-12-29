import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidates} from '../src/analyzer/build.ts';
import {loadPool} from '../src/data/pool.ts';
import {checkTeam, loadTeam} from '../src/engine/team.ts';

const has = (team: any[], species: string) => team.some(s => s.species === species);

test('candidate teams are legal, differ, and all use the central Pokemon', () => {
  const found = candidates(loadPool(), 'Zangoose', 9);
  assert.ok(found.length > 0 && found.length <= 9);
  for (const {team} of found) {
    assert.equal(team.length, 6);
    assert.ok(has(team, 'Zangoose'));
    assert.equal(checkTeam(structuredClone(team)), null);
  }
  assert.equal(new Set(found.map(c => c.team.map(s => s.species).sort().join())).size, found.length);
});

test('a given set is the one used, even for a Pokemon the pool never used', () => {
  const own = loadTeam('teams/zangoose-salamence-tuned.txt')[0];
  const others = loadPool().filter(t => !has(t.team, 'Zangoose')).slice(0, 50);
  for (const pool of [loadPool(), others]) {
    const found = candidates(pool, 'Zangoose', 4, own);
    assert.ok(found.length);
    for (const {team} of found) assert.deepEqual(team.find(s => s.species === 'Zangoose').moves, own.moves);
  }
  assert.throws(() => candidates(others, 'Zangoose', 4), /Give its set/);
});
