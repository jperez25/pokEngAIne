// L2: judges both Pokemon's actions together using doubles basics: focus fire, move order,
// what the opponent is likely to do back, Protect, switching, redirection and speed control.
import type {Bot} from './types.ts';
import {seededRandom} from './random.ts';
import {pickBest} from './max-damage.ts';
import {
  active, bestAttack, estimator, firstChance, hpFraction, parseChoice, speed, targetsOf, type Action, type Estimate,
} from './view.ts';

/** How much each thing is worth, in units of one full HP bar. Self-play can tune these later. */
export const WEIGHTS = {
  ko: 0.7, taken: 0.7, lost: 0.8, tailwind: 0.8, trickRoom: 0.8, screen: 0.35, setup: 0.3,
  status: 0.35, speedDrop: 0.2, protectCost: 0.12, switchCost: 0.2, mega: 0.15,
};

const PROTECT = new Set(['protect', 'detect', 'spikyshield', 'banefulbunker', 'kingsshield', 'silktrap', 'burningbulwark']);
const REDIRECT = new Set(['followme', 'ragepowder']);
const SLEEP = new Set(['spore', 'sleeppowder', 'hypnosis', 'yawn']);

export function heuristicBot(seed: number): Bot {
  const random = seededRandom(seed);
  return {
    name: 'heuristic',
    choose(battle, side, legal) {
      const request = battle.sides[side].activeRequest;
      const estimate = estimator(battle, side);
      if (request.teamPreview) return choosePreview(battle, side, legal, random);
      if (request.forceSwitch) {
        return pickBest(legal, choice => parseChoice(battle, side, choice).reduce((sum, a) =>
          sum + (a.kind === 'switch' ? matchupAgainst(battle, side, estimate, a.pokemon, active(battle, 1 - side)) : 0), 0),
        random);
      }
      return pickBest(sensibleChoices(battle, side, legal), moveScorer(battle, side, estimate), random);
    },
  };
}

const TIMED = ['tailwind', 'reflect', 'lightscreen', 'auroraveil'];

/**
 * Drops Protect when it only postpones the loss: straight after another one (it usually fails), or
 * with no partner and no timer to wait out.
 */
export function sensibleChoices(battle: any, side: number, legal: string[]): string[] {
  const own = battle.sides[side];
  const foe = battle.sides[1 - side];
  const alone = own.pokemon.filter((p: any) => !p.fainted).length === 1;
  const waiting = !!battle.field.pseudoWeather.trickroom || !!battle.field.terrain || !!battle.field.weather ||
    TIMED.some(c => foe.sideConditions[c]) || active(battle, 1 - side).some(p => p.status === 'brn' || p.status === 'psn' || p.status === 'tox');
  const kept = legal.filter(choice => parseChoice(battle, side, choice).every(a => {
    if (a.kind !== 'move' || !PROTECT.has(a.move.id)) return true;
    return !own.active[a.slot].volatiles.stall && !(alone && !waiting);
  }));
  return kept.length ? kept : legal;
}

/** Scores one side's joint choices for the current turn, without simulating it. */
export function moveScorer(battle: any, side: number, estimate = estimator(battle, side)) {
  const threats = readThreats(battle, side, estimate);
  return (choice: string) => evaluate(battle, side, estimate, threats, parseChoice(battle, side, choice));
}

/** For each opposing Pokemon, which of ours it is likely to go after. */
function readThreats(battle: any, side: number, estimate: Estimate) {
  return active(battle, 1 - side).map(foe => {
    const hits = active(battle, side).map(mine => ({mine, hit: bestAttack(battle, estimate, foe, mine)}));
    const appeal = hits.map(h => h.hit.fraction + h.hit.ko + 0.05);
    const total = appeal.reduce((a, b) => a + b, 0);
    return {
      foe,
      aim: new Map<number, number>(hits.map((h, i) => [h.mine.position, appeal[i] / total])),
    };
  });
}

type Threats = ReturnType<typeof readThreats>;

function priorityOf(battle: any, p: any, move: any): number {
  let priority = move.priority;
  if (p.ability === 'prankster' && move.category === 'Status') priority += 1;
  if (p.ability === 'galewings' && move.type === 'Flying' && p.hp === p.maxhp) priority += 1;
  if (move.id === 'grassyglide' && battle.field.terrain === 'grassyterrain') priority += 1;
  return priority;
}

