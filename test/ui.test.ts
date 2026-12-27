import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTeam} from '../src/engine/team.ts';
import {Game} from '../src/ui/game.ts';

const teams = [loadTeam('teams/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];

test('a whole game can be played through the page interface', () => {
  const game = new Game(teams[0], teams[1], 'heuristic');
  assert.equal(game.view().phase, 'preview');
  game.play('team 1234');
  for (let i = 0; i < 100 && game.view().phase !== 'over'; i++) game.play(game.view().legal[0]);
  assert.equal(game.view().phase, 'over');
});

test('the page is not told which Pokemon the bot holds back', () => {
  const game = new Game(teams[0], teams[1], 'heuristic');
  game.play('team 1234');
  const foe = game.view().sides[1].pokemon;
  assert.equal(foe.length, 6);
  assert.equal(foe.filter((p: any) => p.unseen).length, 4); // only the two leads are known
  assert.ok(foe.filter((p: any) => p.unseen).every((p: any) => p.hp === 100 && !p.exact));
});
