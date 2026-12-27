import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTeam} from '../src/engine/team.ts';
import {cloneBattle, createBattle, playGame} from '../src/engine/battle.ts';
import {legalChoices} from '../src/engine/choices.ts';
import {BOTS} from '../src/bots/index.ts';
import {firstChance} from '../src/bots/view.ts';

const teams: [any[], any[]] = [loadTeam('teams/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];

for (const name of ['max-damage', 'heuristic', 'search']) {
  test(`${name} finishes games`, () => {
    for (let seed = 1; seed <= (name === 'search' ? 4 : 20); seed++) {
      const result = playGame(createBattle(teams, [seed, 2, 3, 4]), [BOTS[name](seed), BOTS[name](seed + 1)]);
      assert.notEqual(result.winner, null);
    }
  });

  test(`${name} ignores what it cannot see`, () => {
    const battle = createBattle(teams, [1, 2, 3, 4]);
    battle.choose('p1', 'team 1234');
    battle.choose('p2', 'team 1234');
    const decide = (b: any) => BOTS[name](7).choose(b, 0, legalChoices(b, 0));
    const expected = decide(battle);
    // Change the opponent's hidden Stat Points and back Pokemon; the decision must not move.
    const altered = cloneBattle(battle, [9, 9, 9, 9]);
    for (const p of altered.p2.pokemon) p.set.evs = {hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0};
    for (const p of altered.p2.pokemon.slice(2)) p.hp = 1;
    assert.equal(decide(altered), expected);
  });
}

test('max-damage takes the knockout', () => {
  const battle = createBattle(teams, [1, 2, 3, 4]);
  battle.choose('p1', 'team 3125'); // Regidrago and Charizard lead
  battle.choose('p2', 'team 1234'); // into Pelipper and Venusaur
  const choice = BOTS['max-damage'](1).choose(battle, 0, legalChoices(battle, 0));
  assert.match(choice.split(', ')[0], /^move 1/); // Dragon Energy
});

test('speed is a likelihood when the opponent points are unknown', () => {
  const battle = createBattle(teams, [1, 2, 3, 4]);
  battle.choose('p1', 'team 1234');
  battle.choose('p2', 'team 4123');
  const [mine] = battle.p1.active; // Charizard, 32 Speed points, Modest
  const [theirs] = battle.p2.active; // the same Pokemon on the other side
  const chance = firstChance(battle, 0, mine, theirs);
  assert.ok(chance > 0.5 && chance < 1, `got ${chance}`); // tie at 32, ahead of anything lower
});

test('looking ahead does not change the real battle', () => {
  const battle = createBattle(teams, [4, 3, 2, 1]);
  battle.choose('p1', 'team 1234');
  battle.choose('p2', 'team 1234');
  const state = () => JSON.stringify([battle.turn, battle.log.length, battle.prng.getSeed(),
    [...battle.p1.pokemon, ...battle.p2.pokemon].map((p: any) => [p.hp, p.maxhp, p.storedStats, p.set.evs])]);
  const before = state();
  BOTS.search(3).choose(battle, 0, legalChoices(battle, 0));
  assert.equal(state(), before);
});
