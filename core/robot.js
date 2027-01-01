// Turns a design document into a machine that is really put together.
//
// The order matters: parts are made, placed, bored and bolted; then links are weighed, axles and drives found;
// then the wires are laid; then the inspector goes over it. Each step reads what the geometry says and nothing else.
//
// Results are cached by what went into them, so moving one item only redoes what touches that item.

import { createHash } from 'node:crypto';
import { MATERIALS, COMPONENTS, solidOf, hullsOf, tintOf } from './catalog.js';
import { limitsOf, tipOf, under } from './limits.js';
import { measureEdges } from './edges.js';
import { cellsFor, cellsOut } from './sections.js';
import { plumbed } from './plumbing.js';
import { fitted } from './fitted.js';
import { backFor, machineNamed, rowOf } from './kits.js';
import * as geometry from './geometry.js';
import * as cad from './cad.js';
import { make, makeMaterial } from './make.js';
import { normalise, materialHint, emptyDesign } from './edit.js';
import {
  add, sub, mul, dot, unit, spot, tidy, rotation, times, apply, RAD, IDENTITY,
  findShafts, mateHardware, listDrives, listPins, resolveDrives, findAxles, tryLinkages, cylinderAt,
} from './mechanics.js';
import { facesOf, touching, nearTouch, fasten, fixOf, fastenerMass, boxesMeet } from './fastening.js';
import { layWires, readCircuit } from './electrics.js';
import { Report, inspect, factsOf, checkSwing, performance as judgeSpeed, finishDriving } from './inspect.js';
import { labelsOf } from './words.js';
import { ropesOf } from './ropes.js';
import { wrapTracks } from './drives/track.js';
import { priceOf, seamPrice, fromOneBlock } from './price.js';
import { looksOf, colourIn, coatOf } from './tints.js';
import { stanceOf, runsOnItsBack } from './stance.js';
import { dressRobot } from './fun/index.js';
import { cabFrom } from './catalog/cab.js';
import { FORMS } from './catalog/forms/index.js';
import { scaleOf } from '../sim/scale.js';

let ready = null;

export function initCore() {
  ready ??= (async () => {
    await cad.initCad();
    await geometry.initGeometry();
  })();
  return ready;
}

// ---------------------------------------------------------------- caches

// Keeps what was used last. bytesOf: how much room a value takes, for the caches whose entries hold solids. Those are
// cleared out after every robot, see makeSpace().
class Cache {
  constructor(most, bytesOf = null) {
    this.most = most;
    this.bytesOf = bytesOf;
    this.map = new Map();        // key → value
    this.sizes = new Map();      // key → { bytes, build, used }: which robot used it last, and when
  }

  get(key, create) {
    if (this.map.has(key)) {
      const hit = this.map.get(key);
      this.map.delete(key);
      this.map.set(key, hit);
      if (this.bytesOf) Object.assign(this.sizes.get(key), { build: room.build, used: ++room.clock });
      return hit;
    }
    const value = create();
    this.map.set(key, value);
    if (this.bytesOf) {
      const bytes = this.bytesOf(value);
      this.sizes.set(key, { bytes, build: room.build, used: ++room.clock });
      room.bytes += bytes;
    }
    while (this.map.size > this.most) this.drop(this.map.keys().next().value);
    return value;
  }

  drop(key) {
    this.map.delete(key);
    room.bytes -= this.sizes.get(key)?.bytes ?? 0;
    this.sizes.delete(key);
  }

  // The entry that has gone unused for longest, unless it is part of the robot in hand
  get oldest() {
    const [key] = this.map.keys(), size = this.sizes.get(key);
    return size && size.build !== room.build ? { cache: this, key, used: size.used } : null;
  }
}

// A triangle of a solid takes some 180 bytes in the CAD kernel, and its corners as a mesh or as faces come on top.
// One robot of 100 items is about 40 MB, all its solids together (as made, in place, drilled).
const ROOM = 60e6;                          // bytes, for the solids of all caches together
const PER_TRIANGLE = { raw: 220, placed: 240, final: 210, sweep: 180 };
const room = { bytes: 0, build: 0, clock: 0 };         // build: the number of the robot that is being put together
const weightOf = (kind) => (value) => ((value.numTri ? value : value.solid)?.numTri() ?? 0) * PER_TRIANGLE[kind];

// After a robot: what has gone unused for longest goes, until the rest fits. The robot itself stays, and a second one of
// its size always fits beside it, or two agents at one computer would push out each other's work all the time.
function makeSpace() {
  const weighty = Object.values(caches).filter((cache) => cache.bytesOf);
  if (room.bytes <= ROOM) return;
  const own = weighty.flatMap((cache) => [...cache.sizes.values()]).reduce((sum, size) => sum + (size.build === room.build ? size.bytes : 0), 0);
  const most = Math.max(ROOM, 2.2 * own);
  while (room.bytes > most) {
    const old = weighty.map((cache) => cache.oldest).filter(Boolean);
    if (!old.length) return;
    const { cache, key } = old.reduce((p, q) => (q.used < p.used ? q : p));
    cache.drop(key);
  }
}

/** Forgets everything that is kept to be quick the next time. Robots that are in somebody's hands stay whole. */
export function forgetWork() {
  for (const cache of Object.values(caches)) for (const key of [...cache.map.keys()]) cache.drop(key);
}

/** Bytes the kept solids are reckoned to take. */
export const keptBytes = () => room.bytes;

const caches = {
  raw: new Cache(300, weightOf('raw')), placed: new Cache(400, weightOf('placed')), final: new Cache(400, weightOf('final')), contact: new Cache(3000), overlap: new Cache(3000),
  walls: new Cache(1500), sweep: new Cache(150, weightOf('sweep')), swing: new Cache(200), profile: new Cache(100), voxels: new Cache(500),
  route: new Cache(800), spread: new Cache(1500),
};
const usual = Object.fromEntries(Object.entries(caches).map(([name, cache]) => [name, cache.most]));

// Every entry holds a solid or a mesh, so the caches stay small. A robot has to fit in them three times over all the
// same: with less room than one robot takes, each item would push out the next one that is needed.
function makeRoom(items) {
  const share = Math.max(1, (3 * items) / usual.placed);
  for (const [name, cache] of Object.entries(caches)) cache.most = Math.ceil(usual[name] * share);
}

const hash = (value) => createHash('sha1').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('base64url').slice(0, 20);

// Solids live in WebAssembly memory, which the garbage collector knows nothing about. A solid that is in nobody's
// hands any more is given back here: robots, benches and caches may share solids without counting who has them.
const released = new FinalizationRegistry((twin) => {
  try { twin.delete(); } catch { /* somebody deleted it by hand */ }
});

function keep(solid) {
  const twin = Object.create(Object.getPrototypeOf(solid), { $$: { value: solid.$$ } });
  released.register(solid, twin);
  return solid;
}

// ---------------------------------------------------------------- materials and raw parts

function materialsOf(b) {
  const own = b.design.materials;
  const all = { ...MATERIALS };
  for (const [id, spec] of Object.entries(own)) {
    try {
      all[id] = { ...makeMaterial(spec, all, id), id, own: true };
    } catch (error) {
      b.report.stop(id, `materials.${id}: ${error.message}`, { rank: 14 });
      all[id] = { ...(all[spec.from] ?? all[spec.layers?.[0]?.material] ?? MATERIALS.al6061), id, own: true };
    }
  }
  return all;
}


const failure = (error, extra = {}) => ({ ok: false, error, line: null, logs: [], ...extra });

/** A part or component by itself, in its own frame: solid, mesh, faces, weight per piece. */
function rawOf(b, use, cut) {
  const part = b.design.parts[use];
  const component = COMPONENTS[use];
  if (!part && !component) return null;
  const key = part ? hash([part, materialsUsed(b, part), partsJoined(b, part)]) : `shop:${use}`;
  const name = `${key}|${cut ?? ''}`;
  const build = () => finishRaw(part ? rawPart(b, use, part) : rawComponent(component, cut), name);
  let raw = caches.raw.get(name, build);
  if (raw.error && TOO_SLOW.test(raw.error)) {
    // A busy computer can make honest code run out of time. Try once more, and do not remember a failure like that.
    caches.raw.drop(name);
    raw = caches.raw.get(name, build);
    if (raw.error) caches.raw.drop(name);
  }
  return raw;
}

const TOO_SLOW = /(ran|takes?) longer than/;

function materialsUsed(b, part) {
  const names = new Set();
  JSON.stringify(part, (_, value) => {
    if (typeof value === 'string' && b.design.materials[value]) names.add(value);
    return value;
  });
  return [...names].map((n) => b.design.materials[n]);
}

// Parts that are joined to it by hand: when one of them changes, so does this one.
function partsJoined(b, part, seen = new Set()) {
  const ids = (part.steps ?? []).map((s) => s?.part).filter((id) => typeof id === 'string' && b.design.parts[id] && !seen.has(id));
  ids.forEach((id) => seen.add(id));
  return ids.map((id) => [b.design.parts[id], ...partsJoined(b, b.design.parts[id], seen)]);
}

