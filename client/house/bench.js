// One bench of the house: somebody builds the machine of their agent on it, by hand. The stage (client/stage) knows what comes when,
// the crew (client/crew) has the hands, and here every part is where they have put it.
//
//   const bench = new Bench({ room, crew, sound });      room: from house.addRoom(), its lamps on. perform: false → right order, no hands
//   bench.open(model, { crate });                        everything where it belongs, hands empty
//   bench.change(model, change);                         a 'bench' message of the server, with the model GET /bench has for it
//   bench.does({ tool, about }); bench.hurry();         what the server says the agent is doing; the button "catch up now"
//   bench.take(crate); bench.agent({ … }); bench.test(film | null); bench.hold(true);
//   calm: true (or bench.calm = true at any time)        the owner stays at small movements, a key in one hand and the other on the robot,
//                                                        and parts are there at the moment in which hands would have put them down
//   every frame: bench.step(dt, { seen });               before the picture
//
// What there is on the bench is what hands have brought there. They work in the rhythm of the agent: what it changes in one go is spread
// over the time until it will probably go on, and is never more than 90 seconds behind. Before a test they catch up within 10 seconds,
// when the machine is handed in within 7, and bench.now() (somebody clicks "now" on the drawing) puts everything in its place at once.
// missing() says what is not there yet.
import { Box3, Group, Quaternion, Vector3 } from 'three';
import { COMPONENTS } from '../../core/catalog.js';
import { ACTS } from '../crew/index.js';
import { act } from '../stage/acts.js';
import { crewTiming, player } from '../stage/hands.js';
import { Stage } from '../stage/index.js';
import { boxOf } from '../stage/read.js';
import { BENCH } from './plan.js';
import { Crate } from './bench/crate.js';
import { callOf } from './bench/does.js';
import { Dressed } from './bench/dressed.js';
import { FACE, HIDDEN, HOME, MAT, places, spotOf, TOOLS, TOP } from './bench/floor.js';
import { Handy } from './bench/handy.js';
import { Lying } from './bench/lying.js';
import { Pieces } from './bench/pieces.js';
import { acts } from './bench/playing.js';
import { makeProps } from './bench/props.js';
import { Rooms } from './bench/room-for-hands.js';
import { objectOf, Seen } from './bench/seen.js';
import { Standing } from './bench/standing.js';
import { cornersOf, Metal } from './bench/metal.js';

const NOTHING = {
  items: [], loose: [], bolts: [], wires: [], loops: [], made: {}, min: [0, 0, 0], max: [0, 0, 0],
  links: [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1] }],
};
export const BEHIND = 87;                           // seconds the bench plans to be behind the agent at most: hands sometimes need a second more, and 90 are allowed
const FACING = { yaw: -Math.PI / 2, most: 0.95 };
const UPRIGHT = new Quaternion();
const MANY = 8, SLICE = 40;                                            // parts that nobody has drawn yet, and ms for one picture when so many come at once
const LARGE = 0.25;                                                    // m from corner to corner: hands keep out of a part of that size where it lies
const STEPS_BACK = [-0.50, 1.02, 0.86];                                // where the owner waits while somebody else has the robot
const BESIDE = [-0.98, 1.62, 0.86];                                    // … and while one looks at the finished machine from all sides
const HELPERS = { spare1: [0.36, 0.60, 0.84] };

// Points and directions of the model (mm) at a node of the room
const frame = (node) => ({
  point: (p) => { node.updateWorldMatrix(true, false); return node.localToWorld(new Vector3(...p).multiplyScalar(0.001)).toArray(); },
  way: (v) => new Vector3(...v).applyQuaternion(node.getWorldQuaternion(new Quaternion())).normalize().toArray(),
  turn: node.getWorldQuaternion(new Quaternion()),
});

export class Bench {
  constructor({ room, crew = null, sound = null, perform = true, calm = false, catalogue = COMPONENTS, stock = () => null, dress = null }) {
    this.group = new Group();
    this.group.name = 'work on the bench';
    const light = crew?.stage.room;
    Object.assign(this, { room, crew, sound, perform: perform && Boolean(crew), calm, stock, turn: 0, told: 0, seenLast: true, held: false, model: NOTHING, about: new Set() });
    this.dress = dress ?? ((object) => (light ? light.adopt(object) : object));
    this.stage = new Stage({ places: places(), catalogue, timing: crewTiming(ACTS), limit: BEHIND, perform: (...x) => this.play?.(...x) ?? false });
    this.standing = new Standing({ parent: this.group, dress: this.dress });
    this.lying = new Lying({ parent: this.group, dress: this.dress });
    const linkOf = (id) => this.standing.linkNode(this.stage.view.items.get(id)?.linkId);
    this.pieces = new Pieces({ root: this.standing.root, dress: this.dress, linkOf, name: room?.name ?? 'robot' });
    this.seen = new Seen(this);
    this.crate = new Crate({ shown: this.stage.shown, seen: this.seen, lying: this.lying, stock });
    this.space = new Rooms(this.standing.root);
    this.metal = new Metal(this);
    this.props = makeProps(this.group, this.dress);
    this.dressed = new Dressed(this);
    if (this.perform) this.moveIn();
  }

