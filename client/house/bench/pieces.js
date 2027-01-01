// What the things on a bench look like, one by one: every piece of a robot, every row of screws, every seam, belt and wire has a
// picture of its own, so that hands can carry it. They are the same models as everywhere else (client/look.js), made one at a time
// and in advance, a few milliseconds per picture.
//
// A piece: { holder, mid, size, … }     holder: a Group whose zero is the middle of the piece. Its axes are those of the robot
import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { buildModel, screwsOf, wireBetween } from '../../look.js';
import { makeLoop } from '../../parts/moving-loops.js';
import { scars } from './scars.js';
import { crosswise } from '../../stage/acts.js';
import { boxOf } from '../../stage/read.js';

const M = 0.001, FRAME = [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1] }];
const place = [new Matrix4(), new Matrix4()];

// Two parts with the same text for a mesh, a material and a colour are the same picture
const signs = new WeakMap();
function signOf(of) {
  if (!signs.has(of)) signs.set(of, [of.id, of.damage?.fightId, of.use, of.look, of.colour, of.finish, JSON.stringify(of.tints ?? null), textSign(of.mesh.v), textSign(of.mesh.i)].join('|'));
  return signs.get(of);
}
function textSign(text) {
  let h = text.length;
  for (let k = 0; k < text.length; k += 61) h = Math.imul(h ^ text.charCodeAt(k), 16777619);
  return `${text.length}:${h >>> 0}`;
}

// Hoses and their ties are drawn as finely as they are seen from where the camera stands (look/fine.js). At the bench it stands close: always finely
const CLOSE = { add() {}, tube() {} };
const vector = (list) => new Vector3().fromArray(list).multiplyScalar(M);

export class Pieces {
  // root: the group of the robot. dress(object): gives new materials the light of the room (light.adopt). linkOf(item id) → the group of its link
  constructor({ root, dress = (o) => o, linkOf = () => null, name = 'robot' }) {
    Object.assign(this, { root, dress, linkOf, name, made: new Map(), queue: [], byId: new Map(), quality: 'high', apart: 0, dirty: false });
    this.model = { name, wires: [] };
  }

  // ---- what wires ask of the machine they belong to (class Wire in look.js)

  get fine() { return CLOSE; }
  get smallMaterial() { return (this.small ??= buildModel({ name: '', links: FRAME, items: [] }).smallMaterial); }
  itemAt() { return null; }
  inRoot(node, slot = 0) {
    const out = place[slot].identity();
    for (let n = node; n && n !== this.root; n = n.parent) { n.updateMatrix(); out.premultiply(n.matrix); }
    return out;
  }

  // ---- making

  // Everything of a model is made in advance, one piece after the other: call tick() in every picture. What is no longer part of it, and nobody holds, goes:
  // an evening of building changes the same plate a hundred times
  expect(model) {
    this.model = model;
    const all = [...model.items, ...(model.loose ?? [])].filter((of) => of.mesh), signs = new Set(all.map(signOf));
    this.queue = all.filter((of) => !this.made.has(signOf(of)));
    for (const [sign, piece] of this.made) if (!piece.rec && !signs.has(sign)) { piece.built.dispose(); this.made.delete(sign); }
  }

  // ms: how long it may take. → is there anything left?
  tick(ms = 3) {
    const until = performance.now() + ms;
    while (this.queue.length && performance.now() < until) this.item(this.queue.shift());
    return this.queue.length > 0;
  }

  // free(piece): may it be used? Something that is taken away and comes back the same is there twice for a moment
  item(of, free = () => true) {
    const sign = signOf(of);
    let piece = this.made.get(sign);
    if (piece && !free(piece)) piece = null;
    if (!piece) {
      const { min, max } = boxOf(of.mesh), built = buildModel({ name: this.name, links: FRAME, items: [{ ...of, link: 0 }], bolts: [], wires: [], loops: [] });
      if (of.damage) scars(built, of.id, of.damage);
      piece = this.holding(built.group, min, max);
      Object.assign(piece, { of, item: built.byId.get(of.id), built });
      this.made.set(sign, piece);
    }
    return piece;
  }

