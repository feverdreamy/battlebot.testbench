// Reads a model (SPEC.md section 7, with what server/onbench.js adds) the way somebody would who has to build it: where every
// piece is and how large, what holds it, what it sits on, where it comes from. Everything in millimetres in the robot's frame.
import { floats } from '../bytes.js';
import { sectionOf } from './places.js';

const boxes = new WeakMap();        // a mesh → { min, max, corners }
const EPS = 1.5;                    // mm between two things that touch

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const unit = (a) => { const l = Math.hypot(...a); return l > 1e-9 ? mul(a, 1 / l) : [0, 0, 1]; };
export const middle = (list) => mul(list.reduce(add, [0, 0, 0]), 1 / Math.max(1, list.length));

export function boxOf(mesh) {
  let box = boxes.get(mesh);
  if (box) return box;
  const v = floats(mesh.v), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) {
    const k = i % 3;
    if (v[i] < min[k]) min[k] = v[i];
    if (v[i] > max[k]) max[k] = v[i];
  }
  box = { min, max, corners: v.length / 3 };
  boxes.set(mesh, box);
  return box;
}

export const overlaps = (a, b, gap = EPS) => [0, 1, 2].every((k) => a.min[k] <= b.max[k] + gap && b.min[k] <= a.max[k] + gap);

// ---- is it still the same thing?

const near = (a, b, e = 0.01) => a === b || (a && b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e));
export const sameMesh = (a, b) => a === b || (a.v.length === b.v.length && a.v === b.v && a.i === b.i);
const sameTints = (a, b) => (a?.length ?? 0) === (b?.length ?? 0) && (!a || a.every((t, i) => t.look === b[i].look && t.colour === b[i].colour && t.to === b[i].to));
export const sameLook = (a, b) => a.colour === b.colour && a.look === b.look && a.finish === b.finish && sameTints(a.tints, b.tints);

const longest = (path, other) => {        // how far apart two routes with the same number of points are, at most
  if (path.length !== other.length) return Infinity;
  let most = 0;
  for (let i = 0; i < path.length; i++) most = Math.max(most, far(path[i], other[i]));
  return most;
};

const SAME = {
  item: (a, b) => a.damage === b.damage && a.use === b.use && sameMesh(a.mesh, b.mesh) && sameLook(a, b),
  loose: (a, b) => sameMesh(a.mesh, b.mesh) && sameLook(a, b),
  fix: (a, b) => sameFix(a, b, 0.5),
  loop: (a, b) => a.use === b.use && longest(a.path, b.path) < 0.5,
  rope: (a, b) => near(a.base, b.base, 0.5) && near(a.tip, b.tip, 0.5) && Math.abs(a.length - b.length) < 1,
  pin: (a, b) => a.type === b.type && near(a.at, b.at, 0.5) && near(a.axis, b.axis),
  wire: (a, b) => sameEnds(a, b) && longest(a.path, b.path) < 0.5,
};

export function sameFix(a, b, slack) {
  if (a.type !== b.type || a.size !== b.size || a.n !== b.n) return false;
  if (!a.bolts.length) return near(a.at, b.at, Math.max(slack, 3));
  return a.bolts.every((x) => b.bolts.some((y) => far(x.at, y.at) <= slack && dot(x.dir, y.dir) > 0.98));
}

// The same conductor between the same two ports, joined in the same way. It may still lie differently
export const sameEnds = (a, b) => a.from === b.from && a.to === b.to && a.awg === b.awg && a.sleeve === b.sleeve && a.colours.join() === b.colours.join()
  && a.ends.every((e, i) => e.type === b.ends[i].type) && (a.ties?.length ?? 0) === (b.ties?.length ?? 0);