  // The owner, their tools, and the gloves that help
  moveIn() {
    const { crew } = this;
    crew.space = this.space;
    this.table = { at: [0, 0], size: [BENCH.w, BENCH.d], z: TOP, side: [0, 1] };
    crew.bench(this.table);
    this.owner = crew.workers[0] ?? crew.add({ name: this.room?.name ?? 'somebody', look: this.room?.look ?? null, home: HOME, face: FACE, box: TOOLS });
    if (this.owner.box.at) this.owner.box.hidden = { R: new Vector3(...HIDDEN.R), L: new Vector3(...HIDDEN.L) };
    this.owner.box.cordless = { has: () => true };        // leads would hang across the face and the robot
    this.handy = this.owner.handy = new Handy(this);
    this.lying.tools = () => this.handy.taken();
    this.owner.restOn = (side, beside) => (this.shows ? null : this.playing.restOn(this.owner.figure, side, beside));
    // what lies there now may be under a new part, or the robot on its back
    this.owner.restNews = () => `${this.stage.shown.version} ${this.standing.busy || this.standing.over} ${this.shows}`;
    this.helpers = new Map();
    this.playing = acts(this);
    // what is as big as half a bench is on it only while the agent is at work on it
    this.lying.wanted = (carrier) => [...carrier.slots.keys()].some((rec) => this.about.has(rec.of.id));
    this.stage.pace.stays = true;
    this.stage.places.stays = true;
    this.owner.quiet = true;                                             // no question marks in the air
    this.owner.fidget = () => {};                                        // what they do while nothing is to be done comes from the stage
    const clearAway = { reason: 'an empty tray is in the way', acts: [act('tidy', 2.2, { what: 'tray' })], say: 'puts the empty tray away' };
    this.stage.idle.can = (way, about) => this.playing.can(way, about);
    this.stage.full = () => this.lying.many >= 2;
    this.stage.idle.first = () => (this.lying.spare() ? clearAway : this.wearing());
    this.stage.idle.urgent = () => this.dressed.wants();
    // Handed in: first it is dressed, and what stands empty beside it goes under the bench. Then comes the rag
    let waits = 0;
    this.stage.last = () => {
      const job = this.wearing();
      if (job || !this.dressed.soon) waits = 0; else if (++waits < 12) return { reason: 'it is not in its place yet', acts: [act('steady', 0.3, { why: 'holds it still' })], say: 'holds the robot still' };
      return job ?? (this.lying.spare() ? clearAway : null);
    };
    this.stage.litter = () => (this.lying.shown > 2 && this.lying.spare() ? { ...clearAway, acts: [act('tidy', 1.9, { what: 'tray' })] } : null);
    this.stage.idle.within = (key) => { const rec = this.seen.of(key); return Boolean(rec?.node?.parent) && !this.playing.covered(rec); };
    const { root } = this.standing;
    this.play = player({
      worker: (who) => this.worker(who),
      stage: this.stage,
      own: this.playing,
      metre: 0.001,
      object: (key) => this.seen.of(key)?.node ?? null,
      watch: () => root.position,
      ...frame(root), turn: root.quaternion,
      frame: (a) => this.frameOf(a),
      spot: (name, key) => this.spot(name, key),
    });
  }

  // The next thing the robot gets to wear, as something to do
  wearing() {
    return this.dressed.any ? this.dressed.job() : null;
  }

  // Where an act is done. A rotor is put together on its jig beside the robot: until it is mounted, its screws go in there. null: at the robot
  frameOf(a) {
    const { shown } = this.stage, fix = a.fix ? shown.get(a.fix)?.of : null, keys = [...(a.holds ?? []), fix?.a, fix?.b].filter(Boolean).map((id) => `item:${id}`);
    for (const key of [...keys, a.key, ...(a.keys ?? [])]) {
      const thing = key && shown.get(key);
      if (thing?.kind !== 'item' || !['robot', 'jig'].includes(thing.at)) continue;
      return thing.at === 'jig' ? frame(this.seen.jig(thing.place).inner) : null;
    }
    return null;
  }

