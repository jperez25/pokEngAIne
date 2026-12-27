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
