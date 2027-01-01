// The control stand of a bay: a deck with rails, and on it whoever builds here. On the table before them lies the machine as a wooden toy, sixteen
// times smaller, and their gloves move round it. Two thin arms know where the gloves are, and the steel hands do the same sixteen times larger.
// What is too small or too thin for steel they do themselves, on the machine (perform).
//
// Its frame: the middle of the deck, x to the right, y towards the machine, z up from the floor.
import { CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ACTS } from '../crew/index.js';
import { POSES } from '../crew/port/ink.js';
import { HANDSIZE } from '../crew/sizes.js';
import { wearing } from '../house/bench/wearing.js';
import { crewTiming, player } from '../stage/hands.js';
import { placeIn } from './carry.js';
import { boxIn } from './grip.js';
import { plain, Shape, TAU } from './kit.js';
import { adopt } from './light.js';
import { FLOOR } from './plan.js';

export const WAY = 10;                                       // seconds from the stand to a part that lies on the rollers, and on with the tool
const DECK = 1.02, HIGH = 0.41, MOST = 90, UP = new Vector3(0, 0, 1), ONE = new Vector3(1, 1, 1);
export const STAND = { o: -2.3, y: -5.35, deck: DECK, table: new Vector3(0, 0.34, DECK + 0.20), lift: 1.0 / HANDSIZE };

// The gloves lead the steel, for as long as it takes. gloves: () => { R, L } → { at (on the table, in the hall), up, palm, pose }
ACTS.lead = {
  * run(l, act) {
    const { w } = l, eyes = new Vector3();
    yield* l.empty();
    for (let t = 0; ; t += yield) {
      void t;
      const { R, L } = act.gloves();
      l.set({ R: { at: R.at, up: R.up, palm: R.palm, pose: R.pose, stiff: true, k: 1.4 }, L: { at: L.at, up: L.up, palm: L.palm, pose: L.pose, stiff: true, k: 1.4 } });
      l.turnTo(eyes.copy(R.at).add(L.at).multiplyScalar(0.5));
      void w;
    }
  },
  seconds: () => 1e9, anywhere: true,
};

// What the steel hands of the stage have no name for: with these the crew member climbs onto the machine
const ON_IT = new Set(['bolt', 'unbolt', 'setscrew', 'weld', 'glue', 'solder', 'plug', 'unplug', 'belt', 'strap', 'mounts', 'tie', 'rub', 'press', 'pin', 'pry', 'unstrap', 'unpin', 'tug', 'spin', 'work', 'drill', 'paint', 'wire', 'rope', 'cutSeam', 'pull', 'place', 'pick', 'mount', 'measure', 'probe']);
const HERE = new Set(['think', 'read', 'sketch', 'write', 'type', 'talk', 'scratch', 'lean', 'cheer', 'sulk', 'point', 'look']);

export class Stand {
  constructor(bay, crew) {
    Object.assign(this, { bay, crew, worker: null, leading: null });
    this.group = new Group(); this.group.position.set(bay.on(STAND.o), STAND.y, 0); bay.group.add(this.group);
    this.group.add(furniture().mesh());
    this.toy = new Toy(this.group);
    this.arms = feelers(this.group);
    adopt(this.group);
    for (const s of ['R', 'L']) POSES[`steel ${bay.k}${s}`] = new Float32Array(POSES.loose);
    this.made = { R: glove(bay.k, 'R'), L: glove(bay.k, 'L') };
    this.home = this.hall(new Vector3(0, -0.12, DECK + HIGH)); this.face = this.hall(STAND.table);
  }

  hall(p) { const [x, y, z] = this.bay.world([this.group.position.x + p.x, this.group.position.y + p.y, p.z]); return new Vector3(x, y, z); }

  // Somebody stands here from now on
  sit(who) {
    const { crew, bay } = this;
    if (this.worker) crew.remove(this.worker);
    this.leading = null;
    const near = this.hall(new Vector3(-0.86, -0.50, DECK + 0.02));
    const worker = this.worker = crew.add({ name: who.name, look: who.look, home: this.home.toArray(), face: this.face.toArray(), box: { at: near.toArray(), turn: 0, colour: who.tote ?? 'red' } });
    worker.quiet = true; worker.fidget = () => {}; worker.box.cordless = { has: () => true };
    const { stage, stands } = bay, world = (p) => bay.world(stands.toBay(p));
    this.play = player({
      worker: (one) => (one === 'you' ? worker : null), point: world, way: (v) => stands.way(v).toArray(), stage, turn: [0, 0, 0, 1],
      spot: () => ({ at: this.face.toArray(), stand: this.home.toArray() }), object: (key) => bay.seen.of(key)?.node ?? null, own: this.byHand(),
    });
  }

