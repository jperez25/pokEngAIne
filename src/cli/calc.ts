// Usage: npm run calc -- teamA teamB   (every attack of team A against every Pokemon of team B)
import {loadTeam} from '../engine/team.ts';
import {createBattle} from '../engine/battle.ts';
import {damage} from '../calc/damage.ts';

const [pathA = 'teams/charizard-trickroom.txt', pathB = 'teams/charizard-rain.txt'] = process.argv.slice(2);
const battle = createBattle([loadTeam(pathA), loadTeam(pathB)], [1, 2, 3, 4]);
// Team preview state: full HP, no boosts, weather or terrain.
for (const attacker of battle.p1.pokemon) {
  console.log(`\n${attacker.species.name}`);
  for (const defender of battle.p2.pokemon) {
    const best = attacker.moveSlots
      .filter((m: any) => battle.dex.moves.get(m.id).category !== 'Status')
      .map((m: any) => ({name: m.move, ...damage(battle, attacker, defender, m.id)}))
      .sort((a: any, b: any) => b.max - a.max)[0];
    if (!best) continue;
    const pct = (n: number) => ((100 * n) / defender.maxhp).toFixed(0);
    console.log(`  vs ${defender.species.name.padEnd(12)} ${best.name.padEnd(16)} ${pct(best.min)}-${pct(best.max)}%` +
      (best.koChance ? `  KO ${(100 * best.koChance).toFixed(0)}%` : ''));
  }
}