function rawPart(b, id, part) {
  if (part.make) return rawMade(b, id, part);
  if (!b.materials[part.material]) {
    return { ...failure(`there is no material "${part.material ?? ''}".${materialHint(part.material ?? '', b.design.materials)}`), isPart: true };
  }
  const spec = { name: id, ...part, materials: b.materials };
  const made = cad.runPart(spec, { materials: b.materials, parts: b.design.parts });   // does steps done by hand as well
  if (!made.ok) return { ...failure(made.error), line: made.line, logs: made.logs ?? [], isPart: true };
  const sticker = b.materials[part.material]?.family === 'vinyl';
  return {
    ok: true, isPart: true, solid: made.solid, process: made.process, logs: made.logs ?? [], notes: made.notes ?? [], sticker,
    material: made.material ?? part.material,
    infill: made.process === 'print' ? Math.min(100, Math.max(10, part.infill ?? 100)) / 100 : null,
    ask: part, price: made.price, ...handWork(made),
  };
}

// What the steps at the bench leave behind besides the shape (core/craft.js)
function handWork(made) {
  if (!made.stages) return {};
  const { joined, rest, sound, extra, threads, seams, bends, cracks, hrc, paint, edges } = made;
  return { joined, rest, sound, extra, work: { threads, seams, bends, cracks, hrc, paint, edges } };
}

function rawMade(b, id, part) {
  try {
    const { component, solid, hulls, notes } = make({ ...part, id, name: part.name ?? id }, b.materials);
    return { ok: true, component: { ...component, id }, solid, hulls, notes: notes ?? [], own: true };
  } catch (error) {
    return failure(error.message);
  }
}

function rawComponent(component, cut) {
  const whole = solidOf(component.id, geometry.wasm());
  let solid = whole;
  const stock = lengthOfStock(component), bar = barOf(component);
  const share = cut > 0 && (stock ?? bar) ? cut / (stock ?? bar) : 1;
  const shorter = bar ? ([x, y, z]) => [x * share, y, z] : ([x, y, z]) => [x, y * share, z];
  if (share !== 1) {
    solid = whole.scale(shorter([1, 1, 1]));
    whole.delete();
  }
  const hulls = hullsOf(component.id).map((piece) => piece.map(shorter));
  const sawn = bar && share !== 1 ? { ...component, mounts: component.mounts?.map((m) => ({ ...m, at: shorter(m.at) })) } : component;
  return { ok: true, component: sawn, solid, hulls, share, length: stock ? stock * share : null, notes: [] };
}

// A ram drawn out, or a spring squeezed or pulled, to the length it has between its pins at rest.
function rawAtLength(item, apart) {
  const { raw } = item;
  const { tip, base } = pinsOfItem(item);
  const own = Math.hypot(...sub(tip, base));
  const out = tidy(apart - own, 1);
  if (raw.isPart || Math.abs(out) < 0.3) return raw;
  const ram = item.kind === 'ram';
  if (ram && (out < 0 || out > (item.spec.stroke ?? 0) + 2)) return raw;
  return caches.raw.get(`${raw.key}|${out}`, () => {
    const share = ram ? 1 : Math.max((item.spec.solid ?? 0.3 * own) / own, apart / own);
    const whole = ram ? solidOf(raw.own ? raw.component : raw.component.id, geometry.wasm(), { extend: out }) : raw.solid;
    const solid = ram ? whole : whole.scale([1, share, 1]);
    const moved = ([x, y, z]) => (ram ? [x, y > tip[1] - 1 ? y + out : y, z] : [x, y * share, z]);
    const component = { ...raw.component, pins: { base: moved(base), tip: ram ? moved(tip) : moved(tip) } };
    const drawn = ram ? { out } : { share: (raw.share ?? 1) * share };      // for the page's display models: how far the rod is out, how long the spring is
    return finishRaw({ ...raw, drawn, solid, component, hulls: raw.hulls?.map((piece) => piece.map(moved)), tree: null, pieces: null, walls: null }, `${raw.key}|${out}`);
  });
}

// Things sold by the length have their length along Y.
const BY_LENGTH = new Set(['shaft', 'rod']);
export const lengthOfStock = (c) => (BY_LENGTH.has(c.kind) || c.spec?.stock ? c.axis?.length ?? c.size?.[1] ?? 100 : null);
// The steel merchant's tube and channel lie along X. They are sawn to any length up to spec.maxCut
const barOf = (c) => (c.kind === 'section' ? c.size[0] : null);

function finishRaw(raw, key) {
  if (!raw.ok) return raw;
  keep(raw.solid);
  raw.key = key;
  raw.mesh = geometry.meshOf(raw.solid);
  raw.faces = facesOf(raw.mesh);
  raw.measured = geometry.measure(raw.mesh);
  raw.box = raw.solid.boundingBox();
  raw.size = sub(raw.box.max, raw.box.min);
  if (raw.isPart) raw.wall = raw.size.some((x) => x < 1e-6) ? 0 : geometry.wallsOf(raw.solid, { rays: 120 }).typical;
  return raw;
}

const piecesOf = (raw) => {
  raw.pieces ??= raw.hulls?.length
    ? raw.hulls.map((h) => Float32Array.from(h.flat ? h.flat() : [...h], (x) => x / 1000))
    : geometry.convexPieces(raw.solid);
  return raw.pieces;
};

// ---------------------------------------------------------------- items

function transformOf(design) {
  const r = rotation(goodPoint(design.rot) ? design.rot : [0, 0, 0]);
  const t = goodPoint(design.at) ? design.at : [0, 0, 0];
  if (!design.mirror) return { r, t };
  const k = 'xyz'.indexOf(design.mirror);
  const m = IDENTITY.map((row, i) => row.map((x) => (i === k ? -x : x)));
  return { r: times(m, r), t: apply(m, t), flip: true };
}

const matrixOf = ({ r, t }) => [
  r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, t[0], t[1], t[2], 1,
];

const goodPoint = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

function makeItem(b, design, options = {}) {
  const raw = rawOf(b, design.use, design.cut);
  if (!raw) {
    b.report.stop(design.id, `${design.id}: there is no part or component called "${design.use}".`, { rank: 10, cause: `use-${design.use}` });
    return null;
  }
  if (!raw.ok) {
    const line = raw.line && !/^line \d/.test(raw.error) ? `line ${raw.line}: ` : '';
    b.report.stop(design.use, `part ${design.use}: ${line}${raw.error}`, { rank: 11, cause: `part-${design.use}` });
    b.missing.add(design.id);
    return null;
  }
  const c = raw.component;
  const material = c?.material ?? raw.material;
  const item = {
    index: b.items.length, id: design.id, use: design.use, design, raw, auto: !!options.auto, host: design.id,
    name: c?.name ?? design.use, kind: raw.isPart ? 'part' : c.kind, isPart: !!raw.isPart, sticker: !!raw.sticker,
    material, process: raw.isPart ? raw.process : null, infill: raw.isPart ? raw.infill ?? 0 : 0,
    spec: c?.spec ?? {}, ports: c?.ports ?? {}, axis: c?.axis ?? null, size: raw.size, length: raw.length, wall: raw.wall,
    ownFaces: raw.faces, holes: [], cutters: [], joints: [], drives: [], link: 0, component: c ?? null,
  };
  if (!goodPoint(design.at ?? [0, 0, 0])) {
    b.report.stop(design.id, `${design.id}: at should be three numbers in mm.`, { rank: 10 });
  }
  if (!goodPoint(design.rot ?? [0, 0, 0])) b.report.stop(design.id, `${design.id}: rot should be three angles in degrees.`, { rank: 10 });
  if (design.cut > 0 && c?.kind === 'section' && design.cut > c.spec.maxCut) {
    b.report.stop(design.id, `${design.id}: ${c.id} comes in bars of ${c.spec.maxCut / 1000} m, so ${tidy(design.cut)} mm can't be sawn from one. Weld two together.`, { rank: 20 });
  } else if (design.cut && c && !lengthOfStock(c) && !barOf(c)) {
    b.report.warn(design.id, `${design.id}: cut does nothing here. ${c.id} is not sold by the length: it stays ${raw.size.map((x) => tidy(x, 0)).join(' x ')} mm.`, { rank: 60 });
  }
  setPlace(item, options.transform ?? transformOf(design));
  item.mass = raw.isPart ? 0 : (c.mass ?? 0.01) * (raw.share ?? 1);
  if (raw.isPart) item.mass = bodyOf(b, item, raw).mass;
  item.price = raw.isPart ? priceOf(raw, b.materials[material]) : (c.price ?? 0) * (raw.share && raw.share !== 1 ? Math.max(0.15, raw.share) : 1);
  item.fixes = fixesOf(item);
  item.fixing = item.fixes[0];
  return item;
}

// An item may be held in several ways: welded to the axle, bolted to the beam. Each entry of the list by itself.
function fixesOf(item) {
  const asked = [item.design.fix].flat().filter((fix) => fix && typeof fix === 'object');
  const one = (fix) => fixOf({ ...item, design: { ...item.design, fix } });
  return asked.length ? asked.map(one) : [one(null)];
}

