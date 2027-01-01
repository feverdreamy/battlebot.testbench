// The order in which a good mechanic puts pieces together: the frame before what hangs on it, bearings into their bores before
// a shaft goes through them, a rotor put together on a jig beside the robot and dropped in as a whole, motors before the
// pulleys on them, wheels when their hubs are on, electrics when the metal is done, and lids when everything under them is wired.
import { wallSide } from './acts.js';
import { dot, overlaps } from './read.js';
import { isPlate, shuts } from './ways.js';

const MOTOR = new Set(['motor', 'gearmotor', 'servo']);
const RIDES = new Set(['hub', 'collar', 'pulley', 'gear', 'sprocket', 'wheel']);      // what is pushed onto a shaft
const JIG_FROM = 3;        // pieces: fewer than that are put together on the robot itself

// Smaller comes first. Parts of links that are put together on a jig have their own band, see bandOf
const RANK = {
  part: 10, mount: 14, bearing: 20, shaft: 36, hub: 38, collar: 39, motor: 40, gearmotor: 40, servo: 41, ram: 42, spring: 43, tank: 44, pulley: 45, gear: 45, sprocket: 45,
  extra: 47, wheel: 50, battery: 60, esc: 61, regulator: 62, valve: 62, switch: 63, fuse: 63, pdb: 63, bec: 64, receiver: 65, light: 66,
};
export const LAST_METAL = 56, COVER = 80, STICKER = 90;
const MOVING = 30;

// A lid: a flat piece of the agent's own that lies over components, holds none of them and nothing electrical
export function isCover(view, item) {
  if (!item.own || item.sticker || item.link !== 0) return false;
  const { size, box } = item, flat = size[2] < 0.2 * Math.min(size[0], size[1]) && Math.min(size[0], size[1]) > 40;
  if (!flat) return false;
  const wired = new Set([...view.wires.values()].flatMap((w) => [w.from, w.to]));
  if ([...view.partners.get(item.id)].some((id) => wired.has(id))) return false;
  const under = [...view.items.values()].filter((o) => !o.own && o.link === 0 && o.kind !== 'wheel' && o.mid[2] < box.min[2]
    && o.mid[0] > box.min[0] && o.mid[0] < box.max[0] && o.mid[1] > box.min[1] && o.mid[1] < box.max[1]);
  return under.some((o) => wired.has(o.id)) && under.length >= 2;
}

// view: the machine as it should be. fresh: ids of the pieces to be placed. on(id): already in place on the robot. jig(id): in a sub-assembly.
// → { steps: [{ item } | { mount: linkId }], subs: Map(linkId → where it is mounted: 'robot' | 'jig:<link>'), covers: Set }
export function buildOrder(view, fresh, { on, jig, jigs = true }) {
  const covers = new Set([...fresh].filter((id) => isCover(view, view.items.get(id))));
  const subs = subAssemblies(view, fresh, { on, jig, jigs });
  const nodes = [...[...fresh].map((id) => ({ key: id, item: view.items.get(id) })), ...[...subs.keys()].map((link) => ({ key: `mount:${link}`, mount: link }))];
  const known = new Set(nodes.map((n) => n.key)), before = new Map(nodes.map((n) => [n.key, new Set()]));
  const edge = (first, then) => { if (first !== then && known.has(first) && known.has(then)) before.get(then).add(first); };
  relations(view, subs, edge);
  freeWays(view, nodes, subs, before);
  const bands = bandOf(view, subs);
  return { steps: sorted(view, nodes, before, { on, jig, covers, bands }), subs, covers, before };
}

// ---- sub-assemblies

function subAssemblies(view, fresh, { on, jig, jigs }) {
  const chosen = new Set();
  view.links.forEach((link, k) => {
    if (k === 0) return;
    const mine = [...view.items.values()].filter((i) => i.link === k && !i.sticker);
    const started = [...view.items.values()].some((i) => i.link === k && jig(i.id)), whole = mine.length >= JIG_FROM && mine.every((i) => fresh.has(i.id));
    if (started || (jigs && whole)) chosen.add(link.id);
  });
  // a rotor in an arm that is on a jig itself goes into the arm there
  const target = (link) => {
    for (let p = view.links[link.parent]; p && p.parent >= 0; p = view.links[p.parent]) if (chosen.has(p.id)) return `jig:${p.id}`;
    return 'robot';
  };
  return new Map(view.links.filter((l) => chosen.has(l.id)).map((l) => [l.id, target(l)]));
}

