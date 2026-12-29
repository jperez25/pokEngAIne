import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkTeam, loadTeam} from '../src/engine/team.ts';
import {cloneBattle, createBattle, playGame, type Seed} from '../src/engine/battle.ts';
import {legalChoices} from '../src/engine/choices.ts';
import {randomBot} from '../src/bots/random.ts';

const teams: [any[], any[]] = [loadTeam('test/fixtures/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];
const play = (seed: number) =>
  playGame(createBattle(teams, [seed, 2, 3, 4]), [randomBot(seed), randomBot(seed + 1)]);
const strip = (log: string[]) => log.filter(line => !line.startsWith('|t:|'));

test('team preview offers every bring-4 with 2 leads', () => {
  const choices = legalChoices(createBattle(teams, [1, 2, 3, 4]), 0);
  assert.equal(choices.length, 90);
  assert.equal(new Set(choices).size, 90);
});

test('many random games finish', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const result = play(seed);
    assert.notEqual(result.winner, null, `seed ${seed} did not finish`);
  }
});

test('the same seeds replay the same game', () => {
  assert.deepEqual(strip(play(42).log), strip(play(42).log));
});

test('playing a clone leaves the original untouched', () => {
  const battle = createBattle(teams, [5, 6, 7, 8]);
  battle.choose('p1', 'team 1234');
  battle.choose('p2', 'team 1234');
  const hp = () => [...battle.p1.pokemon, ...battle.p2.pokemon].map((p: any) => p.hp);
  const before = {hp: hp(), turn: battle.turn, log: battle.log.length};
  const seed: Seed = [9, 9, 9, 9];
  const result = playGame(cloneBattle(battle, seed), [randomBot(1), randomBot(2)]);
  assert.ok(result.turns > 1);
  assert.deepEqual({hp: hp(), turn: battle.turn, log: battle.log.length}, before);
});

test('replacement choices are all accepted by the simulator', () => {
  let checked = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const battle = createBattle(teams, [seed, 2, 3, 4]);
    const bot = randomBot(seed);
    while (!battle.ended) {
      const picks = [0, 1].map(i => {
        const legal = legalChoices(battle, i);
        if (battle.requestState === 'switch') {
          for (const choice of legal) {
            const side = battle.sides[i];
            assert.ok(side.choose(choice), `seed ${seed}: ${choice}: ${side.choice.error}`);
            side.clearChoice();
            checked++;
          }
        }
        return legal.length ? bot.choose(battle, i, legal) : null;
      });
      picks.forEach((choice, i) => {
        if (choice && !battle.choose(battle.sides[i].id, choice)) battle.sides[i].clearChoice();
      });
    }
  }
  assert.ok(checked > 100);
});

test('a Mega ability on a team sheet is not given to the unevolved Pokemon', () => {
  const team = loadTeam('teams/charizard-rain.txt');
  const charizard = team.find((s: any) => s.species === 'Charizard');
  charizard.ability = 'Drought';
  assert.equal(checkTeam(team), null);
  assert.equal(charizard.ability, 'Blaze');
});