// The weight of a part. What was joined on to it can be of another material: every piece counts with its own.
function bodyOf(b, item, { measured, members }) {
  const one = (m, material, printed) => geometry.massOf(m, b.materials[material]?.density ?? 2.7, { infill: printed ? (item.infill || 1) * 100 : 100 });
  const joined = members ?? piecesOfRaw(item.raw);
  if (!joined) return one(measured, item.material, true);
  const bodies = joined.map((p) => one(p.measured, p.material ?? item.material, p.material === null || p.row?.process?.includes('print')));
  return { ...geometry.combine(bodies), volume: bodies.reduce((s, x) => s + x.volume, 0), bodies };
}

// The part itself and the pieces that were joined on to it at the bench, or null when it is all one.
const piecesOfRaw = (raw) => (raw.joined?.length ? [{ ...raw.rest, id: null, material: null, seams: [] }, ...raw.joined] : null);

// The same, where the item is and as it is after drilling.
function piecesInPlace(b, item, solid) {
  const list = piecesOfRaw(item.raw);
  if (!list) return null;
  const matrix = matrixOf(item.place);
  item.placed.members ??= list.map((p) => ({ ...p, solid: keep(p.solid.transform(matrix)) }));
  if (!solid || !item.cutters.length) return item.placed.members;
  return item.placed.members.map((p) => {
    const left = keep(p.solid.intersect(solid));
    return { ...p, solid: left, measured: geometry.measure(geometry.meshOf(left)) };
  });
}

function setPlace(item, place) {
  const { raw } = item;
  item.place = place;
  item.flip = !!place.flip;
  item.toWorld = (p) => add(apply(place.r, p), place.t);
  item.dirWorld = (d) => apply(place.r, d);
  item.dirOwn = (q) => [0, 1, 2].map((k) => place.r[0][k] * q[0] + place.r[1][k] * q[1] + place.r[2][k] * q[2]);
  item.toOwn = (p) => item.dirOwn(sub(p, place.t));
  const matrix = matrixOf(place);
  item.placedKey = `${raw.key}@${matrix.map((x) => Math.round(x * 1e4) / 1e4).join(',')}`;
  const placed = caches.placed.get(item.placedKey, () => {
    const solid = keep(raw.solid.transform(matrix));
    return { solid, box: solid.boundingBox(), faces: null };
  });
  item.solid0 = placed.solid;
  item.box = placed.box;
  item.placed = placed;
  item.faces = placed.faces;
  item.middle = mul(add(item.box.min, item.box.max), 0.5);
}

// ---------------------------------------------------------------- links

function makeLinks(b) {
  const { design } = b;
  b.links = [{
    index: 0, id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1], limits: null, items: [], drives: [], real: false,
  }];
  const waiting = [];
  for (const [id, link] of Object.entries(design.links)) {
    if (!link) continue;
    waiting.push({
      id, on: link.on ?? 'frame', type: link.type ?? 'spin', at: goodPoint(link.at) ? link.at : [0, 0, 0],
      axis: unit(goodPoint(link.axis) ? link.axis : [0, 1, 0]), limits: link.limits ?? null, short: false,
    });
  }
  for (const item of b.items) {
    if (item.auto || !(item.design.drive || item.design.spin)) continue;
    if (design.links[item.id]) continue;
    const centre = item.axis ? item.toWorld(item.axis.at ?? [0, 0, 0]) : item.middle;
    waiting.push({
      id: item.id, on: item.design.link === item.id ? 'frame' : item.design.link ?? 'frame', type: 'spin', at: centre,
      axis: unit(item.dirWorld([0, 1, 0])), limits: null, short: true,
    });
  }
  let more = true;
  while (waiting.length && more) {
    more = false;
    for (let k = 0; k < waiting.length; k++) {
      const parent = b.links.findIndex((l) => l.id === waiting[k].on);
      if (parent < 0) continue;
      pushLink(b, waiting.splice(k, 1)[0], parent);
      more = true;
      k--;
    }
  }
  for (const link of waiting) {
    b.report.stop(link.id, `${link.id}: it sits on "${link.on}", which ${waiting.some((w) => w.id === link.on) ? 'in turn sits on it' : 'does not exist'}. It is put on frame for now.`, { rank: 12 });
    pushLink(b, link, 0);
  }
  b.links.forEach((l) => { l.atMm = l.at; });
  for (const item of b.items) {
    const wheel = !item.auto && (item.design.drive || item.design.spin) && b.links.some((l) => l.id === item.id && l.short);
    const wanted = wheel ? item.id : item.design.link ?? 'frame';
    const index = b.links.findIndex((l) => l.id === wanted);
    if (index < 0) {
      b.report.stop(item.id, `${item.id}: there is no link "${wanted}". It is put on frame for now.`, { rank: 12, cause: `link-${wanted}` });
    }
    item.link = Math.max(0, index);
    b.links[item.link].items.push(item.index);
  }
}

function pushLink(b, link, parent) {
  b.links.push({ ...link, index: b.links.length, parent, items: [], drives: [], real: false });
}

export const descendsFrom = (links, k, top) => {
  for (let i = k; i >= 0; i = links[i].parent) if (i === top) return true;
  return false;
};

// ---------------------------------------------------------------- hubs, rams and springs that place themselves

// drive: {hub: 'hub-8'} puts that hub on the motor's shaft, in the wheel.
function addHubs(b) {
  for (const item of [...b.items]) {
    const drive = item.design.drive ?? Object.values(b.design.drives).find((d) => d?.to === item.design.link && d.hub);
    if (!drive?.hub || drive.hubDone) continue;
    if (!item.design.drive) continue;
    addHub(b, item.id, drive, item);
  }
  for (const drive of Object.values(b.design.drives)) {
    if (!drive?.hub || !['direct', 'servo'].includes(drive.type)) continue;
    const link = b.design.links[drive.to];
    if (link) addHub(b, drive.to, drive, null);
  }
}

function addHub(b, linkId, drive, wheel) {
  if (b.items.some((i) => i.id === drive.hub)) return;             // it is an item of its own
  const hub = COMPONENTS[drive.hub] ?? (b.design.parts[drive.hub]?.make ? rawOf(b, drive.hub)?.component : null);
  if (!hub) {
    const d = b.items.find((i) => i.id === drive.from)?.axis?.d;
    const fits = Object.values(COMPONENTS).filter((c) => c.kind === 'hub' && c.spec.pcd && c.spec.d === d).map((c) => c.id);
    b.report.warn(linkId, `${linkId}: there is no hub called "${drive.hub}".${fits.length ? ` For the ${tidy(d)} mm shaft of ${drive.from} there is ${fits.join(', ')}.` : ''}`, { rank: 50 });
    return;
  }
  const motor = b.items.find((i) => i.id === drive.from);
  if (!motor?.axis) return;
  const dir = unit(motor.dirWorld([0, 1, 0]));
  const face = sub(motor.toWorld(motor.axis.at), mul(dir, motor.axis.length / 2));
  const half = (hub.axis?.length ?? hub.size?.[1] ?? 12) / 2;
  // Up against the wheel when there is one, but never past the end of the shaft.
  const middle = wheel ? wheel.toWorld(wheel.axis?.at ?? [0, 0, 0]) : add(face, mul(dir, motor.axis.length - half));
  // The shaft has to fill at least 60% of the hub.
  const along = Math.max(half, Math.min(motor.axis.length - 0.2 * half, dot(sub(middle, face), dir)));
  const at = add(face, mul(dir, along));
  // Set screws towards the motor, flange towards the wheel.
  const r = times(motor.place.r, rotation([0, 0, 180]));
  const id = `${linkId}_hub`;
  if (b.items.some((i) => i.id === id)) return;
  const design = { id, use: drive.hub, link: linkId, at, fix: null };
  const made = makeItem(b, design, { auto: true, transform: { r, t: sub(at, apply(r, hub.axis?.at ?? [0, 0, 0])) } });
  if (!made) return;
  made.wheelOf = wheel;
  b.items.push(made);
}

// The hub that came with a wheel is bolted into its core. The core gives before the bolts do.
function fixHubs(b) {
  for (const hub of b.items) {
    const wheel = hub.wheelOf;
    if (!wheel) continue;
    b.exempt(hub, wheel);
    if (!boxesMeet(hub.box, wheel.box, 1.5)) continue;
    const arm = 0.35 * Math.max(hub.size[0], 12);
    const holds = Math.max(600, ((wheel.spec.hubNm ?? 15) * 1000) / arm);
    // That is for a hub that is wrenched out. A load square to the axle only presses it against the side of its hole.
    const pressed = Math.max(holds, 10 * hub.size[0] * Math.min(hub.size[1], wheel.spec.width ?? 20));
    b.addJoint({
      a: wheel.index, b: hub.index, type: 'bolts', n: hub.spec.holes ?? 4, size: hub.spec.bolt ?? 'M4', grade: '8.8', at: hub.middle, bolts: [], soft: 0, area: 400,
      normal: unit(hub.dirWorld([0, 1, 0])), shearN: pressed, tensileN: 0.6 * holds, weakest: `the core of ${wheel.id} tears round the hub`,
      weakestShear: `the core of ${wheel.id} tears round the hub`, weakestTension: `the core of ${wheel.id} tears round the hub`,
    });
  }
}

