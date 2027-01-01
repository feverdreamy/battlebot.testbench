// One bay: the place where the machine of one agent is built. It has the same door as a bench of the house (house/bench.js), so whoever drives
// that one can drive this one:
//
//   bay.open(model)            everything where it belongs             bay.change(model, change)   a 'bench' message of the server
//   bay.agent(state)  bay.test(film | null)  bay.hold(true)             bay.missing()  bay.doing()
//
// Its frame: x to the right, y away from the house, z up, the zero on the floor in the middle. on(o) turns "outwards" into x: the left bay is the
// mirror of the right one, only the machine itself is never mirrored. What the acts look like stands in play.js.
import { Group, Vector3 } from 'three';
import { act } from '../stage/acts.js';
import { Dressed } from '../house/bench/dressed.js';
import { Pieces } from '../house/bench/pieces.js';
import { rests } from '../house/bench/rests.js';
import { Stage } from '../stage/index.js';
import { Hands } from './carry.js';
import { Gun } from './gun.js';
import { Hoses, Rams, SteelHand } from './hands.js';
import { Lying } from './lying.js';
import { plain } from './kit.js';
import { adopt } from './light.js';
import { gather } from './merge.js';
import { steady } from './pace.js';
import { FLOOR, GANTRY } from './plan.js';
import { Play, timing } from './play.js';
import { Drives } from './drives.js';
import { ASLEEP, HOME } from './rest.js';
import { HANGS, Shown, Stands } from './seen.js';
import { crewSeconds, Stand } from './stand.js';
import { Donor } from './strip.js';
import { Torch } from './torch.js';
import { Press } from './press.js';
import { Burner, Forklift, furniture, Jacks, Saw, Works } from './works.js';

export const NOTHING = { items: [], loose: [], bolts: [], wires: [], loops: [], made: {}, min: [0, 0, 0], max: [0, 0, 0], links: [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1] }] };
const SIDES = ['R', 'L'], MANY = 120, SLICE = 8;               // SLICE: ms for making things in one picture

// Where four jacks go under a frame, in metres in the robot: as far out to its four corners as there is a tube, or else one of its longest parts, with
// nothing hanging below it. boxes: [{ kind, lo, hi }] what is on the frame. null: there is nothing yet that could lie on a jack
export function jacksUnder(boxes) {
  const long = (b) => Math.max(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1]), thick = (b) => Math.min(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1]) >= 0.03;
  const tubes = boxes.filter((b) => ['section', 'frame'].includes(b.kind) && thick(b) && long(b) > 0.35), solid = boxes.filter((b) => thick(b) && long(b) > 0.2), most = Math.max(0, ...solid.map(long));
  const carry = tubes.length > 1 ? tubes : solid.filter((b) => long(b) > 0.8 * most);
  if (!carry.length) return null;
  const low = Math.min(...carry.map((b) => b.lo[2])), free = (b, x, y) => !boxes.some((o) => o !== b && o.lo[2] < b.lo[2] - 0.02 && x > o.lo[0] - 0.05 && x < o.hi[0] + 0.05 && y > o.lo[1] - 0.05 && y < o.hi[1] + 0.05);
  const taken = [], under = [];                                         // where they stand, and under what: two under one part are enough
  for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    let best = null;
    for (const b of carry) {
      if (under.filter((o) => o === b).length > 1) continue;
      // from its end inwards, along whichever way it is long
      const way = b.hi[0] - b.lo[0] >= b.hi[1] - b.lo[1] ? 0 : 1, mid = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2], side = [p, q][way], half = (b.hi[way] - b.lo[way]) / 2;
      for (let off = half - Math.min(0.12, half * 0.4); off >= 0; off -= 0.05) {
        const at = [...mid, b.lo[2]]; at[way] += side * off;
        const score = p * at[0] + q * at[1] - (at[2] - low);
        if (best && score <= best.score) break;
        if (free(b, at[0], at[1]) && !taken.some((t) => t && Math.hypot(t[0] - at[0], t[1] - at[1]) < 0.3)) { best = { at, score, b }; break; }
      }
    }
    taken.push(best?.at ?? null); under.push(best?.b);
  }
  return taken.some(Boolean) ? taken : null;                             // under a single tube there is room for two, the others wait beside it
}

