// The door to everything a robot wears.
//
//   const worn = dress(built, looks, { scene, light, loose, quality, onSound })
//        built: what buildModel() of client/look.js returns · looks: as core/fun/dress.js made them (model.looks) · light: a Light (lamp.js),
//        one for the scene · loose: a Loose (fly.js), one for the scene · scene: where cloth, beams and smoke stand
//   worn.update(dt, { camera, ray, haze, floor, wind, power, speeds })   once a frame, after the robot was put where it is.
//        power: 0..1, what the pack still gives · speeds: link id → 0..1 · ray(from, way) → m, for lasers
//   worn.show(id, word)         what a program said: a word, a number, a text
//   worn.follow(itemId)         the item was bent or cut: prints and things move with it, and what lost its ground comes off
//   worn.fall(id, { velocity })   worn.hang(id)   worn.tear(id, at, reach)   worn.knock(strength)
//   worn.calm()                 everything still and as at the start, for portraits
//   worn.say                    what could not be made, for the lab page
//   pick(worn, id)              → { at, out, size } in the world, for cameras
import { Box3, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOOKS } from '../../core/fun/list.js';
import { placeOn } from '../../core/fun/place.js';
import { Skin, add, cross, dot, unit } from '../../core/fun/surface.js';
import { fieldOf, flatOf, follow, layArt } from '../../core/fun/wrap.js';
import { islands, trianglesOf, unpackArt } from '../../core/fun/flat.js';
import { Mover } from './anim.js';
import { Cloth } from './cloth.js';
import { coatOver } from './coat.js';
import { flatPrint, printGeometry, refresh } from './decal.js';
import { handfuls, play } from './lamp.js';
import { Laser } from './laser.js';
import { FunKit } from './maker.js';
import { CHANNELS, Channels, LOOK, SCREEN, lookMaterial, stuffId } from './material.js';
import { pictured, slotOf } from './picture.js';
import { Puffs } from './puff.js';
import { Screen } from './screen.js';
import { isMade, model } from './shelf.js';

const { hypot, max, min } = Math, LIT = stuffId('lit');
const DOWN = new Vector3(0, 0, -9.81), v = new Vector3(), w = new Vector3(), q = new Quaternion(), m4 = new Matrix4();
// "arc!flicker": this lamp flickers by itself for as long as nobody tells the look anything
const habit = (name, word) => (name === 'steady' ? 'on' : word === 'on' && name.includes('!') ? name.split('!')[1] : word);
const seedOf = (text) => { let h = 7; for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const dice = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Directions of the robot, in the frame of a place: x to the right of who looks at it, y up, z off the surface */
export function waysOf(look) {
  const z = look.out, x = unit(cross(look.up, z)), y = cross(z, x), into = (d) => [dot(d, x), dot(d, y), dot(d, z)],
    side = Math.abs(look.at[1]) > 3 ? Math.sign(look.at[1]) : look.mirrored ? -1 : 1;
  return {
    front: into([1, 0, 0]), back: into([-1, 0, 0]), left: into([0, 1, 0]), right: into([0, -1, 0]), up: into([0, 0, 1]),
    down: into([0, 0, -1]), outside: into([0, side, 0]), inside: into([0, -side, 0]), off: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0]
  };
}

// Letters that stand for themselves: as triangles for print on a thing, and as outlines for whoever casts them
const standing = (art) => ({ ...trianglesOf(art), outlines: art.layers.map((layer) => islands(layer.loops)) });

// Cutting letters and pictures into triangles takes long, and one machine is dressed three times in an evening: each art is cut once, and
// whoever knows early what will be worn has it cut ahead, one after the other, and its pictures fetched
const cut = new WeakMap(), cutOf = (look) => {
  if (!cut.has(look.art)) { const art = unpackArt(look.art); cut.set(look.art, look.lies === 'print' ? trianglesOf(art) : standing(art)); }
  return cut.get(look.art);
};
export { pictured };
export async function cutAhead(looks, breathe) { const fetched = pictured(looks); for (const look of looks ?? []) if (look.art && look.lies !== 'finish') { try { cutOf(look); } catch { /* said when it is put on */ } await breathe(); } await fetched; }

const MOST = { piece: 70000, robot: 320000 };            // triangles
const trianglesIn = (kit) => [...kit.piles.values()].reduce((sum, p) => sum + p.t / 3, 0);

// When only one end still holds: the place it hangs from, the way to its middle, and how far that is, mm
function heldAt(look) {
  const line = look.path?.p;
  if (!line) {
    const { x } = flatOf(look), out = x[0] > 0 ? x : x.map((q) => -q);
    return { from: add(look.at, out, -look.foot[0] * 0.45), out, long: look.foot[0] * 0.45 };
  }
  const middle = [0, 1, 2].map((k) => line.reduce((sum, p) => sum + p[k], 0) / line.length), way = add(middle, line[0], -1),
    flat = add(way, look.out, -dot(way, look.out)), long = hypot(...flat);
  return { from: line[0], out: long > 1 ? unit(flat) : flatOf(look).x, long: max(10, long) };
}

