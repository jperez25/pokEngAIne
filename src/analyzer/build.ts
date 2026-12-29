// Candidate teams around one Pokemon, from tournament teams: real ones that use it, and new ones put
// together from the partners it is most often seen with. Which is best is left to the simulator.
import type {PoolTeam} from '../data/pool.ts';
import {PS} from '../engine/ps.ts';
import {checkTeam} from '../engine/team.ts';

export interface Candidate {
  team: any[];
  /** Where it came from, for the printed list. */
  source: string;
}

const id = (text: string) => PS.toID(text);
const sixKey = (team: any[]) => team.map(s => id(s.species)).sort().join(',');
const find = (team: any[], species: string) => team.findIndex(s => id(s.species) === id(species));

/** Tournament win rate, pulled towards even for teams with few games. */
const record = (t: PoolTeam) => (t.wins + 5) / (t.wins + t.losses + 10);

/** A copy of the team if it is legal, else null. */
function legal(team: any[]): any[] | null {
  const copy = structuredClone(team);
  return checkTeam(copy) ? null : copy;
}

/** The set with its most common item, moves and nature together, weighted by tournament entries. */
function commonSet(teams: PoolTeam[], species: string): any {
  const seen = new Map<string, {set: any; entries: number}>();
  for (const t of teams) {
    const set = t.team[find(t.team, species)];
    if (!set) continue;
    const key = [set.item, set.ability, set.nature, ...[...set.moves].sort()].join('|');
    const found = seen.get(key) ?? {set, entries: 0};
    found.entries += t.entries;
    seen.set(key, found);
  }
  return [...seen.values()].sort((a, b) => b.entries - a.entries)[0]?.set;
}

/** Pokemon seen in these teams, most used first, with the share of entries that have them. */
export function partners(teams: PoolTeam[], species: string): {species: string; share: number}[] {
  const counts = new Map<string, number>();
  let total = 0;
  for (const t of teams) {
    if (find(t.team, species) < 0) continue;
    total += t.entries;
    for (const s of t.team) if (id(s.species) !== id(species)) counts.set(s.species, (counts.get(s.species) ?? 0) + t.entries);
  }
  return [...counts].map(([species, n]) => ({species, share: n / total})).sort((a, b) => b.share - a.share);
}

/** Starts from the central Pokemon and `first`, then keeps adding whoever is most often seen with those chosen. */
function assemble(pool: PoolTeam[], core: any, first: string): any[] | null {
  const team = [core];
  const own = pool.filter(t => find(t.team, core.species) >= 0);
  const shares = new Map<string, Map<string, number>>();
  const shareWith = (member: string) => {
    if (!shares.has(member)) shares.set(member, new Map(partners(own, member).map(p => [p.species, p.share])));
    return shares.get(member)!;
  };
  const tryAdd = (species: string) => {
    // Its usual set next to the central Pokemon, or its usual set anywhere if that one clashes.
    for (const teams of [own, pool]) {
      const set = commonSet(teams, species);
      if (!set || team.some(s => s.item && id(s.item) === id(set.item))) continue;
      if (PS.Dex.species.get(species).num === PS.Dex.species.get(core.species).num) continue;
      if (team.some(s => PS.Dex.species.get(s.species).num === PS.Dex.species.get(species).num)) continue;
      team.push(set);
      return;
    }
  };
  tryAdd(first);
  const options = partners(own, core.species);
  while (team.length < 6) {
    const score = (species: string) => team.reduce((sum, s) => sum + (shareWith(s.species).get(species) ?? 0), 0);
    const before = team.length;
    for (const {species} of [...options].sort((a, b) => score(b.species) - score(a.species))) {
      if (find(team, species) < 0) tryAdd(species);
      if (team.length > before) break;
    }
    if (team.length === before) return null;
  }
  return legal(team);
}

/**
 * Up to `count` legal teams with six different line-ups. `own` is a set to use for the central Pokemon
 * in place of the tournament ones; a Pokemon that no pool team uses needs one.
 */
export function candidates(pool: PoolTeam[], species: string, count: number, own?: any): Candidate[] {
  const using = pool.filter(t => find(t.team, species) >= 0).sort((a, b) => record(b) - record(a));
  const result: Candidate[] = [];
  const lineups = new Set<string>();
  const add = (team: any[] | null, source: string) => {
    if (!team || result.length >= count || lineups.has(sixKey(team))) return;
    lineups.add(sixKey(team));
    result.push({team, source});
  };
  const withOwn = (team: any[], slot: number) => legal(team.map((s, i) => (i === slot ? own : s)));
  const fromRecord = (t: PoolTeam) => `tournament team, ${t.wins}-${t.losses}`;

  if (!using.length) {
    if (!own) throw new Error(`No tournament team uses ${species}. Give its set as a file instead of its name.`);
    // Nobody to learn partners from, so try it in each place of the teams with the best records.
    for (const t of [...pool].sort((a, b) => record(b) - record(a))) {
      for (let slot = 0; slot < 6; slot++) add(withOwn(t.team, slot), `${fromRecord(t)}, ${t.team[slot].species} replaced`);
      if (result.length >= count) break;
    }
    return result;
  }

  // Up to a third are new combinations; real teams fill the rest.
  const core = own ?? commonSet(using, species);
  for (const partner of partners(using, species)) {
    if (result.length >= Math.ceil(count / 3)) break;
    add(assemble(pool, core, partner.species), `built from common partners, starting with ${partner.species}`);
  }
  for (const t of using) add(own ? withOwn(t.team, find(t.team, species)) : legal(t.team), fromRecord(t));
  return result;
}