  // Small parts go into its own gloves, the way they really lie and stand
  byHand() {
    const { bay } = this, { seen, group } = bay, world = (p) => new Vector3(...bay.world(p));
    const carried = (a, key, more) => {
      const rec = seen.of(key);
      if (!rec?.node?.parent) return null;
      const { p, q } = placeIn(group, rec.node);
      return { item: key, object: rec.node, from: world(p), fromTurn: q, size: rec.piece.size, own: true, ...more };
    };
    // What the machine wears comes out of a pocket: one sees it as soon as it is in the hand
    const pocket = ({ object, at }) => { const way = this.worker.figure.pos.clone().sub(at).setZ(0); object.visible = false; return [{ from: at.clone().addScaledVector(way.normalize(), 0.30).add(new Vector3(0, 0, -0.08)) }, { picked: () => { object.visible = true; } }]; };
    const dress = wearing(bay.dressed, { from: pocket });
    const letGo = (key) => { const rec = seen.of(key); if (rec) rec.still = false; };
    return {
      near: (a) => (a.on?.do?.firm ? dress[a.on.do.stage](a.on.do) : undefined),
      pick: (a) => { const it = carried(a, a.keys?.[0], { turn: bay.stands.turn, dir: new Vector3(0, 0, -1) }); return it && a.keys.length === 1 ? [{ act: 'pick', ...it }, 'picked'] : null; },
      place: (a) => { const { p, q } = bay.play.placeOf(a.key, a.to), it = carried(a, a.key, { at: world(p), turn: q, dir: bay.play.way(a.from).negate() }); return it ? [{ act: 'place', ...it, leave: seen.lying.parent }, 'placed', { placed: () => letGo(a.key) }] : null; },
      work: (a) => { const rec = seen.of(a.key); return rec?.node?.parent ? byTool(a, placeIn(group, rec.node), rec.piece.size, world) : null; },
    };
  }

  get there() { return !this.worker || this.worker.figure.pos.distanceTo(this.home) < 0.32; }

  // → is somebody playing it?
  perform(who, act, control) {
    if (!this.play) return false;
    if (!act) { this.play(who, null); return false; }
    const dresses = Boolean(act.on?.do?.firm);
    if (dresses) act.whole = () => { this.worker.speed = 2; };           // nobody lets go of it half way
    if (!dresses && !ON_IT.has(act.act) && !HERE.has(act.act)) return false;
    this.rest(); this.busy = dresses || ON_IT.has(act.act);
    if (HERE.has(act.act)) this.back();
    // how quick they are goes by the time there is, and most of that is for the way
    return this.play(who, act.act === 'work' ? { ...act, seconds: Math.max(2, act.seconds - WAY) } : act, control);
  }

  // Back onto the deck, and the hands into the feelers
  back() { const { worker } = this; if (worker) { worker.stance = null; worker.home.copy(this.home); worker.facing.copy(this.face); } }
  lead() {
    if (!this.worker || this.leading) return;
    this.play('you', null); this.busy = false; this.back();
    this.leading = this.worker.do({ act: 'lead', gloves: () => this.made });
  }
  // out of the bay, to this place
  leave(at) { const { worker } = this; if (this.leading) { worker.stop(); this.leading = null; } worker.stance = null; worker.home.copy(at); }
  rest() { if (!this.leading) return; this.worker.stop(); this.leading = null; }

  // The gloves of the last picture lead the steel of the next one: where the steel is told to be, sixteen times smaller, over the table
  update() {
    const { gloves } = this.bay, table = this.hall(STAND.table);
    for (const s of ['R', 'L']) {
      const g = gloves[s], m = this.made[s];
      m.at.set(...g.at).multiplyScalar(HANDSIZE).add(table); m.up.set(...g.up); m.palm.set(...g.palm); POSES[m.pose].set(g.pose);
      // `at` is what is held; the glove is told its own middle
      m.at.addScaledVector(m.palm, -0.13 * HANDSIZE).addScaledVector(m.up, -0.2 * HANDSIZE);
    }
    this.toy.show(this.bay); this.reach();
  }

