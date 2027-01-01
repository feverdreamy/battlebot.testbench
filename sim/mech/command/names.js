// The words of the language on a body nobody knew before: which joint of this design is meant by "kneeL", and what its zero is.
//
// Testbench has one body and a table. Here the table is made from the design: legs and hands come from anatomy.js (what stands on the
// floor is a leg, what else ends a chain of driven joints is a hand). Along each chain the joints get their names from the way they
// turn: about y is forwards and bending, about x is out to the side, about z is a twist.
//
// Angles are counted as in Testbench: a knee or an elbow is 0 when the limb is straight and grows as it bends, a hip or a shoulder is
// 0 when the limb hangs down, forwards and outwards are plus. The way the design is drawn does not matter.

import { add, sub, mul, dot, cross, length } from '../../world.js';

const DEG = 180 / Math.PI;
const { abs, atan2, sign, min, max } = Math;

const LEG = ['hip', 'knee', 'ankle', 'toes'];
const ARM = ['shoulder', 'elbow', 'wrist', 'fingers'];

/** Angle about `axis` that brings a to b, both seen square to the axis. */
function between(a, b, axis) {
  const flat = (v) => sub(v, mul(axis, dot(v, axis)));
  const u = flat(a), v = flat(b);
  if (length(u) < 1e-6 || length(v) < 1e-6) return 0;
  return atan2(dot(cross(u, v), axis), dot(u, v));
}

/**
 * Sorts what anatomy.js calls hands, once, before anything is commanded: what several of them hang on is a waist and belongs to none
 * (own: the joints of the arm itself, rootId: what it sits on), a head on a neck is not a hand, and handR is the uppermost one that
 * hangs on the right side. The others are hand3, hand4 and so on.
 */
export function sortHands(mech) {
  const { links } = mech.model, all = mech.hands, idOf = (i) => links[i].link.id;
  const shared = new Set(all.flatMap((h) => h.chain).filter((i) => all.filter((h) => h.chain.includes(i)).length > 1));
  const list = all.map((h) => {
    const own = h.chain.filter((i) => !shared.has(i)), ats = [...own.map((i) => links[i].at), h.at], root = own.length ? h.chain[h.chain.indexOf(own[0]) - 1] ?? 0 : 0;
    return { ...h, own: own.map(idOf), rootId: idOf(root), shoulder: ats[0], reach: ats.slice(1).reduce((s, p, k) => s + length(sub(p, ats[k])), 0) };
  });
  const middle = (h) => abs(h.shoulder[1]) < 0.25 * h.reach && abs(h.at[1] - h.shoulder[1]) < 0.25 * h.reach;
  const head = (h) => h.own.length < 2 && middle(h) && h.at[2] >= Math.min(...list.map((x) => x.shoulder[2])) && list.length > 1;
  const arms = list.filter((h) => h.own.length && !head(h)), taken = new Set();
  for (const [side, name] of [[1, 'handL'], [-1, 'handR']]) {
    const best = arms.filter((h) => sign(abs(h.shoulder[1]) > 0.01 ? h.shoulder[1] : h.at[1]) === side).sort((a, b) => b.shoulder[2] - a.shoulder[2])[0];
    if (best) { best.name = name; taken.add(best); }
  }
  let n = 3;
  for (const h of arms) if (!taken.has(h)) h.name = `hand${n++}`;
  mech.hands = arms;
  return mech;
}

/**
 * model: model.js, legs and hands: anatomy.js. Returns
 *   joints: { name: [{ id, link, i, way, zero, lo, hi }, …] }   degrees of the language = way * (angle of the joint + zero); lo, hi in those degrees
 *   parts:  { name: { piece, at } }                              where the places of the language are, points of the drawing
 */