export class Bay {
  constructor(yard, k, place) {
    Object.assign(this, { yard, k, place, out: place.out, awake: 0, who: null, hurry: 1, dip: 0, model: NOTHING });
    this.group = new Group(); this.group.position.set(...place.machine, FLOOR); yard.scene.add(this.group);
    this.rams = new Rams(yard.scene); this.hoses = new Hoses(yard.scene, 48);
    this.torch = new Torch(this.group, this);
    this.group.add(this.torch.rail.add(furniture(this.out)).mesh());
    this.jacks = new Jacks(this.group); this.gun = new Gun(this.group, this);
    this.works = new Works(this, new Burner(this.group, this), new Saw(this.group, this), new Press(this.group, this)); this.burner = this.works.burner;
    this.truck = new Forklift(yard.scene, k, this);
    const rails = { z: GANTRY.z, y: 0, span: GANTRY.span };
    this.hands = Object.fromEntries(SIDES.map((s) => [s, new SteelHand(this.group, s === 'R' ? 1 : -1, { bay: rails, rams: this.rams, hoses: this.hoses, home: ASLEEP[s] })]));
    this.gloves = Object.fromEntries(SIDES.map((s) => [s, { at: [...HOME[s]], up: [0, 0.6, -0.8], palm: [0, -0.8, -0.6], pose: this.hands[s].pose, spin: 0, load: 0 }]));
    this.donor = new Donor(this);
    this.build(yard);
    this.wake(0);
    this.skin = gather([this.group, this.truck.group], plain, { at: [place.machine[0] + this.out * 3.5, place.machine[1] + 1, 3], r: 13 });
    yard.scene.add(this.skin);
    rests.join(this);
  }

  // The machine, and the stage that knows what comes when
  build() {
    const dress = (o) => adopt(o);
    this.stands = new Stands(this.group);
    this.carry = new Hands(this); this.play = new Play(this);
    const far = 10.5, places = Object.fromEntries(['materials', 'motors', 'drive', 'controllers', 'batteries', 'radio', 'wire', 'wheels', 'shafts', 'transmission', 'gas', 'springs', 'mounts', 'extras'].map((name) => [`shelf:${name}`, [far, 0]]));
    places['shelf:donor'] = [far, 0];
    for (const name of ['rack', 'waterjet', 'mill', 'lathe', 'saw', 'brake', 'drillpress', 'grinder', 'welder', 'furnace', 'winder', 'printer', 'plotter', 'booth', 'bin']) places[name] = [0, 0];
    this.stage = new Stage({ places, limit: 90, timing: timing(() => this.stage?.view, crewSeconds), perform: (...x) => this.perform(...x) });
    steady(this.stage.pace, this);
    this.fromDonors(this.stage.places);
    const lying = new Lying(this, this.group), linkOf = (id) => this.stands.linkNode(this.stage.view.items.get(id)?.linkId);
    this.pieces = new Pieces({ root: this.stands.root, dress, linkOf, name: 'machine' });
    this.seen = new Shown(this, { stage: this.stage, pieces: this.pieces, standing: this.stands, lying, dress });
    // What it wears is put on last of all, by the crew member on the machine, as at a bench
    const { stage, seen, stands, group } = this, dressed = this.dressed = new Dressed({ stage, seen, group, dress, standing: { linkNode: (id) => stands.linkNode(id) } });
    let waits = 0;
    stage.idle.first = () => (dressed.any ? dressed.job() : null);
    stage.idle.urgent = () => dressed.wants();
    stage.last = () => {
      const job = dressed.any ? dressed.job() : null;
      if (job || !dressed.soon) waits = 0; else if (++waits < 40) return { reason: 'it is not in its place yet', acts: [act('steady', 0.3, { why: 'waits for it' })], say: 'waits until it is in its place' };
      return job;
    };
    this.stand_ = this.yard.crew ? new Stand(this, this.yard.crew) : null;
  }

