import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTeam} from '../src/engine/team.ts';
import {cloneBattle, createBattle, playGame} from '../src/engine/battle.ts';
import {legalChoices} from '../src/engine/choices.ts';
import {worldsBot, behind} from '../src/bots/worlds.ts';
import {deepBot} from '../src/bots/deep.ts';

const teams: [any[], any[]] = [loadTeam('test/fixtures/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];

const start = () => {
  const battle = createBattle(teams, [1, 2, 3, 4]);
  battle.choose('p1', 'team 1234');
  battle.choose('p2', 'team 1234');
  return battle;
};

// `quick` is cut off by the clock; `fixed` by a count, so that its answers can be repeated.
const bots = {
  search_worlds: {quick: (seed: number) => worldsBot(seed, 100), fixed: (seed: number) => worldsBot(seed, 1e9, 2)},
  search_deep: {quick: (seed: number) => deepBot(seed, 100), fixed: (seed: number) => deepBot(seed, 1e9, 2)},
};

for (const [name, {quick, fixed}] of Object.entries(bots)) {
  test(`${name} finishes a game`, () => {
    const result = playGame(createBattle(teams, [1, 2, 3, 4]), [quick(1), quick(2)]);
    assert.notEqual(result.winner, null);
  });

  test(`${name} ignores what it cannot see and leaves the battle alone`, () => {
    const battle = start();
    const state = (b: any) => JSON.stringify([b.turn, b.log.length, b.prng.getSeed(),
      [...b.p1.pokemon, ...b.p2.pokemon].map((p: any) => [p.hp, p.maxhp, p.storedStats])]);
    const before = state(battle);
    const decide = (b: any) => fixed(7).choose(b, 0, legalChoices(b, 0));
    const expected = decide(battle);
    assert.equal(state(battle), before);
    const altered = cloneBattle(battle, [9, 9, 9, 9]);
    for (const p of altered.p2.pokemon) p.set.evs = {hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0};
    for (const p of altered.p2.pokemon.slice(2)) p.hp = 1;
    assert.equal(decide(altered), expected);
  });

  test(`${name} keeps to its time limit`, () => {
    const battle = start();
    const began = performance.now();
    quick(3).choose(battle, 0, legalChoices(battle, 0));
    // The limit is checked between simulations, and the first pass is always finished.
    assert.ok(performance.now() - began < 5000);
  });
}

test('a choice is dropped only when it trails by more than luck', () => {
  assert.ok(behind([1, 1.1, 0.9, 1], [0, 0.2, -0.1, 0]));
  assert.ok(!behind([1, -1, 1, -1], [-1, 0.9, -1, 0.9]));
});
