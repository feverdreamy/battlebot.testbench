// Plain words to a place on the robot. "on the lid, facing up, near the front edge" → whose surface, seen from where, and which
// spot on it.
//
//   whereOf(spec, scene) → { target: Set, way: [x,y,z] | null, wants: [[x,y,z], …], shift: [x, y] | null, point: [x,y,z] | null, said }
//   scene: see place.js. Left and right are the robot's own.
import { LOOKS } from './list.js';
import { didYouMean } from './words.js';

const UP = [0, 0, 1], DOWN = [0, 0, -1], FRONT = [1, 0, 0], BACK = [-1, 0, 0], LEFT = [0, 1, 0], RIGHT = [0, -1, 0];
export const WAYS = {
  up: UP, top: UP, upward: UP, upwards: UP, above: UP, upper: UP, sky: UP, down: DOWN, bottom: DOWN, under: DOWN, underneath: DOWN,
    underside: DOWN, below: DOWN, lower: DOWN, downward: DOWN, downwards: DOWN,
  front: FRONT, forward: FRONT, forwards: FRONT, ahead: FRONT, back: BACK, rear: BACK, behind: BACK, backward: BACK,
    backwards: BACK, left: LEFT, right: RIGHT,
};
export const nameOfWay = (way) => {
  const k = way.map(Math.abs).indexOf(Math.max(...way.map(Math.abs)));
  return [['the front', 'the back'], ['the left', 'the right'], ['the top', 'the underside']][k][way[k] > 0 ? 0 : 1];
};
const SIDE = Object.keys(WAYS).join('|');
// Words that stand for a side of the whole robot, when nothing on it has that name
const REGIONS = {
  lid: UP, roof: UP, deck: UP, hood: UP, back_of_it: BACK, nose: FRONT, face: FRONT, snout: FRONT, tail: BACK, belly: DOWN,
  bottom: DOWN, side: LEFT, flank: LEFT
};
const LID = new Set(['lid', 'roof', 'deck', 'hood']);
const WHOLE = /^(the )?(whole )?(robot|body|machine|it|everything|everywhere|all|chassis)$/;