  // the two thin arms, from their posts to the cuffs
  reach() {
    if (!this.worker) return;
    const pair = this.worker.lanes[0].pair, { x, y, z } = this.bay.group.position, on = Boolean(this.leading) && this.there;
    ['R', 'L'].forEach((s, k) => {
      const q = k ? -1 : 1, post = new Vector3(q * 0.64, 0.46, DECK + 0.46), hand = pair[s], cuff = on ? new Vector3(0, -0.62, 0).multiplyScalar(HANDSIZE).applyQuaternion(hand.q).add(hand.p).sub(new Vector3(x, y, z)).sub(this.group.position) : new Vector3(q * 0.42, 0.10, DECK + 0.50);
      const at = (this.cuffs ??= [cuff.clone(), cuff.clone()])[k].lerp(cuff, on ? 0.5 : 0.08), way = at.clone().sub(post), long = way.length(), arm = 0.40, high = Math.sqrt(Math.max(0.002, arm * arm - (long / 2) ** 2)), elbow = post.clone().addScaledVector(way, 0.5); elbow.z += high; elbow.x += q * 0.03;
      rod(this.arms[k * 3], post, elbow, 0.0085); rod(this.arms[k * 3 + 1], elbow, at, 0.0065);
      this.arms[k * 3 + 2].position.copy(elbow);
    });
  }
}

// One step of the making of a part by hand, on the part where it is: it lies on the rollers, or it is on the machine already
const DRILLED = new Set(['drill', 'mill', 'turn']), REACH = 0.22;
function byTool(a, { p, q }, size, world) {
  const box = boxIn(size, q), near = p.y - box.y / 2, high = p.z + box.z / 2, half = Math.min(REACH, box.x * 0.35), at = (x, y) => world([p.x + x, y, high]), seconds = Math.max(2, a.seconds);
  if (DRILLED.has(a.tool)) return [{ act: 'drill', points: [-half, half].map((x) => ({ at: at(x, near + Math.min(0.12, box.y / 2)), dir: [0, 0, -1], size: 10, length: 12 })) }];
  if (a.tool === 'join') return [{ act: 'weld', path: [at(-half, near), at(half, near)], seconds }];
  if (a.tool === 'paint') return [{ act: 'paint', at: at(0, near + Math.min(0.10, box.y / 2)), colour: a.steps?.at(-1)?.colour, seconds }];
  return [{ act: 'grind', edge: [at(-half, near), at(half, near)], out: [0, 0, 1], seconds }];
}

const glove = (k, s) => ({ at: new Vector3(), up: new Vector3(0, 1, 0), palm: new Vector3(0, 0, -1), pose: `steel ${k}${s}` });
const turn = new Quaternion();
function rod(mesh, from, to, r) { const w = to.clone().sub(from), n = w.length(); mesh.position.copy(from); mesh.quaternion.copy(turn.setFromUnitVectors(UP, w.divideScalar(n || 1))); mesh.scale.set(r, r, n); }
function feelers(parent) {
  const bar = new Shape(), ball = new Shape(), out = [];
  bar.rod('mill', [0, 0, 0], [0, 0, 1], 1, { seg: 12, bevel: 0 }); ball.turn('yellow', [[0, -0.013], [0.009, -0.0094], [0.013, 0], [0.009, 0.0094], [0, 0.013]], { seg: 14 });
  const g = bar.geometry(), b = ball.geometry();
  for (let k = 0; k < 6; k++) { const m = new Mesh(k % 3 === 2 ? b : g, plain); parent.add(m); out.push(m); }
  return out;
}

