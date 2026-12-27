import type {Bot} from './types.ts';

/** Small seeded generator so games can be replayed exactly. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomBot(seed: number): Bot {
  const random = seededRandom(seed);
  return {name: 'random', choose: (_battle, _side, legal) => legal[Math.floor(random() * legal.length)]};
}
