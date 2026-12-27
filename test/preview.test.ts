import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBattle} from '../src/engine/battle.ts';
import {legalChoices} from '../src/engine/choices.ts';
import {loadTeam} from '../src/engine/team.ts';
import {heuristicBot} from '../src/bots/heuristic.ts';

test('team preview judges Mega forms and abilities without leaving the battle changed', () => {
  const teams: [any[], any[]] = [loadTeam('teams/charizard-trickroom.txt'), loadTeam('teams/charizard-rain.txt')];
  const battle = createBattle(teams, [1, 2, 3, 4]);
  const state = () => JSON.stringify([battle.field.weather, battle.field.terrain,
    battle.sides.map((s: any) => s.pokemon.map((p: any) => [p.species.name, p.ability, p.status, p.boosts]))]);
  const before = state();
  const legal = legalChoices(battle, 0);
  assert.ok(legal.includes(heuristicBot(1).choose(battle, 0, legal)));
  assert.equal(state(), before);
});

test('team preview counts the boost a Toxic Orb will bring', () => {
  const teams: [any[], any[]] = [loadTeam('teams/zangoose-reasoned.txt'), loadTeam('teams/charizard-rain.txt')];
  const battle = createBattle(teams, [1, 2, 3, 4]);
  const pick = heuristicBot(1).choose(battle, 0, legalChoices(battle, 0));
  assert.ok(pick.split(' ')[1].includes('1'), `Zangoose left home: ${pick}`);
});