  // What comes out of an old machine is fetched there and not from a shelf, and before everything else, as the forklift has room for nothing beside it
  fromDonors(places) {
    const round = places.round.bind(places), walk = places.walk.bind(places), donor = 'shelf:donor';
    // seconds with the forklift, and for the steel hands with a sheet from where it lies to the press
    places.walk = (from, to) => (to === donor ? 13 : from === donor ? 20 : /^shelf:/.test(to) ? 9 : to === 'brake' && from !== to ? 13 : walk(from, to));
    places.round = (names, from) => { const rest = names.filter((n) => n !== donor); return [...(rest.length < names.length ? [donor] : []), ...round(rest, from)]; };
  }
  sort() { for (const id of this.donor.parts.keys()) { const item = this.stage.view.items.get(id); if (item) item.section = 'donor'; } }

  // ---- places and words

  on(o) { return o * this.out; }
  world(p) { const { x, y, z } = this.group.position, [a, b, c] = p.isVector3 ? p.toArray() : p; return [a + x, b + y, c + z]; }
  tell(what, about) { this.yard.tell(what, { bay: this.k, ...about }); }
  get stand() { return [...this.place.stand, FLOOR]; }
  // does anything here move? Then the shadows of its lamp are drawn again
  get moves() { return this.awake > 0 || this.yard.u < 11; }

  // ---- who builds here, and what

  sit(who) {
    this.who = who;
    if (who) this.stand_?.sit(who);
    if (who?.colour) { for (const h of Object.values(this.hands)) h.dress(who.colour); this.truck.paint.userData.paint.value.set(who.colour); }
    return this;
  }

