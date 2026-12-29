import type {Bot} from './types.ts';
import {randomBot} from './random.ts';
import {maxDamageBot} from './max-damage.ts';
import {heuristicBot} from './heuristic.ts';
import {searchBot} from './search.ts';
import {worldsBot} from './worlds.ts';
import {deepBot} from './deep.ts';
import {searchBot as search1} from '../bots-1.0/search.ts';
import {searchBot as search2} from '../bots-2.0/search.ts';

export const BOTS: Record<string, (seed: number) => Bot> = {
  random: randomBot,
  'max-damage': maxDamageBot,
  heuristic: heuristicBot,
  'search_1.0': search1,
  'search_2.0': search2,
  'search_3.0': searchBot,
  'search_worlds': seed => worldsBot(seed),
  'search_deep': seed => deepBot(seed),
};
