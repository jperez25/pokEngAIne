import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTeam} from '../src/engine/team.ts';
import {cloneBattle, createBattle, playGame} from '../src/engine/battle.ts';
import {legalChoices} from '../src/engine/choices.ts';
import {BOTS} from '../src/bots/index.ts';
import {firstChance} from '../src/bots/view.ts';
import {shortlist} from '../src/bots/search.ts';
import {sensibleChoices} from '../src/bots/heuristic.ts';

const teams: [any[], any[]] = [loadTeam('teams/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];

for (const name of ['max-damage', 'heuristic', 'search_3.0']) {
  test(`${name} finishes games`, () => {
    for (let seed = 1; seed <= (name === 'search_3.0' ? 4 : 20); seed++) {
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
  BOTS['search_3.0'](3).choose(battle, 0, legalChoices(battle, 0));
  assert.equal(state(), before);
});

test('the search simulates every move, including ones the quick scoring dislikes', () => {
  const battle = createBattle(teams, [1, 2, 3, 4]);
  battle.choose('p1', 'team 5612'); // Indeedee and Whimsicott lead
  battle.choose('p2', 'team 1234');
  const legal = legalChoices(battle, 0);
  const listed = shortlist(battle, 0, legal, 2).map(c => c.choice);
  for (const slot of [0, 1]) {
    const moves = (list: string[]) => new Set(list.map(c => c.split(', ')[slot]).filter(a => a.startsWith('move')));
    assert.deepEqual([...moves(listed)].sort(), [...moves(legal)].sort());
  }
});

test('no Protect when it only delays a loss', () => {
  const battle = createBattle(teams, [1, 2, 3, 4]);
  battle.choose('p1', 'team 1234');
  battle.choose('p2', 'team 1234');
  const legal = legalChoices(battle, 0);
  assert.ok(sensibleChoices(battle, 0, legal).some(c => c.includes('move 4')));
  for (const p of battle.p1.pokemon.slice(1)) p.fainted = true;
  battle.field.weather = battle.field.terrain = '';
  assert.ok(!sensibleChoices(battle, 0, ['move 1, pass', 'move 4, pass']).includes('move 4, pass'));
});