/** Chance that `mine`, using a move of this priority, acts before the opponent's likely move. */
function movesFirst(battle: any, side: number, mine: any, priority: number, foe: any, mega?: string): number {
  if (priority !== 0) return priority > 0 ? 1 : 0;
  return firstChance(battle, side, mine, foe, mega);
}

function evaluate(battle: any, side: number, estimate: Estimate, threats: Threats, actions: Action[]): number {
  const own = battle.sides[side];
  const foes = active(battle, 1 - side);
  let score = 0;

  // Who will actually be standing in each of our slots, and who is shielded.
  const field = actions.map(a => (a.kind === 'switch' ? a.pokemon : own.active[a.slot]));
  const shielded = new Map<number, number>(); // slot -> chance of taking no damage
  let redirector = -1;
  let wideGuard = false;
  let helped = -1;
  for (const a of actions) {
    if (a.kind !== 'move') continue;
    const user = own.active[a.slot];
    if (PROTECT.has(a.move.id)) shielded.set(a.slot, user.volatiles.stall ? 0.33 : 1);
    if (REDIRECT.has(a.move.id)) redirector = a.slot;
    if (a.move.id === 'wideguard') wideGuard = true;
    if (a.move.id === 'helpinghand') helped = 1 - a.slot;
  }

  // Our attacks, in the order they will happen, so two hits on one target are not double counted.
  const remaining = new Map<any, number>(foes.map(f => [f, hpFraction(battle, f, side)]));
  const stopped = new Map<any, number>(foes.map(f => [f, 0])); // chance it never gets to act
  const moves = actions.filter((a): a is Extract<Action, {kind: 'move'}> => a.kind === 'move')
    .map(a => ({a, user: own.active[a.slot], priority: priorityOf(battle, own.active[a.slot], a.move)}))
    .sort((x, y) => y.priority - x.priority || speed(battle, y.user, side) - speed(battle, x.user, side));

  for (const {a, user, priority} of moves) {
    const mega = a.mega ? user.canMegaEvo || undefined : undefined;
    // Chance of being knocked out before acting.
    let downed = 0;
    for (const {foe, aim} of threats) {
      const later = 1 - movesFirst(battle, side, user, priority, foe, mega);
      if (!later) continue;
      const hit = bestAttack(battle, estimate, foe, user);
      downed = Math.max(downed, later * hit.ko * (aim.get(a.slot) ?? 0) * (shielded.has(a.slot) ? 0 : 1));
    }
    const acts = (1 - downed) * (user.status === 'slp' || user.status === 'frz' ? 0.3 : 1);
    if (a.mega) score += WEIGHTS.mega;

    if (a.move.category !== 'Status') {
      for (const {p, ally} of targetsOf(battle, side, a.slot, a.move, a.target)) {
        const hit = estimate(user, p, a.move, a.mega);
        const boost = helped === a.slot ? 1.5 : 1;
        if (ally) {
          score -= acts * (Math.min(hit.fraction, 1) + WEIGHTS.lost * hit.ko);
          continue;
        }
        const left = remaining.get(p)!;
        if (left <= 0) continue;
        const dealt = Math.min(left, hit.fraction * boost);
        // A target already worn down by the partner's hit is easier to finish.
        const combined = left < hpFraction(battle, p, side) && hit.fraction * boost >= left;
        const ko = acts * Math.max(hit.ko, combined ? 0.8 : 0);
        score += acts * dealt + WEIGHTS.ko * ko;
        remaining.set(p, left - acts * dealt);
        const before = movesFirst(battle, side, user, priority, p, mega);
        if (before) {
          const flinch = a.move.id === 'fakeout' && hit.fraction > 0 && p.ability !== 'innerfocus' ? acts : 0;
          stopped.set(p, Math.max(stopped.get(p)!, before * Math.max(ko, flinch)));
        }
        if (a.move.id === 'icywind' || a.move.id === 'electroweb') score += WEIGHTS.speedDrop * acts;
      }
    } else {
      score += acts * supportValue(battle, side, a, user, stopped, (foe: any) =>
        movesFirst(battle, side, user, priority, foe, mega));
    }
  }

  // What they do back.
  const taken = new Map<number, number>();
  for (const {foe, aim} of threats) {
    const stillActs = 1 - stopped.get(foe)!;
    for (const [slot, share] of aim) {
      const mine = field[slot];
      const switched = actions[slot].kind === 'switch';
      const hit = bestAttack(battle, estimate, foe, mine);
      if (!hit.move) continue;
      const spread = hit.move.target === 'allAdjacentFoes' || hit.move.target === 'allAdjacent';
      if (spread && wideGuard) continue;
      let chance = spread ? 1 : share;
      if (!spread && redirector >= 0 && redirector !== slot) chance = 0;
      if (!spread && redirector === slot) chance = 1;
      // A switch also dodges moves picked specifically for the Pokemon that left.
      if (switched && !spread) chance *= 0.8;
      chance *= stillActs * (1 - (shielded.get(slot) ?? 0));
      const health = hpFraction(battle, mine, side);
      const before = taken.get(slot) ?? 0;
      const damageTaken = Math.min(health - before, hit.fraction * chance);
      const lost = chance * Math.max(hit.ko, before && before + hit.fraction * chance >= health ? 0.6 : 0);
      taken.set(slot, before + damageTaken);
      score -= WEIGHTS.taken * damageTaken + WEIGHTS.lost * lost;
    }
  }

  // Switching costs a turn, so the newcomer has to be clearly better placed.
  for (const a of actions) {
    if (a.kind === 'switch') {
      const gain = matchupAgainst(battle, side, estimate, a.pokemon, foes) -
        matchupAgainst(battle, side, estimate, own.active[a.slot], foes);
      score += 0.3 * gain - WEIGHTS.switchCost;
    } else if (a.kind === 'move' && PROTECT.has(a.move.id)) {
      score -= WEIGHTS.protectCost * (own.active[a.slot].volatiles.stall ? 4 : 1);
    }
  }
  return score;
}

