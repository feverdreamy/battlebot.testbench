// What an agent sees and hears of what its robot wears: the pictures that come with the tool `dress`, and what can only be told
// once the real models stand on the real machine (a wing that drags on the floor, a hat in the path of the drum).
//   clothesOf(robot)                        → { extra } for core.draw(), once for each compiled robot
//   dressedPicture(core, robot, { ids, view, near })
//   remarksOn(robot)                        → { id of the look: [sentence] }
//   picturesFrom(folder)                    where the pictures lie that agents brought (decals.js), said once by whoever draws
import { boxOf, paperOf, wayTo } from '../client/fun/paper.js';
import { smallCopy } from './decals.js';
import { viewsOf } from './pictures.js';
import { wordsOn } from './pixels.js';

const { abs, floor, hypot, max, min } = Math;
const CLOSE = 3;                             // things in one answer that get a picture of their own

let brought = null;
export const picturesFrom = (folder) => { brought = folder; };
const photoOf = (id) => smallCopy(brought, id);

// The models are the same as on the page, only drawn without a graphics card
const clothes = new WeakMap();
export function clothesOf(robot) {
  if (!robot.looks?.length) return {};
  if (!clothes.has(robot)) clothes.set(robot, paperOf(robot.looks, robot.items, 'middle', photoOf));
  return { extra: clothes.get(robot) };
}

// ---- pictures

// Corners of everything, so that the machine fills the picture from whichever side it is seen
function cornersOf(robot, extra) {
  const points = [], box = (lo, hi) => { for (let k = 0; k < 8; k++) points.push([k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]); };
  for (const it of robot.items) if (it.min) box(it.min, it.max);
  for (const { mesh: { v } } of extra?.pieces ?? []) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let k = 0; k < v.length; k += 3) for (let j = 0; j < 3; j++) { lo[j] = min(lo[j], v[k + j]); hi[j] = max(hi[j], v[k + j]); }
    box(lo, hi);
  }
  return { min: robot.min, max: robot.max, points };
}

/**
 * The whole machine as one looks at a friend, from the front and not from above, and beside it near on what was just put on, one picture
 * for each thing. With only one thing there is room for the machine from behind as well.
 * ids: looks to go close to · view: other views of the whole instead · near: only the close one, with the view if there is one
 */
export function dressedPicture(core, robot, { ids = [], view, near } = {}) {
  const worn = clothesOf(robot), fit = cornersOf(robot, worn.extra), usual = { labels: false, grid: false };
  const looks = robot.looks?.filter((l) => l.lies !== 'finish' && (ids.includes(l.of) || ids.includes(l.id))) ?? [];
  const groups = [...Map.groupBy(looks, (l) => l.of).values()].slice(0, near ? 1 : CLOSE);
  const whole = (from, w, h) => core.draw(robot, { ...usual, ...worn, w, h, view: from, title: robot.name, fit });
  const close = (group, w, h, from) => {
    const one = group[0];
    // of twins that look different ways only one is shown, or the whole robot would have to go between them
    const same = group.filter((l) => l.out[0] * one.out[0] + l.out[1] * one.out[1] + l.out[2] * one.out[2] > 0.3);
    return core.draw(robot, { ...usual, extra: closer(robot, worn.extra, group), w, h, view: from ?? wayTo(one), fit: boxOf(same), title: one.of });
  };
  const views = view ? viewsOf(view).slice(0, 4) : null, one = views?.length === 1 ? [1000, 760] : [760, 560];
  if (views) return core.sheet(views.map((v) => (near && groups.length ? close(groups[0], ...one, v) : whole(v, ...one))), 2);
  if (near && groups.length) return close(groups[0], 1000, 760);
  const behind = looks.length > 0 && looks.filter((l) => l.out[0] < -0.5 && !l.path).length > looks.length / 2, front = [32, 20], back = [148, 24];
  if (groups.length > 2) return core.sheet([whole(behind ? back : front, 760, 560), ...groups.map((g) => close(g, 760, 560))], 2);
  const beside = groups.map((g) => close(g, 574, 377));
  if (beside.length < 2) beside.push(whole(behind ? front : back, 574, 377));
  if (beside.length < 2) beside.push(whole([-70, 14], 574, 377));
  return core.sheet([whole(behind ? back : front, 980, 377 * beside.length + 6 * (beside.length - 1)), core.sheet(beside, 1)], 2);
}

// Close to a thing it is drawn with all its little parts
function closer(robot, extra, group) {
  if (group[0].lies === 'print') return extra;
  const fine = paperOf(group, robot.items, 'near');
  return { ...extra, pieces: [...extra.pieces.filter((p) => p.id !== group[0].of), ...fine.pieces] };
}

// ---- remarks