// How much of a line has something under it, 0 to 1
const under = (look, skin) => {
  const { p, n } = look.path, on = p.filter((q, k) => skin.ray(add(q, n[k], 12), n[k].map((x) => -x), 40));
  return on.length / p.length;
};
const usualOf = (use) => Object.fromEntries(Object.entries(LOOKS[use].takes).map(([k, v]) => [k, typeof v?.[0] === 'string' && Array.isArray(v) ? v[0] : v]));

/** Models one look: → the kit, with everything in the robot's frame, mm. Runs in node too: tools and paper.js use it */
export function shape(look, { level = 'near', skin = null } = {}) {
  // a robot saved before a thing learnt something new is worth as much as one of today
  look = { ...look, takes: { ...usualOf(look.use), ...look.takes } };
  const row = LOOKS[look.use], way = waysOf(look), k = new FunKit({ level, way }), line = look.path?.p,
    art = look.art && look.lies !== 'print' ? cutOf(look) : null;
  const s = {
    use: look.use, name: row.name, lies: look.lies, size: look.size, foot: look.foot, wide: look.wide, long: look.path?.long ?? 0,
    closed: !!look.path?.closed, colours: look.colours, takes: look.takes, text: String(look.takes.text ?? ''),
    scale: look.scale ?? 1, near: level === 'near', n: look.n, twin: !!look.mirrored, way, rnd: dice(seedOf(look.of)), art
  };
  s.print = (more) => art && flatPrint(k, art, more);
  // along a line: does x run to the robot's back or to its front?
  if (line) {
    const mid = line.length >> 1, a = line[max(0, mid - 1)], b = line[min(line.length - 1, mid + 1)];
    k.wayBack = line.at(-1)[0] - line[0][0] > look.path.long * 0.15 ? -1 : 1;
    // and which way across the line is up? 0 on a lid, where nothing hangs
    k.wayUp = unit(cross(look.path.n[mid], b.map((q, j) => q - a[j])))[2];
  }
  if (look.stand) bracket(k, look); else if (look.pad > 1.2 && look.lies === 'flat') cushion(k, look);
  model(k, s); k.settle(mapOf(look, skin)); return k;
}

// Under a stiff foot on uneven ground: what a builder does, a piece of soft foam cut to size
function cushion(k, { foot, pad }) {
  const [a, b] = [foot[0] * 0.42, foot[1] * 0.42], r = min(a, b) * 0.5;
  k.prism(
    [[[-a, -b, r], [a, -b, r], [a, b, r], [-a, b, r]]], -min(pad, 26) - 0.5, 0, { stuff: 'pile', colour: '#26272c' }, { bevel: 0.6 }
  );
}

// What stands upright on a lid does so on a bent strip of aluminium behind it, with a screw through its foot
function bracket(k, { stand, size }) {
  const h = stand / 2, w = Math.min(size * 0.3, 16), deep = Math.min(h * 0.8, 22), top = Math.min(h * 0.3, size * 0.1);
  k.prism([[[-w / 2, -h, 1], [w / 2, -h, 1], [w / 2, top, 3], [-w / 2, top, 3]]], -2.2, -0.4, 'alu', { bevel: 0.2 });
  k.prism([[[-w / 2, -deep, 2], [w / 2, -deep, 2], [w / 2, 0], [-w / 2, 0]]], -h - 0.9, -h + 0.9, 'alu', { axis: 'y', bevel: 0.2 });
  k.on({ at: [0, -h + 0.9, -deep * 0.6], out: [0, 1, 0] }, () => {
    k.lathe([[0, 0], [w * 0.2, 0], [w * 0.17, 1.6], [0, 2]], 'steel');
  });
}

// placeOn walks from the beginning of the line to the place. Every corner of a thing asks for one, and a line round a large machine has thousands of points:
// that stood still for two seconds. Here it is known how far each point is, and placeOn gets only the stretch the place is on
function walker(line) {
  const { p, n, closed } = line, m = closed ? p.length : p.length - 1, far = new Float64Array(m + 1);
  for (let k = 0; k < m; k++) { const a = p[k], b = p[(k + 1) % p.length]; far[k + 1] = far[k] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
  return (s) => {
    let lo = 0, hi = m - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (far[mid + 1] < s) lo = mid + 1; else hi = mid; }
    const e = (lo + 1) % p.length; return placeOn({ p: [p[lo], p[e]], n: [n[lo], n[e]], closed: false }, s - far[lo]);
  };
}

