// Every game played on the page is saved twice: a readable transcript for people, and a JSON record
// for bots and tools with the same public events plus what is needed to replay the game exactly.
import {mkdirSync, writeFileSync} from 'node:fs';
import {publicLog, type Game} from './game.ts';

/** `you` is the side called "Your". */
export function transcript(log: string[], you: 'p1' | 'p2' = 'p1'): string {
  const who = (s: string) => s.replace(/^(p[12])[ab]?: /, (_, side) => (side === you ? 'Your ' : 'Foe '));
  const out: string[] = [];
  for (const line of log) {
    const [, kind, a = '', b = '', c = ''] = line.split('|');
    const hp = (s: string) => (s === '0 fnt' ? 'knocked out' : `${s.replace('/100', '%')} HP left`);
    const text: Record<string, () => string> = {
      turn: () => `\nTurn ${a}`,
      move: () => `${who(a)} used ${b}${c && c !== a ? ` on ${who(c)}` : ''}`,
      switch: () => `${who(a)} switched in`,
      drag: () => `${who(a)} was dragged in`,
      '-damage': () => `  ${who(a)}: ${hp(b)}`,
      '-heal': () => `  ${who(a)} healed: ${hp(b)}`,
      faint: () => `${who(a)} fainted`,
      '-status': () => `  ${who(a)} is now ${b}`,
      '-boost': () => `  ${who(a)}: ${b} +${c}`,
      '-unboost': () => `  ${who(a)}: ${b} -${c}`,
      '-supereffective': () => '  Super effective',
      '-resisted': () => '  Not very effective',
      '-crit': () => '  Critical hit',
      '-miss': () => `  ${who(a)} missed`,
      '-fail': () => '  It failed',
      '-immune': () => `  ${who(a)} is immune`,
      cant: () => `${who(a)} could not move (${b})`,
      '-mega': () => `${who(a)} Mega Evolved`,
      '-weather': () => (line.includes('[upkeep]') ? '' : `  Weather: ${a}`),
      '-fieldstart': () => `  ${a} started`,
      '-fieldend': () => `  ${a} ended`,
      '-sidestart': () => `  ${b} on ${a.startsWith(you) ? 'your' : 'the foe'} side`,
      '-ability': () => `  ${who(a)}'s ${b}`,
      '-enditem': () => `  ${who(a)} used up ${b}`,
      win: () => `\n${a === you.toUpperCase() ? 'You' : a === 'P1' || a === 'P2' ? 'The foe' : a} won`,
    };
    const described = text[kind]?.();
    if (described) out.push(described);
  }
  return out.join('\n').trim() + '\n';
}

export function saveGame(game: Game, directory = 'logs/games') {
  mkdirSync(directory, {recursive: true});
  const events = publicLog(game.battle.log);
  writeFileSync(`${directory}/${game.id}.txt`, transcript(events));
  writeFileSync(`${directory}/${game.id}.json`, JSON.stringify({
    bot: game.botName, winner: game.battle.ended ? game.battle.winner || 'Tie' : null, events, ...game.record,
  }));
}
