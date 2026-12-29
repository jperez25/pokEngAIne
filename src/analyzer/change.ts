// One change to one Pokemon, written as "Zangoose: Protect -> Knock Off". The old value may be a move,
// the item or the ability.
import {PS, FORMAT} from '../engine/ps.ts';

export interface Change {
  species: string;
  from: string;
  to: string;
}

export const describeChange = (c: Change) => `${c.species}: ${c.from} -> ${c.to}`;

/** One change per line. Blank lines and lines starting with # are skipped. */
export function parseChanges(text: string): Change[] {
  return text.split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#')).map(line => {
    const match = line.match(/^(.+?):\s*(.+?)\s*->\s*(.+)$/);
    if (!match) throw new Error(`Cannot read "${line}". Write it as "Zangoose: Protect -> Knock Off".`);
    return {species: match[1], from: match[2], to: match[3]};
  });
}

/** A new team with the change made. Throws if it does not fit the team or is illegal. */
export function applyChange(team: any[], {species, from, to}: Change): any[] {
  const id = PS.toID;
  const next = structuredClone(team);
  const set = next.find(s => id(s.species) === id(species));
  if (!set) throw new Error(`${species} is not on the team`);
  const move = set.moves.findIndex((m: string) => id(m) === id(from));
  if (move >= 0) set.moves[move] = to;
  else if (id(set.item) === id(from)) set.item = to;
  else if (id(set.ability) === id(from)) set.ability = to;
  else throw new Error(`${set.species} has no move, item or ability called ${from}`);
  // The validator may rewrite the sets it checks, so it gets its own copy.
  const problems = new PS.TeamValidator(FORMAT).validateTeam(structuredClone(next));
  if (problems) throw new Error(problems.join(' '));
  return next;
}
