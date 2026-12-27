import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readLog} from '../src/analyzer/record.ts';
import {describe} from '../src/analyzer/opponent.ts';
import {alwaysBring} from '../src/analyzer/bring.ts';
import {report} from '../src/analyzer/report.ts';

const LOG = [
  '|switch|p1a: Incineroar|Incineroar, L50|200/200',
  '|switch|p2a: Garchomp|Garchomp, L50|100/100',
  '|-ability|p1a: Incineroar|Intimidate|boost',
  '|',
  '|move|p1a: Incineroar|Fake Out|p2a: Garchomp',
  '|split|p2',
  '|-damage|p2a: Garchomp|150/200',
  '|-damage|p2a: Garchomp|75/100',
  '|move|p2a: Garchomp|Earthquake|p1a: Incineroar',
  '|-damage|p1a: Incineroar|20/200',
  '|-damage|p2a: Garchomp|130/200|[from] item: Life Orb',
  '|move|p1a: Incineroar|Flare Blitz|p2a: Garchomp',
  '|-damage|p2a: Garchomp|0 fnt',
  '|-damage|p1a: Incineroar|0 fnt|[from] Recoil',
  '|faint|p2a: Garchomp',
  '|faint|p1a: Incineroar',
];

test('damage, KOs, faints and support are read from the log', () => {
  const [mon] = readLog(LOG, 'p1', ['Incineroar']);
  // A quarter from Fake Out, then the 65% left after Life Orb.
  assert.ok(Math.abs(mon.damage - 0.9) < 1e-9);
  assert.equal(mon.kos, 1);
  assert.ok(mon.fainted);
  assert.equal(mon.support, 2);
  assert.deepEqual(mon.moves, {'Fake Out': 1, 'Flare Blitz': 1});
});

test('an Illusion ending, which has no HP on its line, is read', () => {
  assert.doesNotThrow(() => readLog(['|replace|p2a: Zoroark|Zoroark, L50'], 'p1', ['Incineroar']));
});

test('the other side is credited from its own point of view', () => {
  const [mon] = readLog(LOG, 'p2', ['Garchomp']);
  assert.ok(Math.abs(mon.damage - 0.9) < 1e-9);
  assert.equal(mon.kos, 0); // Incineroar fell to recoil.
});

test('styles come from moves, abilities and Mega forms', () => {
  const {styles} = describe([
    {species: 'Charizard', item: 'Charizardite Y', ability: 'Blaze', moves: ['Protect']},
    {species: 'Farigiraf', item: '', ability: 'Armor Tail', moves: ['Trick Room']},
  ]);
  assert.deepEqual(styles.sort(), ['Sun', 'Trick Room']);
});

test('a forced Pokemon is always among the four offered', () => {
  const offered: string[][] = [];
  const bot = alwaysBring({name: 'first', choose: (_b, _s, legal) => (offered.push(legal), legal[0])}, [4]);
  const battle = {sides: [{activeRequest: {teamPreview: true}}]};
  assert.equal(bot.choose(battle, 0, ['team 1234', 'team 1235', 'team 5612']), 'team 1235');
  assert.deepEqual(offered[0], ['team 1235', 'team 5612']);
});

test('the report counts who was brought', () => {
  const mon = {damage: 1, kos: 1, fainted: false, support: 0, moves: {}};
  const game = {score: 1, turns: 5, brought: [0, 1, 2, 3], mons: Array(6).fill(mon)};
  const text = report(['A', 'B', 'C', 'D', 'E', 'F'], [{opponent: 0, games: Array(40).fill(game), errors: []}],
    [{species: ['X'], styles: []}], 'note');
  assert.match(text, /\| A \| 100% \| 100% \|/);
  assert.match(text, /\| E \| 0% \| 0% \| - \|/);
});