/** Value of a status move beyond what Protect, redirection and Wide Guard already change. */
function supportValue(
  battle: any, side: number, a: Extract<Action, {kind: 'move'}>, user: any,
  stopped: Map<any, number>, first: (foe: any) => number,
): number {
  const own = battle.sides[side];
  const conditions = own.sideConditions;
  const id = a.move.id;
  const foes = active(battle, 1 - side);
  // How many of ours are probably outsped. Trick Room is judged on raw Speed, so undo its reversal.
  const room = !!battle.field.pseudoWeather.trickroom;
  const slower = active(battle, side).filter(m => foes.some(f => {
    const chance = firstChance(battle, side, m, f);
    return (room ? 1 - chance : chance) < 0.5;
  })).length;
  const target = a.target > 0 ? battle.sides[1 - side].active[a.target - 1] : null;
  // Good as Gold stops every status move aimed at its owner, unless the user breaks through abilities.
  const golden = target?.ability === 'goodasgold' && !['moldbreaker', 'teravolt', 'turboblaze'].includes(user.ability);
  const blocked = target && (golden || target.fainted || target.status && (SLEEP.has(id) || id === 'thunderwave' || id === 'willowisp') ||
    (user.ability === 'prankster' && target.types.includes('Dark')) ||
    (a.move.flags.powder && (target.types.includes('Grass') || target.ability === 'overcoat')));
  if (blocked) return -0.2;

  if (id === 'tailwind') return conditions.tailwind ? -0.3 : slower ? WEIGHTS.tailwind : 0.2;
  if (id === 'trickroom') {
    if (battle.field.pseudoWeather.trickroom) return slower ? -0.3 : WEIGHTS.trickRoom;
    return slower === active(battle, side).length ? WEIGHTS.trickRoom : -0.3;
  }
  if (id === 'reflect' || id === 'lightscreen' || id === 'auroraveil') return conditions[id] ? -0.3 : WEIGHTS.screen;
  if (target && SLEEP.has(id)) {
    const accuracy = a.move.accuracy === true ? 1 : a.move.accuracy / 100;
    if (id !== 'yawn') stopped.set(target, Math.max(stopped.get(target)!, first(target) * accuracy));
    return WEIGHTS.status * 1.5 * accuracy;
  }
  if (target && (id === 'thunderwave' || id === 'willowisp' || id === 'encore' || id === 'taunt')) return WEIGHTS.status;
  if (id === 'leechseed') return target?.volatiles.leechseed || target?.types.includes('Grass') ? -0.2 : WEIGHTS.status;
  if (id === 'partingshot') return WEIGHTS.status;
  if (a.move.boosts && a.move.target === 'self') {
    const maxed = Object.keys(a.move.boosts).every(stat => user.boosts[stat] >= 2);
    if (maxed) return -0.2;
    const estimate = estimator(battle, side);
    const risk = Math.max(0, ...foes.map(f => bestAttack(battle, estimate, f, user).ko));
    return WEIGHTS.setup * 2 * hpFraction(battle, user, side) * (1 - risk);
  }
  if (a.move.heal) return 0.8 * Math.min(0.5, 1 - hpFraction(battle, user, side)) - 0.05;
  // Protect-style and redirection moves are scored through the damage they prevent.
  return 0;
}

