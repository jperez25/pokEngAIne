import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkpoints, decided, summarize} from '../src/bench/stats.ts';

const scores = (wins: number, losses: number) => [...Array(wins).fill(1), ...Array(losses).fill(0)];

test('a benchmark is checked five times, ending at the last matchup', () => {
  assert.deepEqual(checkpoints(500), [100, 200, 300, 400, 500]);
  assert.deepEqual(checkpoints(3), [1, 2, 3]);
});

test('early stopping needs a clearer result than the final report', () => {
  assert.ok(decided(scores(70, 30)));
  assert.ok(!decided(scores(50, 50)));
  // 61% is outside the usual margin but not the wider one.
  const close = scores(61, 39);
  assert.ok(Math.abs(summarize(close).rate - 0.5) > summarize(close).margin);
  assert.ok(!decided(close));
});

test('matchups whose games both failed are left out', () => {
  assert.equal(summarize([1, null, 0]).rate, 0.5);
});
