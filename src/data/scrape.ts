// Collects Regulation M-D tournament teams from the public Limitless API.
// Usage: npm run scrape   (responses are cached in data/raw, so reruns are cheap)
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {PS, FORMAT} from '../engine/ps.ts';
import {guessSpread} from './spread.ts';
import type {PoolTeam} from './pool.ts';

const API = 'https://play.limitlesstcg.com/api';
const SINCE = '2026-12-02'; // first day of Regulation M-D
const NAMES_MD = /\bM[-/ ]?D\b/i;
const OTHER_RULES = /\bUU\b|monocup|mono[- ]?type|off[- ]?meta|little cup|draft|random|ubers/i;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function get(path: string): Promise<any> {
  for (;;) {
    const response = await fetch(`${API}${path}`);
    // Header looks like: "50-in-5min"; r=48; t=258  (requests left; seconds to reset)
    const limit = response.headers.get('ratelimit') ?? '';
    const left = Number(/r=(\d+)/.exec(limit)?.[1] ?? 1);
    const reset = Number(/t=(\d+)/.exec(limit)?.[1] ?? 60);
    if (response.status === 429) {
      console.log(`rate limited, waiting ${reset}s`);
      await sleep((reset + 2) * 1000);
      continue;
    }
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    const body = await response.json();
    if (left <= 1) {
      console.log(`request quota used, waiting ${reset}s`);
      await sleep((reset + 2) * 1000);
    }
    return body;
  }
}

function toSet(entry: any) {
  const species = PS.Dex.species.get(entry.id).exists ? PS.Dex.species.get(entry.id) : PS.Dex.species.get(entry.name);
  const moves: string[] = entry.attacks ?? [];
  const nature = entry.nature || 'Serious';
  return {
    name: species.name, species: species.name, item: entry.item ?? '', ability: entry.ability ?? '',
    moves, nature, level: 50, evs: guessSpread(species.name, nature, moves),
  };
}

const validator = new PS.TeamValidator(FORMAT);
mkdirSync('data/raw', {recursive: true});

const tournaments = (await get('/tournaments?game=VGC&limit=1000'))
  .filter((t: any) => t.date >= SINCE && (t.format === 'M-D' || NAMES_MD.test(t.name)) && !OTHER_RULES.test(t.name))
  .sort((a: any, b: any) => b.players - a.players);
console.log(`${tournaments.length} M-D tournaments to read`);

const pool = new Map<string, PoolTeam>();
let rejected = 0;
for (const [index, tournament] of tournaments.entries()) {
  const cache = `data/raw/${tournament.id}.json`;
  if (!existsSync(cache)) writeFileSync(cache, JSON.stringify(await get(`/tournaments/${tournament.id}/standings`)));
  for (const entry of JSON.parse(readFileSync(cache, 'utf8'))) {
    if (entry.decklist?.length !== 6) continue;
    const team = entry.decklist.map(toSet);
    if (validator.validateTeam(structuredClone(team))) {
      rejected++;
      continue;
    }
    const key = team.map((s: any) => `${s.species}|${s.item}|${[...s.moves].sort()}`).sort().join(';');
    const found = pool.get(key) ?? {team, entries: 0, wins: 0, losses: 0, bestPlacing: Infinity};
    found.entries++;
    found.wins += entry.record?.wins ?? 0;
    found.losses += entry.record?.losses ?? 0;
    found.bestPlacing = Math.min(found.bestPlacing, entry.placing || Infinity);
    pool.set(key, found);
  }
  if (index % 10 === 9 || index === tournaments.length - 1) {
    writeFileSync('data/teams.json', JSON.stringify([...pool.values()]));
    console.log(`${index + 1}/${tournaments.length} tournaments, ${pool.size} distinct legal teams, ${rejected} rejected`);
  }
}
