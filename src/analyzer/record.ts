// Turns one game's protocol log into what each Pokemon on the analyzed team did.

export interface MonGame {
  /** Damage to foes, counted in full HP bars. Only direct hits from moves. */
  damage: number;
  kos: number;
  fainted: boolean;
  /** Intimidate, speed control, redirection, Fake Out and Helping Hand. */
  support: number;
  moves: Record<string, number>;
}

export interface GameRecord {
  /** 1 win, 0 loss, 0.5 tie. */
  score: number;
  turns: number;
  /** Places in the team of the four brought, the two leads first. */
  brought: number[];
  mons: MonGame[];
  /** The public events, kept only when the run asks for them. */
  log?: string[];
}

const SUPPORT = new Set(['Tailwind', 'Trick Room', 'Icy Wind', 'Electroweb', 'Thunder Wave', 'Follow Me', 'Rage Powder', 'Fake Out', 'Helping Hand']);

/** "p1a: Name" or "p1: Name". */
const ident = (text = '') => ({side: text.slice(0, 2), name: text.slice(text.indexOf(': ') + 2)});
/** "55/155 par" or "0 fnt" as a fraction of full HP. */
function fraction(condition: string): number {
  const [hp, max] = condition.split(' ')[0].split('/').map(Number);
  return max ? hp / max : 0;
}

/**
 * `names` are the team's Pokemon names in team order, and `side` is where the team played.
 * Damage from recoil, status, weather, items and delayed moves is not credited to anyone.
 */
export function readLog(log: string[], side: 'p1' | 'p2', names: string[]): MonGame[] {
  const mons: MonGame[] = names.map(() => ({damage: 0, kos: 0, fainted: false, support: 0, moves: {}}));
  const own = (who: {side: string; name: string}) => (who.side === side ? mons[names.indexOf(who.name)] : undefined);
  const health = new Map<string, number>();
  /** The Pokemon whose move is resolving. */
  let attacker: {side: string; name: string} | null = null;
  /** Who last hit each Pokemon directly, cleared by any other damage. */
  const hitBy = new Map<string, {side: string; name: string}>();

  for (let i = 0; i < log.length; i++) {
    // A split line is followed by the exact version and then the public one. Read only the exact one.
    const split = log[i].startsWith('|split|');
    const line = split ? log[++i] : log[i];
    if (split) i++;
    const [, kind, a, b, c] = line.split('|');
    const tags = line.split('|').slice(4);
    const key = a?.replace(/^(p\d)[a-d]?:/, '$1:') ?? '';

    if (kind === 'move') {
      attacker = ident(a);
      const mon = own(attacker);
      if (mon) {
        mon.moves[b] = (mon.moves[b] ?? 0) + 1;
        if (SUPPORT.has(b)) mon.support++;
      }
    } else if (kind === 'switch' || kind === 'drag') {
      attacker = null;
      health.set(key, fraction(c));
      hitBy.delete(key);
    } else if (kind === '-damage' || kind === '-heal' || kind === '-sethp') {
      const after = fraction(b);
      const lost = (health.get(key) ?? 1) - after;
      health.set(key, after);
      if (kind !== '-damage') continue;
      hitBy.delete(key);
      const target = ident(a);
      if (!attacker || attacker.side === target.side || tags.concat(c ?? '').some(t => t.startsWith('[from]'))) continue;
      hitBy.set(key, attacker);
      const mon = own(attacker);
      if (mon && lost > 0) mon.damage += lost;
    } else if (kind === 'faint') {
      const mon = own(ident(a));
      if (mon) mon.fainted = true;
      const by = hitBy.get(key);
      const scorer = by && own(by);
      if (scorer) scorer.kos++;
    } else if (kind === '-ability' && b === 'Intimidate') {
      const mon = own(ident(a));
      if (mon) mon.support++;
    } else if (kind === '' || kind === 'upkeep' || kind === 'cant' || (kind === '-end' && /Future Sight|Doom Desire/.test(b))) {
      attacker = null;
    }
  }
  return mons;
}