// What became of a piece that is on the robot. null: nothing. 'painted' | 'drilled' (new holes, same place) | 'moved' | 'other' (another piece now)
export function changed(a, b) {
  const looks = sameLook(a, b);
  if (a === b) return null;
  if (a.damage !== b.damage || a.use !== b.use || a.material !== b.material) return 'other';
  if (sameMesh(a.mesh, b.mesh)) return looks ? null : 'painted';
  const p = boxOf(a.mesh), q = boxOf(b.mesh), size = (x) => sub(x.max, x.min);
  if (near(p.min, q.min, 0.6) && near(p.max, q.max, 0.6)) return 'drilled';
  if (near(size(p), size(q), 0.6)) return 'moved';
  // turned: as heavy as before and drawn with as many corners. Another shape with the same id is another piece
  const alike = Math.abs(a.mass - b.mass) <= 0.02 * Math.max(a.mass, b.mass) && Math.abs(p.corners - q.corners) <= 0.1 * Math.max(p.corners, q.corners);
  return alike ? 'moved' : 'other';
}

// ---- the whole machine

const ownerOf = (port) => String(port ?? '').split('.')[0];

export class View {
  constructor(model) {
    this.model = model;
    this.items = new Map();
    const made = model.made ?? {};
    model.items.forEach((of, index) => {
      const box = boxOf(of.mesh), size = sub(box.max, box.min), link = model.links[of.link];
      this.items.set(of.id, {
        id: of.id, of, index, box, mid: mul(add(box.min, box.max), 0.5), size, long: Math.max(...size), link: of.link, linkId: link?.id ?? 'frame', wheel: !!link?.wheel,
        kind: of.kind, use: of.use, own: of.kind === 'part' || Object.hasOwn(made, of.use), made: made[of.use] ?? null, section: sectionOf(of.kind), sticker: !!of.sticker, auto: !!of.auto,
        label: of.label ?? of.id.replaceAll('_', ' '), mass: of.mass,
      });
    });
    this.links = model.links;
    this.fixings = readFixings(model, this.items);
    this.loops = new Map((model.loops ?? []).map((l) => [l.drive, { id: l.drive, of: l, use: l.use, section: 'transmission' }]));
    this.ropes = new Map((model.ropes ?? []).map((r) => [r.id, { id: r.id, of: r, section: 'extras' }]));
    this.pins = new Map((model.pins ?? []).map((p) => [p.id, { id: p.id, of: p }]));
    this.wires = new Map((model.wires ?? []).map((w) => [w.id, {
      id: w.id, of: w, from: ownerOf(w.from), to: ownerOf(w.to), long: w.path.reduce((sum, p, i) => (i ? sum + far(p, w.path[i - 1]) : 0), 0), label: w.label ?? w.id,
    }]));
    this.loose = new Map((model.loose ?? []).map((l) => [l.id, { id: l.id, of: l, made: made[l.id] ?? { process: l.process, material: l.material }, material: l.material, size: l.size ?? sub(boxOf(l.mesh).max, boxOf(l.mesh).min), mass: l.mass }]));
    this.drives = model.drives ?? [];
    this.remarks = model.remarks ?? [];
    this.partners = new Map([...this.items.keys()].map((id) => [id, new Set()]));
    for (const f of this.fixings.values()) if (f.a !== f.b && f.b) { this.partners.get(f.a)?.add(f.b); this.partners.get(f.b)?.add(f.a); }
    const battery = (id) => this.items.get(id)?.kind === 'battery';
    this.live = [...this.wires.values()].flatMap((w) => [w.from, w.to].flatMap((id, i) => (battery(id) ? [{ wire: w.id, i }] : [])));      // ends that make it live
    this.power = this.live.length > 0;
  }

  same(kind, a, b) { return a === b || SAME[kind](a, b); }

  boxOf(mesh) { return boxOf(mesh); }
  middle(mesh) { const box = boxOf(mesh); return mul(add(box.min, box.max), 0.5); }

  // What a piece is pushed onto that no joint of the model says anything about: the motor whose shaft a hub or an arm sits on
  ridesOn(item) {
    const drive = this.drives.find((d) => ['direct', 'servo'].includes(d.type) && d.to === item.linkId && this.items.has(d.from));
    const motor = drive && this.items.get(drive.from);
    if (motor && motor !== item && overlaps(motor.box, item.box, 2)) return motor;
    if (!['hub', 'collar', 'pulley', 'gear', 'sprocket', 'wheel', 'bearing'].includes(item.kind)) return null;
    return [...this.items.values()].find((o) => o.kind === 'shaft' && overlaps(o.box, item.box, 0.5)) ?? null;
  }