  worker(who) {
    if (!this.perform) return null;
    if (who === 'you') return this.owner;
    if (!this.helpers.has(who)) this.helpers.set(who, this.helper(who));
    return this.helpers.get(who);
  }

  // A pair of gloves without a body. They use the tools of the owner
  helper(who) {
    const { crew, owner } = this, home = HELPERS[who], w = crew.add({ name: `${owner.name}, ${who}`, look: owner.figure.look, home, face: FACE });
    w.figure.group.visible = false;
    w.figure.look = { ...w.figure.look, gloves: owner.figure.look.gloves };
    w.dress();
    w.box = Object.assign(Object.create(owner.box), { step() {}, dispose() {} });
    w.lanes[0].spare = w.lanes[0].pair.spare = true;                    // only there while they have something to do
    w.helps = w.quiet = w.figure.gentle = true;
    w.fidget = () => {};                                                 // gloves with nothing to do are on their hook
    w.handy = this.handy;
    w.restNews = this.owner.restNews;
    w.restOn = (side, beside) => this.playing.restOn(w.figure, side, beside);
    return w;
  }

  homeOf(who) { return { stand: who === 'you' ? HOME : HELPERS[who], at: FACE }; }

  // A place of the stage: where one stands, and what is taken there. key: the thing it is about
  spot(name, key) {
    const node = key && this.seen.of(key)?.node;
    if (node?.parent && ['tray', 'crate', 'bench', undefined].includes(name)) {
      node.updateWorldMatrix(true, false);
      return { stand: HOME, at: new Vector3().setFromMatrixPosition(node.matrixWorld).toArray() };
    }
    if (name === 'tray' || name === 'crate') return { stand: HOME, at: [0.55, 0.17, MAT + 0.02] };
    return spotOf(name);
  }

  // ---- what happens

  // An empty bench at the beginning of a section. Stop the hands before clearing the trays: an
  // interrupted errand puts its crate down in its last act.
  fresh() {
    for (const w of this.crew?.workers ?? []) {
      w.stop();
      for (const lane of w.lanes) {
        lane.halt();
        lane.letGo('R'); lane.letGo('L');
        lane.part?.leave?.(); lane.part = null;
      }
    }
    for (const t of this.owner?.box.things ?? []) {
      t.user = t.hung = t.handy = null;
      t.turning = 0;
      t.home(t.p, t.q); t.put(t.p, t.q);
      if (!t.stands) t.group.visible = false;
    }
    this.testing = null;
    this.about.clear();
    this.playing?.loads.clear();
    this.stage.fresh();
    this.seen.fresh();
    this.lying.clear();
    this.standing.fresh();
    this.open(null);
    this.step(0, { seen: false });
  }

  open(model, { crate = null } = {}) {
    this.model = model ?? NOTHING;
    this.expect(this.model);
    this.stage.open(this.model, { crate });
    for (const w of this.crew?.workers ?? []) w.stop();
    this.seen.sync(0, { quick: true, held: new Set() });
    this.standing.update(1, true);
    this.crate.sync();
    this.dressed.now();
  }

  change(model, change = {}) {
    this.model = model;
    this.about = new Set(change.ids ?? []);
    this.expect(model);
    this.stage.change(model, change);
  }

  expect(model) {
    this.standing.plan(model);
    this.lying.keepFree(model.min, model.max, this.standing.mount);
    if (this.table) {
      const { left = -BENCH.w / 2, front = -BENCH.d / 2 } = this.standing.mount;
      this.table.at = [(left + BENCH.w / 2) / 2, (front + BENCH.d / 2) / 2];
      this.table.size = [BENCH.w / 2 - left, BENCH.d / 2 - front];
    }
    this.pieces.expect(model);
    this.space.size(model.min, model.max);
    this.dressed.plan(model);
  }

  // Everything as the agent has it, at once
  now() {
    this.dressed.now();
    if (this.stage.settled) return;
    for (const w of this.crew?.workers ?? []) w.stop();
    this.stage.now();
    this.standing.over = this.standing.busy = false;
    this.lying.clear();
    if (this.pieces.queue.length > MANY) this.seen.slice = SLICE;          // the picture must not stand still for seconds: they are all there after some frames
    this.seen.sync(0, { quick: true, held: new Set() });
    this.crate.sync();
  }

