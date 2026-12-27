// Damage for Pokemon in a live battle, computed with Smogon's calculator.
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const calc: any = require('../../vendor/damage-calc/calc/dist/index.js');
const gen = calc.Generations.get(0); // 0 is Champions

const WEATHER: Record<string, string> = {
  sunnyday: 'Sun', desolateland: 'Harsh Sunshine', raindance: 'Rain', primordialsea: 'Heavy Rain',
  sandstorm: 'Sand', snowscape: 'Snow', deltastream: 'Strong Winds',
};
const TERRAIN: Record<string, string> = {
  electricterrain: 'Electric', grassyterrain: 'Grassy', mistyterrain: 'Misty', psychicterrain: 'Psychic',
};

export interface DamageResult {
  /** The 16 possible damage values of a non-critical hit (summed for multi-hit moves). */
  rolls: number[];
  min: number;
  max: number;
  defenderHP: number;
  /** Chance that one non-critical use knocks the target out, ignoring accuracy. */
  koChance: number;
}

function toCalcPokemon(battle: any, p: any) {
  const item = p.getItem();
  return new calc.Pokemon(gen, p.species.name, {
    level: p.level,
    ability: p.getAbility().name,
    item: item.exists ? item.name : undefined,
    nature: p.set.nature || 'Serious',
    evs: p.set.evs,
    boosts: {...p.boosts},
    status: p.status,
    curHP: p.hp,
    alliesFainted: p.side.totalFainted,
    abilityOn: !!(p.volatiles.flashfire || p.volatiles.unburden),
  });
}

function sideState(attacking: boolean, pokemon: any) {
  const conditions = pokemon.side.sideConditions;
  const ally = pokemon.side.active.find((a: any) => a && a !== pokemon && !a.fainted);
  return {
    isReflect: !!conditions.reflect,
    isLightScreen: !!conditions.lightscreen,
    isAuroraVeil: !!conditions.auroraveil,
    isTailwind: !!conditions.tailwind,
    isHelpingHand: attacking && !!pokemon.volatiles.helpinghand,
    isFriendGuard: !attacking && ally?.getAbility().id === 'friendguard',
    isProtected: false,
  };
}

export function damage(battle: any, attacker: any, defender: any, moveName: string): DamageResult {
  const dexMove = battle.dex.moves.get(moveName);
  const foesAlive = attacker.side.foe.active.filter((p: any) => p && !p.fainted).length;
  const alliesAlive = attacker.side.active.filter((p: any) => p && p !== attacker && !p.fainted).length;
  // A spread move with only one target in range takes no spread penalty.
  // Before the leads are out, assume a full field.
  const onField = attacker.side.foe.active.some(Boolean);
  const lone = onField && ((dexMove.target === 'allAdjacentFoes' && foesAlive < 2) ||
    (dexMove.target === 'allAdjacent' && foesAlive + alliesAlive < 2));
  const move = new calc.Move(gen, dexMove.name, lone ? {overrides: {target: 'normal'}} : {});
  const field = new calc.Field({
    gameType: 'Doubles',
    weather: WEATHER[battle.field.effectiveWeather()],
    terrain: TERRAIN[battle.field.terrain],
    attackerSide: sideState(true, attacker),
    defenderSide: sideState(false, defender),
  });
  const result = calc.calculate(gen, toCalcPokemon(battle, attacker), toCalcPokemon(battle, defender), move, field);
  const rolls = toRolls(result.damage);
  return {
    rolls,
    min: Math.min(...rolls),
    max: Math.max(...rolls),
    defenderHP: defender.hp,
    koChance: rolls.filter(r => r >= defender.hp).length / rolls.length,
  };
}

function toRolls(value: number | number[] | number[][]): number[] {
  if (typeof value === 'number') return [value];
  if (typeof value[0] === 'number') return value as number[];
  // One roll list per hit: add the matching rolls together.
  const hits = value as number[][];
  return hits[0].map((_, i) => hits.reduce((sum, hit) => sum + hit[i], 0));
}
