// Searches Stat Points and natures by damage math against the most common opposing sets. For each spread:
// how often the Pokemon moves first, gets a one-hit knockout with its best move, and survives their best hit.
// Fields are neutral apart from the Pokemon's own Grassy Terrain, and Intimidate is ignored.
import {createRequire} from 'node:module';
import type {PoolTeam} from '../data/pool.ts';
import {guessSpread} from '../data/spread.ts';
import {PS, FORMAT} from '../engine/ps.ts';

const require = createRequire(import.meta.url);
const calc: any = require('../../vendor/damage-calc/calc/dist/index.js');
const gen = calc.Generations.get(0); // 0 is Champions
const dex = PS.Dex.forFormat(FORMAT);

export interface Foe {
  /** How many pool teams run this species with this item. */
  weight: number;
  set: any;
  evs: Record<string, number>;
}

export interface Spread {
  nature: string;
  evs: Record<string, number>;
  /** Weighted shares from 0 to 1. */
  first: number;
  ko: number;
  survive: number;
}

/** The most used species and item pairs, each as its most common set. */
export function commonFoes(pool: PoolTeam[], limit = 40): Foe[] {
  const seen = new Map<string, {weight: number; sets: Map<string, {n: number; set: any}>}>();
  for (const {team} of pool) {
    for (const set of team) {
      const key = `${set.species}|${set.item}`;
      const entry = seen.get(key) ?? seen.set(key, {weight: 0, sets: new Map()}).get(key)!;
      entry.weight++;
      const version = `${set.nature}|${[...set.moves].sort()}`;
      (entry.sets.get(version) ?? entry.sets.set(version, {n: 0, set}).get(version)!).n++;
    }
  }
  return [...seen.values()].sort((a, b) => b.weight - a.weight).slice(0, limit).map(({weight, sets}) => {
    const set = [...sets.values()].sort((a, b) => b.n - a.n)[0].set;
    return {weight, set, evs: guessSpread(set.species, set.nature, set.moves)};
  });
}

/** The form a set fights in, Mega Evolved if it holds its stone. */
function form(set: any): {name: string; ability: string} {
  const stone = dex.items.get(set.item).megaStone;
  const mega = stone && Object.entries(stone).find(([from]) => from === set.species)?.[1] as string | undefined;
  if (mega) return {name: mega, ability: dex.species.get(mega).abilities[0]};
  return {name: set.species === 'Aegislash' ? 'Aegislash-Blade' : set.species, ability: set.ability};
}

function pokemon(set: any, evs: Record<string, number>, nature: string, extra = {}) {
  const {name, ability} = form(set);
  return new calc.Pokemon(gen, name, {level: 50, ability, item: set.item || undefined, nature, evs, ...extra});
}

function rolls(damage: any): number[] {
  if (typeof damage === 'number') return [damage];
  if (typeof damage[0] === 'number') return damage;
  return damage[0].map((_: number, i: number) => damage.reduce((sum: number, hit: number[]) => sum + hit[i], 0));
}

const attacks = (set: any): any[] => set.moves.map((m: string) => dex.moves.get(m)).filter((m: any) => m.category !== 'Status');

/** Even point values only, which keeps the search small. */
const STEPS = Array.from({length: 17}, (_, i) => i * 2);
const ZERO = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};

/**
 * The Pokemon's spread now, the best one that is no worse on any of the three, and the one with the highest
 * sum of the three. The sum weighs them equally, which is crude: confirm a spread in games.
 */
