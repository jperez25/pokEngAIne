// The calculator must agree with the simulator, or bots will plan around wrong numbers.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTeam} from '../src/engine/team.ts';
import {cloneBattle, createBattle} from '../src/engine/battle.ts';
import {damage} from '../src/calc/damage.ts';

const teams: [any[], any[]] = [loadTeam('test/fixtures/charizard-psyspam.txt'), loadTeam('teams/charizard-rain.txt')];

/** Damage range the simulator itself would deal, without a critical hit. */
function simRange(battle: any, attackerAt: [number, number], defenderAt: [number, number], moveId: string) {
  const [min, max] = [15, 0].map(roll => {
    const copy = cloneBattle(battle, [1, 1, 1, 1]);
    copy.randomizer = (base: number) => copy.trunc(copy.trunc(base * (100 - roll)) / 100);
    const source = copy.sides[attackerAt[0]].active[attackerAt[1]];
    const target = copy.sides[defenderAt[0]].active[defenderAt[1]];
    const move = copy.dex.getActiveMove(moveId);
    copy.setActiveMove(move, source, target);
    copy.singleEvent('ModifyType', move, null, source, target, move, move);
    copy.singleEvent('ModifyMove', move, null, source, target, move, move);
    copy.runEvent('ModifyType', source, target, move, move);
    copy.runEvent('ModifyMove', source, target, move, move);
    move.willCrit = false;
    // Electro Shot raises Sp. Atk while charging, which getDamage alone does not run.
    if (move.id === 'electroshot') source.boosts.spa += 1;
    if (move.target === 'allAdjacentFoes' || move.target === 'allAdjacent') move.spreadHit = true;
    return copy.actions.getDamage(source, target, move) || 0;
  });
  return {min, max};
}

test('calculator matches the simulator for every lead matchup', () => {
  const leads = ['1234', '3456', '5612'];
  const mismatches = new Set<string>();
  let compared = 0;
  for (const a of leads) {
    for (const b of leads) {
      for (const mega of [false, true]) {
        const battle = createBattle(teams, [1, 2, 3, 4]);
        battle.choose('p1', `team ${a}`);
        battle.choose('p2', `team ${b}`);
        if (mega) {
          for (const side of battle.sides) {
            const holder = side.active.find((p: any) => p.canMegaEvo);
            if (holder) battle.actions.runMegaEvo(holder);
          }
        }
        for (const s of [0, 1]) for (const i of [0, 1]) for (const j of [0, 1]) {
          const attacker = battle.sides[s].active[i];
          const defender = battle.sides[1 - s].active[j];
          for (const slot of attacker.moveSlots) {
            if (battle.dex.moves.get(slot.id).category === 'Status') continue;
            const ours = damage(battle, attacker, defender, slot.id);
            const sim = simRange(battle, [s, i], [1 - s, j], slot.id);
            compared++;
            if (ours.min !== sim.min || ours.max !== sim.max) {
              mismatches.add(`${attacker.species.name} ${slot.move} -> ${defender.species.name} ` +
                `[${battle.field.weather || 'clear'} ${battle.field.terrain}]: ` +
                `calc ${ours.min}-${ours.max}, sim ${sim.min}-${sim.max}`);
            }
          }
        }
      }
    }
  }
  console.log(`compared ${compared}, distinct mismatches ${mismatches.size}`);
  assert.deepEqual([...mismatches], []);
});
