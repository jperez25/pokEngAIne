import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

export interface PoolTeam {
  team: any[];
  /** How many tournament entries used exactly these species, items and moves. */
  entries: number;
  wins: number;
  losses: number;
  bestPlacing: number;
}

export function loadPool(path = 'data/teams.json'): PoolTeam[] {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Share of the pool held back to check teams that were tuned against the rest. */
const HOLDOUT = 0.25;

/** Decided by the six species alone, so variants of one team stay on the same side after a new scrape. */
function heldBack(team: any[]): boolean {
  const key = team.map(s => s.species).sort().join(',');
  return createHash('sha256').update(key).digest().readUInt32BE(0) / 2 ** 32 < HOLDOUT;
}

/** `train` to tune against, `holdout` to check the result, or `all`. */
export function poolPart(pool: PoolTeam[], part: string): PoolTeam[] {
  if (part === 'all') return pool;
  if (part !== 'train' && part !== 'holdout') throw new Error(`Unknown part ${part}. Choose from: train, holdout, all`);
  return pool.filter(t => heldBack(t.team) === (part === 'holdout'));
}