// A ram or spring that works between two pins is put between them, whatever `at` says.
function placeBetweenPins(b) {
  const jobs = [
    ...Object.entries(b.design.drives).map(([id, d]) => ({ id, d })),
    ...b.items.filter((i) => i.design.drive).map((i) => ({ id: i.id, d: i.design.drive })),
  ];
  for (const { id, d } of jobs) {
    if (!d || !['ram', 'spring'].includes(d.type) || !goodPoint(d.base) || !goodPoint(d.tip)) continue;
    const item = b.items.find((i) => i.id === d.from);
    if (!item || !['ram', 'spring', 'strut'].includes(item.kind)) continue;
    stretchBetween(b, item, d.base, d.tip, id, b.design.links[d.to]?.axis);
  }
}

// Where the eyes of a ram or spring are in its own frame: given by the shop, or the two ends of its body.
export function pinsOfItem(item) {
  const { spec, raw } = item;
  const pins = spec.pins ?? item.component?.pins;
  if (pins?.base && pins?.tip) return pins;
  if (Array.isArray(pins) && pins.length === 2) return { base: pins[0], tip: pins[1] };
  const middle = mul(add(raw.box.min, raw.box.max), 0.5);
  return { base: [middle[0], raw.box.min[1], middle[2]], tip: [middle[0], raw.box.max[1], middle[2]] };
}

