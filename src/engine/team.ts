import {readFileSync} from 'node:fs';
import {PS, FORMAT} from './ps.ts';

/**
 * Returns what makes a team illegal, or null. Team sheets may name a Mega's ability for the Pokemon
 * holding its stone; the validator accepts that and corrects its copy, so the correction is kept here.
 * Otherwise the Pokemon would have the ability before Mega Evolving.
 */
export function checkTeam(team: any[]): string[] | null {
  const checked = structuredClone(team);
  const problems = new PS.TeamValidator(FORMAT).validateTeam(checked);
  if (!problems) team.forEach((set, i) => (set.ability = checked[i].ability));
  return problems;
}

/** Reads a Showdown paste and throws if it is illegal in the current format. EVs are Stat Points. */
export function loadTeam(path: string): any[] {
  const team = PS.Teams.import(readFileSync(path, 'utf8'));
  if (!team?.length) throw new Error(`${path}: no Pokemon found`);
  const problems = new PS.TeamValidator(FORMAT).validateTeam(team);
  if (problems) throw new Error(`${path}:\n  ${problems.join('\n  ')}`);
  return team;
}
