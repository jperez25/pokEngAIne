// One human-against-bot game, described only with what the human player is allowed to see.
import {createBattle, type Seed} from '../engine/battle.ts';
import {legalChoices} from '../engine/choices.ts';
import {BOTS} from '../bots/index.ts';
import type {Bot} from '../bots/types.ts';
import {parseChoice, type Action} from '../bots/view.ts';
import {revealed} from '../bots/imagine.ts';

/** The log as a spectator sees it: Showdown writes each private line followed by its public form. */
export function publicLog(log: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < log.length; i++) {
    if (log[i].startsWith('|split|')) {
      out.push(log[i + 2]);
      i += 2;
    } else if (!log[i].startsWith('|t:|')) {
      out.push(log[i]);
    }
  }
  return out;
}

export class Game {
  battle: any;
  bot: Bot;
  botName: string;

  constructor(mine: any[], theirs: any[], botName: string) {
    const seed = [0, 0, 0, 0].map(() => Math.floor(Math.random() * 65536)) as Seed;
    this.battle = createBattle([mine, theirs], seed, ['You', `Bot (${botName})`]);
    this.bot = BOTS[botName](seed[0]);
    this.botName = botName;
    this.advance();
  }

  /** Lets the bot act alone when the human has nothing to decide. */
  advance() {
    while (!this.battle.ended && !legalChoices(this.battle, 0).length) {
      if (!this.submitBot()) throw new Error('Neither side can act');
    }
  }

  submitBot(): boolean {
    let legal = legalChoices(this.battle, 1);
    while (legal.length) {
      const choice = this.bot.choose(this.battle, 1, legal);
      if (this.battle.choose('p2', choice)) return true;
      legal = legal.filter(c => c !== choice);
      this.battle.p2.clearChoice();
    }
    return false;
  }

  play(choice: string) {
    if (!legalChoices(this.battle, 0).includes(choice)) throw new Error('That choice is not available');
    // The bot decides from the same position, before it can see your choice.
    const botLegal = legalChoices(this.battle, 1);
    const botChoice = botLegal.length ? this.bot.choose(this.battle, 1, botLegal) : null;
    if (!this.battle.choose('p1', choice)) {
      const error = this.battle.p1.choice.error;
      this.battle.p1.clearChoice();
      throw new Error(error || 'The game rejected that choice');
    }
    if (botChoice && !this.battle.choose('p2', botChoice)) {
      this.battle.p2.clearChoice();
      this.submitBot();
    }
    this.advance();
  }

  view() {
    const battle = this.battle;
    const legal = legalChoices(battle, 0);
    const request = battle.p1.activeRequest;
    const parts = legal.map(c => c.split(', '));
    const phase = battle.ended ? 'over' : request.teamPreview ? 'preview' : request.forceSwitch ? 'switch' : 'move';
    const slots = phase === 'move' || phase === 'switch'
      ? parts[0].map((_, slot) => [...new Set(parts.map(p => p[slot]))]
        .map(value => ({value, label: this.label(slot, value)})))
      : [];
    return {
      phase, slots, legal: phase === 'preview' ? [] : legal,
      turn: battle.turn,
      winner: battle.ended ? battle.winner || 'Tie' : null,
      weather: battle.field.weather, terrain: battle.field.terrain,
      trickRoom: !!battle.field.pseudoWeather.trickroom,
      sides: [this.sideView(0), this.sideView(1)],
      log: publicLog(battle.log),
    };
  }

  private sideView(side: number) {
    const own = this.battle.sides[side];
    const mine = side === 0;
    const started = this.battle.turn > 0;
    // All six of the opponent's stay listed, so the page never shows which two were left behind.
    const rows = mine ? own.pokemon.map((p: any) => ({set: p.set, p})) : own.team.map((set: any) => ({
      set, p: own.pokemon.find((p: any) => p.set.species === set.species && revealed(p)),
    }));
    return {
      conditions: Object.keys(own.sideConditions),
      pokemon: rows.map(({set, p}: any) => {
        const dex = this.battle.dex;
        const item = p ? p.item : set.item;
        return {
          species: p ? p.species.name : set.species,
          active: !!p && p.isActive && !p.fainted,
          hp: p && started ? Math.ceil((100 * p.hp) / p.maxhp) : 100,
          exact: mine ? `${p.hp}/${p.maxhp}` : '',
          unseen: !mine && !p && started,
          status: p?.status ?? '',
          boosts: p?.isActive ? Object.entries(p.boosts).filter(([, v]) => v).map(([k, v]) => `${k} ${Number(v) > 0 ? '+' : ''}${v}`) : [],
          item: item ? dex.items.get(item).name : '',
          ability: dex.abilities.get(p ? p.ability : set.ability).name,
          nature: set.nature,
          moves: set.moves.map((m: string) => dex.moves.get(m).name),
        };
      }),
    };
  }

  private label(slot: number, value: string): string {
    if (value === 'pass') return 'No action';
    const action: Action = parseChoice(this.battle, 0, Array(slot).fill('pass').concat(value).join(', '))[slot];
    if (action.kind === 'switch') return `Switch to ${action.pokemon.species.name}`;
    if (action.kind !== 'move') return value;
    const target = action.target > 0 ? this.battle.p2.active[action.target - 1] : this.battle.p1.active[-action.target - 1];
    const aim = action.target ? ` → ${action.target < 0 ? 'ally ' : ''}${target?.species.name ?? 'empty slot'}` : '';
    return `${action.mega ? 'Mega Evolve + ' : ''}${action.move.name}${aim}`;
  }
}
