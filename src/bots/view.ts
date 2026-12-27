// What a bot is allowed to know, and the basic estimates every bot builds on.
// Under open team sheets the opponent's moves, items, abilities and natures are public.
// Stat Points and exact HP are estimated, and unrevealed back Pokemon are never looked at.
import {damage, knownStats} from '../calc/damage.ts';
import type {SpeedBounds} from './memory.ts';

export type Action =
  | {kind: 'move'; slot: number; move: any; target: number; mega: boolean}
  | {kind: 'switch'; slot: number; pokemon: any}
  | {kind: 'pass'; slot: number};

export function parseChoice(battle: any, side: number, choice: string): Action[] {
  const own = battle.sides[side];
  return choice.split(', ').map((part, slot): Action => {
    const [kind, index, ...rest] = part.split(' ');
    if (kind === 'switch') return {kind, slot, pokemon: own.pokemon[Number(index) - 1]};
    if (kind !== 'move') return {kind: 'pass', slot};
    const id = own.activeRequest.active[slot].moves[Number(index) - 1].id;
    const target = rest.find(r => r !== 'mega');
    return {kind, slot, move: battle.dex.moves.get(id), target: Number(target ?? 0), mega: rest.includes('mega')};
  });
}

/** The Pokemon in play. A Tatsugiri inside a Dondozo cannot act or be hit, so it does not count. */
export const active = (battle: any, side: number): any[] =>
  battle.sides[side].active.filter((p: any) => p && !p.fainted && !p.volatiles.commanding);

export const hpFraction = (battle: any, p: any, viewer: number): number => {
  const known = knownStats(battle, p, viewer);
  return known.hp / known.maxhp;
};

export function speed(battle: any, p: any, viewer: number, mega?: string, points?: number): number {
  const species = mega ? battle.dex.species.get(mega) : p.species;
  const nature = battle.dex.natures.get(p.set.nature);
  let value = species.baseStats.spe + (points ?? knownStats(battle, p, viewer).evs.spe) + 20;
  if (nature.plus === 'spe') value = Math.floor(value * 1.1);
  if (nature.minus === 'spe') value = Math.floor(value * 0.9);
  const boost = p.boosts.spe;
  value *= boost >= 0 ? (2 + boost) / 2 : 2 / (2 - boost);
  const ability = mega ? battle.toID(species.abilities[0]) : p.ability;
  const weather = battle.field.effectiveWeather();
  if ((ability === 'swiftswim' && weather === 'raindance') || (ability === 'chlorophyll' && weather === 'sunnyday') ||
    (ability === 'sandrush' && weather === 'sandstorm') || (ability === 'slushrush' && weather === 'snowscape') ||
    p.volatiles.unburden) value *= 2;
  if (p.item === 'choicescarf') value *= 1.5;
  if (p.side.sideConditions.tailwind) value *= 2;
  if (ability === 'surgesurfer' && battle.field.terrain === 'electricterrain') value *= 2;
  if (ability === 'quickfeet' && p.status) value *= 1.5;
  else if (p.status === 'par') value *= 0.5;
  return value;
}

let remembered: SpeedBounds | null = null;

/** Makes the estimates below respect what has been learned about Speed, while `decide` runs. */
export function withSpeedBounds<T>(bounds: SpeedBounds, decide: () => T): T {
  remembered = bounds;
  try {
    return decide();
  } finally {
    remembered = null;
  }
}

/**
 * How likely each Speed investment is for an opponent. The nature is public, the Stat Points are not.
 * These weights are assumptions, because tournament data does not include Stat Points.
 */
export function speedPointOdds(battle: any, p: any): [points: number, weight: number][] {
  const nature = battle.dex.natures.get(p.set.nature);
  const usual: [number, number][] = nature.plus === 'spe' ? [[32, 0.85], [20, 0.1], [0, 0.05]]
    : nature.minus === 'spe' ? [[0, 0.95], [32, 0.05]]
    : p.species.baseStats.spe >= 80 ? [[32, 0.6], [16, 0.15], [0, 0.25]] : [[0, 0.75], [16, 0.1], [32, 0.15]];
  const allowed = remembered?.get(p.fullname);
  if (!allowed || allowed.size === 33) return usual;
  const odds = usual.filter(([points]) => allowed.has(points));
  // The ends of the possible range, so that values between the usual ones are not ruled out.
  for (const end of [Math.min(...allowed), Math.max(...allowed)]) {
    if (!odds.some(([points]) => points === end)) odds.push([end, 0.05]);
  }
  const total = odds.reduce((sum, [, weight]) => sum + weight, 0);
  return odds.map(([points, weight]) => [points, weight / total]);
}