const depth = (view, link) => { let n = 0; for (let l = link; l && l.parent >= 0; l = view.links[l.parent]) n++; return n; };

// Everything on one jig is done in one go, the innermost first
function bandOf(view, subs) {
  const links = view.links.filter((l) => subs.has(l.id)).sort((a, b) => depth(view, b) - depth(view, a) || a.at[0] * -1 - b.at[0] * -1);
  return new Map(links.map((l, i) => [l.id, MOVING + i * 0.05]));
}

// ---- what has to be there before what

function relations(view, subs, edge) {
  const items = [...view.items.values()], inSub = (i) => subs.has(i.linkId);
  for (const item of items) {
    const partners = [...(view.partners.get(item.id) ?? [])].map((id) => view.items.get(id));
    if (item.kind === 'bearing') for (const p of partners) if (p.own) edge(p.id, item.id);                       // into its bore
    if (RIDES.has(item.kind)) for (const p of partners) if (MOTOR.has(p.kind) || p.kind === 'shaft') edge(p.id, item.id);
    if (item.kind === 'wheel') for (const p of partners) if (p.kind === 'hub') edge(p.id, item.id);
    if (item.sticker) for (const p of partners) edge(p.id, item.id);
    if (item.kind !== 'shaft') continue;
    for (const other of items) {
      if (other === item || !overlaps(other.box, item.box, 0.5)) continue;
      if (other.link !== item.link && (inSub(other) || inSub(item))) continue;                                 // that is what mounting is about
      if (other.kind === 'bearing' && !other.wheel) edge(other.id, item.id);
      else if (RIDES.has(other.kind) || other.kind === 'bearing') edge(item.id, other.id);
    }
  }
  // of two walls on one side the inner one goes first: it would have to go through the outer one
  const walls = items.filter((i) => !i.sticker).map((item) => ({ item, ...wallSide(view, item) })).filter((w) => w.side);        // a sticker is no wall: it goes on last, also on the back of one
  for (const a of walls) for (const b of walls) {
    if (a.axis !== b.axis || a.side !== b.side || a.item.link !== b.item.link || a.far >= b.far - 1) continue;
    if ([0, 1, 2].every((k) => k === a.axis || Math.min(a.item.box.max[k], b.item.box.max[k]) - Math.max(a.item.box.min[k], b.item.box.min[k]) > 5)) edge(a.item.id, b.item.id);
  }
  for (const d of view.drives) {
    if (!['direct', 'servo'].includes(d.type) || !d.from) continue;
    if (subs.has(d.to)) edge(d.from, `mount:${d.to}`);
    else for (const i of items) if (i.linkId === d.to) edge(d.from, i.id);
  }
  for (const link of view.links) if (subs.has(link.id)) mounting(view, link, items, subs, edge);
}

function mounting(view, link, items, subs, edge) {
  const mount = `mount:${link.id}`, k = view.links.indexOf(link), mine = items.filter((i) => i.link === k), carrier = items.filter((i) => i.link === link.parent);
  for (const i of mine) if (!i.sticker) edge(i.id, mount);
  for (const other of view.links) {                                       // links on this one: a rotor in its arm before, wheels on it after
    if (other.parent !== k) continue;
    if (subs.has(other.id)) edge(`mount:${other.id}`, mount);
    else for (const i of items) if (view.links[i.link] === other) edge(mount, i.id);
  }
  for (const b of carrier) if (b.kind === 'bearing' && mine.some((i) => i.kind === 'shaft' && overlaps(i.box, b.box, 0.5))) edge(b.id, mount);
  for (const s of carrier) {
    if (s.kind !== 'shaft' || !mine.some((i) => overlaps(i.box, s.box, 0.5))) continue;
    const box = round(mine.filter((i) => overlaps(i.box, s.box, 0.5)));                                         // of what sits on the axle, not of the blades far out
    const held = [...view.partners.get(s.id)].map((id) => view.items.get(id)), walls = held.filter((h) => h.kind !== 'collar');
    if (goesThrough(link, box, walls)) {
      for (const w of walls) edge(w.id, mount);                           // the rotor goes between the walls, then the axle through all of it
      edge(mount, s.id);
    } else {
      edge(s.id, mount);                                                  // the axle stands out on one side: the rotor is slid onto it
      for (const c of held) if (c.kind === 'collar' && beyond(link, box, walls, c)) edge(mount, c.id);
    }
  }
}

