import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTeam} from '../src/engine/team.ts';
import {createBattle, playGame} from '../src/engine/battle.ts';
import {BOTS} from '../src/bots/index.ts';
import {seededRandom} from '../src/bots/random.ts';
import {speedBounds} from '../src/bots/memory.ts';

const teams = [loadTeam('test/fixtures/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];

test('what is learned about Speed never rules out the truth', () => {
  const random = seededRandom(7);
  const vary = (team: any[]) => team.map(set => ({...set, evs: {...set.evs, spe: Math.floor(random() * 33)}}));
  let narrowed = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const battle = createBattle([vary(teams[seed % 2]), vary(teams[(seed >> 1) % 2])], [seed, 2, 3, 4]);
    const bot = seed % 3 ? 'heuristic' : 'random';
    playGame(battle, [BOTS[bot](seed), BOTS[bot](seed + 1)]);
    for (const viewer of [0, 1]) {
      const {bounds, contradictions} = speedBounds(battle, viewer);
      assert.equal(contradictions, 0, `seed ${seed}`);
      for (const p of battle.sides[1 - viewer].pokemon) {
        const allowed = bounds.get(p.fullname);
        if (!allowed) continue;
        assert.ok(allowed.has(p.set.evs.spe), `seed ${seed}: ${p.fullname} has ${p.set.evs.spe}, not in ${[...allowed]}`);
        if (allowed.size < 33) narrowed++;
      }
    }
  }
  assert.ok(narrowed > 50, `only ${narrowed}`);
});
