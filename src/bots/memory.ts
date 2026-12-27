// What the order of moves so far says about the opponent's Speed points. Everything is read from the
// battle log, which both players see, so nothing needs to be remembered between turns.
export type SpeedBounds = Map<string, Set<number>>; // Pokemon fullname -> Speed points still possible

/** These change the order in ways the log does not let us reconstruct, so their moves prove nothing. */
const ERRATIC_ITEMS = new Set(['quickclaw', 'custapberry', 'laggingtail', 'fullincense', 'ironball']);
const ERRATIC_ABILITIES = new Set([
  'stall', 'myceliummight', 'quickdraw', 'quickfeet', 'surgesurfer', 'protosynthesis', 'quarkdrive', 'slowstart',
  'galewings', 'triage', 'unburden',
]);
/** After one of these, the rest of the turn's order is not decided by Speed. */
const REORDERS = new Set(['afteryou', 'quash', 'instruct', 'round', 'firepledge', 'grasspledge', 'waterpledge']);
const DOUBLED_IN: Record<string, string> = {
  swiftswim: 'raindance', chlorophyll: 'sunnyday', sandrush: 'sandstorm', slushrush: 'snowscape',
};
const STATS = ['atk', 'def', 'spa', 'spd', 'spe'];

interface Mon {
  p: any;
  species: any;
  ability: string;
  boost: number;
  paralyzed: boolean;
  item: string;
  /** Its moves prove nothing until it switches (abilities traded unseen) or the turn ends (Encore). */
  unsure: '' | 'switch' | 'turn';
}

interface Mover {
  side: number;
  priority: number;
  trickRoom: boolean;
  mon: Mon;
  /** Every Pokemon's Speed in points, as things stood when this one moved. */
  speedAt: (other: Mon, points: number) => number;
}