// Its eyes lie across its own X, so X is laid along the axis of what it swings and the pins come out parallel to the hinge.
function stretchBetween(b, item, base, tip, id, axis) {
  item.closed = item.spec.closed ?? Math.hypot(...sub(pinsOfItem(item).tip, pinsOfItem(item).base));
  item.raw = rawAtLength(item, Math.hypot(...sub(tip, base)));
  item.component = item.raw.component ?? item.component;
  Object.assign(item, { ownFaces: item.raw.faces, size: item.raw.size });
  const pins = pinsOfItem(item);
  const y = unit(sub(tip, base));
  const up = Math.abs(y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let x = unit([y[1] * up[2] - y[2] * up[1], y[2] * up[0] - y[0] * up[2], y[0] * up[1] - y[1] * up[0]]);
  if (goodPoint(axis) && Math.hypot(...axis) > 0.01) {
    const along = unit(axis);
    const by = along[0] * y[0] + along[1] * y[1] + along[2] * y[2];
    const side = along.map((a, k) => a - by * y[k]);
    const sign = side[0] * x[0] + side[1] * x[1] + side[2] * x[2] < 0 ? -1 : 1;
    if (Math.hypot(...side) > 0.5) x = unit(side).map((a) => a * sign);
  }
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  const r = [0, 1, 2].map((k) => [x[k], y[k], z[k]]);
  const wanted = item.design.at;
  setPlace(item, { r, t: sub(base, apply(r, pins.base)) });
  item.line = null;
  item.pinned = true;
  const gone = wanted ? Math.hypot(...sub(item.middle, item.toWorld ? wanted : base)) : 0;
  if (gone > 60) b.report.note(item.id, `${item.id}: put between the pins of ${id}, from ${spot(base)} to ${spot(tip)}.`);
}

// ---------------------------------------------------------------- the build in progress

function startBuild(design) {
  room.build++;
  const b = {
    design: normalise(design), report: new Report(), items: [], links: [], joints: [], missing: new Set(),
    wasm: geometry.wasm(), catalogue: COMPONENTS, exempted: new Set(), geometry, caches,
  };
  const pairKey = (x, y) => (x.index < y.index ? `${x.index}|${y.index}` : `${y.index}|${x.index}`);
  b.exempt = (x, y) => b.exempted.add(pairKey(x, y));
  b.isExempt = (x, y) => b.exempted.has(pairKey(x, y));
  b.mated = (x, y) => b.isExempt(x, y);
  b.pairKey = pairKey;
  b.passing = new Set();
  b.passes = (x, y) => b.passing.has(pairKey(x, y));
  b.linked = new Set();
  b.joined = (x, y) => b.linked.has(pairKey(x, y));
  b.cached = (kind, key, create) => caches[kind].get(key, create);
  b.keep = keep;
  b.cut = (item, cutter) => item.cutters.push(cutter);
  b.near = (item) => (b.neighbours[item.index] ?? []).map((k) => b.items[k]);
  // Of what an item is made at this spot: a piece that was joined on can be of another material than the part itself.
  b.materialAt = (item, p) => {
    const members = item.isPart && p ? piecesInPlace(b, item) : null;
    if (!members) return item.material;
    const round = [0, 1, 2].flatMap((k) => [-0.4, 0.4].map((d) => p.map((x, j) => (j === k ? x + d : x))));
    const inside = members.map((m) => m.solid.windingNumber(round).filter((w) => w > 0).length);
    const most = Math.max(...inside);
    return (most ? members[inside.indexOf(most)].material : null) ?? item.material;
  };
  b.pinned = (x, y) => b.pinList.some((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x));
  // Links that are meant to run into each other (touches): a cam and what it lifts, a fork and its lug.
  b.meets = (x, y) => b.touchList.some(([p, q]) => (p === x && q === y) || (p === y && q === x));
  b.addJoint = (joint) => {
    joint.index = b.joints.length;
    b.joints.push(joint);
    b.linked.add(pairKey(b.items[joint.a], b.items[joint.b]));
    b.items[joint.a].joints.push(joint.index);
    b.items[joint.b].joints.push(joint.index);
  };
  b.contact = (x, y) => {
    const [p, q] = x.index < y.index ? [x, y] : [y, x];
    const found = b.cached('contact', `${p.placedKey}~${q.placedKey}`, () => {
      const flat = touching(b.wasm, p, q);
      p.placed.faces ??= p.faces;
      q.placed.faces ??= q.faces;
      if (flat.length) return flat;
      const near = nearTouch(p, q);
      return near ? [near] : [];
    });
    return found.map((patch) => ({ ...patch, from: p }));
  };
  return b;
}

function findPairs(b) {
  b.pairs = [];
  b.neighbours = b.items.map(() => []);
  const order = [...b.items].sort((p, q) => p.box.min[0] - q.box.min[0]);
  for (let i = 0; i < order.length; i++) {
    for (let k = i + 1; k < order.length; k++) {
      if (order[k].box.min[0] > order[i].box.max[0] + 2.2) break;
      if (!boxesMeet(order[i].box, order[k].box, 2)) continue;
      const pair = order[i].index < order[k].index ? [order[i], order[k]] : [order[k], order[i]];
      b.pairs.push(pair);
      b.neighbours[pair[0].index].push(pair[1].index);
      b.neighbours[pair[1].index].push(pair[0].index);
    }
  }
  b.pairs.sort((p, q) => p[0].index - q[0].index || p[1].index - q[1].index);
}

// Drills everything that has to be drilled, and weighs what is left.
function finishItems(b) {
  for (const item of b.items) {
    const holes = item.cutters.map((c) => `${spot(c.at, 2)}${spot(c.dir, 3)}${c.d.toFixed(2)}x${c.length.toFixed(1)}`).sort();
    item.finalKey = holes.length ? `${item.placedKey}#${hash(holes.join(''))}` : item.placedKey;
    const done = b.cached('final', item.finalKey, () => {
      const solid = item.cutters.length ? drilled(b, item) : item.solid0;
      const sheet = solid.getMesh();
      return { solid, mesh: geometry.meshOf(solid, sheet), sheet };
    });
    item.solid = done.solid;
    item.mesh = done.mesh;
    item.done = done;
    weigh(b, item, done);
  }
}

function drilled(b, item) {
  const tools = item.cutters.map((c) => cylinderAt(b.wasm, { p: c.at, dir: c.dir }, c.d, -c.length / 2, c.length / 2));
  const tool = tools.length === 1 ? tools[0] : b.wasm.Manifold.union(tools);
  const out = item.solid0.subtract(tool);
  if (tool !== tools[0]) tool.delete();
  tools.forEach((t) => t.delete());
  return keep(out);
}

function weigh(b, item, done) {
  if (item.isPart) {
    done.measured ??= geometry.measure(item.mesh);
    done.members ??= weighedPieces(b, item);
    const body = bodyOf(b, item, done);
    Object.assign(item, { mass: body.mass, com: body.com, inertia: body.inertia, volume: body.volume });
    item.pieces = done.members?.map((p, k) => pieceIn(b, item, p, body.bodies[k])) ?? null;
  } else {
    const { raw } = item;
    raw.body ??= (() => {
      const whole = geometry.massOf(raw.measured, 1);
      return { com: whole.com, inertia: whole.inertia.map((row) => row.map((x) => x / (whole.mass || 1))) };
    })();
    item.com = item.toWorld(raw.body.com);
    item.inertia = geometry.turnInertia(raw.body.inertia.map((row) => row.map((x) => x * item.mass)), item.place.r);
    item.volume = raw.measured.volume / 1000;
  }
}

function weighedPieces(b, item) {
  const list = piecesInPlace(b, item, item.solid);
  return list?.map((p) => (item.cutters.length ? p : { ...p, measured: geometry.measure(geometry.meshOf(p.solid)) })) ?? null;
}

// One piece of a part made of several, for whoever wants to take it off again (core/apart.js)
function pieceIn(b, item, piece, body) {
  const material = piece.material ?? item.material;
  const m = b.materials[material] ?? {};
  const fill = piece.material === null && item.infill ? 0.35 + 0.65 * item.infill : 1;
  return {
    id: piece.id, material, look: m.look ?? null, solid: piece.solid, mass: body.mass, com: body.com, inertia: body.inertia, volume: body.volume,
    tough: (m.tough ?? 20) * body.volume * fill * (item.raw.sound ?? 1),
    seams: piece.seams.map((s) => ({ ...s, at: item.toWorld(s.at), dir: item.dirWorld(s.dir) })),
  };
}

// What it wears for show. It weighs what it weighs, but only what is over the allowance counts at the scales (core/fun/check.js).
function dress(b) {
  const { mass, money, looks } = b.rules ?? limitsOf(b.design);
  b.worn = dressRobot({ items: b.items, links: b.links, design: b.design, limits: { mass: mass ?? undefined, budget: money ?? undefined, looks } });
  for (const { id, say } of b.worn?.problems ?? []) b.report.warn(id, `The look "${id}" is left off: ${say}`, { rank: 90 });
}

const looksOn = (b, link) => (b.worn?.looks ?? []).filter((l) => l.link === link.index && l.kg > 0).map((l) => ({ mass: l.kg, com: l.at }));

function weighLinks(b) {
  for (const link of b.links) {
    const items = link.items.map((k) => b.items[k]).filter((i) => !i.sticker);
    const body = geometry.combine([...items, ...looksOn(b, link)]);
    link.mass = body.mass;
    link.comMm = body.com;
    link.inertia = body.inertia;
    if (link.type === 'spin' || link.type === 'hinge') {
      link.axisInertia = items.length ? geometry.aboutAxis(body, link.at, link.axis) : 0;
      const q = sub(body.com, link.at);
      const off = sub(q, mul(link.axis, dot(q, link.axis)));
      link.offCentre = off;
      link.imbalance = (body.mass * Math.hypot(...off)) / 1000;
    } else {
      link.axisInertia = 0;
      link.imbalance = 0;
    }
  }
}

// What a spinning link looks like to whatever stands in its way. Taken before drilling: bolt holes change nothing.
function sweepLinks(b) {
  for (const link of b.links) {
    link.sweep = null;
    if (link.type !== 'spin' || !link.items.length) {
      link.radius = reachOf(b, link);
      continue;
    }
    const items = link.items.map((k) => b.items[k]).filter((i) => !i.sticker);
    const key = hash([items.map((i) => i.placedKey), link.at, link.axis]);
    // A steel tooth on an aluminium body hits with steel: every joined piece is a body of its own here
    const bodies = items.flatMap((i) => (piecesInPlace(b, i)?.map((p, piece) => ({ i, piece, solid: p.solid, material: p.material ?? i.material }))
      ?? [{ i, piece: null, solid: i.solid0, material: i.material }]));
    const swept = b.cached('sweep', key, () => geometry.sweepOf(
      bodies.map(({ solid, material }, k) => ({ mesh: geometry.meshOf(solid), material, item: k })), { at: link.at, axis: link.axis },
    ));
    link.sweepKey = key;
    link.sweep = {
      ...swept, slabs: swept.slabs.map((s) => ({ ...s, item: bodies[s.item]?.i.index ?? link.items[0], piece: bodies[s.item]?.piece ?? null })),
    };
    link.radius = swept.radius;
  }
}

function reachOf(b, link) {
  let best = 0;
  if (link.type === 'frame' || link.type === 'free') return 0;
  for (const k of link.items) {
    const { box } = b.items[k];
    for (let c = 0; c < 8; c++) {
      const p = [0, 1, 2].map((j) => (c & (1 << j) ? box.max[j] : box.min[j]));
      const q = sub(p, link.at);
      best = Math.max(best, Math.hypot(...sub(q, mul(link.axis, dot(q, link.axis)))));
    }
  }
  return best / 1000;
}

// ---------------------------------------------------------------- compile

/**
 * A design document -> a Robot. Never throws.
 *   limits   those of the match. Without any the robot is judged by what its design was made for
 *   tip      m/s, the most an edge may move: the only limit that changes the machine itself, because faster rotors are held there
 * What is wrong with the build alone is in robot.faults, what limits are held against in robot.facts. A robot that is kept
 * for later can be judged again by any limits with the same tip: under(robot, limits).
 */
export function compile(design, { limits = null, tip = null } = {}) {
  let b;
  const rules = limits ?? limitsOf(design), most = tip ?? tipOf(rules);
  if (rules?.kind === 'mech' && !design.mech) design = { ...design, mech: {} };       // in a match of mechs every machine is one: its builder need not say so
  try {
    b = startBuild(design);
    b.tip = most;
    b.rules = rules;                                                        // only for what the looks may weigh and cost
    build(b);
  } catch (error) {
    if (!b?.report) return under(brokenRobot(design, error), rules);
    if (process.env.KERF_DEBUG) console.error(error);
    halfDone(b);
    b.report.stop('compile', `The workshop tripped over this design: ${error.message}. The last change is the likely cause.`, { rank: 1 });
  }
  makeSpace();
  const robot = assemble(b);
  robot.cells = robot.mass >= 100 ? cellsFor(robot) : null;                // metal that bends for good
  for (const { level, where, say, ids } of [...plumbed(robot), ...fitted(robot)]) {
    robot.faults.push({ level: level === 'stop' ? 'stop' : 'warn', where: String(where ?? ids?.[0] ?? 'machine'), say, rank: 36, ids });
  }
  return under(robot, rules);
}

// After a crash half way there is still something to look at: whatever was placed, as it was placed.
function halfDone(b) {
  b.materials ??= MATERIALS;
  for (const item of b.items) {
    if (item.solid) continue;
    item.solid = item.solid0;
    item.mesh = geometry.meshOf(item.solid0);
    weigh(b, item, {});
  }
  if (!b.links.length) makeLinks(b);
}

function build(b) {
  makeRoom(b.design.items.length);
  b.materials = materialsOf(b);
  for (const design of b.design.items) {
    if (!design || typeof design !== 'object') continue;
    const item = makeItem(b, design);
    if (item) b.items.push(item);
  }
  placeBetweenPins(b);
  wrapTracks(b, { finishRaw, setPlace });
  addHubs(b);
  makeLinks(b);
  listPins(b);
  listDrives(b);
  findPairs(b);
  findShafts(b);
  fixHubs(b);
  mateHardware(b);
  resolveDrives(b);
  fasten(b);
  sweepLinks(b);
  measureEdges(b);
  layWires(b);
  finishItems(b);
  dress(b);
  weighLinks(b);
  findAxles(b);
  markReal(b);
  for (const link of b.links) if (link.halves && !link.real) link.axisInertia += link.halves;       // of clutches and brakes (core/drives/gearbox.js). One with a body of its own is heavy enough without
  checkSwing(b);
  tryLinkages(b);
  readCircuit(b);
  judgeSpeed(b);
  total(b);
  inspect(b);
}

/** Only the items in their places, without joints, wires or inspection: for tools that look for clashes while a design is being drawn. */
export function laid(design) {
  const b = startBuild(design);
  makeRoom(b.design.items.length);
  b.materials = materialsOf(b);
  for (const d of b.design.items) { const item = makeItem(b, d); if (item) b.items.push(item); }
  placeBetweenPins(b);
  return b;
}

/** A robot to look at and nothing more: every part in its place, no bolts, seams, wires or checks. Takes a tenth of the time of compile(). */
export function sketch(design, b = laid(design)) {
  wrapTracks(b, { finishRaw, setPlace });
  makeLinks(b);
  halfDone(b);
  const robot = assemble(b);
  robot.cells = null;
  return robot;
}

// A spinning link that carries others, is pinned to something or rubs on something needs a body of its own.
function markReal(b) {
  const busy = new Set();
  for (const link of b.links) if (link.parent > 0) busy.add(link.parent);
  for (const pin of b.pinList) { busy.add(pin.a); busy.add(pin.b); }
  for (const pair of b.touchList) pair.forEach((k) => busy.add(k));
  const rollers = b.links.filter((link) => !link.banded && rolls(b, link));             // what runs inside a band stands on nothing itself
  const size = scaleOf(b.links.reduce((s, l) => s + (l.mass ?? 0), 0)).L;                // the 25 mm below are for 13.6 kg
  const lowest = Math.min(...rollers.map(bottomOf));
  const floor = Math.min(...b.items.filter((i) => !i.sticker).map((i) => i.box.min[2]));
  for (const link of b.links) {
    // Bought wheels are wheels if they are as low as the others. Anything else has to be near the floor itself.
    const level = outermost(b, link)?.kind === 'wheel' ? lowest : floor;
    link.wheel = rollers.includes(link) && bottomOf(link) < level + 25 * size;
    link.real = link.type === 'spin' && (busy.has(link.index) || dangles(link));
  }
}

// A flail or a pendulum: nothing turns it, and its weight hangs to one side. A disc drawn as spinning would not do.
const dangles = (link) => !link.wheel && !link.drives.length && link.mass > 0.005
  && Math.hypot(...link.offCentre) > 0.12 * link.radius * 1000;

const TYRES = new Set(['rubber', 'foam']);
const bottomOf = (link) => link.at[2] - link.radius * 1000 * Math.sqrt(1 - link.axis[2] ** 2);

function outermost(b, link) {
  const slab = link.sweep?.slabs.reduce((best, s) => (!best || s.r > best.r ? s : best), null);
  return b.items[slab?.item ?? link.items[0]];
}

// Round something with grip, on an axis that lies flat.
function rolls(b, link) {
  if (link.type !== 'spin' || !link.items.length || Math.abs(link.axis[2]) > 0.5) return false;
  const item = outermost(b, link);
  if (item.kind === 'wheel') return true;
  const m = b.materials[item.material];
  // A walker's leg with a rubber hoof has grip but isn't round: its weight hangs to one side of the axis.
  const round = Math.hypot(...link.offCentre) < 0.25 * link.radius * 1000;
  return round && (TYRES.has(m?.family) || /tpu/.test(item.material));
}

function total(b) {
  const items = b.items.filter((i) => !i.sticker);
  const bolts = fastenerMass(b.joints);
  const loops = b.drives.filter((d) => d.loopMass && d.loop === d.loopId);
  b.loopMass = loops.reduce((s, d) => s + d.loopMass, 0);
  b.loopPrice = loops.reduce((s, d) => s + d.loopPrice, 0);
  b.fastenerMass = bolts.mass;
  b.wireMass = b.wires.reduce((s, w) => s + w.mass, 0);
  b.mass = b.items.reduce((s, i) => s + i.mass, 0) + bolts.mass + b.wireMass + b.loopMass + (b.worn?.over.kg ?? 0);
  const made = new Map();
  const seams = b.joints.filter((j) => j.type === 'weld').reduce((s, j) => s + seamPrice('weld', j.length ?? 0), 0);
  b.price = bolts.price + seams + b.loopPrice + b.wires.reduce((s, w) => s + w.price, 0);
  for (const item of b.items) {
    // Cutting the same part twice saves the setting up.
    const again = item.isPart && made.has(item.use);
    made.set(item.use, true);
    item.paid = again ? Math.max(1, item.price - (item.process === 'mill' ? 10 : 3)) : item.price;
    b.price += item.paid;
  }
  b.price += (b.worn?.over.price ?? 0) - savedWhole(b);
  const extras = [
    ...b.links.flatMap((link) => looksOn(b, link)),
    ...b.joints.filter((j) => j.type === 'bolts').flatMap((j) => j.bolts.map((x) => ({ mass: x.mass ?? 0, com: x.at }))),
    ...b.wires.map((w) => ({ mass: w.mass, com: w.path[Math.floor(w.path.length / 2)] ?? [0, 0, 0] })),
  ];
  b.com = b.mass ? geometry.combine([...b.items, ...extras]).com : [0, 0, 0];
  b.min = [0, 1, 2].map((k) => Math.min(...items.map((i) => i.box.min[k]), items.length ? Infinity : 0));
  b.max = [0, 1, 2].map((k) => Math.max(...items.map((i) => i.box.max[k]), items.length ? -Infinity : 0));
  b.size = sub(b.max, b.min);
  b.stance = b.missing.size ? null : stanceOf(b);
  b.footprint = footprintOf(b);
  b.driven = finishDriving(b);
}

/**
 * Bought as a whole machine, from the yard or as a robot (core/kits.js): that costs what the machine costs, less the scrap man's money for everything that is
 * not on the robot. When its parts one by one are cheaper, they cost that. $ to take off the single prices.
 * What somebody did to a part of it afterwards is not in that price.
 */
function savedWhole(b) {
  const seen = new Set();
  let saved = 0;
  for (const [id, { kept = [], as = '' } = {}] of Object.entries(b.design.donors ?? {})) {
    const donor = machineNamed(id);
    if (!donor) continue;
    const left = [...donor.parts, ...donor.scrap].map((p) => p.use);
    let single = 0;
    for (const item of b.items) {
      const own = item.component?.worked ?? item.use, use = as && own.startsWith(as) ? own.slice(as.length) : own, k = left.indexOf(use);
      if (!kept.includes(item.id) || seen.has(item) || k < 0) continue;
      seen.add(item);
      left.splice(k, 1);
      single += donor.kit ? Math.min(item.paid, rowOf(donor, use).price) : item.price;
    }
    const back = left.reduce((s, use) => s + backFor(donor, use), 0);
    saved += Math.max(0, single - (donor.whole - Math.round(back)));
  }
  return saved;
}

function footprintOf(b) {
  const wheels = b.links.filter((l) => l.wheel || l.track);
  const floor = b.min[2];
  const bottom = Math.min(...wheels.map((w) => (w.track ? b.items[w.track.item].box.min[2] : w.at[2] - w.radius * 1000)), Infinity);
  const rest = b.items.filter((i) => !i.sticker && !i.wrapped && !b.links[i.link].wheel);
  const belly = Math.min(...rest.map((i) => i.box.min[2]), Infinity);
  return {
    wheels: wheels.map((w) => w.index), stance: b.stance,
    clearance: wheels.length && Number.isFinite(belly) ? tidy(belly - Math.min(bottom, floor), 1) : 0,
    invertible: !b.missing.size && runsOnItsBack(b),
  };
}

// ---------------------------------------------------------------- the finished robot

function brokenRobot(design, error) {
  const report = new Report();
  report.stop('compile', `This is not a design document: ${error.message}`, { rank: 1 });
  const b = startBuild({});
  b.report = report;
  b.design = normalise(design && typeof design === 'object' ? { name: design.name, class: design.class } : {});
  return assemble(b);
}

const inMetres = (p) => mul(p, 0.001);
// A part of a cab, as core/catalog/cab.js wants to hear of it
const cabPart = (i) => ({ id: i.id, link: i.design.link ?? 'frame', group: i.component.spec.group, high: i.component.spec.high, long: i.component.shape.long, face: FORMS[i.component.shape.form].face?.(i.component.shape), spot: i.toWorld });

function assemble(b) {
  b.materials ??= MATERIALS;
  b.drives ??= [];
  b.pinList ??= [];
  b.touchList ??= [];
  b.wires ??= [];
  if (!b.links.length) b.links = [{ index: 0, id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1], limits: null, items: [], drives: [] }];
  const { paint } = b.design;
  return {
    design: b.design, name: b.design.name, class: b.design.class, cab: cabFrom(b.design.cab, b.items.filter((i) => i.component?.kind === 'cab' && i.toWorld).map(cabPart)),
    faults: b.report.problems, facts: factsOf(b), tip: b.tip ?? null, notes: b.report.notes,
    mass: b.mass ?? 0, price: b.price ?? 0, size: b.size ?? [0, 0, 0], min: b.min ?? [0, 0, 0], max: b.max ?? [0, 0, 0],
    com: b.com ?? [0, 0, 0], hash: hash(b.design),
    items: b.items.filter((i) => i.solid).map((item) => itemOut(b, item, paint)),
    links: b.links.map((link) => linkOut(b, link)),
    joints: b.joints, drives: b.drives.map(driveOut), pins: b.pinList.map(pinOut), touches: b.touchList,
    materials: b.materials, bores: b.bores ?? [], mechanisms: b.mechanisms ?? [],
    circuit: b.circuit ?? { wires: [], feeds: {}, receiver: null, volts: 0, Ah: 0, Wh: 0, R: 0, maxA: 0 },
    wires: b.wireMass ?? 0, fasteners: b.fastenerMass ?? 0, loops: b.loopMass ?? 0,
    masses: { wires: b.wireMass ?? 0, fasteners: b.fastenerMass ?? 0, loops: b.loopMass ?? 0, looks: b.worn ? b.worn.kg - b.worn.over.kg : 0 },
    looks: b.worn?.looks ?? [], worn: b.worn ? { said: b.worn.said, kg: b.worn.kg, price: b.worn.price, watts: b.worn.watts, dim: b.worn.dim, problems: b.worn.problems } : null,
    footprint: b.footprint ?? { wheels: [], clearance: 0, invertible: false }, driving: b.driven ?? null,
  };
}