  // Items of another link that this one turns on, or that turn on it: a shaft in a bearing, a hub on a motor
  meeting(item) { return [...this.items.values()].filter((o) => o.link !== item.link && overlaps(o.box, item.box, 0.5)); }

  // Where the pieces of this machine that are not wheels are, for the way out of it
  get heart() {
    this.centre ??= mul(add(this.model.min, this.model.max), 0.5);
    return this.centre;
  }
}

const HOLDS = { bolts: 'bolts', weld: 'weld', braze: 'weld', glue: 'glue', rubber: 'rubber', strap: 'strap', print: 'print', press: 'press', clamp: 'clamp' };

// How the pieces are held, one entry for every joint. With an older server only bolts and welds are known.
function readFixings(model, items) {
  const out = new Map(), bolts = model.bolts ?? [];
  const put = (f) => {
    let id = `${f.a}|${f.b ?? ''}|${f.type}`, n = 1;
    while (out.has(id)) id = `${f.a}|${f.b ?? ''}|${f.type}|${++n}`;
    out.set(id, { ...f, id, below: f.bolts.length > 0 && f.bolts.every((b) => b.dir[2] > 0.7) });
  };
  const joints = model.joints ?? guessJoints(model, bolts);
  for (const j of joints) {
    if (!items.has(j.a)) continue;
    const mine = j.bolts ? bolts.slice(j.bolts[0], j.bolts[0] + j.bolts[1]) : [], type = HOLDS[j.type] ?? 'glue';
    if (type === 'print') continue;                                      // one print: there is nothing to do
    const at = j.at ?? items.get(j.a).mid, several = type === 'strap' || type === 'rubber' || type === 'bolts';
    const n = mine.length || (several ? Math.max(1, Math.min(6, j.n ?? 1)) : 1);
    const heads = mine.length || type !== 'bolts' ? mine : circle(at, j.dir ?? [0, 1, 0], n);        // a wheel on its hub: no bolts are drawn, but they are driven in
    put({ a: j.a, b: j.b, type, size: j.size ?? null, grade: j.grade ?? null, n, bolts: heads, at, dir: j.dir ?? null, path: j.path ?? null });
  }
  // a ram, a spring or a winch cable hangs on two pins
  for (const d of model.drives ?? []) {
    if (!['ram', 'spring'].includes(d.type) || !d.base || !d.tip || !items.has(d.from)) continue;
    put({ a: d.from, b: null, type: 'pins', size: null, grade: null, n: 2, bolts: [], at: d.base, dir: null, path: [d.base, d.tip] });
  }
  return out;
}

function circle(at, dir, n) {
  const d = unit(dir), side = unit(Math.abs(d[2]) > 0.8 ? [1, 0, 0] : [d[1], -d[0], 0]), up = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]];
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return { at: add(at, add(mul(side, 13 * Math.cos(a)), mul(up, 13 * Math.sin(a)))), dir: d, length: 12, drawn: false };
  });
}

function guessJoints(model, bolts) {
  const out = [], pairs = new Map();
  bolts.forEach((b, i) => {
    const last = out.at(-1), pair = [b.item, b.to].sort().join('|');
    if (last?.pair === pair && last.bolts[0] + last.bolts[1] === i && last.size === b.size) last.bolts[1]++;
    else out.push({ a: b.to ?? b.item, b: b.item, type: 'bolts', size: b.size, grade: b.grade, bolts: [i, 1], pair });
    pairs.set(pair, true);
  });
  for (const w of model.welds ?? []) {
    const own = model.items.find((x) => x.id === w.item), box = own && boxOf(own.mesh);
    const other = box && model.items.find((x) => x.id !== w.item && x.link === own.link && w.path.some((p) => overlaps(boxOf(x.mesh), { min: p, max: p }, 1)) && overlaps(boxOf(x.mesh), box));
    if (other) out.push({ a: w.item, b: other.id, type: 'weld', at: w.path[0], path: w.path });
  }
  return out;
}

const read = new WeakMap();
export function viewOf(model) {
  if (!read.has(model)) read.set(model, new View(model));
  return read.get(model);
}