// From the frame a thing was drawn in to where it is on the robot
function mapOf(look, skin) {
  if (look.path) {
    const long = look.path.long, walk = walker(look.path);
    return (x, y, z) => {
      const on = walk(max(0, min(long, x))), side = unit(cross(on.n, on.t)), n = cross(on.t, side),
        past = x < 0 ? x : x > long ? x - long : 0;
      return { p: add(add(add(on.p, side, y), n, z), on.t, past), x: on.t, y: side, n };
    };
  }
  const flat = flatOf(look), x = flat.x, y = flat.y;
  if (look.lies !== 'bend') return (a, b, c) => ({ p: add(add(add(look.at, x, a), y, b), look.out, c), x, y, n: look.out });
  const field = skin ? fieldOf(look, skin, look.foot[0], look.foot[1]) : (a, b) => ({ p: flat.back(a, b), n: look.out });
  return (a, b, c) => {
    const g = field(a, b), fx = unit(add(x, g.n, -dot(x, g.n)));
    return { p: add(g.p, g.n, c), x: fx, y: cross(g.n, fx), n: g.n };
  };
}

class Piece {                                                // one look as it is on the robot
  constructor(look) {
    this.look = look;
    this.id = look.id;
    this.of = look.of;
    this.host = null;
    this.kit = null;
    this.names = [];
    this.first = 0;
    this.movers = [];
    this.lamps = [];
    this.extras = [];
    this.gone = false;
    this.word = look.power === 0 ? 'off' : look.takes.does ?? 'on';
    this.off = 0;
  }
}

export function dress(built, looks, options = {}) { return new Worn(built, looks ?? [], options); }

function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

class Worn {
  constructor(built, looks, { scene = built.group, light = null, loose = null, quality = 'high', onSound = null, slowly = false, first = 0 } = {}) {
    Object.assign(this, { built, scene, light, loose, onSound, first });      // first: so many are on this item already, prints go over them
    this.level = quality === 'low' ? 'middle' : 'near';
    this.lights = new Channels();
    this.hosts = new Map();
    this.pieces = [];
    this.coats = [];
    this.say = [];
    this.time = 0;
    this.puffs = null;
    this.triangles = 0;
    this.rooms = [];
    this.skins = new Map();
    this.pull = DOWN.clone();
    this.swing = new Vector3();
    this.swingV = new Vector3();
    this.was = null;
    this.speed = new Vector3();
    this.power = 1;
    this.shake = 0;
    this.looks = looks;
    if (!slowly) for (const step of this.steps()) void step;
  }

  // One look after the other. Whoever has time (slowly) goes through it himself, a few ms in a picture
  *steps() {
    const { looks } = this;
    for (const look of looks) { try { this.put(look); } catch (error) { this.say.push(`${look.id}: ${error.message}`); } yield; }
    for (const host of this.hosts.values()) { this.merge(host); yield; }
    this.unmade = [...new Set(looks.filter((l) => l.lies !== 'print' && l.lies !== 'finish' && !isMade(l.use)).map((l) => l.use))];
  }

  // ---- putting on

  host(id) {
    if (!this.hosts.has(id)) {
      const item = this.built.byId.get(id);
      if (!item) throw new Error(`there is no item ${id}`);
      const node = new Group();
      node.name = `looks on ${id}`;
      item.node.add(node);
      this.hosts.set(id, { id, item, node, pieces: [], solid: lookMaterial(item.u, this.lights), clear: null, pictures: new Map(), meshes: [] });
    }
    return this.hosts.get(id);
  }
  skinOf(item) {
    let s = this.skins.get(item.id);
    if (!s || s.raw !== item.raw) { s = { raw: item.raw, skin: new Skin(item.raw) }; this.skins.set(item.id, s); }
    return s.skin;
  }

  put(look) {
    if (look.lies === 'finish') {
      for (const id of look.items) {
        const item = this.built.byId.get(id);
        if (!item) continue;
        const mesh = coatOver(item, look);
        item.node.add(mesh);
        this.coats.push({ item, mesh, look, over: item.node.geometry });
      }
      return;
    }
    const host = this.host(look.item), piece = new Piece(look); piece.host = host; host.pieces.push(piece); this.pieces.push(piece);
    if (look.lies === 'print') {
      piece.art = cutOf(look);
      piece.print = layArt(this.skinOf(host.item), look, piece.art);
      piece.print.layerOf = (this.first + this.pieces.length) % 8;
      return;
    }
    piece.anchor = this.anchor(host.item, look);
    if (look.path) piece.under = under(look, this.skinOf(host.item));
    piece.kit = this.modelled(look, look.lies === 'bend' ? this.skinOf(host.item) : null);
    this.wire(piece);
    piece.groups = this.channelled(piece, piece.kit.finish({ dark: 0.85 }).groups);
  }

  // Whoever watches pays for every triangle, whatever an agent puts on: what is very fine, or comes when there is much already, is
  // made in the coarser way that is meant for a robot in the distance
  modelled(look, skin) {
    const usual = this.triangles > MOST.robot ? 'middle' : this.level;
    let kit = shape(look, { level: usual, skin });
    if (usual === 'near' && trianglesIn(kit) > MOST.piece) kit = shape(look, { level: 'middle', skin });
    this.triangles += trianglesIn(kit);
    return kit;
  }