  take(crate) { this.stage.take(crate); }
  // state: what the server sends about the agent, { status, station, page, note, thinking, … }, and its last call:
  //   call: { n: goes up by one with every call, tool: 'catalogue' | 'manual' | 'preview' | 'measure' | 'inspect' | 'look' | 'driver' | 'script' | 'note', … }
  //     catalogue: ids, name, section, search    manual: heading    preview: part, outline [[x, y] mm]    measure, inspect, look: ids
  //     driver, script: name, lines (the first eight)    note: text
  // Whoever is at the bench does the same, as soon as they have nothing to build
  agent(state) { this.stage.agent(state); }

  // What the agent does between two changes, as the server tells it: { tool, about }. Hands at the bench show it as soon as they are free
  does(m) {
    const call = callOf(m, this.stage.view);
    if (call) this.stage.agent({ ...this.stage.who, call: { ...call, n: `does ${++this.told}` } });
  }

  // The button "catch up now" of the page
  hurry() { this.now(); }

  // film: { what: 'power' | 'weapon' | 'drive' … } when a test begins, null when it is over
  test(film) {
    if (!film) { this.stage.tested({ ok: this.testing?.ok ?? true }); this.testing = null; return; }
    this.testing = film;
    this.stage.testing(film);
  }

  // Somebody else has the robot: the owner takes a step back, and the work goes on unseen
  hold(on) {
    if (on === this.held) return;
    this.held = on;
    if (on) this.dressed.now();
    if (!this.owner) return;
    if (on) for (const w of this.crew.workers) w.stop();
    this.owner.home.set(...(on ? STEPS_BACK : this.shows ? BESIDE : HOME));
  }

  // The finished machine is looked at from all sides (page/system/finished.js): its owner takes the hands off it and steps aside
  show(on) {
    if (on === Boolean(this.shows)) return;
    this.shows = on;
    if (!this.owner || this.held) return;
    if (on) for (const w of this.crew.workers) w.stop();
    this.owner.home.set(...(on ? BESIDE : HOME));
  }
  // Built, dressed, and nothing on its way any more
  get finished() { const { stage, dressed } = this; return stage.settled && !stage.blocked() && !dressed.left && !dressed.busy && !dressed.wet && !stage.scenes.length && !stage.pace.you.job?.scene; }

  // ---- every frame

  step(dt, { seen = true } = {}) {
    const playing = this.perform && seen && !this.held && !this.calm && !this.shows;
    if (!playing && this.seenLast) for (const w of this.stage.pace.workers) this.stage.pace.drop(w);
    if (!playing && this.seenLast && this.crew) for (const w of this.crew.workers) w.stop();
    this.seenLast = playing;
    this.pieces.tick(this.patient ? 1e6 : this.pieces.queue.length > 60 ? 4 : 2);            // patient: a film, where time does not count
    const { perform } = this.stage.pace;
    if (!playing) this.stage.pace.perform = null;
    this.stage.step(dt);
    this.stage.pace.perform = perform;
    if (this.perform && seen && this.calm && !this.held && !this.owner.queue.length) this.owner.do(this.playing.calmly());
    if (this.perform && seen) {
      // at the bench one sees the face: the body turns only so far, the eyes go the rest of the way
      this.owner.figure.within = Math.hypot(this.owner.figure.pos.x - HOME[0], this.owner.figure.pos.y - HOME[1]) < 0.4 ? FACING : null;
      this.crew.update(dt);
    }
    const held = this.inHands(), wanted = this.wanted();
    this.seen.sync(dt, { held, wanted, quick: !seen || this.calm });
    this.crate.sync();
    this.sweep(dt);
    this.lying.update(dt, held, wanted);
    if (this.standing.over && !this.standing.busy && !this.onItsBack()) this.standing.over = false;
    this.standing.update(dt, !playing);
    if (this.stage.shown.version !== this.version) this.changed();
    this.standing.holdUp(this.stage.shown.stands(true), (id) => cornersOf(this.stage.shown.item(id)?.of?.mesh), dt, this.stage.shown.version);
    this.dressed.step(dt, { seen: playing || Boolean(seen && this.shows), camera: this.eye ?? null });
    this.space.follow();
    this.space.tick(this.patient ? 1e6 : 1);
  }

  // Trays that got empty in the cloud go with the dust. Otherwise somebody would carry one after the other away while the machine is finished
  sweep(dt) {
    const cloud = this.stage.pace.active.some((j) => j.do === 'flurry') && !this.clear;
    this.dust = cloud ? 0.9 : Math.max(0, (this.dust ?? 0) - dt);
    if (this.dust) for (let c; (c = this.lying.spare());) this.lying.drop(c);
  }

