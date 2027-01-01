// One agent in their room: who they are (the crew), the bench they build on (bench.js), and their ways: in, up to the store with the
// lift and back with a crate, out. What the agent does is told by live.js; everything here is in the metres of the room, which is
// drawn at zero (house.js).
//   const resident = new Resident(live, room, who)      who: { id, name, colour, look, own, wall, tote }
//   resident.open(model); await resident.ready(); resident.enter({ walk })
//   resident.change(model, change)  .take(items)  .test(film)  .hold(on)  .tell(state)
//   resident.step(dt, seen)         every frame, or in longer steps when nobody looks
//   resident.now()                  everything as the agent has it, at once: the button of the page
//   await resident.leave()          resident.dispose()
// Whatever the agent changes while they are not at their bench waits until they are back, and they hurry. Nothing on a bench moves by
// itself while one looks, and nothing is more than 90 seconds late (bench.js). A test, and a robot that is handed in, bring them back at once.
import { Box3, PerspectiveCamera } from 'three';
import { Crew } from '../crew/index.js';
import { DRAWN } from '../crew/port/body.js';
import '../shop/errand.js';
import { Basket, CRATE } from '../shop/crate.js';
import { FootShadow } from '../shop/footshadow.js';
import { Operator } from '../shop/operator.js';
import { Trip } from '../shop/trip.js';
import { crateNow } from '../stage/compare.js';
import { BEHIND, Bench } from './bench.js';
import { FACE, HOME, TOOLS } from './bench/floor.js';

const LONGEST = 40, SOON = 2;                // seconds a change waits for somebody who is on their way, at most, and when a test waits for them
const WALK_IN = 14;                          // seconds from the lift to the bench (shop/errand.js)
const CRATE_AT = [0.70, 0.06];               // on the bench, at the side of the gate
const SAY = { arriving: 'on the way in', errand: 'on the way to the store', leaving: 'leaves' };
const BACK = new Set(['coming', 'putting']); // scenes of the errand (shop/errand.js) in which they have the crate and are home again

export class Resident {
  constructor(live, room, who) {
    Object.assign(this, { live, room, who, view: new PerspectiveCamera(), present: false, absent: 'arriving', late: [], clock: 0, status: who.status ?? 'designing' });
    Object.assign(this, { crate: null, wanted: null, act: null, shaded: 9, sign: -1, owed: 0 });
    const { scene, renderer, light, picture, house } = live;
    this.crew = new Crew(scene, {
      renderer, camera: this.view, key: light.sun, room: light, ownLamp: false, into: () => picture.targets.main, host: null,
      sound: live.sound && ((name, about) => live.sound(name, { ...about, room })),
    });
    this.crew.group.visible = false;
    this.worker = this.crew.add({ name: who.name, look: who.look, home: HOME, face: FACE, box: { ...TOOLS, colour: who.tote ?? 'red' } });
    this.bench = new Bench({ room: { name: who.name, look: who.look }, crew: this.crew, stock: (id) => live.partOf(id) });
    this.bench.eye = this.view;
    this.group = this.bench.group;
    this.group.add(this.crew.still);
    this.trip = new Trip(house, room, this.worker);
    this.below = new FootShadow(this.crew.group, DRAWN);
    this.operator = new Operator(live.eye, this);
  }

  // ---- in and out

  open(model) { this.model = model; this.bench.open(model, { crate: this.crate }); this.bench.step(0, { seen: false }); }

  // The body is made (up to five seconds, on another thread)
  async ready() { await this.worker.figure.ready; }

  // walk: they come with the lift, through their gate. Otherwise they are at their bench already
  enter({ walk = false } = {}) {
    if (!walk) { this.present = true; return this.back(); }
    // their body took long: with the walk it would be too late, so what is done already is simply there and nobody has to cut the walk short
    if (this.late.length && this.clock - this.late[0].at > LONGEST - WALK_IN) this.withoutThem();
    this.go({ act: 'arrive', trip: this.trip, begun: () => { this.present = true; } }, () => { this.present = true; this.back(); });
  }

  async leave() {
    this.absent = 'leaving';
    this.late = [];
    if (!this.present) return;
    await new Promise((done) => this.go({ act: 'depart', trip: this.trip }, done));
    this.present = false;
  }

  // Something the bench knows nothing about. It lets go of the hands first
  go(act, then) {
    this.bench.step(0, { seen: false });
    this.act = act;
    this.worker.do(act).done.then(() => { this.act = null; then(); });
  }

  // They are at their bench again: what has come in the meantime is told to the bench now, and it has so much less time for it
  back() {
    const { pace } = this.bench.stage;
    this.absent = null;
    this.worker.speed = 1;
    pace.limit = BEHIND;
    if (!this.late.length) return;
    pace.limit = Math.max(20, BEHIND - (this.clock - this.late[0].at));
    for (const { model, change } of this.late.splice(0)) this.bench.change(model, change);
  }

  dispose() {
    this.bench.dispose();
    this.crew.dispose();
    this.room.shade?.dispose();
  }

  // ---- what the agent does

  fresh() {
    this.late.length = 0;
    this.model = this.crate = this.wanted = null;
    this.soon = false;
    this.bench.fresh();
    this.shaded = 9;
  }

  change(model, change = {}) {
    this.model = model;
    if (this.absent) this.late.push({ model, change, at: this.clock }); else this.bench.change(model, change);
  }