function furniture() {
  const s = new Shape(), d = DECK, [X, Y, Z] = STAND.table.toArray();
  s.block('mill', [0, 0, d - 0.03], [1.92, 1.50, 0.06], { bevel: 0.012 });
  s.block('frame', [0, 0, d - 0.10], [1.80, 1.38, 0.09], { bevel: 0.012 });
  s.rod('frame', [0, 0, 0.03], [0, 0, d - 0.12], 0.13, { seg: 32 });
  s.turn('frame', [[0, 0], [0.50, 0], [0.50, 0.022], [0.22, 0.07], [0.14, 0.20], [0, 0.20]], { seg: 40 });
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; s.rod('steel', [Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.02], [Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.05], 0.024, { seg: 6 }); }
  // rails on both sides, a ladder to the house
  for (const q of [-1, 1]) {
    const x = q * 0.92, post = (y) => s.rod('yellow', [x, y, d], [x, y, d + 0.34], 0.014, { seg: 12 });
    [-0.68, 0, 0.68].forEach(post);
    s.pipe('yellow', [[x, -0.68, d + 0.34], [x, 0, d + 0.34], [x, 0.68, d + 0.34]], 0.016, { seg: 12 }); s.rod('yellow', [x, -0.68, d + 0.18], [x, 0.68, d + 0.18], 0.010, { seg: 10 });
    s.rod('yellow', [q * 0.20, -0.80, 0.02], [q * 0.20, -0.74, d + 0.30], 0.015, { seg: 12 });
  }
  for (let k = 0; k < 6; k++) s.rod('mill', [-0.20, -0.797 + k * 0.009, 0.16 + k * 0.155], [0.20, -0.797 + k * 0.009, 0.16 + k * 0.155], 0.011, { seg: 10 });
  // the table, with the floor of the bay on it: maple, one line down the middle, and the foot it stands on
  s.block('maple', [X, Y, Z - 0.017], [1.10, 0.62, 0.034], { bevel: 0.010 });
  s.block('red', [X, Y - 0.30, Z + 0.0004], [1.02, 0.006, 0.001], { bevel: 0 }); s.block('red', [X, Y + 0.30, Z + 0.0004], [1.02, 0.006, 0.001], { bevel: 0 });
  s.rod('frame', [X, Y, d], [X, Y, Z - 0.03], 0.04, { seg: 20 });
  for (const q of [-1, 1]) { s.block('frame', [q * 0.64, 0.46, d + 0.012], [0.13, 0.13, 0.024], { bevel: 0.006 }); s.rod('mill', [q * 0.64, 0.46, d + 0.02], [q * 0.64, 0.46, d + 0.42], 0.016, { seg: 16 }); s.rod('yellow', [q * 0.64, 0.46, d + 0.41], [q * 0.64, 0.46, d + 0.475], 0.028, { seg: 24 }); }
  return s;
}

// The machine in wood: a block for every part, a disc for whatever is round. It grows with the machine, and never knows more than that
class Toy {
  constructor(parent) {
    this.root = new Group(); this.root.position.copy(STAND.table); this.root.scale.setScalar(HANDSIZE); parent.add(this.root);
    const wood = new MeshStandardMaterial({ roughness: 0.62, color: '#d9b07c' }), dark = new MeshStandardMaterial({ roughness: 0.62, color: '#9a5a35' });
    const box = new RoundedBoxGeometry(1, 1, 1, 2, 0.06), disc = new CylinderGeometry(0.5, 0.5, 1, 28).rotateX(Math.PI / 2);
    this.blocks = new InstancedMesh(box, wood, MOST); this.discs = new InstancedMesh(disc, dark, MOST);
    for (const m of [this.blocks, this.discs]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(DynamicDrawUsage); this.root.add(m); }
    this.knob = new SphereGeometry(1, 8, 6);
  }

  show(bay) {
    const { stands, seen, stage } = bay, version = stage.shown.version;
    this.root.position.z = STAND.table.z; this.root.children.forEach((m) => { m.position.set(0, stands.root.position.y, stands.root.position.z - 0.33); m.quaternion.copy(stands.root.quaternion); });
    if (version === this.version) return;
    this.version = version;
    const m = new Matrix4(), count = [0, 0];
    for (const rec of seen.onRobot ?? []) {
      const { size, mid } = rec.piece, dims = size.toArray(), round_ = /wheel|roller|tyre|pulley|gear$|sprocket|disc/.test(rec.of.kind ?? ''), k = round_ ? 1 : 0;
      if (count[k] >= MOST) continue;
      const q = new Quaternion(), s = new Vector3(...dims.map((v) => Math.max(v, 0.05)));
      if (round_) { const axis = thinnest(dims); q.setFromUnitVectors(UP, new Vector3().setComponent(axis, 1)); s.set(Math.max(...dims.filter((_, i) => i !== axis)), Math.max(...dims.filter((_, i) => i !== axis)), Math.max(0.05, dims[axis])); }
      (k ? this.discs : this.blocks).setMatrixAt(count[k]++, m.compose(mid, q, s));
    }
    [this.blocks, this.discs].forEach((mesh, k) => { mesh.count = count[k]; mesh.instanceMatrix.needsUpdate = true; });
  }
}
// the axis of a disc is the one along which it is not as wide as in the two others
const thinnest = (d) => { const gap = [Math.abs(d[1] - d[2]), Math.abs(d[0] - d[2]), Math.abs(d[0] - d[1])]; return gap.indexOf(Math.min(...gap)); };

export const crewSeconds = crewTiming(ACTS);
export { FLOOR, ONE };