/** How well a Pokemon stands against the given opponents: damage dealt minus damage risked. */
function matchupAgainst(battle: any, side: number, estimate: Estimate, mine: any, foes: any[]): number {
  if (!foes.length) return 0;
  let total = 0;
  for (const foe of foes) {
    const out = bestAttack(battle, estimate, mine, foe);
    const back = bestAttack(battle, estimate, foe, mine);
    total += Math.min(out.fraction, 1) - Math.min(back.fraction, 1) * 0.8 +
      0.15 * firstChance(battle, side, mine, foe);
  }
  return total / foes.length;
}

const LEAD_MOVES: Record<string, number> = {fakeout: 0.25, tailwind: 0.3, trickroom: 0.25, followme: 0.15, ragepowder: 0.15};

const WEATHER_ABILITY: Record<string, string> = {
  drought: 'sunnyday', drizzle: 'raindance', sandstream: 'sandstorm', snowwarning: 'snowscape',
};

const TERRAIN_ABILITY: Record<string, string> = {
  grassysurge: 'grassyterrain', electricsurge: 'electricterrain', psychicsurge: 'psychicterrain', mistysurge: 'mistyterrain',
};

const ORB_STATUS: Record<string, string> = {toxicorb: 'tox', flameorb: 'brn'};

/** Abilities that stop Intimidate from lowering Attack. */
const UNSHAKEN = new Set([
  'clearbody', 'whitesmoke', 'fullmetalbody', 'hypercutter', 'innerfocus', 'oblivious', 'owntempo', 'scrappy', 'mirrorarmor',
]);

/** Gives a Pokemon the status its orb will, and the stat changes that facing `other` brings. */
function open(battle: any, p: any, other: any): void {
  const status = ORB_STATUS[p.item];
  if (status && !p.status && battle.dex.getImmunity(status, p) && !(status === 'tox' && p.ability === 'immunity')) {
    p.status = status;
  }
  if (other.ability !== 'intimidate' || UNSHAKEN.has(p.ability) || p.item === 'clearamulet') return;
  const boosts = {...p.boosts};
  if (p.ability === 'contrary' || p.ability === 'guarddog') boosts.atk += 1;
  else boosts.atk -= 1;
  if (p.ability === 'defiant') boosts.atk += 2;
  if (p.ability === 'competitive') boosts.spa += 2;
  p.boosts = boosts;
}

/** Runs `judge` as if these Pokemon had already Mega Evolved, then puts them back. */
function asMega<T>(battle: any, pokemon: any[], judge: () => T): T {
  const before = pokemon.map(p => ({p, species: p.species, ability: p.ability}));
  try {
    for (const p of pokemon) {
      if (!p.canMegaEvo) continue;
      p.species = battle.dex.species.get(p.canMegaEvo);
      p.ability = battle.toID(p.species.abilities[0]);
    }
    return judge();
  } finally {
    for (const {p, species, ability} of before) Object.assign(p, {species, ability});
  }
}