  // It lies there for as long as somebody works on it from below, and when a cloud ends that, until one cannot see it any more
  onItsBack() {
    const { active } = this.stage.pace;
    return active.some((j) => j.do === 'under' || (j.do === 'flurry' && this.clear));
  }

  changed() {
    this.version = this.stage.shown.version;
    this.space.keep((this.seen.onRobot ?? []).map((rec) => rec.piece));
    const large = this.crew ? [...this.seen.recs.values()].filter((rec) => rec.piece && rec.thing?.at === 'tray' && rec.piece.size.length() > LARGE && rec.node?.parent && this.lying.holding(rec)?.where === 'bench') : [];
    this.space.beside([
      ...[...this.seen.jigs].map(([name, jig]) => ({ name, root: jig.inner, ...jig.box, pieces: this.seen.onJig(name).map((rec) => rec.piece) })),
      ...large.map((rec) => ({ name: `part ${rec.thing.key}`, root: rec.node, mid: rec.piece.mid, ...boxOf(rec.of.mesh), pieces: [rec.piece] })),
    ]);
  }

  inHands() {
    const out = new Set();
    for (const w of this.crew?.workers ?? []) for (const lane of w.lanes) if (objectOf(lane.part)) out.add(lane.part.object);
    return out;
  }

  // What somebody has been told to take
  wanted() { return new Set((this.crew?.workers ?? []).flatMap((w) => w.queue.map((job) => job.act?.object).filter(Boolean))); }

  // ---- what others want to know

  doing() {
    const { you } = this.stage.pace, job = you.job;
    return { say: job?.say ?? 'looks at the bench', why: job?.reason ?? null, behind: this.stage.behind, where: you.at, dresses: job?.wears ? job.say : null };
  }

  // Designed, but not in its place on the bench yet
  missing() {
    const { shown, view } = this.stage;
    return [...view.items.keys()].filter((id) => shown.item(id)?.at !== 'robot');
  }

  get robotAt() { const { x, y } = this.lying.robot; return [x, y]; }
  robot() { return this.standing.root; }
  bounds() { return new Box3().setFromObject(this.standing.root); }
  // What is on it now: middle and size in the frame of the robot, in metres. own: size and turn in the frame it was made in
  parts() {
    const boltsOf = (id) => this.model.bolts?.filter((b) => b.item === id) ?? [];
    return (this.seen.onRobot ?? []).map(({ of, piece: { holder, mid, size } }) => (
      { id: of.id, node: holder, middle: mid, size, own: { size, q: UPRIGHT }, bolts: boltsOf(of.id) }));
  }

  // … as client/crew/closeup.js, clear.js and cradle.js ask for it
  get work() { return { group: this.robot(), parts: this.parts() }; }

  // Things on the bench that are worth a look, the robot first
  sights() {
    const robot = this.standing.toRoom([0, 0, 0]).setZ(TOP + 0.06), out = [robot], right = new Vector3(0.16, 0, 0);
    if (this.seen.onRobot?.length) out.push(robot.clone().add(right), robot.clone().sub(right));
    for (const c of this.lying.carriers.slice(0, 2)) if (c.where === 'bench' && !c.empty) out.push(new Vector3(c.spot.x, c.spot.y, TOP + 0.02));
    return out;
  }

  // A stretch of the bench with nothing on it, for a rag: three points, or null
  freeStrip() {
    const taken = [this.lying.robot, ...this.lying.carriers.filter((c) => c.spot).map((c) => ({ ...c.spot, w: c.w, d: c.d }))];
    const free = (x, y) => taken.every((t) => Math.abs(t.x - x) > (t.w + 0.24) / 2 || Math.abs(t.y - y) > (t.d + 0.20) / 2);
    const z = MAT + 0.002, half = 0.07;
    for (const x of [0.40, -0.42, 0.52, -0.62, 0.70]) for (const y of [-0.10, 0.06, -0.25]) {
      if (free(x, y)) return [[x - half, y + 0.05, z], [x + half, y + 0.03, z], [x - half, y - 0.02, z], [x + half, y - 0.04, z]];
    }
    return null;
  }

  dispose() {
    for (const w of this.helpers?.values() ?? []) this.crew.remove(w);
    this.dressed.dispose();
    this.pieces.dispose();
    this.standing.unbolt();
    this.group.removeFromParent();
  }
}