  // While the box shows a fight nobody sees the bay: it lets go of the machine, and makes it again afterwards, a little at a time (house/bench/rests.js)
  rests() {
    this.waking = null; this.empties(this.model); this.pieces.dispose();
    this.yard?.live?.renderer.renderLists?.dispose();         // three.js still has the list of what was in the last picture of the hall, and all of it with that
  }
  empties(model) { if (!this.resting) { this.open(NOTHING); this.dressed.wear(true); this.resting = true; } this.model = model; }
  async wakes() {
    const mine = this.waking = {};
    for (let more = true; more;) { this.pieces.expect(this.model); more = this.pieces.tick(SLICE); await new Promise((r) => setTimeout(r, 0)); if (this.waking !== mine) return; }
    // the bay is empty until all of it is there, and the card knows how to draw it
    const { root } = this.stands, mind = () => this.waking === mine;
    this.resting = false; root.visible = false; this.seen.slice = SLICE; this.open(this.model); this.waking = mine;
    while (this.seen.left && mind()) await new Promise((r) => setTimeout(r, 15));
    if (mind()) await Promise.race([this.yard.compile?.(this.kinds(root)), new Promise((r) => setTimeout(r, 6000))]);
    if (mind()) this.waking = null;
    root.visible = true;
  }
  // One of each kind of surface below this node
  kinds(root) {
    const all = new Map(); root.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) all.set([m.type, m.customProgramCacheKey(), m.side, m.transparent, m.clearcoat > 0, !!m.map, o.isInstancedMesh, !!o.instanceColor].join(), o); });
    const group = new Group(); for (const o of all.values()) group.children.push(o);                  // they stay where they are
    return group;
  }

  // The cutters and truck continue independently of the stage. Without cancelling those too they can
  // put an old sheet back on the rollers after we have already taken it off the machine.
  fresh() {
    const { works, seen, play } = this;
    for (const who of [...play.tasks.keys()]) play.drop(who);
    play.trucking?.return(); play.trucking = null;
    play.tidy?.return(); play.tidy = null; play.home = false;
    this.stand_?.rest();
    this.stand_?.back();
    play.driving = false;
    this.torch.on = 0;
    this.truck.load = null;
    seen.lying.kept = seen.lying.waiting = null;
    for (const spot of [...seen.lying.spots.values(), ...(seen.lying.old ?? [])]) spot.holder.removeFromParent();
    seen.lying.old = [];
    seen.lying.spots.clear();
    works.queue.length = 0;
    works.rolling.clear();
    for (const by of works.all) by.job = null;
    works.burner.fresh();
    works.update(0);
    for (const node of seen.theirs) node.removeFromParent();
    seen.theirs.clear();
    this.stage.fresh();
    seen.fresh();
    this.open(null);
    this.dressed.wear(true);
  }

  open(model) {
    if (this.resting) { this.model = model ?? NOTHING; return; }
    // hundreds of parts at once: they are made first, and the bay is empty until then
    if (!this.patient && model?.items?.length > MANY) { this.pieces.expect(model); if (this.pieces.queue.length > MANY) { this.empties(model); this.wakes(); return; } }
    if (this.drives) this.returns();
    this.model = model ?? NOTHING; this.expect(this.model); this.play.drop('you'); this.carry.letGo(); if (this.donor.where !== 'waits') { this.seen.theirs.clear(); this.donor.park(); } this.stage.open(this.model); this.sort(); this.seen.sync(0, { quick: true }); this.stands.update(1, false); this.dressed.now();
  }
  change(model, change = {}) { this.model = model; if (this.resting) return; this.expect(model); this.stage.change(model, change); this.sort(); }
  robot(model) { this.open(model); }
  expect(model) { this.stands.plan(model); this.pieces.expect(model); this.donor.expect(model); this.dressed.plan(model); }
  agent(state) { this.stage.agent(state); }
  test(film) { if (film) this.stage.testing(film); else this.stage.tested({ ok: true }); }
  hold(on) { this.held = on; if (on) this.dressed.now(); }
  take() {}                                                     // what the agent buys comes when it is put into the machine
  missing() { const { shown, view } = this.stage; return [...view.items.keys()].filter((id) => shown.item(id)?.at !== 'robot'); }
  doing() { const { job } = this.stage.pace.you; return { say: (job?.say ?? 'looks at the machine').replace(/^.*test pen, takes the radio and /, ''),       // nobody carries tonnes anywhere
      why: job?.reason ?? null, behind: this.stage.behind, dresses: job?.wears ? job.say : null }; }
  // Built, dressed, and nothing on its way any more (page/system/finished.js)
  get finished() { const { stage, dressed } = this; return this.ready && stage.settled && !dressed.left && !dressed.busy && !dressed.wet && !stage.scenes.length && !stage.pace.you.job?.scene; }
  get ready() { return !this.resting && !this.pieces.queue.length && !this.seen.left; }

  perform(who, act, control) { return this.play.perform(who, act, control); }

  // ---- the hands wake, and go limp again. 0: they hang asleep, dark and high; 1: at work

  wake(k) {
    this.awake = k;
    if (k >= 1 || this.play.tasks.size) return;
    const e = k * k * (3 - 2 * k);
    for (const s of SIDES) {
      const q = s === 'R' ? 1 : -1, at = ASLEEP[s].map((v, i) => v + (HOME[s][i] - v) * e);
      this.hands[s].steer({ at, up: [0, 0.6 * e + 0.08, -0.8 - 0.2 * (1 - e)], palm: [-q * (1 - e), -0.8 * e, -0.6 * e - 0.01], pose: k > 0.35 && k < 0.8 ? 'fist' : 'loose' });
    }
  }

  // Something heavy has come to rest: the machine gives, a little dust goes up, everybody hears it
  landed({ kg, node }) {
    this.stands.loaded(kg); this.tell('set', { at: this.world(node.position), kg });
  }

  // ---- every frame

  update(dt) {
    if (this.resting) return;
    const at = this.awake >= 1 && !this.held;
    this.pieces.tick(this.patient ? 1e6 : 3);
    const { pace } = this.stage, { perform } = pace;
    if (!at) pace.perform = null;
    if (at || this.held) this.stage.step(dt);
    pace.perform = perform;
    this.hurry += ((this.stage.behind > 40 ? 1.5 : 1) - this.hurry) * (1 - Math.exp(-dt));
    if (at) this.play.update(dt);
    this.works.update(dt); this.torch.update(dt); this.truck.update(dt); this.gun.turn(dt, this.play.driving);
    for (const s of SIDES) this.hands[s].update(dt);
    this.group.updateMatrixWorld(true);
    this.carry.follow();
    this.seen.sync(dt, { held: this.held_(), quick: this.dip > 0.95 });          // while the lamp is down everything goes to its place at once
    this.dressed.step(dt, { seen: at && !this.yard.live?.asleep, camera: this.yard.live?.camera ?? null });
    if (!this.drives) this.stands.update(dt, Boolean(this.carry.load || this.play.tasks.has('you')));
    if (this.down && this.stands.down) { this.down(); this.down = null; }
    this.jacks.stand(this.drives ? null : this.supports(), dt); this.lead(); this.stand_?.update();
    this.rams.update(); this.hoses.update(dt);
  }

  // what the steel holds, and what is in the gloves of the crew member
  held_() {
    const out = new Set(this.seen.theirs);
    for (const lane of this.stand_?.worker?.lanes ?? []) if (lane.part?.object) out.add(lane.part.object);
    return out;
  }

  // The gloves of the crew member show what the steel does: the same places, the same fingers (README.md, gloves)
  lead() {
    for (const s of SIDES) { const h = this.hands[s], g = this.gloves[s], y = new Vector3(0, 1, 0).applyQuaternion(h.turn), z = new Vector3(0, 0, 1).applyQuaternion(h.turn); g.at = h.want.at.toArray(); g.up = y.toArray(); g.palm = z.toArray(); g.pose = h.pose; g.spin = h.spin; g.load = h.load; }
  }

  // Four places for the jacks. Parts are made one after the other: whatever has just come to be there may carry it better
  supports() {
    const here = this.seen.onRobot ?? [], state = `${this.stage.shown.version} ${here.length}`;
    if (state === this.jacked) return this.under;
    this.jacked = state;
    const four = jacksUnder(here.filter((rec) => rec.thing.link === 'frame').map(({ piece: { mid, size }, of }) => ({ kind: of?.kind, lo: [mid.x - size.x / 2, mid.y - size.y / 2, mid.z - size.z / 2], hi: [mid.x + size.x / 2, mid.y + size.y / 2, mid.z + size.z / 2] })));
    return (this.under = four?.map((at) => { if (!at) return null; const p = this.stands.toBay(at.map((v) => v * 1000)); return [p.x, p.y, p.z - this.stands.sag]; }) ?? null);
  }

  // ---- the way out: whatever is still in the hands is put down, the jacks let the machine down onto its wheels, and it can drive (drives.js)
  async leaves() {
    while (!this.patient && (this.waking || this.seen.left)) await new Promise((r) => setTimeout(r, 30));
    if (this.drives || !this.stage.view.items.size) return this.drives ?? null;
    this.held = true; this.play.drop('you'); this.carry.letGo(); this.play.drop('spare1'); this.stands.high = 0;
    await new Promise((down) => { this.down = down; });
    this.truck.watch();
    return (this.drives = new Drives(this));
  }
  // and it stands in its bay again
  returns() { this.held = false; this.stands.high = HANGS; this.drives?.back(); this.drives = null; }
}
