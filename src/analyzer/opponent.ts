// What kind of team an opponent is, read from its team sheet.
import {PS} from '../engine/ps.ts';
import type {Opponent} from './report.ts';

const BY_MOVE: Record<string, string> = {
  tailwind: 'Tailwind', trickroom: 'Trick Room', perishsong: 'Perish Song', raindance: 'Rain', sunnyday: 'Sun',
};
const BY_ABILITY: Record<string, string> = {drizzle: 'Rain', drought: 'Sun', sandstream: 'Sand', snowwarning: 'Snow'};

export function describe(team: any[]): Opponent {
  const styles = new Set<string>();
  for (const set of team) {
    for (const move of set.moves) {
      const style = BY_MOVE[PS.toID(move)];
      if (style) styles.add(style);
    }
    // A Mega Stone holder also gets its Mega form's ability.
    const stone = PS.Dex.items.get(set.item).megaStone;
    const forms: string[] = stone ? Object.values(stone) : [];
    for (const ability of [set.ability, ...forms.map(f => PS.Dex.species.get(f).abilities[0])]) {
      const style = BY_ABILITY[PS.toID(ability)];
      if (style) styles.add(style);
    }
  }
  return {species: team.map(s => s.species), styles: [...styles]};
}