  // Which triangle it stands on, so that it can go where the plate goes
  anchor(item, look) {
    const hit = this.skinOf(item).ray(add(look.at, look.out, 4), look.out.map((x) => -x), 30);
    return hit ? { tri: hit.tri, p: hit.p, n: hit.n, count: item.raw.i.length } : null;
  }

  // Gives its lamps numbers, its screens room, and puts its joints, beams and smoke in place
  wire(piece) {
    const { kit, look, host } = piece;
    piece.names = kit.names ?? [];
    piece.first = this.lights.used;
    piece.map = piece.names.map((_, k) => min(CHANNELS - 1, this.lights.used + k));
    this.lights.used = min(CHANNELS, this.lights.used + piece.names.length);
    piece.rooms = kit.screens.map((s) => this.room(s));
    (kit.pages ?? []).forEach(({ screen, pile, from, to }) => {
      for (let k = from; k < to; k++) { pile.uv[k * 2] += piece.rooms[screen][0]; pile.uv[k * 2 + 1] += piece.rooms[screen][1]; }
    });
    piece.screens = kit.screens.map((s, k) => new Screen({ colour: look.colours[0], ...s }, piece.rooms[k], this.lights));
    piece.nodes = new Map();
    for (const [name, joint] of Object.entries(kit.joints)) {
      const node = new Group(), up = joint.parent ? kit.joints[joint.parent].at : [0, 0, 0];
      node.position.set(...joint.at.map((x, k) => (x - up[k]) / 1000));
      (joint.parent ? piece.nodes.get(joint.parent).inner : host.node).add(node);
      const mover = new Mover(joint, node);
      piece.movers.push(mover);
      piece.nodes.set(name, { node, inner: node, joint, mover });
    }
    // what stands on a joint is measured from there
    const base = (l) => kit.joints[l.moves]?.at ?? [0, 0, 0], metres = (l) => l.at.map((x, k) => (x - base(l)[k]) / 1000);
    const nodeOf = (l) => piece.nodes.get(l.moves)?.inner ?? host.node;
    piece.lampList = kit.lamps.map((l) => ({ ...l, at: metres(l), channel: piece.map[l.channel] }));
    if (this.light)
      for (const group of handfuls(piece.lampList, look.path?.closed ? 1 : undefined))
        piece.lamps.push(
          this.light.add(
            this, { ...group, node: piece.nodes.get(group.moves)?.inner ?? host.node, lights: this.lights, owner: this }
          )
        );
    for (const one of kit.extras) {
      const points = one.points?.map((p) => p.map((x, k) => x - base(one)[k]));
      this.extra(piece, { ...one, at: metres(one), ...(points ? { points } : {}) }, nodeOf(one));
    }
  }
  room({ cols, rows }) {
    let y = 0, x = 0;
    for (;;) {
      const hit = this.rooms.find((r) => x < r.x + r.w && x + cols > r.x && y < r.y + r.h && y + rows > r.y);
      if (!hit) break;
      x = hit.x + hit.w;
      if (x + cols > SCREEN[0]) { x = 0; y += 8; }
      if (y + rows > SCREEN[1]) {
        this.say.push('there are more screens than one robot can have; two of them show the same');
        return [0, 0];
      }
    }
    this.rooms.push({ x, y, w: cols, h: rows });
    return [x, y];
  }

  extra(piece, one, node) {
    if (one.kind === 'laser') {
      const beam = new Laser({ ...one, kind: one.shape ?? 'dot', channel: piece.map[one.channel] }, node, { lights: this.lights });
      this.scene.add(beam.mesh);
      piece.extras.push({ kind: 'laser', beam });
    }
    if (one.kind === 'puff') {
      if (!this.puffs) { this.puffs = new Puffs(); this.scene.add(this.puffs.mesh); }
      piece.extras.push(
        {
          kind: 'puff', source: this.puffs.add(
            { ...one, rate: one.fire ? 0 : one.rate, channel: piece.map[piece.names.indexOf(one.name ?? 'main')] }, node,
            this.lights
          ), fire: one.fire, once: one.once
        }
      );
    }
    if (one.kind === 'sound') piece.sound = { what: one.what, node, at: one.at };
    if (one.kind === 'cloth') {
      const k = piece.kit, pens = [k.pen(one.stuff), k.pen(one.back ?? one.stuff)], map = one.points, nx = one.nx,
        spec = { ...one, fan: one.fan ? one.way.map((x) => x * one.fan) : null, at: (u, t) => map[Math.round(t * one.ny) * (nx + 1) + Math.round(u * nx)] };
      const cloth = new Cloth(
        spec, { material: lookMaterial(null, this.lights), pens, relief: one.rests === false ? null : this.relief() }
      );
      this.scene.add(cloth.mesh);
      piece.extras.push({ kind: 'cloth', cloth, node });
    }
  }

