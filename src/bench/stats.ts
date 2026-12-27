// Win rates from paired games, and the rule for stopping a benchmark early.

/** How often an early-stopping benchmark is checked, the final check included. */
export const LOOKS = 5;
/** Wider than the usual 1.96, so that LOOKS chances to be fooled add up to about 5% (Pocock). */
export const EARLY_Z = 2.413;

/**
 * Bot A's win rate and margin. Each score is the average of one matchup played with both team
 * assignments (null if both games failed). The matchup is the independent unit, not the game.
 */
export function summarize(scores: (number | null)[], z = 1.96): {rate: number; margin: number} {
  const played = scores.filter((s): s is number => s !== null);
  const n = played.length;
  const rate = n ? played.reduce((a, b) => a + b, 0) / n : 0.5;
  const variance = n > 1 ? played.reduce((a, s) => a + (s - rate) ** 2, 0) / (n - 1) : 0.25;
  return {rate, margin: n ? z * Math.sqrt(variance / n) : 0.5};
}

/** The numbers of matchups after which to check the result. */
export function checkpoints(pairs: number): number[] {
  return [...new Set(Array.from({length: LOOKS}, (_, i) => Math.ceil((pairs * (i + 1)) / LOOKS)))];
}

/** Is the difference clear enough to stop? */
export function decided(scores: (number | null)[]): boolean {
  const {rate, margin} = summarize(scores, EARLY_Z);
  return Math.abs(rate - 0.5) > margin;
}