const STEP = 2;                              // mm along an axle
/** The ring something passes through when it turns, for every slice across its axle */
function swept(meshes, at, axis) {
  const out = new Map(), seen = [0, 0];
  const polar = (v, k) => {
    const d = [v[k] - at[0], v[k + 1] - at[1], v[k + 2] - at[2]], h = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
    seen[0] = h; seen[1] = hypot(d[0] - axis[0] * h, d[1] - axis[1] * h, d[2] - axis[2] * h);
    return seen;
  };
  for (const { v, i } of meshes) for (let t = 0; t < i.length; t += 3) {
    let h0 = 1e9, h1 = -1e9, r = 0, near = 1e9;
    for (let c = 0; c < 3; c++) { const [h, q] = polar(v, i[t + c] * 3); h0 = min(h0, h); h1 = max(h1, h); r = max(r, q); near = min(near, q); }
    for (let b = floor(h0 / STEP); b <= floor(h1 / STEP); b++) { const ring = out.get(b); if (ring) { ring[0] = min(ring[0], near); ring[1] = max(ring[1], r); } else out.set(b, [near, r]); }
  }
  /** How deep a point lies inside of it, mm */
  return (v, k) => { const [h, r] = polar(v, k), ring = out.get(floor(h / STEP)); return ring ? min(ring[1] - r, r - ring[0]) : 0; };
}

// The deepest a cloud of points goes into something that turns. A few points may touch: hair does
function depth(inside, meshes) {
  let deep = 0, n = 0, all = 0;
  for (const { v } of meshes) {
    const step = 3 * max(1, floor(v.length / 6000));
    for (let k = 0; k < v.length; k += step) { const d = inside(v, k); all++; if (d > 3) { n++; deep = max(deep, d); } }
  }
  return n > max(2, all * 0.01) ? deep : 0;
}

// Paints that live from the light. The drawing has one flat colour for them, and an agent would think that this is all
const SHIMMERS = new Set(['pearl', 'flip-flop', 'holo-wrap', 'big-flake', 'crackle', 'wood-grain', 'rust-look', 'glow-paint']);

/** What nobody can know before the models are there: { look: ['…'] } */
export function remarksOn(robot) {
  const { extra } = clothesOf(robot), out = {}, say = (id, text) => { if (!(out[id] ??= []).includes(text)) out[id].push(text); };
  for (const { of, use, lies } of robot.looks ?? [])
    if (lies === 'finish' && SHIMMERS.has(use)) say(of, 'the drawing shows it as one flat colour. view: "mirror" shows what it really does');
  for (const { of, use, takes } of robot.looks ?? []) if (use === 'own-picture' && !out[of]) {
    const small = photoOf(takes.picture);
    say(of, small.card ? 'the drawing has a card in its place because the small copy could not be read. Try view: "mirror" to see it on the bench' : `the picture is ${wordsOn(small)}`);
  }
  if (!extra?.pieces.length) return out;
  const worn = [...Map.groupBy(extra.pieces, (p) => `${p.id}|${p.link}`).values()].map((list) => (
    { id: list[0].id, link: list[0].link, meshes: list.map((p) => p.mesh) }));
  for (const { id, link, meshes } of worn) {
    if (robot.links[link]?.wheel) continue;
    let low = Infinity; for (const { v } of meshes) for (let k = 2; k < v.length; k += 3) low = min(low, v[k]);
    const under = robot.min[2] - low;
    if (under > 3) say(id, `it reaches ${Math.round(under)} mm below the floor`);
  }
  // what hangs on something that turns itself, like the leg of a walker, does not go in circles
  const carried = (l) => { for (let k = l.parent; k > 0; k = robot.links[k].parent) if (robot.links[k].type === 'spin') return true; return false; };
  for (const link of robot.links) {
    if (link.type !== 'spin' || carried(link)) continue;
    const at = link.at.map((x) => x * 1000), own = robot.items.filter((it) => it.link === link.index && it.mesh && !it.sticker), body = own.map((it) => it.mesh);
    if (!body.length) continue;
    const others = worn.filter((w) => w.link !== link.index), mine = worn.filter((w) => w.link === link.index), name = own.length > 1 ? link.id : own[0].id;
    if (others.length) {
      const inside = swept(body, at, link.axis);
      for (const w of others) if (depth(inside, w.meshes)) say(w.id, `${name} turns right through it`);
    }
    // and what rides on it may sweep through the rest of the machine
    const still = mine.length ? robot.items.filter((it) => it.link !== link.index && it.mesh && !it.sticker && far(it, at) < reach(mine, at)) : [];
    for (const w of mine) {
      const inside = swept(w.meshes, at, link.axis), hit = still.find((it) => depth(inside, [it.mesh]));
      if (hit) say(w.id, `it turns with ${name} and hits ${hit.id} on the way round`);
    }
  }
  return out;
}
const far = ({ min: a, max: b }, at) => hypot(...at.map((x, k) => max(0, a[k] - x, x - b[k])));
const reach = (worn, at) => {
  let r = 0;
  for (const { meshes } of worn) for (const { v } of meshes) for (let k = 0; k < v.length; k += 3) r = max(r, abs(v[k] - at[0]), abs(v[k + 1] - at[1]), abs(v[k + 2] - at[2]));
  return r * 1.75;
};