export function searchSpreads(me: any, foes: Foe[]): {now: Spread; noLoss: Spread | null; best: Spread} {
  const total = foes.reduce((sum, f) => sum + f.weight, 0);
  const share = (value: (foe: Foe, i: number) => number) => foes.reduce((sum, f, i) => sum + f.weight * value(f, i), 0) / total;
  // Toxic Boost counts as active, since the Toxic Orb starts it after one turn.
  const status = me.ability === 'Toxic Boost' ? {status: 'tox'} : {};
  const neutral = new calc.Field({gameType: 'Doubles'});
  const attacking = me.ability === 'Grassy Surge' ? new calc.Field({gameType: 'Doubles', terrain: 'Grassy'}) : neutral;
  // Fake Out is for the flinch, not the knockout.
  const moves = attacks(me).filter(m => m.id !== 'fakeout');
  const physical = moves.filter(m => m.category === 'Physical').length * 2 >= moves.length;
  const offense = physical ? 'atk' : 'spa';
  const unused = physical ? 'spa' : 'atk';
  const natures: string[] = [...new Set<string>([me.nature, ...dex.natures.all()
    .filter((n: any) => (n.plus && n.minus === unused) || (n.plus === offense && ['spe', 'def', 'spd'].includes(n.minus)))
    .map((n: any) => n.name)])];

  const measure = (nature: string) => {
    const ko = STEPS.map(points => share(({set, evs}) => {
      if (set.item === 'Focus Sash') return 0;
      const mine = pokemon(me, {...ZERO, [offense]: points}, nature, status);
      const foe = pokemon(set, evs, set.nature);
      return Math.max(0, ...moves.map(move => {
        const hits = rolls(calc.calculate(gen, mine, foe, new calc.Move(gen, move.name), attacking).damage);
        return hits.filter(hit => hit >= foe.maxHP()).length / hits.length;
      }));
    }));
    const first = STEPS.map(points => {
      const speed = pokemon(me, {...ZERO, spe: points}, nature).stats.spe;
      return share(({set, evs}) => {
        const theirs = pokemon(set, evs, set.nature).stats.spe;
        return speed > theirs ? 1 : speed === theirs ? 0.5 : 0;
      });
    });
    // Damage taken depends on the defense but not on HP, so it is worked out once per defense value.
    const taken = STEPS.map(points => foes.map(({set, evs}) => {
      const mine = pokemon(me, {...ZERO, def: points, spd: points}, nature, status);
      const foe = pokemon(set, evs, set.nature);
      return attacks(set).map(move => ({
        physical: move.category === 'Physical',
        hits: rolls(calc.calculate(gen, foe, mine, new calc.Move(gen, move.name), neutral).damage),
      }));
    }));
    const baseHP = pokemon(me, ZERO, nature).maxHP();
    const cache = new Map<number, number>();
    const survive = (hp: number, def: number, spd: number) => {
      const key = hp * 10000 + def * 100 + spd;
      let value = cache.get(key);
      if (value === undefined) {
        value = share((_, i) => {
          const physicalHits = taken[def / 2][i];
          const specialHits = taken[spd / 2][i];
          if (me.item === 'Focus Sash') return 1;
          return 1 - Math.max(0, ...physicalHits.map((move, j) => {
            const hits = move.physical ? move.hits : specialHits[j].hits;
            return hits.filter(hit => hit >= baseHP + hp).length / hits.length;
          }));
        });
        cache.set(key, value);
      }
      return value;
    };
    return (evs: Record<string, number>): Spread => ({
      nature, evs, first: first[evs.spe / 2], ko: ko[evs[offense] / 2], survive: survive(evs.hp, evs.def, evs.spd),
    });
  };

  const sum = (s: Spread) => s.first + s.ko + s.survive;
  const now = measure(me.nature)(me.evs);
  let noLoss: Spread | null = null;
  let best = now;
  for (const nature of natures) {
    const score = measure(nature);
    for (const off of STEPS) for (const spe of STEPS) for (const hp of STEPS) for (const def of STEPS) {
      const spd = 66 - off - spe - hp - def;
      if (spd < 0 || spd > 32 || spd % 2) continue;
      const spread = score({...ZERO, hp, def, spd, spe, [offense]: off});
      const slack = 1e-9;
      const holds = spread.first >= now.first - slack && spread.ko >= now.ko - slack && spread.survive >= now.survive - slack;
      if (holds && (!noLoss || sum(spread) > sum(noLoss))) noLoss = spread;
      if (sum(spread) > sum(best)) best = spread;
    }
  }
  return {now, noLoss, best};
}