/** Chance that our Pokemon moves before the opponent's within the same priority bracket. */
export function firstChance(battle: any, viewer: number, mine: any, foe: any, mega?: string): number {
  const ours = speed(battle, mine, viewer, mega);
  let chance = 0;
  for (const [points, weight] of speedPointOdds(battle, foe)) {
    const theirs = speed(battle, foe, viewer, undefined, points);
    chance += weight * (ours > theirs ? 1 : ours === theirs ? 0.5 : 0);
  }
  return battle.field.pseudoWeather.trickroom ? 1 - chance : chance;
}

export interface Hit {
  /** Expected damage as a fraction of the target's full HP, allowing for accuracy. */
  fraction: number;
  /** Chance of knocking the target out from its current HP. */
  ko: number;
}

const NONE: Hit = {fraction: 0, ko: 0};

/** Caches damage estimates for one decision. */
export function estimator(battle: any, viewer: number) {
  const cache = new Map<string, Hit>();
  return (attacker: any, defender: any, move: any, mega = false): Hit => {
    if (move.category === 'Status' || move.id === 'recharge') return NONE;
    const key = `${attacker.fullname}|${defender.fullname}|${move.id}|${mega}`;
    let hit = cache.get(key);
    if (!hit) {
      const firstTurnOnly = (move.id === 'fakeout' || move.id === 'firstimpression') &&
        attacker.isActive && attacker.activeMoveActions > 0;
      if (firstTurnOnly) {
        hit = NONE;
      } else {
        const result = damage(battle, attacker, defender, move.id,
          {viewer, megaAttacker: mega ? attacker.canMegaEvo || undefined : undefined});
        const sure = move.accuracy === true || attacker.ability === 'noguard' || defender.ability === 'noguard' ||
          (mega && battle.dex.species.get(attacker.canMegaEvo).abilities[0] === 'No Guard');
        const accuracy = sure ? 1 : move.accuracy / 100;
        // Two-turn moves are worth half unless their weather lets them fire at once.
        const weather = battle.field.effectiveWeather();
        const waits = move.flags.charge && !(move.id.startsWith('solar') && weather === 'sunnyday') &&
          !(move.id === 'electroshot' && weather === 'raindance') && !attacker.volatiles.twoturnmove;
        const scale = accuracy * (waits || move.flags.recharge ? 0.5 : 1);
        const mean = result.rolls.reduce((a, b) => a + b, 0) / result.rolls.length;
        hit = {fraction: (mean / knownStats(battle, defender, viewer).maxhp) * scale, ko: result.koChance * scale};
      }
      cache.set(key, hit);
    }
    return hit;
  };
}

export type Estimate = ReturnType<typeof estimator>;

/** Everything an action would hit, with -1 weight for hitting a partner. */
export function targetsOf(battle: any, side: number, slot: number, move: any, target: number): {p: any; ally: boolean}[] {
  const foes = active(battle, 1 - side).map(p => ({p, ally: false}));
  const partner = active(battle, side).filter(p => p.position !== slot).map(p => ({p, ally: true}));
  if (move.target === 'allAdjacentFoes') return foes;
  if (move.target === 'allAdjacent') return [...foes, ...partner];
  if (target < 0) return partner.filter(t => t.p.position === -target - 1);
  if (target > 0) {
    // An attack aimed at a commanding Tatsugiri misses.
    if (battle.sides[1 - side].active[target - 1]?.volatiles.commanding) return [];
    const chosen = foes.filter(t => t.p.position === target - 1);
    return chosen.length ? chosen : foes.slice(0, 1);
  }
  return move.target === 'randomNormal' ? foes.slice(0, 1) : [];
}

/** The strongest damaging move one Pokemon has against another. */
export function bestAttack(battle: any, estimate: Estimate, attacker: any, defender: any): Hit & {move?: any} {
  let best: Hit & {move?: any} = NONE;
  for (const slot of attacker.moveSlots) {
    if (slot.disabled || !slot.pp) continue;
    const move = battle.dex.moves.get(slot.id);
    const hit = estimate(attacker, defender, move);
    if (hit.fraction > best.fraction) best = {...hit, move};
  }
  return best;
}
