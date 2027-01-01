// What of a mech is a limb, for the engine: limbs meet each other, a trunk does not, and a light hand is heard when it hits.
// (Rules' "mech-doors" of 25 Dec 06:10, written by the joiner of the mechs. How a pilot sees the same limbs stands in controls/body.js.)
//
//   limbsIn(robot) → null without a mech in the design, else
//     { of: [limb of each link, -1 for the trunk], bits: Map(link index → { own, others }), kg: Map(link index → kg of the hand and what it holds),
//       pairs: how many of the `total` bits from bit0 on stay for the pairs the design calls `touches` }

import { limbsOf } from '../../core/mechanics.js';

const { max, min, abs, hypot } = Math;
const FLOOR = 0.03;                                     // m above the lowest point of the machine: what ends here as drawn stands on it

export function limbsIn(robot, bit0, total) {
  if (!robot.design?.mech) return null;
  const { links, items } = robot, points = (l) => l.items.flatMap((k) => (items[k]?.sticker ? [] : items[k]?.hulls ?? [])), low = new Map();
  const over = (l, f) => { let out = 0; for (const p of points(l)) for (let k = 0; k < p.length; k += 3) out = max(out, f(p[k], p[k + 1], p[k + 2])); return out; };
  const at = (l) => l.at ?? [0, 0, 0], far = (l) => over(l, (x, y, z) => hypot(x - at(l)[0], y - at(l)[1], z - at(l)[2]));
  const { of, ends } = links.some((l) => l.limb !== undefined) ? { of: links.map((l) => l.limb ?? -1), ends: endsBy(links) } : limbsOf(links, far, (robot.design.mech.gyros ?? []).map((g) => g?.tilt));
  const bottom = (l) => { if (!low.has(l)) { let z = Infinity; for (const p of points(l)) for (let k = 2; k < p.length; k += 3) z = min(z, p[k]); low.set(l, z); } return low.get(l); };
  // two limbs that a pin holds together are one: they turn about it inside each other
  for (const p of robot.pins ?? []) if (p.type !== 'rope' && of[p.a] >= 0 && of[p.b] >= 0 && of[p.a] !== of[p.b]) { const [a, b] = [of[p.a], of[p.b]]; of.forEach((k, i) => { if (k === b) of[i] = a; }); }
  const floor = min(...links.map(bottom)), said = new Set(Object.values(robot.design.mech.hands ?? {}).map((h) => h?.link ?? h));

  // One bit for each limb. When there are more of them than bits the outermost, which never meet, share one across the body
  const names = [...new Set(of)].filter((k) => k >= 0), side = (k) => at(links[ends[k]])[1], out = [...names].sort((a, b) => abs(side(b)) - abs(side(a))), bit = new Map();
  const pairs = min(robot.touches?.length ?? 0, max(3, total - names.length)), first = bit0 + pairs, many = total - pairs;
  let next = 0;
  for (const k of out) {
    if (bit.has(k)) continue;
    bit.set(k, next);
    if (names.length - bit.size > many - next - 1) { const other = out.find((j) => !bit.has(j) && side(j) * side(k) <= 0) ?? out.find((j) => !bit.has(j)); if (other !== undefined) bit.set(other, next); }
    next = min(next + 1, many - 1);
  }
  const all = names.reduce((s, k) => s | (1 << (first + bit.get(k))), 0), bits = new Map();
  links.forEach((l, i) => { if (of[i] >= 0) { const own = 1 << (first + bit.get(of[i])); bits.set(i, { own, others: all & ~own }); } });

  const kg = new Map(), hangs = (l, top) => { for (let k = l; k; k = links[k.parent]) if (k === top) return true; return false; };
  for (const k of names) {
    const end = links[ends[k]], mine = links.filter((l) => hangs(l, end));
    if (!said.has(end.id) && mine.some((l) => l.wheel || l.track || bottom(l) < floor + FLOOR)) continue;                     // a foot: every step would be an event
    const m = mine.reduce((s, l) => s + (l.mass ?? 0), 0);
    if (m > 0) for (const l of mine) kg.set(links.indexOf(l), m);
  }
  return { of, bits, kg, pairs };
}

/** The last link of every limb when the design was compiled with its limbs: the deepest one that nothing else bends on, or whose own children only close. */
function endsBy(links) {
  const ends = [], deep = (i) => { let n = 0; for (let k = links[i]; k; k = links[k.parent]) n++; return n; };
  links.forEach((l, i) => { if (l.limb >= 0 && l.limbEnd) ends[l.limb] = i; });
  links.forEach((l, i) => { if (l.limb >= 0 && ends[l.limb] === undefined) ends[l.limb] = links.reduce((best, m, j) => (m.limb === l.limb && deep(j) > deep(best) ? j : best), i); });
  return ends;
}
