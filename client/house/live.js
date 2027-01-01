// THE LIVE HOUSE. Everything the page may know about the workshop is in this file. Behind it: one baked room, drawn once for everybody
// who has one, with their own colours, light, bench and owner, and the store on top.
//
//   const live = new Live(canvas, eye, { sound })     eye: the one camera (eye.js)
//   await live.load()                                  the first picture stands. Rooms are furnished afterwards, one after the other
//   live.sit(seat 0..3, { id, name, colour, look, status } | null)     somebody has this room, or nobody
//   live.open(agent, model)                            what is on the bench already: everything where it belongs
//   live.change(agent, model, change)                  a 'bench' message of the server, with the model GET /bench/<agent> has for it
//   live.take(agent, items, say)                       a 'crate' message: { <component id>: how many }
//   live.tell(agent, state)                            what the 'state' message says about them
//   live.test(agent, film)  live.hold(agent, on)       a test begins, or is over (null); somebody else has the robot
//   live.doing(agent) → { say, why, behind, where, dresses }    live.missing(agent) → ids that are designed but not on the bench yet
//   live.watch(agent, { cut })                         the close shot of their hands. live.home({ cut })  the whole house
//   live.at(x, y)                                      what is under this pixel: { kind, name, line, seat, agent, item, point } or null
//   live.show(name, { on, view, free, ms, cut })       one flight: 'home' 'room/<seat>' 'bench/<seat>' 'robot/<seat>' 'store/<column>', or 'item/<seat>'
//                                                      with on: [ids]. free: the part of the window nothing lies over, { left, top, right, bottom }
//   live.machine(agent) → { matrix, home, box }        from millimetres in the robot to metres in the house; home: the bench shows what was designed
//   live.spin(agent, link, angle)                      turns a wheel or a weapon by hand, radians; it goes back when something is built
//   live.photograph(agent, { from, at, size })          a picture for the agent's own eyes → canvas. from, at: [x, y, z] in the metres of its room
//   live.render(time)                                  one picture; ms. live.asleep = true: nothing is drawn, the work goes on
//   live.simple = true                                 for slow computers: fewer pixels, no shallow focus, no dark corners
//   live.on('ready' | 'arrived' | 'left', fn)          live.yard(on)  the door for the hall: while it is open, house.moving is moved from there
import { BackSide, Box3, BoxGeometry, Group, Matrix4, Mesh, NoToneMapping, Scene, Vector3, WebGLRenderer } from 'three';
import { normalise, suiting } from '../crew/looks.js';
import { geometryOf, skinOf } from '../look/skin.js';
import { lookIndex, solidMaterial } from '../look/surface.js';
import { Cable } from '../look/wires.js';
import { makeSet } from '../look-lab/set.js';
import { makeShelf, partOfStore } from '../look-lab/shelf.js';
import { Picture } from '../look-lab/picture.js';
import { gridsOf, lightMap, RoomLight } from '../look-lab/room-light.js';
import { forWarmUp } from '../parts/worn.js';
import { Stock } from '../shop/store.js';
import { Eye, placeOf } from './eye.js';
import { Files } from './files.js';
import { cutEdges, pits } from './frame.js';
import { studio } from './ground.js';
import { House } from './house.js';
import { Lens } from './lens.js';
import { Resident } from './resident.js';
import { Shade } from './shade.js';
import { Shadows } from './shadows.js';
import { namePlate } from './signs.js';
import { Things, VIEWS } from './things.js';
import { Booth } from './booth.js';
import { coloursOf } from './colours.js';

const LENDER = ['Wick', 'Ada', 'Bracket', 'Unit 4'];                       // whose shelf (public/look/rooms.json) stands in which room
// Everybody goes on working whether one looks or not. Whoever one is with moves in every picture, seen from across the street in every
// second one, and behind a wall ten times a second
const FAR_STEP = 1 / 31, HIDDEN_STEP = 0.095, LONGEST_STEP = 0.1, SHADE = { near: 0.4, far: 4 };
const LATE = Symbol('late'), LINE_WAITS = 20000;           // ms: longer than somebody needs to leave (moveOut)
const STORE_WAITS = 6000;                    // ms for the first owner, at most
const breathe = () => new Promise((r) => setTimeout(r, 0));

export class Live {
  constructor(canvas, eye = new Eye(), { sound = null, sharpest = 1.5, shine = true } = {}) {
    Object.assign(this, { canvas, eye, sound, sharpest, camera: eye.camera, seats: [null, null, null, null], listeners: new Map(), times: {}, began: performance.now() });
    Object.assign(this, { ready: false, asleep: false, operator: null, clock: 0, last: null, line: Promise.resolve(), models: new Map(), stock: null });
    this.files = new Files({ shine, drawn: new Promise((ok) => { this.drawn = ok; }) });
  }

