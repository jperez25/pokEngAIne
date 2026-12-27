// How good a position is for one side. Positive favours the viewer.
import {active, bestAttack, estimator, firstChance, hpFraction} from './view.ts';
import {revealed} from './imagine.ts';

export const POSITION = {
  alive: 1, hp: 1, status: 0.25, boost: 0.2, tailwind: 0.3, screen: 0.2, pressure: 0.35, speed: 0.15, win: 20,
};

export function evaluatePosition(battle: any, viewer: number): number {
  if (battle.ended) {
    if (!battle.winner) return 0;
    return battle.winner === battle.sides[viewer].name ? POSITION.win : -POSITION.win;
  }
  return material(battle, viewer, viewer) - material(battle, 1 - viewer, viewer) + initiative(battle, viewer);
}

function material(battle: any, side: number, viewer: number): number {
  const own = battle.sides[side];
  let total = 0;
  for (const p of own.pokemon) {
    // A Pokemon the viewer has not seen counts as healthy.
    const unseen = side !== viewer && !revealed(p);
    if (p.fainted && !unseen) continue;
    total += POSITION.alive + POSITION.hp * (unseen ? 1 : hpFraction(battle, p, viewer));
    if (p.status) total -= POSITION.status * (p.status === 'slp' || p.status === 'frz' ? 1.5 : 1);
    if (p.isActive) {
      // A boost is only as good as the health left to use it.
      const stages = usefulStages(battle, p);
      total += POSITION.boost * Math.max(-4, Math.min(4, stages)) * (stages > 0 ? hpFraction(battle, p, viewer) : 1);
    }
  }
  const conditions = own.sideConditions;
  if (conditions.tailwind) total += POSITION.tailwind * (conditions.tailwind.duration / 4);
  for (const screen of ['reflect', 'lightscreen', 'auroraveil']) if (conditions[screen]) total += POSITION.screen;
  return total;
}

/** Boost stages that matter to this Pokemon: Attack means nothing to a special attacker. */
function usefulStages(battle: any, p: any): number {
  const moves = p.moveSlots.map((m: any) => battle.dex.moves.get(m.id));
  const physical = moves.some((m: any) => m.category === 'Physical' && m.id !== 'bodypress');
  const special = moves.some((m: any) => m.category === 'Special');
  const {atk, def, spa, spd, spe} = p.boosts;
  return (physical ? atk : 0) + (special ? spa : 0) + def + spd + spe +
    (moves.some((m: any) => m.id === 'bodypress') ? def : 0);
}

/** Who threatens more next turn, and who gets to act first. */
function initiative(battle: any, viewer: number): number {
  const estimate = estimator(battle, viewer);
  const mine = active(battle, viewer);
  const foes = active(battle, 1 - viewer);
  if (!mine.length || !foes.length) return 0;
  const threat = (from: any[], to: any[]) => from.reduce((sum, a) =>
    sum + Math.max(...to.map(d => Math.min(bestAttack(battle, estimate, a, d).fraction, hpFraction(battle, d, viewer)))), 0);
  let faster = 0;
  for (const m of mine) for (const f of foes) faster += firstChance(battle, viewer, m, f) - 0.5;
  return POSITION.pressure * (threat(mine, foes) - threat(foes, mine)) + POSITION.speed * faster;
}