// The look of an item: its material, the colour it was given, and what was painted or joined on at the bench.
function lookOf(b, item, paint) {
  const part = item.isPart ? item.raw.ask : null;
  // A part that was painted at the bench is in that colour because of the step, which later cuts go through
  const asked = item.design.colour ?? (part?.colour && part.colour !== coatOf(part) ? part.colour : null);
  const lead = item.isPart ? null : tintOf(item.component)?.[0] ?? null;
  const look = lead?.look ?? b.materials[item.material]?.look ?? null;
  const mesh = item.done?.sheet ?? item.solid.getMesh();
  return looksOf({ mesh, look: look ?? undefined, colour: colourIn(paint, asked), paint, lead });
}

// An item as convex pieces, for the physics
function hullsIn({ raw, place: { r, t }, sticker }) {
  return sticker ? [] : piecesOf(raw).map((points) => {
    const out = new Float32Array(points.length);
    for (let k = 0; k < points.length; k += 3) {
      const p = apply(r, [points[k], points[k + 1], points[k + 2]]);
      for (let j = 0; j < 3; j++) out[k + j] = p[j] + t[j] / 1000;
    }
    return out;
  });
}

// Something that is only worked out when somebody asks for it. From then on it is an ordinary field.
function later(object, name, make) {
  const settle = (value) => Object.defineProperty(object, name, { value, writable: true, enumerable: true, configurable: true });
  Object.defineProperty(object, name, { get: () => settle(make())[name], set: settle, enumerable: true, configurable: true });
  return object;
}

