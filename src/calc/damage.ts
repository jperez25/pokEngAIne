// Damage for Pokemon in a live battle, computed with Smogon's calculator.
import {createRequire} from 'node:module';
import {guessSpread} from '../data/spread.ts';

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

export interface DamageOptions {
  /** Side whose knowledge to use. The other side's Stat Points and exact HP are then estimated. */
  viewer?: number;
  /** Compute as if the attacker had already Mega Evolved into this species. */
  megaAttacker?: string;
}

/** Stat Points and HP of a Pokemon as the viewer knows them. */
export function knownStats(battle: any, p: any, viewer?: number) {
  if (viewer === undefined || p.side === battle.sides[viewer]) {
    return {evs: p.set.evs, hp: p.hp as number, maxhp: p.maxhp as number};
  }
  const evs = guessSpread(p.set.species, p.set.nature, p.set.moves);
  const maxhp = battle.dex.species.get(p.set.species).baseStats.hp + evs.hp + 75;
  // Opponents only see the HP bar as a percentage.
  const hp = p.hp ? Math.max(1, Math.round((Math.ceil((100 * p.hp) / p.maxhp) / 100) * maxhp)) : 0;
  return {evs, hp, maxhp};
}

function toCalcPokemon(battle: any, p: any, attacking: boolean, viewer?: number, mega?: string) {
  const item = p.getItem();
  const known = knownStats(battle, p, viewer);
  const species = mega ? battle.dex.species.get(mega) : p.species;
  // Aegislash switches to Blade when it attacks; the calculator lists the two stances separately.
  const name = species.name === 'Aegislash' ? `Aegislash-${attacking ? 'Blade' : 'Shield'}` : species.name;
  return new calc.Pokemon(gen, name, {
    level: p.level,
    ability: mega ? species.abilities[0] : p.getAbility().name,
    item: item.exists ? item.name : undefined,
    nature: p.set.nature || 'Serious',
    evs: known.evs,
    boosts: {...p.boosts},
    status: p.status,
    curHP: known.hp,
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

export function damage(
  battle: any, attacker: any, defender: any, moveName: string, options: DamageOptions = {},
): DamageResult {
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
  const {viewer, megaAttacker} = options;
  const result = calc.calculate(gen, toCalcPokemon(battle, attacker, true, viewer, megaAttacker),
    toCalcPokemon(battle, defender, false, viewer), move, field);
  const defenderHP = knownStats(battle, defender, viewer).hp;
  const rolls = toRolls(result.damage);
  return {
    rolls,
    min: Math.min(...rolls),
    max: Math.max(...rolls),
    defenderHP,
    koChance: rolls.filter(r => r >= defenderHP).length / rolls.length,
  };
}

function toRolls(value: number | number[] | number[][]): number[] {
  if (typeof value === 'number') return [value];
  if (typeof value[0] === 'number') return value as number[];
  // One roll list per hit: add the matching rolls together.
  const hits = value as number[][];
  return hits[0].map((_, i) => hits.reduce((sum, hit) => sum + hit[i], 0));
}
