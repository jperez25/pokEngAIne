import {PS, State, FORMAT} from './ps.ts';
import {legalChoices} from './choices.ts';
import type {Bot} from '../bots/types.ts';

export type Seed = [number, number, number, number];

export function createBattle(teams: [any[], any[]], seed: Seed, names: [string, string] = ['P1', 'P2']): any {
  const battle = new PS.Battle({formatid: FORMAT, seed: seed.join(',')});
  // Teams are copied because the simulator mutates the sets it is given.
  battle.setPlayer('p1', {name: names[0], team: structuredClone(teams[0])});
  battle.setPlayer('p2', {name: names[1], team: structuredClone(teams[1])});
  return battle;
}

/** Serialized once so that many copies can be made from it cheaply. */
export function snapshotBattle(battle: any): string {
  return JSON.stringify(State.serializeBattle(battle));
}

/** Independent copy for look-ahead. The new seed stops a bot from foreseeing the real game's dice. */
export function restoreBattle(snapshot: string, seed: Seed): any {
  const copy = State.deserializeBattle(snapshot);
  copy.restart(() => {});
  copy.prng = new PS.PRNG(seed.join(','));
  return copy;
}

export function cloneBattle(battle: any, seed: Seed): any {
  // The JSON round trip matters: the serialized object still shares arrays such as the log.
  return restoreBattle(snapshotBattle(battle), seed);
}

export interface GameResult {
  winner: 0 | 1 | null;
  turns: number;
  log: string[];
  choices: [string[], string[]];
}

export function playGame(battle: any, bots: [Bot, Bot], maxTurns = 300): GameResult {
  const choices: [string[], string[]] = [[], []];
  while (!battle.ended && battle.turn <= maxTurns) {
    // Both sides decide from the same position before either choice is submitted.
    const picks = [0, 1].map(i => {
      const legal = legalChoices(battle, i);
      return legal.length ? {i, legal, choice: bots[i].choose(battle, i, legal)} : null;
    });
    if (!picks.some(Boolean)) throw new Error(`Stuck on turn ${battle.turn}: no side can act`);
    for (const pick of picks) {
      if (!pick) continue;
      let {legal, choice} = pick;
      // Showdown can reject a choice after revealing hidden trapping or disabling; ask again.
      while (!battle.choose(battle.sides[pick.i].id, choice)) {
        const error = battle.sides[pick.i].choice.error;
        legal = legal.filter(c => c !== choice);
        if (!legal.length) throw new Error(`No accepted choice on turn ${battle.turn}: ${error}`);
        battle.sides[pick.i].clearChoice();
        choice = bots[pick.i].choose(battle, pick.i, legal);
      }
      choices[pick.i].push(choice);
    }
  }
  const winner = !battle.winner ? null : battle.winner === battle.sides[0].name ? 0 : 1;
  return {winner, turns: battle.turn, log: [...battle.log], choices};
}