export function namesOf(model, legs, hands) {
  const joints = {}, parts = {}, { links } = model;
  const kindOf = (axis) => { const [x, y, z] = axis.map(abs); return y > 0.7 ? 'bend' : x > 0.7 ? 'out' : z > 0.7 ? 'twist' : 'bend'; };

  const chainOf = (limb, words, tag) => {
    const bends = [];
    const end = limb.at ?? limb.home;
    // A limb that sprawls, as a spider's does, folds outwards and has no joint that bends forwards: there every joint outwards is one of its own. As one hip they would be two angles under one name
    const kinds = limb.chain.map((i) => kindOf(links[i].axis)), folds = !kinds.includes('bend') && kinds.filter((x) => x === 'out').length > 1 ? 'out' : 'bend';
    let group = -1;
    limb.chain.forEach((i, k) => {
      const { at, axis, link } = links[i], kind = kinds[k];
      // a new group starts with every joint that bends the limb; what sits right next to one belongs to it
      const near = bends.length ? length(sub(at, bends.at(-1).at)) < 0.35 * limb.reach / 2 : false;
      if (kind === folds && bends.length) group = bends.length;
      else if (kind !== folds && bends.length && !near) group = words === LEG ? min(bends.length, 2) : bends.length;     // a foot that rolls does it at the ankle
      else group = max(group, 0, bends.length - 1);
      if (kind === folds) bends.push({ at, i });
      const word = words[min(group, words.length - 1)] + tag;
      (joints[word] ??= []).push({ id: link.id, link: link.index, i, k, kind, at, axis });
    });
    // where the limb goes on after a joint: the next bend, or its end
    const down = [0, 0, -1], outSide = (limb.shoulder ?? limb.hip ?? limb.home)[1] < 0 ? -1 : 1;
    for (const word of words) {
      for (const j of joints[word + tag] ?? []) {
        const at = bends.findIndex((b) => b.i === j.i);
        j.way = 1; j.zero = 0;
        if (j.kind === 'bend' && at >= 0) {
          const next = bends[at + 1]?.at ?? end, before = at > 0 ? sub(j.at, bends[at - 1].at) : down;
          if (word === words[0]) { j.zero = between(down, sub(next, j.at), j.axis); j.way = -sign(j.axis[1]); }
          else if (word === words[1]) { j.zero = between(before, sub(next, j.at), j.axis); const [lo, hi] = links[j.i].link.def.limits ?? [-1, 1]; j.way = sign((lo + hi) / 2 + j.zero) || 1; }
          else j.way = -sign(j.axis[1]);
        } else if (j.kind === 'out') j.way = outSide * sign(j.axis[0]);
        else if (j.kind === 'twist') j.way = outSide * sign(j.axis[2]);
        const [lo, hi] = links[j.i].link.def.limits ?? [-Math.PI, Math.PI], ends = [j.way * (lo + j.zero) * DEG, j.way * (hi + j.zero) * DEG];
        j.lo = min(...ends); j.hi = max(...ends);
      }
    }
    return bends;
  };

  const rootOf = (hand) => max(0, links.findIndex((l) => l.link.id === hand.rootId));
  // what several arms hang on: bend forwards, lean and turn to the left are plus
  const waist = [...new Set(hands.flatMap((h) => (h.own ? h.chain.filter((i) => !h.own.includes(links[i].link.id)) : [])))];
  for (const i of waist) {
    const { at, axis, link } = links[i], kind = kindOf(axis), way = (kind === 'bend' ? sign(axis[1]) : kind === 'out' ? -sign(axis[0]) : sign(axis[2])) || 1;
    const [lo, hi] = link.def.limits ?? [-Math.PI, Math.PI], ends = [way * lo * DEG, way * hi * DEG];
    (joints.waist ??= []).push({ id: link.id, link: link.index, i, kind, at, axis, way, zero: 0, lo: min(...ends), hi: max(...ends) });
  }
  const tagOf = (name) => name.replace(/^(foot|hand)/, '');
  for (const leg of legs) {
    const tag = tagOf(leg.name), bends = chainOf(leg, LEG, tag);
    parts[`foot${tag}`] = { piece: leg.piece, at: leg.home };
    const knee = joints[`knee${tag}`]?.[0];
    if (knee) parts[`knee${tag}`] = { piece: knee.i, at: knee.at };
    void bends;
  }
  for (const hand of hands) {
    const tag = tagOf(hand.name);
    chainOf(hand.own ? { ...hand, chain: hand.chain.filter((i) => hand.own.includes(links[i].link.id)) } : hand, ARM, tag);
    parts[`hand${tag}`] = { piece: hand.piece, at: hand.at };
    parts[`shoulder${tag}`] = { piece: rootOf(hand), at: hand.shoulder };
    const elbow = joints[`elbow${tag}`]?.[0];
    if (elbow) parts[`elbow${tag}`] = { piece: elbow.i, at: elbow.at };
  }
  // what is left is a neck, when it carries the highest thing there is, or a joint with a name of its own
  const used = new Set([...legs, ...hands].flatMap((l) => l.chain));
  const mean = (list) => mul(list.reduce(add, [0, 0, 0]), 1 / max(list.length, 1));
  const hips = legs.length ? mean(legs.map((l) => l.hip)) : [0, 0, 0];
  const high = hands.length ? mean(hands.map((h) => h.shoulder)) : add(hips, [0, 0, 0.2]);
  parts.hips = { piece: 0, at: [hips[0], 0, hips[2]] };
  parts.chest = { piece: waist.length && hands.length ? rootOf(hands[0]) : 0, at: [high[0], 0, high[2]] };
  parts.head = { piece: parts.chest.piece, at: [high[0], 0, high[2] + 0.1] };
  links.forEach((l, i) => {
    if (i === 0 || used.has(i)) return;
    const kind = kindOf(l.axis), j = { id: l.link.id, link: l.link.index, i, kind, at: l.at, axis: l.axis, way: kind === 'twist' ? sign(l.axis[2]) : sign(l.axis[1]) || 1, zero: 0 };
    const [lo, hi] = l.link.def.limits ?? [-Math.PI, Math.PI], ends = [j.way * lo * DEG, j.way * hi * DEG];
    j.lo = min(...ends); j.hi = max(...ends);
    if (l.at[2] >= high[2]) {
      (joints.neck ??= []).push(j);
      parts.head = { piece: i, at: l.body.comLocal ? [...l.body.comLocal] : l.at };
    } else joints[l.link.id] = [j];
  });
  return { joints, parts };
}

/** Angle of the joint (radian, as the engine counts) for degrees of the language, kept inside its way. */
export const toJoint = (j, deg) => (j.way * min(j.hi, max(j.lo, deg))) / DEG - j.zero;
export const fromJoint = (j, rad) => j.way * (rad + j.zero) * DEG;