  // How high the robot is at a place, for cloth that lies on it. A coarse map made once from the boxes of everything that does not
  // turn
  relief() {
    if (this.map) return this.map;
    const cell = 0.012, high = new Map();
    for (const item of this.built.byId.values()) {
      if (item.spec.link !== 0) continue;
      const { v: p, i } = item.raw;
      for (let t = 0; t < i.length; t += 3) {
        const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3, z = max(p[a + 2], p[b + 2], p[c + 2]) / 1000,
          x0 = Math.floor(min(p[a], p[b], p[c]) / 1000 / cell), x1 = Math.floor(max(p[a], p[b], p[c]) / 1000 / cell),
          y0 = Math.floor(min(p[a + 1], p[b + 1], p[c + 1]) / 1000 / cell),
          y1 = Math.floor(max(p[a + 1], p[b + 1], p[c + 1]) / 1000 / cell);
        if ((x1 - x0) * (y1 - y0) > 900) {
          for (let x = x0; x <= x1; x++)
            for (let y = y0; y <= y1; y++)
              if (within((x + 0.5) * cell * 1000, (y + 0.5) * cell * 1000, p, a, b, c)) raise(high, x * 4096 + y, z);
          continue;
        }
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) raise(high, x * 4096 + y, z);
      }
    }
    return (this.map = (x, y) => high.get(Math.floor(x / cell) * 4096 + Math.floor(y / cell)) ?? null);
  }

  // Lamp numbers of the look become numbers of the robot
  channelled(piece, groups) {
    if (piece.names.length) for (const { geometry } of groups) {
      const kind = geometry.attributes.aKind.array, tint = geometry.attributes.aTint.array;
      for (let k = 0; k < kind.length; k += 4)
        if (kind[k] === LIT || kind[k + 1] === LOOK.pixels) tint[k + 3] = piece.map[min(piece.map.length - 1, tint[k + 3])];
    }
    for (const g of groups) {
      const node = g.moves && piece.nodes.get(g.moves);
      if (node) { const [x, y, z] = node.joint.at; g.geometry.translate(-x / 1000, -y / 1000, -z / 1000); }
    }
    return groups;
  }

  clearOf(host) { return (host.clear ??= lookMaterial(null, this.lights, { clear: true })); }

  // The same as host.solid, with a picture somebody brought in the place of the screens
  pictureOn(host, id) {
    if (!host.pictures.has(id)) host.pictures.set(id, lookMaterial(host.item.u, { uniforms: { ...this.lights.uniforms, tScreen: slotOf(id) } }));
    return host.pictures.get(id);
  }

  // Everything still on an item in as few draws as possible: all prints in one, only a picture somebody brought wants one of its own
  merge(host) {
    for (const mesh of host.meshes) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    host.meshes = [];
    const solid = [], clear = [], prints = [];
    for (const piece of host.pieces) {
      if (piece.gone || piece.own) continue;
      if (piece.print) {
        if (piece.print.count) {
          const id = piece.art.picture?.id ?? null;
          if (prints.at(-1)?.id !== id) prints.push({ id, all: [], count: 0, mesh: null });
          const sheet = piece.sheet = prints.at(-1);
          piece.range = [sheet.count, piece.print.count];
          sheet.count += piece.print.count;
          sheet.all.push(printGeometry(piece.print, piece.art, { layer: piece.print.layerOf }));
        }
        continue;
      }
      for (const g of piece.groups) {
        const node = g.moves && piece.nodes.get(g.moves);
        if (!node) (g.clear ? clear : solid).push(g.geometry);
        else if (!g.mesh) {
          g.mesh = this.mesh(g.geometry, g.clear ? this.clearOf(host) : host.solid, g.clear);
          node.inner.add(g.mesh);
        }
      }
    }
    const add3 = (list, material, isClear, order) => {
      if (!list.length) return null;
      const mesh = this.mesh(joined(list), material, isClear);
      if (order !== undefined) mesh.renderOrder = order;
      host.node.add(mesh);
      host.meshes.push(mesh);
      return mesh;
    };
    add3(solid, host.solid, false);
    if (clear.length) add3(clear, this.clearOf(host), true);
    prints.forEach((sheet, k) => { sheet.mesh = add3(sheet.all, sheet.id ? this.pictureOn(host, sheet.id) : host.solid, false, 1.5 + k * 0.001); sheet.mesh.castShadow = false; });
  }
  mesh(geometry, material, clear) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = !clear;
    mesh.receiveShadow = true;
    if (clear) mesh.renderOrder = 4;
    return mesh;
  }

  // ---- every frame

  update(dt, { camera = null, ray = () => 20, haze = 0, floor = 0, wind = null, power = 1, speeds = {} } = {}) {
    this.time += dt;
    this.power += (power - this.power) * min(1, dt * 12);
    this.shake = max(0, this.shake - dt * 3);
    this.feel(dt);
    const calm = { pull: this.pull, power: this.power, speed: (id) => speeds[id] ?? max(0, ...Object.values(speeds)) };
    const top = max(0, ...Object.values(speeds));
    for (const p of this.pieces) {
      if (p.gone && !p.extras.length) continue; const feel = p.look.cell ? { ...calm, power: 1 } : calm, n = p.map?.length ?? 0;
      for (let k = 0; k < n; k++) {
        const of = p.look.takes.of,
          one = play(
            habit(p.names[k], p.word), n > 1 ? k / n : 0, this.time + p.look.n * 0.13,
            { speed: of ? speeds[of] ?? top : top }
          ),
          lamp = this.lights.lamps[p.map[k]], flicker = this.shake > 0 && Math.random() < this.shake * 0.5 ? 0.15 : 1,
          level = p.gone ? 0 : one.level * (p.look.power ?? 1) * feel.power ** 1.5 * flicker * (p.level ?? 1);
        if (one.rgb) lamp.set(...one.rgb, level);
        else lamp.set(1, 1, 1, level);
      }
      if (!p.gone) for (const mover of p.movers) mover.update(dt, feel);
      if (!p.gone) for (const s of p.screens ?? []) s.update(this.time);
      if (p.hanging) p.hanging.update(dt, feel);
      for (const e of p.extras) {
        if (e.kind === 'cloth') this.blow(e, dt, { wind, floor, power: feel.power });
        else if (e.kind === 'laser' && camera) e.beam.update({ ray, haze, time: this.time, camera });
      }
    }
    this.puffs?.update(dt, { floor, wind });
    for (const c of this.coats) {
      c.mesh.userData.coat.uGlow.value = 0.35;
      if (c.over !== c.item.node.geometry) { c.mesh.geometry = c.over = c.item.node.geometry; }
    }
  }
  blow({ cloth, node }, dt, { wind, floor, power = 1 }) {
    const { fan } = cloth.spec, air = w.set(0, 0, 0);
    // what a fan blows is never even
    if (fan) {
      const wild = 0.09 * hypot(...fan) * power, t = this.time;
      air.set(...fan).transformDirection(node.matrixWorld).multiplyScalar(hypot(...fan) * power);
      air.x += wild * (Math.sin(t * 7.1) + Math.sin(t * 11.7 + 1));
      air.y += wild * (Math.sin(t * 6.3 + 2) + Math.sin(t * 13.1));
    }
    if (wind) air.add(wind);
    cloth.step(dt, node.matrixWorld, { wind: air, floor });
  }

  // What loose things on the robot feel: gravity less how the robot is being thrown about
  feel(dt) {
    const root = this.built.linkNodes?.[0] ?? this.built.group;
    root.updateWorldMatrix(true, false);
    v.setFromMatrixPosition(root.matrixWorld);
    root.getWorldQuaternion(q);
    if (!this.was) { this.was = v.clone(); }
    const now = w.copy(v).sub(this.was).divideScalar(max(dt, 1e-3));
    this.was.copy(v);
    const jerk = now.clone().sub(this.speed).divideScalar(max(dt, 1e-3)).clampLength(0, 90);
    this.speed.lerp(now, 0.7);
    this.pull.lerp(jerk.negate().add(DOWN).applyQuaternion(q.invert()), min(1, dt * 40));
    // hair and feathers follow late and swing past
    const want = v.copy(this.pull).sub(DOWN).multiplyScalar(1 / 34).clampLength(0, 1);
    this.swingV.addScaledVector(want.sub(this.swing), dt * 190).multiplyScalar(Math.exp(-dt * 7));
    this.swing.addScaledVector(this.swingV, dt).clampLength(0, 1.2);
    this.lights.sway.copy(this.swing).multiplyScalar(0.3);
    this.lights.sway.x += Math.sin(this.time * 2.1) * 0.004;
    this.lights.sway.y += Math.sin(this.time * 1.7 + 1) * 0.004;
  }

  // ---- what programs and hits do to it

  named(id) { return this.pieces.filter((p) => (p.id === id || p.of === id) && !p.gone); }
  show(id, word) {
    const list = this.named(id);
    if (word === null || word === undefined) { for (const p of list) this.back(p); return list.length; }
    for (const p of list) {
      if (typeof word === 'string' && /^#[0-9a-f]{6}$/i.test(word)) { p.screens?.forEach((s) => s.hue(word)); continue; }
      p.screens?.forEach((s) => s.word(word));
      const took = p.movers.some((m) => m.word(word)) || p.screens?.length;
      if (!took || word === 'on' || word === 'off') p.word = word === 'on' ? p.look.takes.does ?? 'on' : word;
      for (const e of p.extras) if (e.fire && !e.spent && (word === 'fire' || word === 'puff')) {
        this.puffs.fire(e.source, e.fire);
        // one shot a tube, one tube a word
        if (e.once) { e.spent = true; break; }
      }
      if (p.sound) this.onSound?.({ ...p.sound, word, at: v.set(...p.sound.at).applyMatrix4(p.sound.node.matrixWorld).clone() });
    }
    return list.length;
  }
  // As it was before anybody said anything
  back(p) {
    p.word = p.look.power === 0 ? 'off' : p.look.takes.does ?? 'on';
    p.screens?.forEach((s) => s.word(s.first ?? ''));
    for (const m of p.movers) if (!m.word('calm')) m.word('off');
  }

  /** Everything of it that is not on the robot itself: cloth, beams, smoke, lamps. For a machine that is put away for a moment */
  hide(on = true) {
    this.hidden = on;
    for (const p of this.pieces) for (const e of p.extras) {
      if (e.cloth) e.cloth.mesh.visible = !on;
      if (e.beam) e.beam.mesh.visible = !on && !p.gone;
    }
    if (this.puffs) this.puffs.mesh.visible = !on;
  }

  knock(strength = 1) {
    this.shake = min(1, this.shake + strength * 0.5);
    for (const p of this.pieces) if (!p.gone) for (const mover of p.movers) mover.knock(strength);
  }

  // Takes one thing out of the common mesh, into a node of its own
  apart(piece) {
    const node = new Group(), { host } = piece;
    for (const g of piece.groups) {
      if (g.mesh) continue;
      const mesh = this.mesh(g.geometry, g.clear ? this.clearOf(host) : host.solid, g.clear);
      node.add(mesh);
    }
    for (const { node: n, joint } of piece.nodes.values()) if (!joint.parent) node.add(n);
    piece.own = node;
    this.merge(host);
    return node;
  }
  /** quiet: it is gone, and nobody has to see it fly (after a jump in time) */
  fall(id, { velocity = new Vector3(), quiet = false } = {}) {
    for (const piece of this.named(id)) {
      if (piece.print) { piece.gone = true; this.merge(piece.host); continue; }
      const node = piece.own ?? this.apart(piece), root = piece.host.node;
      root.updateWorldMatrix(true, false);
      piece.gone = true;
      node.removeFromParent();
      for (const lamp of piece.lamps) this.light.drop(this, lamp);
      piece.lamps = [];
      const box = new Box3().setFromObject(node), mid = box.getCenter(new Vector3()),
        size = box.getSize(new Vector3()).multiplyScalar(0.5), out = new Group();
      node.position.copy(mid).negate();
      out.add(node);
      root.matrixWorld.decompose(v, q, w); out.quaternion.copy(q); out.position.copy(mid).applyMatrix4(root.matrixWorld);
      for (const e of piece.extras) {
        if (e.kind === 'cloth') {
          if (quiet) e.cloth.mesh.visible = false;
          else if (!node.children.length) e.cloth.drop();
          else e.node = node;
        } else if (e.kind === 'laser') e.beam.mesh.visible = false;
        else if (e.kind === 'puff') this.puffs.drop(e.source);
      }
      for (const child of node.children) child.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      const thin = min(size.x, size.y, size.z), long = max(size.x, size.y, size.z),
        soft = piece.look.kg / max(1e-6, size.x * size.y * size.z * 8) < 60;
      if (node.children.length && !quiet)
        this.loose?.throw(out, { velocity, radius: long * 0.8, low: max(0.002, thin), light: soft ? 0.6 : 0.12 });
    }
  }
  /** It came loose at one end and swings there */
  hang(id) {
    for (const piece of this.named(id)) {
      if (piece.print || piece.hanging) continue;
      const node = this.apart(piece), { look } = piece, { from, out, long } = heldAt(look), edge = from.map((x) => x / 1000), hinge = new Group();
      hinge.position.set(...edge);
      node.position.set(...edge.map((x) => -x));
      hinge.add(node);
      piece.host.node.add(hinge);
      // on a wall it turns about the one screw that is left, until it hangs or its end is on the floor. On a lid the other end comes up,
      // and stays up a little: it opens away from what it sits on, the other way round it would sink into it
      const wall = Math.abs(look.out[2]) < 0.6, down = Math.asin(min(1, max(0.05, from[2] / (long * 2)))) * 180 / Math.PI;
      piece.hanging = new Mover(
        {
          kind: 'hang', at: edge, axis: wall ? look.out : unit(cross(out, look.out)), up: out.map((x) => -x), long: max(20, long),
          damp: wall ? 3 : 2.2, range: wall ? [-down, down] : [look.path ? 5 : 13, 165]
        },
        hinge
      );
    }
  }
  tear(id, at, reach = 0.05) {
    let gone = 0;
    for (const p of this.named(id)) for (const e of p.extras) if (e.kind === 'cloth') gone += e.cloth.tear(at, reach);
    return gone;
  }

  /** The item has another shape now */
  follow(itemId) {
    const host = this.hosts.get(itemId);
    for (const c of this.coats) if (c.item.id === itemId) c.mesh.geometry = c.over = c.item.node.geometry;
    if (!host) return;
    // Take the old triangles before skinOf replaces them. A first cut can even keep their number while changing their order.
    const before = this.skins.get(itemId)?.raw, skin = this.skinOf(host.item), lost = [];
    let again = false, same = null;
    for (const piece of host.pieces) {
      if (piece.gone) continue;
      if (piece.print) {
        same ??= equal(before?.i, skin.i) && equal(before?.fresh, host.item.raw.fresh);
        if (!same || !follow(piece.print, skin)) {
          piece.print = { ...layArt(skin, piece.look, piece.art), layerOf: piece.print.layerOf };
          again = true;
        } else if (piece.sheet?.mesh.parent) refresh(piece.sheet.mesh.geometry, piece.print, piece.range[0]);
        continue;
      }
      // a string of bulbs over a gap still holds at both ends; with a fifth of its hooks gone it comes down
      if (piece.under && under(piece.look, skin) < piece.under * 0.8) { lost.push(piece.id); continue; }
      const old = piece.anchor;
      if (!old) continue;
      const hit = skin.ray(add(old.p, piece.look.out, 25), piece.look.out.map((x) => -x), 60);
      if (!hit) { lost.push(piece.id); continue; }
      const by = [0, 1, 2].map((k) => hit.p[k] - old.p[k]);
      if (hypot(...by) < 0.3) continue;
      old.p = hit.p;
      if (hypot(...by) > 18) { lost.push(piece.id); continue; }
      m4.makeTranslation(by[0] / 1000, by[1] / 1000, by[2] / 1000);
      for (const g of piece.groups) if (!g.mesh) g.geometry.applyMatrix4(m4);
      for (const { node, joint } of piece.nodes.values()) if (!joint.parent) {
        node.position.add(v.setFromMatrixPosition(m4));
        for (const mover of piece.movers) mover.home.copy(mover.node.position);
      }
      again = true;
    }
    if (again) this.merge(host); return lost;
  }

  calm() {
    this.swing.set(0, 0, 0);
    this.swingV.set(0, 0, 0);
    this.was = null;
    this.speed.set(0, 0, 0);
    this.pull.copy(DOWN);
    this.shake = 0;
    for (const p of this.pieces) for (const e of p.extras) e.spent = false;
    for (const p of this.pieces) for (const mover of p.movers) mover.calm();
  }
  /** Cloth hangs as it would after a while */
  rest(seconds = 1.2) { for (let t = 0; t < seconds; t += 1 / 50) this.update(1 / 50, {}); }
  dispose() {
    this.gone?.();
    this.light?.remove(this);
    this.puffs?.dispose();
    for (const p of this.pieces) for (const e of p.extras) {
      if (e.beam) e.beam.dispose();
      if (e.cloth) { e.cloth.mesh.removeFromParent(); e.cloth.mesh.geometry.dispose(); }
    }
    for (const h of this.hosts.values()) {
      h.node.traverse((o) => o.geometry?.dispose());
      h.node.removeFromParent();
      h.solid.dispose();
      h.clear?.dispose();
      for (const material of h.pictures.values()) material.dispose();
    }
    for (const c of this.coats) { c.mesh.removeFromParent(); c.mesh.material.dispose(); }
    this.lights.dispose();
  }
}

export function pick(worn, id) {
  const p = worn.named(id)[0];
  if (!p) return null;
  const m = p.host.node.matrixWorld;
  return {
    at: new Vector3(...p.look.at.map((x) => x / 1000)).applyMatrix4(m), out: new Vector3(...p.look.out).transformDirection(m),
    size: max(...(p.look.foot ?? [40]), p.look.path?.long ?? 0) / 1000
  };
}

const raise = (map, key, z) => { if (!(map.get(key) >= z)) map.set(key, z); };
const within = (x, y, p, a, b, c) => {
  const s = (i, j) => (p[j] - p[i]) * (y - p[i + 1]) - (p[j + 1] - p[i + 1]) * (x - p[i]), d = s(a, b), e = s(b, c), f = s(c, a);
  return (d >= 0 && e >= 0 && f >= 0) || (d <= 0 && e <= 0 && f <= 0);
};
// One mesh out of many; all have the same attributes, only the size of their index differs
function joined(list) {
  if (list.length === 1) return list[0].clone();
  for (const g of list)
    if (!(g.index.array instanceof Uint32Array))
      g.setIndex([...g.index.array].length ? new g.index.constructor(Uint32Array.from(g.index.array), 1) : g.index);
  return mergeGeometries(list, false);
}
