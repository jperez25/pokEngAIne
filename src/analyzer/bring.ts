// Forces chosen Pokemon into the four, to measure a team member the bot would normally leave home.
import type {Bot} from '../bots/types.ts';

/** `places` are positions in the team, counted from 0. The bot still picks the rest and the leads. */
export function alwaysBring(bot: Bot, places: number[]): Bot {
  return {
    name: bot.name,
    choose(battle, side, legal) {
      if (!battle.sides[side].activeRequest.teamPreview) return bot.choose(battle, side, legal);
      return bot.choose(battle, side, legal.filter(choice => places.every(p => choice.split(' ')[1].includes(String(p + 1)))));
    },
  };
}
