// Cause and effect for the report an agent reads after a fight: what was hit, through what, and what came of it.
//
//   storyOf(notes, told)   notes of one side from judge.js. told: items whose end has a line already; those told here
//                    are added. Lines like
//                    "pack: cell 3 was holed by the 640 J of bar through lid at 0:41; it gives 14.8 V on the 4 that are
//                     left. Then cell 2 at 0:43, fire at 0:46, dead at 0:49."

export const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const MOST = 6;                    // things told about
const AFTER = 5;                   // what followed, for each

export function storyOf(notes, told = new Set()) {
  const chains = new Map();
  const of = (item) => chains.get(item) ?? chains.set(item, { item, links: [], worst: 0, cutouts: 0 }).get(item);
  for (const n of notes) {
    if (n.what === 'organ') add(of(n.item), { t: n.t, say: n.say, short: `${n.part} ${HOW[n.how] ?? n.how}`, weight: n.stops ? 3 : 1 });
    else if (n.what === 'dead') add(of(n.item), { t: n.t, say: n.say, short: 'dead', weight: 4 });
    else if (n.what === 'off' && chains.has(n.item)) add(of(n.item), { t: n.t, short: 'off the machine', weight: 4 });
    else if (n.what === 'fire' && chains.has(n.item)) add(of(n.item), { t: n.t, short: 'fire', weight: 5 });
    else if (n.what === 'fault' && n.event.e === 'cutout') of(n.event.item).cutouts++;
    else if (n.what === 'fault' && chains.has(n.event.item)) {
      if (n.event.e === 'fire') add(of(n.event.item), { t: n.t, short: 'fire', weight: 5 });
      if (n.event.e === 'dead') add(of(n.event.item), { t: n.t, short: 'dead', weight: 4 });
    }
  }
  const whole = [...chains.values()].filter((c) => c.links[0]?.say && !(c.links[0].short === 'dead' && told.has(c.item)));
  const chosen = whole.sort((a, b) => b.worst - a.worst || a.links[0].t - b.links[0].t).slice(0, MOST);
  for (const c of chosen) if (c.links.some((l) => l.short === 'dead')) told.add(c.item);
  return chosen.sort((a, b) => a.links[0].t - b.links[0].t).map(lineOf);
}

const HOW = { crushed: 'crushed', holed: 'holed', cut: 'cut', dented: 'dented', cracked: 'cracked', leaks: 'open', broken: 'broken', bent: 'bent' };

function add(chain, link) {
  // Things that happen in the same blow are one thing to tell.
  if (chain.links.some((l) => l.short === link.short)) return;
  chain.links.push(link);
  chain.worst = Math.max(chain.worst, link.weight);
}

function lineOf({ links, cutouts }) {
  const [first, ...rest] = links;
  const [what, ...effect] = first.say.split('; ');
  const then = rest.slice(0, AFTER).map((l) => `${l.short} at ${clock(l.t)}`);
  const more = rest.length > AFTER ? ` and ${rest.length - AFTER} more` : '';
  const cut = cutouts ? ` It cut out ${cutouts === 1 ? 'once' : `${cutouts} times`} when it was shaken.` : '';
  return `${what} at ${clock(first.t)}${effect.length ? `; ${effect.join('; ')}` : ''}.${then.length ? ` Then ${then.join(', ')}${more}.` : ''}${cut}`;
}

/** Bolts that went out of a row while the others held on: the first note's words, how many went with it, and how many in all. */
export function boltsOf(notes) {
  const rows = new Map();
  for (const n of notes) {
    if (n.what !== 'bolt') continue;
    const row = rows.get(n.joint) ?? { t: n.t, a: n.a, b: n.b, say: n.say, first: n.gone, gone: 0 };
    row.gone += n.gone;
    rows.set(n.joint, row);
  }
  return [...rows.values()];
}

/** What the edges of its own weapon lost. */
export function chipsOf(notes) {
  const by = new Map();
  for (const n of notes) {
    if (n.what !== 'chip') continue;
    const row = by.get(n.item) ?? { item: n.item, times: 0, most: 0, t: n.t };
    row.times++;
    row.most = Math.max(row.most, n.mm);
    by.set(n.item, row);
  }
  return [...by.values()].map((c) => `${c.item} lost ${c.times === 1 ? 'a flake' : `${c.times} flakes`} of up to ${c.most.toFixed(1)} mm from its edges, the first at ${clock(c.t)}. Tougher steel (S7 before D2 or carbide) or a wider tooth holds more.`);
}
