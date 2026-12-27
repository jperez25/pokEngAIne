import {readFileSync} from 'node:fs';
import {PS, FORMAT} from './ps.ts';

/** Reads a Showdown paste and throws if it is illegal in the current format. EVs are Stat Points. */
export function loadTeam(path: string): any[] {
  const team = PS.Teams.import(readFileSync(path, 'utf8'));
  if (!team?.length) throw new Error(`${path}: no Pokemon found`);
  const problems = new PS.TeamValidator(FORMAT).validateTeam(team);
  if (problems) throw new Error(`${path}:\n  ${problems.join('\n  ')}`);
  return team;
}