const round = (list) => ({ min: [0, 1, 2].map((a) => Math.min(...list.map((i) => i.box.min[a]))), max: [0, 1, 2].map((a) => Math.max(...list.map((i) => i.box.max[a]))) });
const along = (link, box) => { const a = link.axis, spots = [box.min, box.max].map((p) => dot(p.map((v, i) => v * Math.sign(a[i] || 1)), a.map(Math.abs))); return [Math.min(...spots), Math.max(...spots)]; };

// Is the axle held on both sides of what turns on it?
function goesThrough(link, box, walls) {
  const [from, to] = along(link, box), mid = (from + to) / 2, spans = walls.map((w) => along(link, w.box));
  return spans.some(([a]) => a < mid - (to - from) * 0.25) && spans.some(([, b]) => b > mid + (to - from) * 0.25);
}

function beyond(link, box, walls, collar) {
  const middle = ([a, b]) => (a + b) / 2, c = middle(along(link, collar.box)), m = middle(along(link, box)), w = walls.length ? middle(along(link, walls[0].box)) : -Infinity;
  return (c - m) * (m - w) > 0;
}

// A plate that lies across the way another piece comes in goes on after it, unless that piece needs the plate
function freeWays(view, nodes, subs, before) {
  const items = nodes.filter((n) => n.item && !subs.has(n.item.linkId)).map((n) => n.item), needs = (id, other, seen = new Set()) => [...before.get(id) ?? []].some((x) => x === other || (!seen.has(x) && needs(x, other, seen.add(x))));
  for (const plate of items) if (isPlate(plate)) for (const item of items) if (shuts(view, item, plate) && !needs(item.id, plate.id)) before.get(plate.id).add(item.id);
}

// ---- putting it in a row

function sorted(view, nodes, before, { on, jig, covers, bands }) {
  const done = new Set(), out = [], left = new Set(nodes);
  const there = (id) => done.has(id) || on(id) || jig(id);
  const seen = new Set([...view.items.values()].filter((i) => there(i.id)).map((i) => i.link));
  const base = baseOf(view, nodes);
  const rank = (n) => {
    if (n.mount) return bands.get(n.mount) + 0.04;
    const { item } = n;
    if (item.sticker) return STICKER;
    if (covers.has(item.id)) return COVER;
    const band = bands.get(item.linkId), own = item.own && item.kind === 'part' ? RANK.part : RANK[item.kind] ?? RANK.extra;
    if (band !== undefined) return band + own / 2000;
    if (item === base) return 0;
    const partners = [...view.partners.get(item.id)];
    if (partners.length && partners.every((id) => covers.has(id))) return COVER + 1;
    if (item.link !== 0 && item.kind === 'part') return MOVING;
    const attached = !partners.length || !seen.has(item.link) || partners.some(there);
    return own + (attached || own >= LAST_METAL ? 0 : 26);                // what has nothing to be fixed to yet waits a little
  };
  while (left.size) {
    let best = null, score = Infinity;
    for (const n of left) {
      if ([...before.get(n.key)].some((id) => !done.has(id))) continue;
      const r = rank(n);
      if (r < score) [best, score] = [n, r];
    }
    best ??= [...left].reduce((a, b) => (rank(b) < rank(a) ? b : a));      // a circle in somebody's design: start anywhere
    left.delete(best);
    done.add(best.key);
    if (best.item) seen.add(best.item.link);
    out.push(best.mount ? { mount: best.mount } : { item: best.item });
  }
  return out;
}

// What the rest is built on: a large part of the frame, low down, that many others are fixed to
function baseOf(view, nodes) {
  let best = null, most = 0;
  for (const { item } of nodes) {
    if (!item || item.link !== 0 || item.kind !== 'part' || item.sticker) continue;
    const worth = item.size[0] * item.size[1] * (1 + view.partners.get(item.id).size) / (1 + Math.max(0, item.box.min[2] - view.model.min[2]) / 40);
    if (worth > most) [best, most] = [item, worth];
  }
  return best;
}