const plain = (text) => String(text ?? '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();

// What belongs on a head when the machine has one
// how far up a face they sit when nobody says it, so that a mouth does not lie across the eyes
const UP_A_FACE = { eyes: 0.66, mouths: 0.24 };
const FOR_A_HEAD = new Set(['eyes', 'mouths', 'ears', 'hats']), HEAD = /\b(head|face|skull)\b/;

/**
 * Numbers of the items that are the head of a machine that stands upright: what sits on top near the middle of its trunk, with all that lies in it.
 * null: it is lower than it is long or wide, so its face is its front, as on every battle bot that is no taller than it is wide
 */
export function headOf(scene) {
  if (scene.head !== undefined) return scene.head;
  const seen = scene.items.filter((it) => !it.hidden).map((it) => ({ k: it.number, link: it.link, ...it.skin.box() })), all = around(seen), high = all.max[2] - all.min[2];
  scene.head = null;
  if (!seen.length || high < 1.25 * Math.max(all.max[0] - all.min[0], all.max[1] - all.min[1])) return null;
  const trunk = around(seen.filter((b) => b.link === 0).length ? seen.filter((b) => b.link === 0) : seen), y = (trunk.min[1] + trunk.max[1]) / 2, wide = trunk.max[1] - trunk.min[1];
  const top = seen.filter((b) => (b.min[2] + b.max[2]) / 2 > all.min[2] + 0.75 * high && Math.abs((b.min[1] + b.max[1]) / 2 - y) < 0.2 * wide && [0, 1, 2].every((i) => b.max[i] - b.min[i] > 0.06 * high))
    .sort((a, b) => b.max[2] - a.max[2])[0];
  if (!top) return null;
  scene.head = new Set(seen.filter((b) => (b.min[2] + b.max[2]) / 2 > top.min[2] && [0, 1].every((i) => (b.min[i] + b.max[i]) / 2 > top.min[i] - 10 && (b.min[i] + b.max[i]) / 2 < top.max[i] + 10)).map((b) => b.k));
  scene.face = [top.min[2], top.max[2]];                 // from its chin to its crown, mm
  return scene.head;
}
const around = (boxes) => boxes.reduce((s, b) => ({ min: s.min.map((x, i) => Math.min(x, b.min[i])), max: s.max.map((x, i) => Math.max(x, b.max[i])) }), { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });

/** Whose surface: numbers of items, and what is left of the words. "The robot" is what does not spin: a hat on a drum has to be asked for by name */
function targetOf(spec, scene) {
  const given = spec.on,
    all = () => new Set(scene.items.map((_, k) => k).filter((k) => !scene.items[k].hidden && !scene.items[k].turns));
  if (Array.isArray(given)) {
    const sets = given.map((one) => targetOf({ on: one }, scene).target);
    return { target: new Set(sets.flatMap((s) => [...s])), rest: '', name: given.join(', ') };
  }
  const several = typeof given === 'string' && /,| and /.test(given) ? given.split(/\s*,\s*(?:and\s+)?|\s+and\s+/).filter(Boolean)
    : null;
  if (several?.length > 1 && several.some((one) => scene.byId.has(one) || scene.links.get(one))) {
    const lost = several.find((one) => !scene.byId.has(one) && !scene.links.get(one));
    if (lost) throw new Error(`on: there is no "${lost}" on the robot.`);
    return targetOf({ on: several }, scene);
  }
  const exact = scene.byId.get(String(given ?? ''));
  if (exact !== undefined) return { target: new Set([exact]), rest: '', name: given };
  const link = scene.links.get(String(given ?? ''));
  if (link) return { target: new Set(link), rest: '', name: given };
  const text = plain(given); if (!text || WHOLE.test(text)) return { target: all(), rest: '', name: 'the robot', whole: true };
  const found = named(text, scene);
  if (found) return { target: new Set([found.k]), rest: text.replace(found.word, ' '), name: scene.items[found.k].id };
  if (HEAD.test(text)) {
    const head = headOf(scene);
    if (head) return { target: head, rest: text.replace(HEAD, ' '), name: 'the head', way: /\bface\b/.test(text) ? FRONT : undefined, head: true };
    if (/\bhead\b/.test(text)) throw new Error(`This machine is no taller than it is long or wide, so it has nothing that would be called its head. "on" takes the id of an item, or a side: "the front", "the top".`);
  }
  const region = Object.keys(REGIONS).find((w) => new RegExp(`\\b${w}s?\\b`).test(text));
  if (region) return { target: all(), rest: text, name: 'the robot', whole: true, lid: LID.has(region), way: REGIONS[region] };
  if (new RegExp(`\\b(${SIDE})\\b`).test(text)) return { target: all(), rest: text, name: 'the robot', whole: true };
  throw new Error(`Nothing on this robot is called "${given}".${didYouMean(text, [...scene.byId.keys()])} "on" takes the id of an item, or a side: "the top", "the left side".`);
}

// The longest id, link or name that stands in the text as words of its own
function named(text, scene) {
  let best = null;
  scene.items.forEach((it, k) => {
    if (it.hidden) return;
    for (const word of [plain(it.id), plain(it.name)])
      if (
        word.length > 1 && !WAYS[word] && (!best || word.length > best.word.length)
          && new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(text)
      )
        best = { word, k };
  });
  return best;
}

export function whereOf(spec, scene) {
  const found = targetOf(spec, scene), numbers = Array.isArray(spec.at) ? spec.at : null;
  // Eyes on "the front" of a machine with a head look out of that and not out of its elbows
  if (found.whole && !found.lid && !(numbers?.length === 3) && FOR_A_HEAD.has(LOOKS[spec.use]?.family) && headOf(scene)) Object.assign(found, { target: headOf(scene), name: 'the head', head: true });
  const { target, rest, name, whole = false, head = false, lid = false, way: region } = found, { family } = LOOKS[spec.use] ?? {};
  let text = [rest, spec.face ? `facing ${plain(spec.face)}` : '', numbers ? '' : plain(spec.at)].filter(Boolean).join(', '),
    way = null;
  const take = (pattern) => {
    const m = pattern.exec(text);
    if (!m) return null;
    text = text.replace(m[0], ' ');
    return WAYS[m[1]];
  };
  if (Array.isArray(spec.face)) way = spec.face;
  way ??= take(new RegExp(`(?:facing|faces|pointing)\\s+(?:the\\s+|to the\\s+)?(${SIDE})(?:\\s+side)?`))
    ?? take(new RegExp(`\\b(${SIDE})\\s+(?:face|side)\\b`)) ?? take(new RegExp(`\\bon\\s+(?:the\\s+)?(${SIDE})(?:\\s+of)?\\b`));
  if (!way && (whole || head)) way = region ?? take(new RegExp(`^\\s*(?:the\\s+)?(${SIDE})\\b`));
  const wants = [...text.matchAll(new RegExp(`\\b(${SIDE})\\b`, 'g'))].map((m) => WAYS[m[1]]);
  const strange = /\b(face|facing)\s+(\w+)/.exec(text);
  if (strange && !WAYS[strange[2]])
    throw new Error(`"facing ${strange[2]}" says nothing here. It can face up, down, front, back, left or right.`);
  return {
    target, name, whole, lid, way, wants, high: head && !wants.some((d) => d[2]) && family in UP_A_FACE ? scene.face[0] + UP_A_FACE[family] * (scene.face[1] - scene.face[0]) : null, corner: /\bcorner\b/.test(text), shift: numbers?.length === 2 ? numbers.map(Number) : null,
    point: numbers?.length === 3 && !Array.isArray(numbers[0]) ? numbers.map(Number) : null
  };
}

// ---- along what a strip, a mane or a row of teeth runs

const LINES = [
  [
    /\b(rim|all round|all around|around the (edge|outside)|round the edge|edges|outline)\b/, 'rim'
  ], [/\b(around it|round it|around|hoop)\b/, 'hoop'],
  [
    new RegExp(`\\b(?:along\\s+)?(?:the\\s+)?(${SIDE})\\s*(?:edge|side|end)?\\b`), 'edge'
  ], [/\b(middle|centre|center|spine|ridge)\b/, 'middle'],
];
/** 'the front edge' | 'the rim' | 'the middle, front to back' | [[x, y], …] → { kind, way?, run? } */
export function alongOf(given) {
  if (Array.isArray(given)) return { kind: 'points', points: given.map((p) => p.map(Number)) };
  const text = plain(given || 'the middle'), across = /(left to right|right to left|side to side|across)/.test(text),
    length = /(front to back|back to front|lengthwise|lengthways)/.test(text);
  if (across || length) {
    const [first] = text.split(' to ');
    return { kind: 'middle', run: across ? LEFT : FRONT, turned: /^(right|back)/.test(first) };
  }
  for (const [pattern, kind] of LINES) {
    const m = pattern.exec(text);
    if (m) return { kind, way: kind === 'edge' ? WAYS[m[1]] : undefined };
  }
  throw new Error(`"${given}" is no line I know. Say "the front edge", "the rim", "the middle, front to back", "around it", or give points [[x, y], …] in mm from the middle of that side.`);
}