  // ---- telling others

  on(what, fn) { this.listeners.set(what, [...(this.listeners.get(what) ?? []), fn]); }
  tell_(what, more) { for (const fn of this.listeners.get(what) ?? []) fn(more); }
  tick(name) { this.times[name] ??= Math.round(performance.now() - this.began); }

  // ---- the house itself

  async load() {
    const [shapes, lights, shine] = await this.files.room;
    this.tick('files');
    this.build(shapes, lights, shine);
    this.resize();
    if (this.eye.now.at.y < -20) this.first();
    this.step(0);
    this.set.root.updateMatrixWorld(true);
    await Promise.all([this.compile(this.scene), this.picture.prepare()]);
    this.tick('room shaders');
    this.ready = true;
    this.picture.render(this.clock);
    // the picture is only there when the card has drawn it
    this.renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4));
    this.tick('first picture');
    this.drawn();
    this.tell_('ready');
    this.inLine(() => this.warmUp());
    for (const who of this.inOrder()) this.inLine(() => this.moveIn(who, { walk: false }));
    // The store is a lot of work, and the first owner matters more than a view of the shelves
    const owner = this.inOrder().length ? new Promise((ok) => { this.on('arrived', ok); setTimeout(ok, STORE_WAITS); }) : null;
    Promise.resolve(owner).then(() => this.inLine(() => this.openStore()));
  }

  build(shapes, lights, shine) {
    const { canvas, camera, eye } = this;
    const renderer = this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.toneMapping = NoToneMapping;
    const scene = this.scene = new Scene(), light = this.light = new RoomLight(renderer, scene, lights, shapes), set = this.set = makeSet(shapes, light.map, camera);
    const picture = this.picture = new Picture(renderer, scene, camera, light);
    scene.add(light.adopt(set.root)); picture.hidden.push(...set.ink);
    if (shine) light.mirror(shine); else light.dark();
    const shadows = this.shadows = new Shadows(renderer, scene, light, set.root);
    this.house = new House({ renderer, scene, camera, picture, light, set, shadows });
    this.grow();
    eye.tableAt = (seat) => this.house.room(seat)?.maker?.bench.standing.tableBox;
    this.shade = new Shade(renderer, shapes);
    this.things = new Things(this.house);
    this.lens = Object.assign(new Lens({ picture, eye, camera, house: this.house }), { simple: this.simple });
    picture.posed = () => this.residents.filter((r) => r.present && r.room.place.here > 0.004).flatMap((r) => r.crew.posed());
    for (const who of this.seats) if (who) this.welcome(who);
  }

  // As large as it has to be: one room for one agent, two side by side for two, the second storey for the third
  grow() {
    const { house, eye } = this, last = this.seats.findLastIndex(Boolean), cols = Math.max(house.cols, last > 0 ? 2 : 1), rows = Math.max(house.rows, last > 1 ? 2 : 1);
    if (cols === house.cols && rows === house.rows) return;
    const home = eye.away(eye.now.at) > 7;
    house.grow(cols, rows);
    eye.of(cols, rows);
    house.addOutside(studio(house), cutEdges(house), pits(house), cutEdges(house, 'store'));
    this.stock?.open(house.aisles);
    this.things?.refresh();
    if (home && this.ready) this.home();                     // whoever looks at the whole house goes on seeing the whole house
    if (this.picture) this.picture.fresh = true;
  }

  async openStore() {
    const { house, picture, light } = this, [[shapes, lights], meshes] = await Promise.all([this.files.aisle, this.files.parts]);
    const set = makeSet(shapes, lightMap(lights.size, lights.groups.light.map), this.camera), shelves = await makeShelf(shapes.parts, meshes, breathe);
    picture.hidden.push(...set.ink); light.adopt(set.root); light.adopt(shelves); shelves.force(false);
    const all = new Group(); all.add(set.root, shelves);
    await this.compile(all);
    const stock = new Stock({ places: shapes.parts, shelves, light, aisles: house.aisles });
    house.addStore(set, { spot: shapes.spot, grids: gridsOf(lights.grids, lights.groups) }, shelves, stock);
    this.stock = stock; this.things.refresh();
    this.tick('store');
  }

  // Shaders made beforehand only fit when they are made for the picture they are drawn into
  compile(object) {
    const { renderer, picture } = this;
    renderer.setRenderTarget(picture.targets.main);
    const done = renderer.compileAsync(object, this.camera, this.scene);
    renderer.setRenderTarget(null);
    return done;
  }

  // The shaders of parts are the same for all robots: made once, before the first part is there. Also those of bolts and wires, and the shadow
  // of a wire: the picture stood still for two seconds and more when the first of them came
  async warmUp() {
    this.meshes = await this.files.parts;
    const some = forWarmUp(), wire = new Cable({ od: 8, length: 1 }).mesh;
    const metal = geometryOf(skinOf(new BoxGeometry(4, 4, 4), { look: lookIndex('steel-stainless'), colour: [255, 255, 255], paint: 0 }));
    some.add(new Mesh(metal, solidMaterial(null)), new Mesh(metal, solidMaterial(null, { quality: 'low' })), wire, new Mesh(wire.geometry, wire.customDepthMaterial));
    wire.customDepthMaterial.side = BackSide;                 // as it is drawn for a shadow
    this.warm = this.light.adopt(some);
    await this.compile(some);
    this.tick('part shaders');
  }

  resize(width = this.canvas.clientWidth, height = this.canvas.clientHeight, free = { left: 0, top: 0, right: width, bottom: height }) {
    this.eye.resize(width, height, free);
    if (!this.picture) return;
    this.picture.resize(width, height, this.simple ? 0.75 : Math.min(devicePixelRatio, this.sharpest)); this.picture.fresh = true;
  }

  get simple() { return Boolean(this.plain); }
  set simple(on) { this.plain = on; if (this.lens) this.lens.simple = on; this.resize(this.eye.size.width, this.eye.size.height, this.eye.size.free); }

  // For the yard: who builds the hall takes it from here. While it is on, nobody goes to the store
  yard(on) {
    this.inYard = on;
    if (!on) for (const part of Object.values(this.house.moving)) { part.position.set(0, 0, 0); part.rotation.set(0, 0, 0); }
  }

  // ---- who is there

  get residents() { return this.house?.rooms.map((r) => r.maker).filter(Boolean) ?? []; }
  resident(id) { return this.residents.find((r) => r.who.id === id) ?? null; }
  // whoever one looks at first, then the others
  inOrder() { const { focus } = this.house; return this.seats.filter(Boolean).sort((a, b) => (b.seat === focus?.seat) - (a.seat === focus?.seat) || a.seat - b.seat); }

  sit(seat, given) {
    const was = this.seats[seat];
    const said = given && JSON.stringify([given.colour, given.look]), same = !!was && was.id === given?.id;
    if (same && was.said === said) {
      const renamed = given.name !== was.name;
      Object.assign(was, { status: given.status, name: given.name });
      if (renamed && this.house) this.inLine(() => { const room = this.house.room(seat); if (room?.who === was) { room.name = was.name; this.plate(was); this.things.refresh(); } });
      return;
    }
    if (!was && !given) return;
    // somebody else, or the same one with another colour or look: out by the lift, and in again as what they are now
    const who = given && { ...given, said, seat, ...coloursOf(given.colour, seat), look: given.look ? normalise(given.look, { seed: given.name }).look : suiting(given.name) };
    this.seats[seat] = who;
    if (who) this.files.body(who.look);                      // it takes longest: on its way at once
    if (!this.house) return;
    if (was) { this.inLine(() => this.moveOut(was)); if (!same) this.models.delete(was.id); }
    if (!who) return;
    this.inLine(() => { this.grow(); this.welcome(who); });
    if (this.ready) this.inLine(() => this.moveIn(who, { walk: true }));
  }

  // One thing after the other, or everybody would be made at once and the picture stand still
  // (three.js never answers when something it makes shaders for has been thrown away meanwhile: then the next room would never be built)
  inLine(work) { this.line = this.line.then(() => Promise.race([work(), new Promise((ok) => setTimeout(() => ok(LATE), LINE_WAITS))])).then((x) => { if (x === LATE) console.warn('The house did not wait any longer for one of its rooms.'); }).catch((e) => console.error(e.stack ?? e)); return this.line; }

  plate(who) {
    const { name } = who;
    namePlate(who).then((plate) => { if (this.seats[who.seat] === who && who.name === name) this.house.namePlate(this.house.room(who.seat), plate); });
  }

  welcome(who) {
    const { house } = this, room = house.room(who.seat);
    house.welcome(room, who);
    room.wanted = 0.6;                                       // somebody has the room: the light is on, but not at the bench yet
    this.things.refresh();
    this.plate(who);
  }

  async moveIn(who, { walk }) {
    if (this.seats[who.seat] !== who) return;                // they have left again meanwhile
    const { house, light } = this, room = house.room(who.seat), [meshes, own] = await Promise.all([this.files.parts, this.files.shelves]);
    await breathe();
    const resident = new Resident(this, room, who), models = this.models;
    if (this.models.has(who.id)) resident.open(this.models.get(who.id));
    await breathe();
    const shelf = light.adopt(await makeShelf(own[LENDER[who.seat]].shelf, meshes, breathe));
    await Promise.all([resident.group, shelf].map((o) => this.compile(o)));
    // A new start while shaders were compiling: this resident was not in the room yet when it was emptied.
    if (models !== this.models) resident.fresh();
    if (this.models.has(who.id) && resident.model !== this.models.get(who.id)) resident.open(this.models.get(who.id));
    house.furnish(room, { maker: resident, shelf });
    resident.crew.lights();
    this.things.refresh();
    this.tick('first bench');
    // Their body may still be on its way. Meanwhile the next room is made
    resident.ready().then(() => this.compile(resident.crew.group)).then(() => {
      if (this.seats[who.seat] !== who) return;
      const model = this.models.get(who.id);
      if (model && model !== resident.model && !walk) resident.open(model);
      resident.enter({ walk });
      this.tick('first owner'); this.tell_('arrived', who.id);
      if (this.wish?.id === who.id) this.watch(who.id, { cut: this.wish.cut });
    }).catch((e) => console.error(e.stack ?? e));
  }

  async moveOut(was) {
    const { house } = this, room = house.room(was.seat), resident = room.maker;
    if (this.operator && this.operator === resident?.operator) this.letGo();
    if (resident) { await Promise.race([resident.leave(), new Promise((ok) => setTimeout(ok, 15000))]); room.wanted = house.dark; await new Promise((ok) => setTimeout(ok, 700)); resident.trip.home(); }
    house.empty(room);
    resident?.dispose();
    this.things.refresh(); this.tell_('left', was.id);
  }

  // One part of the store as the hands get it. The few kinds without a display model need the meshes that came with the shelves
  partOf(id) {
    const part = partOfStore(id, this.meshes);
    if (part) this.light.adopt(part.holder);
    return part;
  }

  // ---- what the server says

  fresh() {
    this.models = new Map();
    for (const resident of this.residents) resident.fresh();
    if (this.picture) this.picture.fresh = true;
  }
  open(agent, model) { this.models.set(agent, model); const r = this.resident(agent); if (r && !r.model) r.open(model); else if (r) r.change(model, { kind: 'all', ids: [] }); }
  change(agent, model, change) { this.models.set(agent, model); this.resident(agent)?.change(model, change); }
  take(agent, items) { this.resident(agent)?.take(items); }
  tell(agent, state) { this.resident(agent)?.tell(state); }
  test(agent, film, ok = null) { this.resident(agent)?.test(film, ok); }
  hold(agent, on) { this.resident(agent)?.hold(on); }
  // what an agent does between two changes, { tool, about }: hands show it at the bench
  does(agent, m) { this.resident(agent)?.bench.does(m); }
  doing(agent) { const r = this.resident(agent); return r ? { ...r.bench.doing(), say: r.state } : null; }
  missing(agent) { return this.resident(agent)?.bench.missing() ?? []; }

  photograph(agent, view) {
    const resident = this.resident(agent);
    if (!resident) return null;
    this.booth ??= new Booth(this);
    return this.booth.take(resident.room, view);
  }

  // ---- the camera

  first() { const who = this.seats.find(Boolean); if (who) this.look('bench', who.seat, { cut: true }); else this.home({ cut: true }); }

  home(how) { this.letGo(); this.wish = null; this.lens.at.set(this.house.cols * 2.7 - 2.3, 0, this.house.rows * 1.5); this.eye.goHome(how); }

  // a picture with a name (things.js), in a room or in an aisle of the store
  look(name, seat, how) {
    const place = name === 'store' ? this.house.aisles[seat % 2] : this.house.room(seat), { eye: from, at, on } = VIEWS[name], [x, z] = place.shift;
    this.letGo();
    this.house.focus = place;
    this.lens.at.set(on[0] + x, on[1], on[2] + z);
    this.eye.goBackTo(placeOf(from, at, [x, z]), how);
  }

  show(name, { on = [], view = {}, free = null, ms, cut = false } = {}) {
    const [what, n = '0'] = name.split('/'), { eye } = this, how = { cut, seconds: ms && ms / 1000 };
    if (free) eye.resize(eye.size.width, eye.size.height, free);
    if (what === 'home') return this.home(how);
    if (what === 'robot' || what === 'item') {
      const room = this.house.room(Number(n)), box = room?.maker && this.boxOf(room, what === 'item' ? on : null);
      if (!box) return this.look('bench', Number(n), how);
      this.letGo(); this.house.focus = room; this.lens.at.copy(box.getCenter(new Vector3()));
      return eye.go({ box, az: view.az ?? -0.35, el: view.el ?? 0.45, fill: view.fill ?? 0.6 }, how);
    }
    this.look(what, Number(n), how);
  }

  // Where these items are, or the whole robot, in the metres of the house. null: nothing of it is on the bench yet
  boxOf(room, ids) {
    const { bench } = room.maker, box = new Box3();
    if (ids) for (const { id, node } of bench.parts()) { if (ids.includes(id)) box.expandByObject(node); } else box.copy(bench.bounds());
    return box.isEmpty() ? null : box.translate(new Vector3(room.shift[0], 0, room.shift[1]));
  }

  at(x, y) {
    const hit = this.things?.pick(x, y, this.camera, this.eye.size);
    if (!hit?.thing) return null;
    const { kind, name, line, place } = hit.thing, room = this.house.rooms.includes(place) ? place : null;
    return { kind, name, line, seat: room?.seat ?? null, agent: room?.who?.id ?? null, item: hit.part ?? null, point: hit.point };
  }

  machine(agent) {
    const resident = this.resident(agent);
    if (!resident) return null;
    const { bench, room } = resident, root = bench.robot(), [x, z] = room.shift;
    root.updateWorldMatrix(true, false);
    const matrix = new Matrix4().makeTranslation(x, 0, z).multiply(root.matrixWorld).scale(new Vector3(0.001, 0.001, 0.001));
    return { matrix, home: bench.stage.settled, box: this.boxOf(room, null) };
  }

  spin(agent, link, angle) {
    const node = this.resident(agent)?.bench.standing.linkNode(link), axis = this.models.get(agent)?.links?.find((l) => l.id === link)?.axis;
    if (node && axis) node.quaternion.setFromAxisAngle(new Vector3(...axis).normalize(), angle);
  }

  // The close shot of somebody's hands. If they are not there yet it begins when they are
  watch(id, how = {}) {
    const resident = this.resident(id), seat = this.seats.find((s) => s?.id === id)?.seat;
    if (seat == null) return;
    this.wish = null;
    if (!resident?.present) { this.look('bench', seat, how); this.wish = { id, cut: how.cut }; return; }
    if (this.operator !== resident.operator) this.letGo();
    this.house.focus = resident.room.place;
    this.operator = resident.operator; this.operator.ask(how);
  }

  letGo() { this.operator?.letGo(); this.operator = null; this.wish = null; }

  // ---- every picture

  // time in ms, as requestAnimationFrame gives it
  render(time = performance.now()) {
    const dt = this.last === null ? 0 : Math.max(0, (time - this.last) / 1000);
    this.last = time;
    if (!this.ready) return;
    if (dt > 1) for (const r of this.residents) r.bench.step(dt - LONGEST_STEP, { seen: false });       // nobody has looked for a while: their work is done
    this.step(Math.min(LONGEST_STEP, dt));
    if (!this.asleep) this.picture.render(this.clock);
  }

  step(dt) {
    const { eye, house, set, operator } = this;
    this.clock += dt;
    this.tend(dt);
    operator?.tick(dt);
    eye.tick(dt);
    if (this.jumped()) this.picture.fresh = true;            // a cut: nothing of the picture before belongs in this one
    house.update(dt, eye); set.follow(); house.store?.set.follow();
    this.lens.set(operator);
  }

  jumped() {
    const { at, az, el } = this.eye.now, { was } = this;
    this.was = { at: at.clone(), az, el };
    return !was || was.at.distanceTo(at) > 0.5 + 0.12 * this.eye.away(at) || Math.abs(Math.sin((az - was.az) / 2)) + Math.abs(el - was.el) > 0.3;
  }

  tend(dt) {
    const { house, eye } = this, across = eye.away(eye.now.at) > 7;
    let shaded = false;
    for (const resident of this.residents) {
      const { room } = resident, near = !this.asleep && (room.place === house.focus || room === house.focus), seen = !this.asleep && (near || house.picture.rooms.includes(room.place.pass));
      resident.owed += dt;
      if (!near && resident.owed < (seen ? (across ? FAR_STEP : 0) : HIDDEN_STEP)) continue;
      const owed = Math.min(LONGEST_STEP, resident.owed); resident.owed = 0;
      resident.step(owed, seen);
      // one bench at a time gets its shade again
      if (!shaded && seen && resident.shaded > (near ? SHADE.near : SHADE.far) && resident.needsShade) { resident.shadeBench(); shaded = true; }
    }
  }
}
