// Adds up game records and writes the compact report.
import {summarize} from '../bench/stats.ts';
import type {GameRecord} from './record.ts';

export interface Matchup {
  /** Place of the opposing team in the pool. */
  opponent: number;
  games: GameRecord[];
  errors: string[];
}

export interface Opponent {
  species: string[];
  styles: string[];
}

/** Fewest games before a row is shown. */
const MIN_GAMES = 30;

const percent = (x: number) => `${(100 * x).toFixed(0)}%`;

/** Win rate with its margin. Games of one matchup are not independent, so margins are slightly narrow. */
function rate(games: GameRecord[]): string {
  if (games.length < MIN_GAMES) return '-';
  const {rate, margin} = summarize(games.map(g => g.score));
  return `${percent(rate)} ± ${(100 * margin).toFixed(0)}`;
}

const table = (head: string[], rows: (string | number)[][]) =>
  [head, head.map(() => '---'), ...rows].map(r => `| ${r.join(' | ')} |`).join('\n');

/** Groups games by one or more labels each, and keeps groups with enough games. */
function group<T>(items: T[], labels: (item: T) => string[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    for (const label of labels(item)) (groups.get(label) ?? groups.set(label, []).get(label)!).push(item);
  }
  return [...groups].filter(([, list]) => list.length >= MIN_GAMES);
}

const score = (games: GameRecord[]) => games.reduce((sum, g) => sum + g.score, 0) / games.length;

export function report(names: string[], matchups: Matchup[], opponents: Opponent[], note: string): string {
  const games = matchups.flatMap(m => m.games.map(g => ({...g, opponent: opponents[m.opponent]})));
  const overall = summarize(matchups.map(m => (m.games.length ? score(m.games) : null)));
  const errors = matchups.flatMap(m => m.errors);

  const mons = names.map((name, i) => {
    const brought = games.filter(g => g.brought.includes(i));
    const per = (value: (g: GameRecord) => number) =>
      (brought.length ? brought.reduce((sum, g) => sum + value(g), 0) / brought.length : 0).toFixed(2);
    return [
      name, percent(brought.length / games.length), percent(brought.filter(g => g.brought.indexOf(i) < 2).length / games.length),
      rate(brought), rate(games.filter(g => !g.brought.includes(i))),
      per(g => g.mons[i].damage), per(g => g.mons[i].kos), per(g => Number(g.mons[i].fainted)), per(g => g.mons[i].support),
    ];
  });

  const moves = names.map((name, i) => {
    const uses = new Map<string, number>();
    for (const g of games) for (const [move, n] of Object.entries(g.mons[i].moves)) uses.set(move, (uses.get(move) ?? 0) + n);
    const total = [...uses.values()].reduce((a, b) => a + b, 0);
    return `- ${name}: ${[...uses].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${percent(n / total)}`).join(', ') || 'none'}`;
  });

  const pairs = (title: string, labels: (g: GameRecord) => string) => {
    const rows = group(games, g => [labels(g)]).sort((a, b) => b[1].length - a[1].length).slice(0, 8)
      .map(([label, list]) => [label, percent(list.length / games.length), rate(list)]);
    return `## ${title}\n\n${rows.length ? table([title, 'Used', 'Win rate'], rows) : `None reached ${MIN_GAMES} games.`}`;
  };
  const named = (places: number[]) => [...places].sort((a, b) => a - b).map(i => names[i]).join(' + ');

  const styles = group(games, g => (g as typeof games[number]).opponent.styles)
    .sort((a, b) => score(a[1]) - score(b[1])).map(([style, list]) => [style, list.length, rate(list)]);
  const foes = group(games, g => (g as typeof games[number]).opponent.species).sort((a, b) => score(a[1]) - score(b[1]));
  const foeRows = (list: typeof foes) => table(['Opposing Pokemon', 'Games', 'Win rate'], list.map(([s, g]) => [s, g.length, rate(g)]));
  const shown = Math.min(10, Math.floor(foes.length / 2));

  return `# Team analysis

${note}

Win rate: ${(100 * overall.rate).toFixed(1)}% ± ${(100 * overall.margin).toFixed(1)} over ${games.length} games, ${(games.reduce((s, g) => s + g.turns, 0) / games.length).toFixed(1)} turns on average.${errors.length ? `\n\n${errors.length} games failed. First:\n\n${errors[0]}` : ''}

How to read this: the win rates are what the bot achieves, not what a good player would. The bot picks who to bring by matchup, so "brought" against "left home" is not a fair comparison on its own. With many rows, a few will look unusual by luck. A dash means fewer than ${MIN_GAMES} games.

## Pokemon

Damage (in foe HP bars), KOs, faints and support actions are per game brought.

${table(['Pokemon', 'Brought', 'Led', 'Win brought', 'Win left home', 'Damage', 'KOs', 'Faints', 'Support'], mons)}

## Moves used

${moves.join('\n')}

${pairs('Leads', g => named(g.brought.slice(0, 2)))}

${pairs('Four brought', g => named(g.brought))}

## Against styles (worst first)

${styles.length ? table(['Style', 'Games', 'Win rate'], styles) : `None reached ${MIN_GAMES} games.`}

## Hardest opposing Pokemon

${shown ? foeRows(foes.slice(0, shown)) : `Not enough games.`}

## Easiest opposing Pokemon

${shown ? foeRows(foes.slice(-shown).reverse()) : `Not enough games.`}
`;
}