function itemOut(b, item, paint) {
  const m = b.materials[item.material] ?? {};
  const fill = item.infill ? 0.35 + 0.65 * item.infill : 1;
  // Pieces take a second or two for a whole new robot, and most changes at the bench are never tried out
  return later({
    index: item.index, id: item.id, use: item.use, name: item.name, kind: item.kind, link: item.link,
    material: item.material, process: item.process, infill: item.infill,
    mass: item.mass, com: item.com, inertia: item.inertia, volume: item.volume, price: item.price,
    solid: item.solid, mesh: item.mesh, hulls: null,
    ...fixingOut(item),
    joints: item.joints,
    tough: item.pieces?.reduce((s, p) => s + p.tough, 0)
      ?? (item.isPart ? (m.tough ?? 20) * item.volume * fill * (item.raw.sound ?? 1) : item.component.tough ?? 50),
    shock: item.isPart ? 1e6 : item.component.shock ?? 1000,
    ...lookOf(b, item, paint), finish: item.design.finish ?? item.raw.ask?.finish ?? 'raw',
    pieces: item.pieces ?? null,          // of a part made of several, the part itself first (core/apart.js)
    work: item.raw.work ?? null,          // threads, seams, bends and cracks made by hand, in the part's own frame
    spec: item.spec, ports: item.ports, axis: item.axis, sticker: item.sticker, auto: item.auto,
    on: item.onMotor ?? null, min: item.box.min, max: item.box.max, holes: item.holes.length, place: item.place,
    line: item.line ? { p: item.line.p, dir: item.line.dir, d: item.line.d, from: item.line.from, to: item.line.to } : null,
    length: item.length ?? null, part: partOf(item, colourIn(paint, item.design.colour)),
    edges: item.edges ?? [], points: item.points ?? [],                                                       // how sharp it is (core/edges.js)
  }, 'hulls', () => hullsIn(item));
}

// How it is held, as asked for or by default: all the ways, and the first of them.
function fixingOut(item) {
  if (!(item.isPart || item.fixes[0].given || item.joints.length)) return { fix: null, fixes: [] };
  const fixes = item.fixes.map(({ type, n, size, grade }) => ({ type, n, size, grade }));
  return { fix: fixes[0], fixes };
}

