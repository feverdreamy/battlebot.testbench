// What a machine consists of, seen from the outside: a trunk, limbs that hang on it, and what rolls. Told apart by nothing but joints
// and lengths. A limb becomes a leg by carrying weight, not by its name.

import { add, sub, mul, len, cross, unit } from './body.js';

const { max, min, abs } = Math;

/** → { limbs: [{ root, links, joints (that bend), waist (joints between frame and root), end, tip, extent, tools, name }], rollers, trunk } */
export function limbsOf(body) {
  const { n, kids, type, mine } = body, bends = (k) => mine[k] && type[k] !== 'spin' && type[k] !== 'free';
  const extent = Array.from({ length: n }, (_, k) => (mine[k] ? max(0, ...body.below[k].flatMap((l) => body.shell(l)).map((p) => len(sub(p, body.at[k])))) : 0));
  const rollers = body.joints.filter((k) => type[k] === 'spin' && (body.links[k].wheel || body.links[k].track));
  const limbs = [], trunk = [0];
  const walk = (at, waist) => {
    for (const k of kids[at]) {
      if (!mine[k]) continue;
      if (type[k] === 'spin') { if (!rollers.includes(k) && body.mass[k] > 0 && (body.actOf.has(k) || body.lacks.some((l) => l.k === k))) limbs.push({ root: k, waist, spins: true }); continue; }       // what nothing turns is a roller or an idler, no weapon
      // Two or more long things hang on something further out: then that is a trunk as well, and what leads there a waist
      const fork = body.below[k].find((l) => kids[l].filter((c) => bends(c) && extent[c] >= 0.35 * extent[k]).length > 1);
      if (fork !== undefined) {
        const path = body.up[fork].filter((j) => body.under(j, k)).reverse();
        trunk.push(...path);
        walk(fork, [...waist, ...path]);
        // what branches off on the way there
        for (const j of path) if (j !== fork) for (const c of kids[j]) if (!path.includes(c) && bends(c) && extent[c] > 0.2 * extent[k]) limbs.push({ root: c, waist: [...waist, ...path.slice(0, path.indexOf(j) + 1)] });
      } else limbs.push({ root: k, waist });
    }
  };
  walk(0, []);
  for (const l of limbs) {
    l.links = body.below[l.root].filter((k) => mine[k]);
    l.joints = l.links.filter((k) => body.bend.includes(k));
    l.tools = l.links.filter((k) => type[k] === 'spin' && !rollers.includes(k) && body.mass[k] > 0);
    l.rolls = l.links.filter((k) => rollers.includes(k));
    l.extent = extent[l.root];
    // The end of it: of the links furthest out along the chain the heaviest, and its point furthest from the joint that turns it
    const deep = max(...l.links.map((k) => body.up[k].length)), last = l.links.filter((k) => body.mass[k] > 0 && body.up[k].length >= deep - (deep > body.up[l.root].length ? 1 : 0));
    l.end = last.reduce((a, b) => (body.mass[b] + 1e-3 * body.up[b].length > body.mass[a] + 1e-3 * body.up[a].length ? b : a), last[0] ?? l.root);
    if (l.joints.length && type[l.end] !== 'spin') l.end = [...l.links].filter((k) => type[k] !== 'spin' && body.mass[k] > 0).reduce((a, b) => (body.up[b].length > body.up[a].length || (body.up[b].length === body.up[a].length && body.mass[b] > body.mass[a]) ? b : a), l.root);
    const shell = body.shell(l.end), from = body.at[l.end];
    l.tip = shell.reduce((a, b) => (len(sub(b, from)) > len(sub(a, from)) ? b : a), shell[0] ?? from);
    // not a corner but the middle of the far end
    const far = len(sub(l.tip, from)), way = unit(sub(l.tip, from)), end = shell.filter((p) => (p[0] - from[0]) * way[0] + (p[1] - from[1]) * way[1] + (p[2] - from[2]) * way[2] > 0.8 * far);
    if (end.length) l.tip = mul(end.reduce(add, [0, 0, 0]), 1 / end.length);
    l.shoulder = body.at[l.root];
  }
  return { limbs: limbs.filter((l) => l.links.length), rollers, trunk };
}

/** Names a person would use. legs: Set of limbs that carry weight. Names the design gives win. */
export function nameLimbs(body, limbs, legs) {
  const given = body.robot.design?.mech ?? {}, own = { ...given.hands, ...given.feet };
  const linkOf = (v) => body.links.findIndex((l) => l.id === (typeof v === 'string' ? v : v?.link));
  for (const l of limbs) {
    const k = Object.keys(own).find((name) => l.links.includes(linkOf(own[name])));
    l.id = k ?? body.links[l.root].id;
    l.name = null;
  }
  for (const set of [limbs.filter((l) => legs.has(l)), limbs.filter((l) => !legs.has(l) && l.joints.length), limbs.filter((l) => !legs.has(l) && !l.joints.length)]) {
    const noun = set.length && legs.has(set[0]) ? 'leg' : set[0]?.joints.length ? 'arm' : null;
    if (!noun) { for (const l of set) l.name = body.names[l.root]; continue; }
    const wide = 0.04 * body.size, y = (l) => l.shoulder[1], x = (l) => l.shoulder[0], z = (l) => l.shoulder[2];
    const words = (l) => {
      const side = y(l) > wide ? 'left' : y(l) < -wide ? 'right' : '', peers = set.filter((o) => (y(o) > wide ? 'left' : y(o) < -wide ? 'right' : '') === side);
      let more = '';
      for (const [f, a, b] of [[z, 'upper', 'lower'], [x, 'front', 'back']]) {
        if (peers.length < 2 || more) break;
        const spread = max(...peers.map(f)) - min(...peers.map(f));
        if (spread < 2 * wide) continue;
        const sorted = [...peers].sort((p, q) => f(q) - f(p)), at = sorted.indexOf(l);
        more = at === 0 ? a : at === peers.length - 1 ? b : 'middle';
      }
      return [more, side, noun].filter(Boolean).join(' ');
    };
    // What only hangs, and what one joint moves, goes by the name its builder gave it: a neck, a hammer, a wedge
    for (const l of set) l.name = l.joints.every((k) => !body.actOf.has(k) && !body.loop.has(k)) || (noun === 'arm' && l.joints.length === 1) ? body.names[l.root] : words(l);
    for (const l of set) {
      const same = set.filter((o) => o.name === l.name);
      if (same.length < 2) continue;
      // Side by side in the middle: then by what the design calls them, else by number
      const sides = same.map((o) => /(^|_|[a-z])(L|left|l)$/.test(o.id) ? 'left' : /(^|_|[a-z])(R|right|r)$/.test(o.id) ? 'right' : null);
      same.forEach((o, i) => { o.name = sides.every(Boolean) && new Set(sides).size === same.length ? `${sides[i]} ${o.name}` : `${o.name} ${i + 1}`; });
    }
  }
}
