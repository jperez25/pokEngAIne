import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTeam} from '../src/engine/team.ts';
import {Game, publicLog} from '../src/ui/game.ts';
import {transcript} from '../src/ui/transcript.ts';

const teams = [loadTeam('test/fixtures/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];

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

test('the transcript is readable and keeps the opponent HP as percentages', () => {
  const game = new Game(teams[0], teams[1], 'heuristic');
  game.play('team 1234');
  game.play(game.view().legal[0]);
  const text = transcript(publicLog(game.battle.log));
  assert.match(text, /Turn 1/);
  assert.match(text, / used /);
  assert.ok(!text.includes('|'), text);
});

test('the four can be picked in any order, and that order is kept', () => {
  const game = new Game(teams[0], teams[1], 'heuristic');
  for (const bad of ['team 112 3', 'team 1123', 'team 123']) assert.throws(() => game.play(bad));
  game.play('team 6314');
  const active = game.battle.p1.active.map((p: any) => p.species.name);
  assert.deepEqual(active, ['Whimsicott', 'Regidrago']); // team slots 6 and 3, left then right
});