function linkOut(b, link) {
  const turns = link.type === 'spin' || link.type === 'hinge';
  const limits = link.reach ?? link.limits;
  return {
    index: link.index, id: link.id, parent: link.parent, type: link.type, real: !!link.real, short: !!link.short,
    at: inMetres(link.at), axis: link.axis,
    limits: limits && link.type !== 'spin' ? limits.map((x) => (link.type === 'slide' ? x / 1000 : x * RAD)) : null,
    items: link.items, mass: link.mass ?? 0, com: inMetres(link.comMm ?? link.at), inertia: link.inertia ?? [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
    axisInertia: link.axisInertia ?? 0, radius: link.radius ?? 0, drives: link.drives,
    axle: turns ? link.axle ?? null : null, sweep: link.sweep ?? null, way: link.way || null, imbalance: link.imbalance ?? 0,
    topRpm: link.topRpm ?? 0, tipSpeed: link.tipSpeed ?? 0, energy: link.energy ?? 0, spinUp: link.spinUp ?? null,
    freeRpm: link.freeRpm ?? link.topRpm ?? 0, wheel: !!link.wheel, ...(link.halves && !link.real ? { halves: link.halves } : {}), ...(link.track ? { track: link.track } : {}),
    ...(b.limbs ? { limb: b.limbs.of[link.index], ...(b.limbs.ends.includes(link.index) ? { limbEnd: true } : {}) } : {}),        // of a mech: which limb it belongs to
    hung: link.hung ?? null,        // flails and the like, flung out: { inertia (kg m2 about this axis), radius (m) }
  };
}

function driveOut(drive) {
  const { loopId, loopPrice, ...rest } = drive;
  return { ...rest, loopId: loopId ?? null, loopPrice: loopPrice ?? 0 };
}

const pinOut = (pin) => ({
  index: pin.index, id: pin.id, a: pin.a, b: pin.b, type: pin.type, at: inMetres(pin.p), at2: inMetres(pin.p2), axis: pin.axis,
  length: pin.length / 1000, d: pin.d,
});

// ---------------------------------------------------------------- one part by itself

/**
 * spec.parts: the other parts of the design, for hand work that joins one of them to this one.
 * spec.paint: the colours of the robot that base, accent and trim stand for.
 */
export function fabricate(spec) {
  const b = startBuild({ materials: spec.materials ?? {}, parts: spec.parts ?? {} });
  b.materials = materialsOf(b);
  const id = spec.id ?? spec.name ?? 'part';
  const answer = {
    ok: false, error: null, line: null, logs: [], process: null, mass: 0, price: 0, volume: 0, size: [0, 0, 0], min: [0, 0, 0],
    max: [0, 0, 0], walls: 0, notes: [], mesh: null,
  };
  if (!spec.make && !b.materials[spec.material]) {
    return { ...answer, error: `There is no material "${spec.material}".${materialHint(spec.material, b.design.materials)}` };
  }
  let raw;
  try {
    const { id: _, materials: __, parts: ___, paint: ____, ...part } = spec;
    b.design.parts[id] = part;
    raw = rawOf(b, id);
    makeSpace();
  } catch (error) {
    return { ...answer, error: error.message };
  }
  if (!raw.ok) return { ...answer, error: raw.error, line: raw.line ?? null, logs: raw.logs ?? [] };
  const material = b.materials[raw.material ?? raw.component?.material] ?? {};
  const body = raw.isPart ? bodyOf(b, { raw, material: raw.material, infill: raw.infill }, raw) : { mass: raw.component.mass, com: raw.measured.com };
  const walls = raw.isPart ? geometry.wallsOf(raw.solid) : null;
  const notes = [...(raw.notes ?? [])];
  if (raw.isPart && !raw.sticker) partNotes(raw, material, walls, notes);
  return {
    ...answer, ok: true, logs: raw.logs ?? [], process: raw.process ?? 'component', mass: body.mass, price: raw.isPart ? priceOf(raw, material) : raw.component.price,
    volume: raw.measured.volume / 1000, size: raw.size, min: raw.box.min, max: raw.box.max, walls: walls ? tidy(walls.p5, 2) : null,
    com: body.com, material: raw.material ?? raw.component?.material, component: raw.component ?? null, notes, mesh: raw.mesh,
    solid: raw.solid, ...looksOfRaw(b, raw, spec.paint), ...(raw.work ?? {}),
    pieces: piecesOfRaw(raw)?.map((p, k) => ({
      id: p.id, material: p.material ?? raw.material, mass: body.bodies[k].mass,
      seams: p.seams.map(({ to, how, area, length, shearN, tensileN, weakest }) => ({ to, how, area, length, shearN, tensileN, weakest })),
    })) ?? null,
  };
}

const looksOfRaw = (b, raw, paint) => lookOf(b, {
  isPart: !!raw.isPart, raw, component: raw.component, material: raw.material ?? raw.component?.material, solid: raw.solid, design: {},
}, paint ?? emptyDesign().paint);

function partNotes(raw, material, walls, notes) {
  if (walls.p5 > 0 && walls.p5 < (material.minWall ?? 0) - 0.05) {
    const p = walls.at ? ` near ${spot(walls.at, 0)}` : '';
    notes.push(`The thinnest wall is about ${tidy(walls.p5, 1)} mm${p}. ${material.name} can't be made thinner than ${material.minWall} mm reliably.`);
  }
  const lumps = raw.solid.decompose();
  if (lumps.length > 1 && !notes.some((n) => /separate pieces/.test(n))) notes.push(`It is ${lumps.length} separate pieces. They count as one part but nothing joins them: connect them or make them two parts.`);
  lumps.forEach((l) => l.delete());
  if (fromOneBlock(raw)) {
    const block = raw.size.reduce((s, x) => s * x, 1) / 1000;
    const kept = raw.measured.volume / 1000 / block;
    if (kept < 0.15) notes.push(`${Math.round((1 - kept) * 100)}% of the block becomes chips, and you pay for all of it. Bolting it together from plates would be cheaper.`);
  }
}

// ---------------------------------------------------------------- what the client draws

// The page only knows '#rrggbb'
const tinsOf = (paint = {}) => Object.fromEntries(Object.entries(paint).map(([name, value]) => [name, colourIn(paint, name) ?? value]));

export function model(robot) {
  const labels = labelsOf(robot);
  const mm = (p) => mul(p, 1000).map((x) => tidy(x, 3));
  const drawn = robot.items.map((item, k) => ({
    id: item.id, label: labels.items[k], name: item.name, kind: item.kind, use: item.use, link: item.link, material: item.material,
    look: item.look, colour: item.colour, finish: item.finish, mass: item.mass, sticker: item.sticker, on: turnsWithDrive(robot, item),
    plan: planOf(item), mesh: geometry.packMesh(item.mesh), auto: item.auto,
    cells: robot.cells?.has(item.id) ? cellsOut(robot.cells.get(item.id)) : undefined,
    tints: item.tints ?? undefined,         // copper here, plastic there; paint and joined pieces of a part
    part: item.part ?? undefined,           // which display model it has on the page, and where that goes
    hold: holdsOf(item),                    // where the arms of the yard take hold of something heavy
  }));
  return {
    name: robot.name, class: robot.class, paint: tinsOf(robot.design.paint), mass: robot.mass, price: robot.price, size: robot.size,
    com: robot.com, min: robot.min, max: robot.max,
    cab: robot.cab ?? undefined,              // where somebody sits in it: { link, seat, look, levers, pedals, glass }, mm (client/show/cab.js)
    links: robot.links.map((l, k) => ({
      id: l.id, label: labels.links[k], parent: l.parent, type: l.type, at: mm(l.at), axis: l.axis, wheel: l.wheel,
      limits: l.limits ? l.limits.map((x) => (l.type === 'slide' ? x * 1000 : x / RAD)) : null,
    })),
    items: drawn,
    ...(robot.design.mech ? { mech: robot.design.mech } : {}),        // its feet, hands and gyros by name: whoever pilots, hears or films it asks for them
    ...(robot.looks?.length ? { looks: robot.looks, dim: robot.worn.dim } : {}),
    bolts: robot.joints.flatMap((j) => j.bolts.map((x) => ({
      item: robot.items[x.head]?.id ?? null, to: robot.items[x.thread]?.id ?? null, size: j.size, grade: j.grade,
      at: x.at.map((v) => tidy(v, 2)), dir: x.dir, length: tidy(x.length, 1), nut: !!x.nut,
    }))),
    wires: robot.circuit.wires.map((w, k) => ({
      id: w.id, label: labels.wires[k], from: endName(robot, w.from), to: endName(robot, w.to), path: w.path.map((p) => p.map((v) => tidy(v, 1))), od: w.od, conductors: w.conductors, colours: w.colours,
      sleeve: w.sleeve, ties: w.ties, slack: tidy(w.slack, 0), awg: w.awg,
      ends: w.ends.map((e) => ({ type: e.type, at: e.at, dir: e.dir, strain: e.strain })), kind: w.kind,
    })),
    loops: robot.drives.filter((d) => d.plane && (d.type === 'belt' || d.type === 'chain')).map((d) => ({
      drive: d.id, type: d.type, path: d.plane.path, width: d.plane.width,
      driver: robot.items[d.driver]?.id ?? null, driven: robot.items[d.driven]?.id ?? null, use: d.loopId,
    })),
    welds: robot.joints.filter((j) => j.type === 'weld' && j.path).map((j) => ({
      item: robot.items[j.a].id, path: (j.seam ?? j.path).map((p) => p.map((v) => tidy(v, 1))), ...(j.seam && { run: tidy(j.length, 0), throat: tidy(j.throat, 1) }),
    })),
    drives: robot.drives.map((d, k) => driveFor(robot, d, labels.drives[k], mm)),
    ropes: ropesOf(robot).map((r) => ({
      ...r, base: r.base.map((v) => tidy(v, 1)), tip: r.tip.map((v) => tidy(v, 1)), on: r.on.map((k) => robot.links[k].id), od: tidy(r.od, 1), length: tidy(r.length, 0),
      drum: r.drum && { ...r.drum, at: r.drum.at.map((v) => tidy(v, 1)), item: robot.items[r.drum.item]?.id ?? null },
    })),
    pins: robot.pins.map((p, k) => ({ id: p.id, label: labels.pins[k], type: p.type, at: mm(p.at), at2: mm(p.at2), axis: p.axis, a: p.a, b: p.b, d: p.d, length: p.length * 1000 })),
  };
}

const holdsOf = (item) => (item.component?.hold?.length
  ? item.component.hold.map((h) => ({ ...h, at: item.toWorld(h.at).map((x) => tidy(x, 1)), along: item.dirWorld(h.along).map((x) => tidy(x, 4)) })) : undefined);

/*
 * What the page needs to draw the display model of a component (client/parts) in place of the simulation's plain shape: its catalogue entry, or the
 * component of make(), without prices and words, and where its own frame stands in the robot. Null for parts somebody designed.
 *   place: rows of the turn, then the shift in mm · flip: it is a mirror image · share: how much of the length sold is left · out: mm a ram's rod is out
 *   colour: what the owner had it painted
 *   kept: how much of its volume the drilling left. Much less than 1 means that it does not look like the catalogue's any more
 */
function partOf(item, colour) {
  const { raw, place } = item, c = raw.component;
  if (raw.isPart || !c?.shape || c.worked) return null;            // somebody worked on it: it looks like what it is now
  const { id, name, kind, spec, size, box, ports, axis, mount, pins, shape } = c;
  const kept = item.cutters?.length ? geometry.measure(item.mesh).volume / raw.measured.volume : 1;
  const { share = raw.share ?? 1, out = 0 } = raw.drawn ?? {};
  return { entry: { id, name, kind, spec, size, box, ports, axis, mount, pins, shape }, place: [...place.r.flat().map((x) => tidy(x, 6)), ...place.t.map((x) => tidy(x, 3))],
    flip: !!place.flip || undefined, colour: colour ?? undefined, share: Math.abs(share - 1) > 1e-4 ? tidy(share, 5) : undefined, out: out || undefined, kept: kept < 0.999 ? tidy(kept, 3) : undefined };
}

const endName = (robot, end) => `${robot.items[end.item].id}.${end.port}${end.pad === null || end.pad === undefined ? '' : `.${end.pad + 1}`}`;

// What moves what, in the order of the robot's drives (items[].on counts them). base sits on the link that carries
// the moved one, tip on the moved one; both are null where nothing runs between two pins.
function driveFor(robot, d, label, mm) {
  const item = (k) => robot.items[k]?.id ?? null;
  return {
    id: d.id, label, type: d.type, from: item(d.from), fromLink: robot.links[d.fromLink]?.id ?? null, to: robot.links[d.to]?.id ?? null,
    driver: item(d.driver), driven: item(d.driven), use: d.loopId, ratio: tidy(d.ratio, 4), sense: d.sense ?? 1, works: !!d.works,
    base: d.base ? mm(d.base) : null, tip: d.tip ? mm(d.tip) : null, on: [robot.links[robot.links[d.to]?.parent]?.id ?? null, robot.links[d.to]?.id ?? null],
    stroke: tidy((d.stroke ?? 0) * 1000, 1), closed: d.closed ? tidy(d.closed * 1000, 1) : null, wound: d.torsion ? tidy(d.preload / RAD, 1) : null,
    // the clutch or brake it goes through: its halves turn with fromLink and with to
    ...(['clutch', 'brake'].includes(d.type) && robot.items[d.use]?.spec.watts ? { plate: item(d.use) } : {}),
    // the way a track runs round its wheels, so that the page can let it run
    ...(d.type === 'track' && d.circles ? { band: { item: item(d.use), link: robot.links[d.circles[0].link]?.id ?? null, axis: d.circles[0].axis, cord: tidy(d.cord * 1000, 1), circles: d.circles.map((c) => [...mm(c.at), tidy(c.r * 1000, 2)]) } } : {}),
  };
}

// Pulleys and hubs on a motor's shaft turn with that motor: the drive they belong to, for drawing.
function turnsWithDrive(robot, item) {
  if (item.on === null || robot.links[item.link].type === 'spin') return null;
  const drive = robot.drives.find((d) => d.driver === item.index) ?? robot.drives.find((d) => d.from === item.on);
  return drive ? drive.index : null;
}

const plans = new WeakMap();

function planOf(item) {
  if (!plans.has(item.mesh)) plans.set(item.mesh, geometry.planOf(item.solid));
  return plans.get(item.mesh);
}
