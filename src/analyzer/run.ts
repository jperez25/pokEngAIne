// Plays one team against the pool on every core. Which opponent and which battle each matchup gets depends
// only on the seed and its number, so two teams run with the same settings meet the same opponents.
import {availableParallelism} from 'node:os';
import {Worker} from 'node:worker_threads';
import type {Matchup} from './report.ts';
import type {Job} from './worker.ts';

/** Fills `into` in schedule order as matchups finish, so it can be read while the run is going. */
export async function playMatchups(job: Job, pairs: number, into: Matchup[] = []): Promise<Matchup[]> {
  let next = 0;
  await Promise.all(Array.from({length: Math.min(availableParallelism(), pairs)}, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {workerData: job});
    let pair = 0;
    const assign = () => worker.postMessage(next < pairs ? (pair = next++) : null);
    worker.on('message', (matchup: Matchup) => {
      into[pair] = matchup;
      assign();
    });
    worker.on('error', reject);
    worker.on('exit', () => resolve());
    assign();
  })));
  return into;
}

/** Places in the team of the Pokemon named in a comma-separated list, to be always brought. */
export function bringPlaces(team: any[], names?: string): number[] {
  const places = (names?.split(',') ?? []).map(name => {
    const place = team.findIndex(s => s.species.toLowerCase() === name.trim().toLowerCase());
    if (place < 0) throw new Error(`${name.trim()} is not on the team: ${team.map(s => s.species).join(', ')}`);
    return place;
  });
  if (places.length > 4) throw new Error('At most four can be brought.');
  return places;
}