  // A picture in the frame of the robot is hung up by its middle
  holding(object, min, max) {
    const holder = new Group(), mid = vector(min).add(vector(max)).multiplyScalar(0.5), size = vector(max).sub(vector(min));
    object.position.copy(mid).negate();
    holder.add(object);
    this.dress(holder);
    // nothing in here moves by itself. (A display model has groups that were placed by their matrix: those are left alone)
    holder.traverse((o) => { if (o !== holder && o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    return { holder, object, mid, size };
  }

  // fix: a fixing of the view. → { object, show(n) } or null, when there is nothing to be seen of it
  fixing(fix) {
    if (fix.type === 'bolts' || fix.type === 'clamp') {
      const bolts = crosswise(fix.bolts.filter((b) => b.drawn !== false).map((b) => ({ ...b, size: b.size ?? fix.size })));
      if (!bolts.length) return null;
      const { mesh, show } = screwsOf(bolts, bolts.length);
      this.dress(mesh);
      return { object: mesh, show, dispose: () => { mesh.geometry.dispose(); mesh.material.dispose(); } };
    }
    if (fix.type !== 'weld' || !(fix.path?.length > 1)) return null;
    const built = buildModel({ name: this.name, links: FRAME, items: [], welds: [{ path: fix.path }] }), mesh = built.group.children.find((o) => o.isMesh);
    const all = mesh.geometry.attributes.position.count, bead = 8 * 5 * 6;       // three corners of every triangle, see skin.js
    this.dress(mesh);
    const show = (share, back = false) => {
      const n = Math.min(all, Math.round((all * share) / bead) * bead);
      mesh.visible = n > 0;
      mesh.geometry.setDrawRange(back ? all - n : 0, n);
    };
    return { object: mesh, show, dispose: () => { mesh.geometry.dispose(); mesh.material.dispose(); } };
  }

  loop(spec, partOf = () => null) {
    const [driver, driven] = [spec.driver, spec.driven].map((id) => partOf(id));
    const made = makeLoop(spec, [spec.use, spec.loop, driver?.use, driven?.use, driver?.id], [driver?.part, driven?.part]);
    const min = [0, 1, 2].map((k) => Math.min(...spec.path.map((p) => p[k])) - (k === 1 ? (spec.width ?? 8) / 2 : 3));
    const max = [0, 1, 2].map((k) => Math.max(...spec.path.map((p) => p[k])) + (k === 1 ? (spec.width ?? 8) / 2 : 3));
    return Object.assign(this.holding(made.object, min, max), { of: spec, made });
  }

  // The two items at its ends have to be there already
  wire(spec) {
    const wire = wireBetween(spec, this);
    this.dress(wire.object);
    for (const mesh of [...wire.terminals, wire.ties]) if (mesh) this.dress(mesh);
    wire.step(0);
    wire.draw(0);
    return wire;
  }

  // Which items are on the robot now, for the wires
  // instead: the one that is not there any more, if it is still the one that counts
  use(id, piece, instead = null) { if (piece) this.byId.set(id, piece.item); else if (!instead || this.byId.get(id) === instead.item) this.byId.delete(id); }

  dispose() {
    for (const piece of this.made.values()) piece.built.dispose();
    this.made.clear(); this.byId.clear(); this.queue = [];
  }
}

// How something lies when nobody holds it: its thinnest way up, the outside of the machine on top, its longest way along x
export function lyingTurn(size, out = [0, 0, 1], near = null) {
  const s = [size.x, size.y, size.z], thin = s.indexOf(Math.min(...s)), others = [0, 1, 2].filter((k) => k !== thin);
  const long = s[others[0]] >= s[others[1]] ? others[0] : others[1], unit = (k, sign) => { const v = new Vector3(); v.setComponent(k, sign); return v; };
  const up = unit(thin, out[thin] < -0.1 ? -1 : 1), turns = [1, -1].map((sign) => {
    const x = unit(long, sign), y = new Vector3().crossVectors(up, x);
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, up)).invert();
  });
  const best = near && turns[1].angleTo(near) < turns[0].angleTo(near) - 0.01 ? 1 : 0, wide = s[long], deep = s[3 - thin - long];
  return { q: turns[best], wide, deep, high: s[thin] };
}
