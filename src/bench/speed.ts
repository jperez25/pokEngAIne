/** Random Speed points, trading with HP first and then other stats to stay within 66. */
export function rerollSpeed(team: any[], random: () => number): any[] {
  return team.map(set => {
    const evs = {...set.evs};
    const next = Math.floor(random() * 33);
    evs.hp = Math.max(0, Math.min(32, evs.hp - (next - evs.spe)));
    evs.spe = next;
    for (const stat of ['def', 'spd', 'atk', 'spa']) {
      const over = Object.values<number>(evs).reduce((a, b) => a + b, 0) - 66;
      if (over > 0) evs[stat] = Math.max(0, evs[stat] - over);
    }
    return {...set, evs};
  });
}