/** How one Pokemon fares against each opponent, with what either of them sets off on arrival. */
function previewRow(battle: any, side: number, mine: any, foes: any[]): number[] {
  const {weather, terrain} = battle.field;
  return foes.map(foe => {
    const before = [mine, foe].map(p => ({p, status: p.status, boosts: p.boosts, species: p.species}));
    try {
      // Palafin's first switch out turns it into its strong form for the rest of the game.
      for (const p of [mine, foe]) if (p.ability === 'zerotohero') p.species = battle.dex.species.get('Palafin-Hero');
      battle.field.weather = WEATHER_ABILITY[mine.ability] ?? WEATHER_ABILITY[foe.ability] ?? weather;
      battle.field.terrain = TERRAIN_ABILITY[mine.ability] ?? TERRAIN_ABILITY[foe.ability] ?? terrain;
      open(battle, mine, foe);
      open(battle, foe, mine);
      // A new estimator each time, because its cache does not know about these changes.
      return matchupAgainst(battle, side, estimator(battle, side), mine, [foe]);
    } finally {
      Object.assign(battle.field, {weather, terrain});
      for (const {p, status, boosts, species} of before) Object.assign(p, {status, boosts, species});
    }
  });
}

/**
 * A Tatsugiri with Commander climbs into a Dondozo beside it, which then has +2 in every stat.
 * Returns the two places in the team and how Dondozo fares with that boost, or null without the pair.
 */
function commanderPair(battle: any, side: number, mine: any[], foes: any[]) {
  const user = mine.findIndex(m => m.ability === 'commander');
  const host = mine.findIndex(m => m.species.baseSpecies === 'Dondozo');
  if (user < 0 || host < 0) return null;
  const dondozo = mine[host];
  const boosts = dondozo.boosts;
  try {
    dondozo.boosts = {...boosts, atk: 2, def: 2, spa: 2, spd: 2, spe: 2};
    return {user, host, row: previewRow(battle, side, dondozo, foes)};
  } finally {
    dondozo.boosts = boosts;
  }
}

/**
 * Bring the four that together answer the most opponents, and lead the pair that starts best.
 * Only one of the four can Mega Evolve, so the others with a stone are judged in their base form.
 */
function choosePreview(battle: any, side: number, legal: string[], random: () => number): string {
  const mine: any[] = battle.sides[side].pokemon;
  const foes: any[] = battle.sides[1 - side].pokemon; // the whole six, as shown at preview
  // Opponents with a stone are all assumed to use it.
  const [base, mega, commander] = asMega(battle, foes, () => [
    mine.map(m => previewRow(battle, side, m, foes)),
    mine.map(m => (m.canMegaEvo ? asMega(battle, [m], () => previewRow(battle, side, m, foes)) : null)),
    commanderPair(battle, side, mine, foes),
  ] as const);
  const extras = mine.map(m => m.moveSlots.reduce((sum: number, s: any) => sum + (LEAD_MOVES[s.id] ?? 0), 0));

  const value = (picks: number[], rows: number[][], leadRows = rows) => {
    const total = (row: number[]) => row.reduce((a, b) => a + b, 0);
    const coverage = foes.reduce((sum, _, f) => sum + Math.max(...rows.map(row => row[f])), 0) / foes.length;
    const depth = rows.reduce((sum, row) => sum + total(row), 0) / (foes.length * 4);
    const lead = picks.slice(0, 2).reduce((sum, m, i) => sum + total(leadRows[i]) / foes.length + extras[m], 0);
    return coverage * 2 + depth + lead * 0.5;
  };
  return pickBest(legal, choice => {
    const picks = [...choice.split(' ')[1]].map(n => Number(n) - 1);
    const plain = picks.map(m => base[m]!);
    const stones = picks.filter(m => mega[m]);
    /** The picks' value with `user` Mega Evolving, counting Commander if the four allow it. */
    const judge = (user?: number) => {
      const rows = user === undefined ? plain : picks.map(m => (m === user ? mega[m]! : base[m]!));
      // A Mega Tatsugiri loses Commander.
      if (!commander || !picks.includes(commander.host) || !picks.includes(commander.user) || user === commander.user) {
        return value(picks, rows);
      }
      const together = picks.map((m, i) => (m === commander.host ? commander.row : rows[i]));
      // Led together, it starts at once, and Tatsugiri cannot be hit while inside.
      if (picks.slice(0, 2).includes(commander.host) && picks.slice(0, 2).includes(commander.user)) {
        return value(picks, together);
      }
      // Otherwise the two still have to meet on the field, so it counts for half.
      return (value(picks, rows) + value(picks, together)) / 2;
    };
    return stones.length ? Math.max(...stones.map(judge)) : judge();
  }, random);
}