  // items: everything the agent has in its crate so far, { id: how many }
  take(items) {
    this.crate = { ...items };
    const { act } = this;
    if (act?.act !== 'errand' || act.closed) { this.wanted ??= this.clock; return; }
    // still up there: this comes along
    for (const { id, n } of this.missing(act.list)) act.list.push({ id, n });
  }

  // What is in the agent's crate, but neither on the robot, nor on the bench, nor on the list already
  missing(list = []) {
    const { view, shown } = this.bench.stage, out = [];
    for (const [id, n] of crateNow(view, new Map(Object.entries(this.crate ?? {})))) {
      const have = (shown.crate.get(id) ?? 0) + list.filter((x) => x.id === id).reduce((sum, x) => sum + x.n, 0);
      if (n > have) out.push({ id, n: n - have });
    }
    return out;
  }

  // Up to the store when nothing is waiting to be done at the bench and nobody else is up there. Until then they go on with their work.
  // If that takes too long the bench has the things without anybody having seen where they came from
  shopSoon() {
    const { live, bench, trip } = this;
    if (live.stock && trip.open && bench.stage.behind < 0.5) this.shop();
    else if (this.clock - this.wanted > LONGEST) { this.wanted = null; bench.take(this.crate); }
  }

  shop() {
    const list = this.missing(), { bench, live } = this, basket = new Basket(), high = CRATE.high / 2;
    this.wanted = null;
    if (!list.length) return bench.take(this.crate);         // something was put back, or it is all there
    this.absent = 'errand';
    this.go({
      act: 'errand', trip: this.trip, list, basket, get stock() { return live.stock; },
      body: (id) => bench.crate.body(id),
      place: () => {
        if (!bench.lying.carriers.includes(basket)) bench.lying.carriers.push(basket);
        const { p, q } = bench.lying.place(basket, CRATE_AT);
        p.z -= high;
        return { p, q };
      },
      landed: (crate) => {
        basket.settle(crate);
        bench.lying.stands(basket);
        bench.crate.landed(basket);
        for (const rec of basket.slots.keys()) bench.stage.shown.apply({ set: 'crate', id: rec.id, by: 1 });
        bench.take(this.crate);
      },
    }, () => { live.stock?.changed(); this.back(); });
  }

  // ok: how it went, known when it is over
  test(film, ok) { this.soon = Boolean(film); if (!film && this.bench.testing && ok !== null) this.bench.testing = { ...this.bench.testing, ok }; this.bench.test(film); }
  hold(on) { this.bench.hold(on); }
  tell(state) { this.status = state.status; this.soon = state.status === 'ready' || Boolean(this.bench.testing); this.bench.agent(state); }

  // Whoever clicks "now" sees it as it is, also when nobody stands at the bench
  now() {
    for (const { model, change } of this.late.splice(0)) this.bench.change(model, change);
    this.bench.hurry();
    if (this.crate) this.bench.take(this.crate);
  }

  // ---- every frame

  step(dt, seen) {
    const { live, view, bench, room } = this, [x, z] = room.place.shift;
    this.clock += dt;
    view.copy(live.camera, false); view.position.x -= x; view.position.z -= z; view.updateMatrixWorld();
    if (this.absent) this.hurry(seen);
    else if (this.wanted !== null) this.shopSoon();
    bench.step(dt, { seen: seen && !this.absent });
    if (this.act) this.crew.update(dt);
    if (!this.absent && bench.stage.pace.limit !== BEHIND && bench.stage.behind < 0.5) bench.stage.pace.limit = BEHIND;
    this.below.step(this.worker.figure, this.trip.lift.z - z);
    this.shaded += dt;
  }

  // The agent has gone on while they are away: quicker. When it takes too long, or when nobody is looking, they are simply back
  hurry(seen) {
    const { act, late, worker } = this, longest = this.soon ? SOON : LONGEST;
    if (!act && this.absent === 'arriving' && late.length && this.clock - late[0].at > longest) return this.withoutThem();
    if (!act || act.act === 'depart' || !late.length) return;
    act.hurry = true; worker.speed = 1.35;
    if (!seen || this.clock - late[0].at > longest) worker.finish();
  }

  // Their body is not made yet, and that takes long (a full computer): what the agent has done meanwhile is simply there
  withoutThem() {
    this.late = []; this.wanted = null;
    this.open(this.model);
  }

  // The soft shade of what stands on the bench (shade.js). Made again when something has been put down or taken away
  get needsShade() {
    const { stage, lying, standing } = this.bench, sign = stage.shown.version + lying.carriers.length * 0.01 + (standing.busy ? this.clock : 0) + (this.bench.inHands().size ? 0.5 : 0);
    return sign !== this.sign && ((this.nextSign = sign), true);
  }

  shadeBench() {
    this.room.shade = this.live.shade.make(this.group, this.room.shade ?? undefined);
    this.shaded = 0; this.sign = this.nextSign;
  }

  // ---- what others ask

  get scene() { return this.worker.queue.find((job) => !job.act.idle)?.act.scene ?? null; }
  // in a few words, for the label
  get state() {
    if (this.room.away) return 'in the store';
    if (this.absent) return this.absent === 'errand' && BACK.has(this.scene) ? 'back from the store' : SAY[this.absent];
    const { say, dresses } = this.bench.doing();
    return dresses ?? (this.status === 'ready' ? 'robot is ready' : say);
  }
  get robot() { return this.bench.robot(); }
  get robotName() { return this.model?.name ?? 'Robot'; }
  robotBox() { const box = new Box3().setFromObject(this.robot); return box.isEmpty() ? null : box; }
}
