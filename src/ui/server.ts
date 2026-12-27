// Local page for playing against the bots. Usage: npm run ui   then open http://localhost:8080
import {appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync} from 'node:fs';
import {createServer, type IncomingMessage} from 'node:http';
import {BOTS} from '../bots/index.ts';
import {loadPool} from '../data/pool.ts';
import {loadTeam} from '../engine/team.ts';
import {Game, publicLog} from './game.ts';
import {saveGame} from './transcript.ts';

const PORT = Number(process.env.PORT ?? 8080);
const pool = existsSync('data/teams.json') ? loadPool().sort((a, b) => a.bestPlacing - b.bestPlacing || b.wins - a.wins) : [];
let game: Game | null = null;

function teamOptions() {
  const files = readdirSync('teams').filter(f => f.endsWith('.txt')).map(f => ({id: f, name: f.replace('.txt', '')}));
  const random = pool.length ? [{id: 'random', name: `Random tournament team (${pool.length})`}] : [];
  const winners = pool.filter(t => t.bestPlacing === 1).slice(0, 40).map(t => ({
    id: `pool:${pool.indexOf(t)}`, name: `1st place ${t.wins}-${t.losses}: ${t.team.map(s => s.species).join(', ')}`,
  }));
  return [...files, ...random, ...winners];
}

function team(id: string): any[] {
  if (id === 'random' && pool.length) return pool[Math.floor(Math.random() * pool.length)].team;
  if (id.startsWith('pool:') && pool[Number(id.slice(5))]) return pool[Number(id.slice(5))].team;
  if (teamOptions().some(t => t.id === id)) return loadTeam(`teams/${id}`);
  throw new Error('Unknown team');
}

function replayPage(log: string[]): string {
  const safe = log.join('\n').replaceAll('</', '<\\/');
  return `<!DOCTYPE html><meta charset="utf-8"><title>Replay</title>
<div class="wrapper replay-wrapper"><div class="battle"></div><div class="battle-log"></div>
<div class="replay-controls"></div><div class="replay-controls-2"></div>
<script type="text/plain" class="battle-log-data">${safe}</script></div>
<script src="https://play.pokemonshowdown.com/js/replay-embed.js"></script>`;
}

async function body(request: IncomingMessage): Promise<any> {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 10_000) throw new Error('Request too large');
  }
  return JSON.parse(text || '{}');
}

createServer(async (request, response) => {
  const send = (status: number, type: string, content: string) => {
    response.writeHead(status, {'content-type': `${type}; charset=utf-8`});
    response.end(content);
  };
  const json = (value: unknown, status = 200) => send(status, 'application/json', JSON.stringify(value));
  try {
    // Refuse other host names and non-JSON posts, so that web pages you visit cannot drive the game.
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(request.headers.host ?? '')) return send(403, 'text/plain', 'Forbidden');
    if (request.method === 'POST' && request.headers['content-type'] !== 'application/json') {
      return send(415, 'text/plain', 'JSON only');
    }
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (path === '/') return send(200, 'text/html', readFileSync(new URL('page.html', import.meta.url), 'utf8'));
    if (path === '/api/setup') return json({teams: teamOptions(), bots: Object.keys(BOTS).reverse(), game: game?.view() ?? null});
    if (path === '/replay' && game) return send(200, 'text/html', replayPage(publicLog(game.battle.log)));
    if (path === '/api/new') {
      const {mine, theirs, bot} = await body(request);
      if (!BOTS[bot]) throw new Error('Unknown bot');
      game = new Game(team(mine), team(theirs), bot);
      return json(game.view());
    }
    if (path === '/api/choose' && game) {
      game.play(String((await body(request)).choice));
      saveGame(game);
      return json(game.view());
    }
    if (path === '/api/note' && game) {
      const {note} = await body(request);
      mkdirSync('logs', {recursive: true});
      // Saved with the full log so the position can be studied later.
      appendFileSync('logs/feedback.jsonl', JSON.stringify({
        time: new Date().toISOString(), bot: game.botName, turn: game.battle.turn,
        note: String(note), log: publicLog(game.battle.log), record: game.record,
      }) + '\n');
      return json({saved: true});
    }
    send(404, 'text/plain', 'Not found');
  } catch (error) {
    json({error: (error as Error).message}, 400);
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));