export function speedBounds(battle: any, viewer: number): {bounds: SpeedBounds; contradictions: number} {
  const bounds: SpeedBounds = new Map();
  let contradictions = 0;
  const mons = new Map<string, Mon>();
  const fresh = (p: any): Mon => {
    const species = battle.dex.species.get(p.set.species);
    return {p, species, ability: battle.toID(p.set.ability), boost: 0, paralyzed: false, item: battle.toID(p.set.item), unsure: ''};
  };
  for (const side of battle.sides) for (const p of side.pokemon) mons.set(p.fullname, fresh(p));
  const find = (ident = '') => mons.get(ident.replace(/^(p[12])[a-d]?:/, '$1:'));
  // Illusion makes the log name the wrong Pokemon.
  const disguised = battle.sides.map((s: any) => s.pokemon.some((p: any) => battle.toID(p.set.ability) === 'illusion'));
  if (disguised.some(Boolean)) return {bounds, contradictions};
  // With one of these around, we cannot tell whether the weather is speeding anyone up.
  const suppressed = [...mons.values()].some(m => m.ability === 'cloudnine' || m.ability === 'airlock');

  const tailwind = [false, false];
  let trickRoom = false;
  let weather = '';
  let movers: Mover[] = [];
  let reordered = false;

  const speedNow = () => {
    const wind = [...tailwind];
    const sky = weather;
    const state = new Map([...mons].map(([name, m]) => [name, {...m}]));
    return (other: Mon, points: number) => {
      const m = state.get(other.p.fullname)!;
      const nature = battle.dex.natures.get(m.p.set.nature);
      let value = m.species.baseStats.spe + points + 20;
      if (nature.plus === 'spe') value = Math.floor(value * 1.1);
      if (nature.minus === 'spe') value = Math.floor(value * 0.9);
      value = Math.floor(value * (m.boost >= 0 ? (2 + m.boost) / 2 : 2 / (2 - m.boost)));
      if (DOUBLED_IN[m.ability] === sky) value *= 2;
      if (m.item === 'choicescarf') value = Math.floor(value * 1.5);
      if (wind[m.p.side.n]) value *= 2;
      if (m.paralyzed) value = Math.floor(value * 0.5);
      return value;
    };
  };

  /** `first` moved while `later` was still waiting, so it was at least as fast (or slower in Trick Room). */
  const learn = (first: Mover, later: Mon) => {
    const unknown = first.side === viewer ? later : first.mon;
    const known = first.side === viewer ? first.mon : later;
    const before = bounds.get(unknown.p.fullname) ?? new Set(Array.from({length: 33}, (_, i) => i));
    const target = first.speedAt(known, known.p.set.evs.spe);
    const unknownIsFirst = unknown === first.mon;
    const after = new Set([...before].filter(points => {
      const theirs = first.speedAt(unknown, points);
      const [a, b] = unknownIsFirst ? [theirs, target] : [target, theirs];
      return first.trickRoom ? a <= b : a >= b;
    }));
    // An impossible result means something was misread, so forget what we thought we knew.
    if (!after.size) {
      contradictions++;
      bounds.delete(unknown.p.fullname);
    } else {
      bounds.set(unknown.p.fullname, after);
    }
  };

  for (const line of battle.log as string[]) {
    const [, kind, a = '', b = '', c = ''] = line.split('|');
    const mon = find(a);
    switch (kind) {
      case 'turn':
        movers = [];
        reordered = false;
        for (const m of mons.values()) if (m.unsure === 'turn') m.unsure = '';
        break;
      case 'switch': case 'drag':
        if (mon) Object.assign(mon, {boost: 0, unsure: '', ability: mon.species.isMega ? mon.ability : battle.toID(mon.p.set.ability)});
        break;
      case 'detailschange': case '-formechange': {
        const species = battle.dex.species.get(b.split(',')[0]);
        if (mon && species.exists) {
          mon.species = species;
          if (species.isMega) mon.ability = battle.toID(species.abilities[0]);
        }
        break;
      }
      case '-ability': if (mon) mon.ability = battle.toID(b); break;
      case '-item': if (mon) mon.item = battle.toID(b); break;
      case '-enditem': if (mon) mon.item = ''; break;
      case '-start': if (mon && b === 'Encore') mon.unsure = 'turn'; break;
      case '-activate': {
        if (!b.includes('Skill Swap')) break;
        const other = find(line.split('[of] ')[1]);
        for (const m of [mon, other]) if (m) m.unsure = 'switch';
        break;
      }
      case '-boost': if (mon && b === 'spe') mon.boost = Math.min(6, mon.boost + Number(c)); break;
      case '-unboost': if (mon && b === 'spe') mon.boost = Math.max(-6, mon.boost - Number(c)); break;
      case '-setboost': if (mon && b === 'spe') mon.boost = Number(c); break;
      case '-clearboost': if (mon) mon.boost = 0; break;
      case '-clearallboost': for (const m of mons.values()) m.boost = 0; break;
      case '-clearnegativeboost': if (mon) mon.boost = Math.max(0, mon.boost); break;
      case '-clearpositiveboost': { const target = find(a); if (target) target.boost = Math.min(0, target.boost); break; }
      case '-invertboost': if (mon) mon.boost = -mon.boost; break;
      case '-copyboost': { const from = find(b); if (mon && from) mon.boost = from.boost; break; }
      case '-swapboost': {
        const other = find(b);
        if (mon && other && (!c || c.startsWith('[') || STATS.every(s => !c.includes(s)) || c.includes('spe'))) {
          [mon.boost, other.boost] = [other.boost, mon.boost];
        }
        break;
      }
      case '-status': if (mon && b === 'par') mon.paralyzed = true; break;
      case '-curestatus': if (mon && b === 'par') mon.paralyzed = false; break;
      case '-sidestart': case '-sideend':
        if (b.includes('Tailwind')) tailwind[a.startsWith('p1') ? 0 : 1] = kind === '-sidestart';
        break;
      case '-swapsideconditions': tailwind.reverse(); break;
      case '-fieldstart': case '-fieldend':
        if (a.includes('Trick Room')) trickRoom = kind === '-fieldstart';
        break;
      case '-weather': weather = a === 'none' ? '' : battle.toID(a); break;
      case 'move': {
        const move = battle.dex.moves.get(b);
        if (REORDERS.has(move.id)) reordered = true;
        // Moves called by another move or ability do not happen in the user's own turn.
        if (!mon || reordered || line.includes('[from]')) break;
        if (mon.unsure || ERRATIC_ABILITIES.has(mon.ability) || ERRATIC_ITEMS.has(mon.item)) break;
        if (suppressed && DOUBLED_IN[mon.ability]) break;
        if (move.id === 'grassyglide') break;
        const priority = move.priority + (mon.ability === 'prankster' && move.category === 'Status' ? 1 : 0);
        const side = mon.p.side.n;
        for (const first of movers) {
          if (first.side !== side && first.priority === priority) learn(first, mon);
        }
        movers.push({side, priority, trickRoom, mon, speedAt: speedNow()});
        break;
      }
    }
  }
  return {bounds, contradictions};
}
