// Lists every choice a side can submit for its current request, in Showdown's choice syntax.

export function legalChoices(battle: any, sideIndex: number): string[] {
  const side = battle.sides[sideIndex];
  const request = side.activeRequest;
  if (!request || request.wait || side.isChoiceDone()) return [];
  if (request.teamPreview) return previewChoices(request.side.pokemon.length);
  if (request.forceSwitch) return switchChoices(request);
  return moveChoices(battle, side, request);
}

/** Two unordered leads followed by two unordered back Pokemon: 90 options for a team of six. */
function previewChoices(size: number): string[] {
  const slots = Array.from({length: size}, (_, i) => i + 1);
  const pairs = (list: number[]) => list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b]));
  return pairs(slots).flatMap(leads =>
    pairs(slots.filter(s => !leads.includes(s))).map(back => `team ${[...leads, ...back].join('')}`));
}

function benchSlots(request: any, reviving = false): number[] {
  return request.side.pokemon
    .map((p: any, i: number) => ({p, slot: i + 1}))
    .filter(({p}: any) => !p.active && p.condition.endsWith(' fnt') === reviving)
    .map(({slot}: any) => slot);
}

function switchChoices(request: any): string[] {
  const needed: boolean[] = request.forceSwitch;
  const options = needed.map((must, i) => {
    if (!must) return ['pass'];
    const targets = benchSlots(request, !!request.side.pokemon[i].reviving).map(s => `switch ${s}`);
    return targets.length ? targets : ['pass'];
  });
  // With fewer replacements than empty slots, some slots have to pass.
  const mustFill = Math.min(needed.filter(Boolean).length, benchSlots(request).length);
  if (needed.filter(Boolean).length > mustFill) options.forEach((o, i) => needed[i] && !o.includes('pass') && o.push('pass'));
  return combine(options).filter(parts => {
    const switches = parts.filter(p => p.startsWith('switch'));
    return switches.length >= mustFill && new Set(switches).size === switches.length;
  }).map(parts => parts.join(', '));
}

function moveChoices(battle: any, side: any, request: any): string[] {
  const options: string[][] = request.active.map((active: any, slot: number) => {
    const own = request.side.pokemon[slot];
    if (own.condition.endsWith(' fnt') || own.commanding) return ['pass'];
    const out: string[] = [];
    active.moves.forEach((move: any, i: number) => {
      if (move.disabled) return;
      for (const target of targetsFor(side, slot, move.target)) {
        const base = `move ${i + 1}${target ? ` ${target}` : ''}`;
        out.push(base);
        if (active.canMegaEvo) out.push(`${base} mega`);
      }
    });
    if (!active.trapped) out.push(...benchSlots(request).map(s => `switch ${s}`));
    return out.length ? out : ['pass'];
  });
  return combine(options).filter(parts => {
    const switches = parts.filter(p => p.startsWith('switch'));
    return new Set(switches).size === switches.length && parts.filter(p => p.endsWith(' mega')).length <= 1;
  }).map(parts => parts.join(', '));
}

/** Foes are +1/+2 and own slots are -1/-2. An empty string means the move takes no target. */
function targetsFor(side: any, slot: number, targetType: string): string[] {
  const alive = (s: any) => s.active.map((p: any, i: number) => (p && !p.fainted ? i + 1 : 0)).filter(Boolean);
  const foes = alive(side.foe).map(String);
  const self = `-${slot + 1}`;
  const allies = alive(side).map((n: number) => `-${n}`).filter((t: string) => t !== self);
  const allySlot = `-${2 - slot}`;
  switch (targetType) {
    case 'normal': case 'any': return [...foes, ...allies];
    case 'adjacentFoe': return foes;
    case 'adjacentAlly': return [allySlot];
    case 'adjacentAllyOrSelf': return [self, ...allies];
    default: return [''];
  }
}

function combine(options: string[][]): string[][] {
  return options.reduce<string[][]>((acc, list) => acc.flatMap(prefix => list.map(o => [...prefix, o])), [[]]);
}
