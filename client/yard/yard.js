// THE YARD. The house opens, and round it stands the hall where the large machines are built and fight. How to use it: README.md.
//
//   const yard = new Yard(live, { sound }); await yard.ready(); yard.sit(0, who); await yard.open(); every frame: yard.update(dt)
//
// The hall is a scene of its own that is drawn into the picture of the house (into.js). While the yard is closed it is not drawn at all.
import { Box3, Matrix4, Scene, Vector3 } from 'three';
import { Crew } from '../crew/index.js';
import { Bay } from './bay.js';
import { Box } from './box.js';
import { VIEWS, YardEye } from './eye.js';
import { Hall } from './hall.js';
import { pick, whoIs } from './pick.js';
import { Pass } from './into.js';
import { clamp, plain, smooth } from './kit.js';
import { adopt, HallLight, roomOfHall, uniforms } from './light.js';
import { oneOfEach } from './each.js';
import { Dust, Sparks } from './motes.js';
import { BACK, LONG, marks, stateAt, TIMES } from './opening.js';
import { BAYS, FLOOR, LID } from './plan.js';
import { Shutters } from './shutters.js';
import { YardSound } from '../sound/yard.js';

const breathe = () => new Promise((r) => setTimeout(r, 0));
const EVENTS = ['take', 'set', 'land', 'weld', 'saw', 'step', 'opened', 'closed', 'entered'];

export class Yard {
  constructor(live, { sound = null } = {}) {
    Object.assign(this, { live, sound, u: 0, to: 0, on_: false, listeners: new Map(EVENTS.map((e) => [e, []])), waiting: [], frame: 0, still: false, outside: new Map() });
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;                  // once a picture is enough, not once for every light that draws a shadow
    this.hidden = [];
    this.still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  // ---- making it

  // Unseen and in pieces, so that the picture of the house does not stand still for longer than a moment
  async ready() {
    await (this.made ??= this.make());
    if (this.empty && !this.on_) { this.empty = false; await this.compile(); await this.light.everything(breathe); }
    return this;
  }

  async make() {
    const { live, scene } = this; await breathe();
    this.light = new HallLight(live.renderer, scene, live.light); await breathe();
    this.hall = new Hall(scene); await breathe();
    this.shutters = new Shutters(scene); await breathe();
    this.dust = new Dust(scene); this.sparks = new Sparks(scene); await breathe();
    this.box = new Box(scene); await breathe();
    this.crew = new Crew(scene, { renderer: live.renderer, camera: live.camera, key: this.light.sun, room: roomOfHall, ownLamp: false, into: () => live.picture.targets.main, host: null, sound: this.sound });
    this.crew.group.visible = false; await breathe();
    this.bays = [];
    for (const [k, place] of BAYS.entries()) { this.bays.push(new Bay(this, k, place)); await breathe(); }
    this.hidden.push(this.dust.points, this.sparks.lines, this.box.panes, this.hall.words);
    this.eye = new YardEye(live.camera, () => live.house.rooms.map((r) => r.box));
    const { picture } = live, posed = picture.posed;
    picture.posed = () => (this.on_ && this.crew.group.visible ? [...posed(), ...this.crew.posed()] : posed());
    this.pass = new Pass(live, this);
    this.set(0);
    scene.updateMatrixWorld(true); await breathe();
    await this.compile(); await breathe();
    await this.compile(this.each = adopt(oneOfEach()));
    await this.light.everything(breathe);
    this.noise = new YardSound(this);
    return this;
  }

  async compile(object = this.scene) {
    const { renderer, picture, camera } = this.live;
    renderer.setRenderTarget(picture.targets.main);
    const done = renderer.compileAsync(object, camera, this.scene);
    renderer.setRenderTarget(null);
    await done;
  }

  // ---- telling others

  on(what, fn) { this.listeners.get(what).push(fn); }
  tell(what, about = {}) { for (const fn of this.listeners.get(what)) fn(about); }
  marks() { return marks(); }

  // ---- opening and closing

  // is the hall part of the picture?
  get seen() { return this.on_; }

  open() { return this.towards(LONG); }
  close() { return this.towards(0); }

  towards(goal) {
    this.begin();
    this.to = goal;
    if (goal && !this.eye.taken) this.eye.go('shop', { seconds: TIMES.camera[1] });
    if (!goal) { this.eye.taken = false; this.eye.go('shop', { seconds: 2.4 }); }
    if (this.still) this.set(goal);
    return new Promise((done) => this.waiting.push({ goal, done }));
  }

  // From here on the camera is ours
  begin() {
    if (this.on_) return;
    const { live } = this;
    this.on_ = true;
    live.yard(true);
    this.eye.from(live.camera); this.sized = null; this.hold(); live.lens.free = true; live.house.beyond = [this.pass];
    this.eye.on = true; this.eye.taken = false;
    this.wanted = live.house.rooms.map((r) => [r, r.wanted]); this.cages = live.house.lifts.map((lift) => lift.to);
  }

  // The house as it was. Nothing of the hall is drawn from now on, and what it holds on the card is given back
  leave() {
    const { live } = this;
    this.on_ = false; this.eye.on = false; this.noise?.stop();
    this.hangings({ lid: [0, 0], walls: [0, 0] });
    live.yard(false); live.house.beyond = []; live.lens.free = false; live.eye.given = null; live.home({ cut: true });
    for (const [room, wanted] of this.wanted ?? []) room.wanted = wanted;
    this.cages = null;
    for (const r of this.outside.keys()) { r.crew.group.visible = true; r.present = true; }
    this.outside.clear();
    const { ground } = live.house;
    if (ground) { ground.scale.setScalar(1); ground.material.depthWrite = true; }
    live.eye.dirty = true; live.picture.fresh = true;
    this.bays.forEach((bay) => { if (bay.drives) bay.returns(); });
    this.free();
  }

  // Shapes and shadows leave the card. ready() brings them back before the next match in the yard; without it they come when they are drawn
  free() {
    const crew = this.crew.group;
    this.scene.traverse((o) => {
      for (let p = o; p; p = p.parent) if (p === crew) return;
      o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose();
      if (o.isLight && o.shadow?.map) { o.shadow.map.dispose(); o.shadow.map = null; }
    });
    this.frame = 0; this.empty = true;
  }

  // u: seconds of the change, 0 the shop, 10.5 the yard. Everything is where it is at that moment, whatever was before
  set(u) {
    const s = stateAt(this.u = clamp(u, 0, LONG)), { house } = this.live, { moving } = house, { hall, light } = this;
    moving.store.position.set(s.lid[0], 0, s.lid[1]);
    moving.wallA.position.z = s.walls[0]; moving.wallB.position.z = s.walls[1];
    this.hangings(s);
    hall.crane.set(...s.lid, s.lead);
    this.shutters.group.position.set(s.lid[0], 0, s.lid[1]); this.shutters.set(s.shutters, s.boxes);
    house.lifts.forEach((lift, k) => { if (this.cages) lift.z = lift.to = this.cages[k] * s.cage; });
    this.lit(s);
    for (const [room, wanted] of this.wanted ?? []) room.wanted = wanted * (1 - 0.45 * s.dim * (1 - s.open));
    if (this.on_ && house.ground) { house.ground.material.depthWrite = false; house.ground.scale.setScalar(s.veil > 0 ? 1 : 0); }
    this.bays?.forEach((bay) => bay.wake(s.awake));
    this.state = s;
  }

  // The lamps hang from the ceiling that is gone, the cartons stand on the shelf that sinks. (Stand-in until house.js, turnToRoom, moves them
  // with the rest: asks.md)
  hangings({ lid, walls }) {
    const { tags } = this.live.house.set, lamp = tags.get('pendant'), boxes = tags.get('cartons');
    lamp?.position.set(lid[0], lamp.position.y, lid[1]);
    boxes?.position.setZ(walls[0]);
  }

  lit(s) {
    const { light, hall, box } = this, k = s.open;
    uniforms.uVeil.value = s.veil; uniforms.uDay.value = s.day;
    s.rows.forEach((v, i) => { uniforms.uRows.value[i] = v; });
    uniforms.uHaze.value.w = 0.0040 + 0.0050 * (1 - k);
    light.sun.intensity = 1.1 * s.sun * (0.35 + 0.65 * k);
    const { evening } = this;                                 // [left, right, between], or null
    light.bays.forEach((lamp, k) => { lamp.intensity = evening ? 700 * evening[k] : 420 * s.bay * (1 - 0.94 * (this.bays?.[k].dip ?? 0)); });
    light.box.intensity = 620 * (evening ? evening[2] : s.box);
    this.scene.environmentIntensity = 0.16 + 0.44 * k;
    hall.light(s.rows, s.day); box.lit(evening ? Math.max(...evening) : s.box, evening ?? undefined);
  }

  // The light in the air (look-lab/picture.js, AIR), with the sun of the hall
  air() {
    const { sun } = this.light, map = sun.shadow.map?.depthTexture;
    return map ? { tSun: map, uSunMap: sun.shadow.matrix, uSunWay: this.sunWay ??= sun.target.position.clone().sub(sun.position).normalize(), uSunLight: new Vector3().setFromColor(sun.color).multiplyScalar(sun.intensity), uLo: new Vector3(-20, -24, FLOOR), uHi: new Vector3(25, 60, 22) } : {};
  }

  // ---- every frame, after live.step() and before the picture

  update(dt) {
    if (!this.on_) return;
    const { live, eye } = this, { house, picture, camera } = live, was = this.u;
    if (this.to !== this.u) this.set(this.to > this.u ? Math.min(this.to, this.u + dt) : Math.max(this.to, this.u - (dt * LONG) / BACK));
    if (was < TIMES.out[0] && this.u >= TIMES.out[0] && !eye.taken) eye.go('yard', { seconds: TIMES.out[1] - TIMES.out[0] });
    this.arcs = 0;
    this.people();
    if (this.crew.group.visible) this.crew.update(dt);
    this.bays.forEach((bay) => bay.update(dt));
    this.light.arc.intensity = this.arcs;
    if (this.bays.some((b) => b.dip > 0 || b.dipped)) { this.lit(this.state); for (const b of this.bays) b.dipped = b.dip > 0; }
    this.box.update(dt); this.dust.update(dt, live.renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360)), 0.25 + 0.75 * this.state.open); this.sparks.update(dt);
    this.motes(was);
    eye.size = live.eye.size; eye.tick(dt); eye.apply(camera);
    this.lens();
    picture.rooms = this.inSight(picture.rooms);
    if (this.u !== was) picture.fresh = picture.fresh || this.u > TIMES.up[0];
    this.scene.updateMatrixWorld();
    this.settle();
    this.noise?.update(dt);
  }

  // The house chooses by its own camera which rooms it draws. So that one stands still and looks at the whole house, whatever the person does
  hold() {
    const { eye } = this.live, size = eye.size && `${eye.size.width} ${eye.size.height}`;
    if (size === this.sized) return;
    this.sized = size; eye.given = null; this.live.home({ cut: true }); eye.tick(0); eye.given = () => this.hold();
  }

  // What the house would draw behind our back
  inSight(passes) {
    const { house, camera } = this.live, places = new Map([...house.rooms, ...house.aisles].map((p) => [p.pass, p]));
    this.view ??= new Matrix4(); this.around ??= new Box3(); house.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // A little more than the rooms themselves, for what stands out of them. What is left away here is missing in the picture as soon as its place is seen
    const seen = (box) => house.frustum.intersectsBox(this.around.copy(box).expandByScalar(0.8)), any = house.rooms.some((r) => seen(r.box));
    return passes.filter((p) => p === this.pass || (places.has(p) ? seen(places.get(p).box) : this.state.veil > 0 || any));
  }

  lens() {
    const { picture } = this.live, far = this.eye.eye.distanceTo(this.eye.at);
    picture.on = this.eye.at; picture.aperture = this.eye.aperture ?? 99; picture.corners = this.state.open > 0.99 ? 0.75 * (1 - smooth((far - 12) / 9)) : 0;
    picture.exposure = 0.66; picture.air = 0.010 * this.state.sun;
  }

  // A welding arc or the burner lights up what is round it. One lamp for all of them: the brightest has it
  glow(p, bright) { const { arc } = this.light; if (bright >= (this.arcs ??= 0)) { this.arcs = bright; arc.position.set(p[0], p[1] - 0.05, p[2] + 0.06); } }

  // Whoever lives in the two rooms goes out into the hall when the walls are down: the one in the room is gone in the moment in which the one of the
  // hall stands in the same place, and that one goes to the control stand. The same way back
  people() {
    const { live, u, crew, to } = this, open = u > TIMES.crew;
    crew.group.visible = false;
    live.residents.forEach((r, k) => {
      const stand = this.bays[k]?.stand_, worker = stand?.worker;
      if (!worker || !r.crew) return;
      const [x, z] = r.room.shift, at = r.worker.figure.pos.clone().add(new Vector3(x, 0, z)), out = open && Boolean(worker.figure.body);
      if (out !== Boolean(this.outside.get(r))) {
        this.outside.set(r, out);
        r.crew.group.visible = !out; r.present = !out;
        if (out && !this.still && to) worker.figure.put(at, stand.face);
      }
      if (out && !to) { stand.leave(at); }
      if (out) { crew.group.visible = true; worker.figure.form = 1; }          // nobody forms out of thin air here
      worker.figure.group.visible = out;
    });
  }

  // Dust where something heavy lets go, sinks or lands
  motes(was) {
    const at = (t) => was < t && this.u >= t, { dust } = this;
    if (at(TIMES.up[0])) for (let k = 0; k < 40; k++) dust.puff([-2.2 + Math.random() * 10.6, 1.2 + Math.random() * 3, 2.45], { size: 0.35, life: 2.2, a: 0.10, colour: '#9a8f7c' });
    for (const [a, b] of TIMES.walls) if (this.u > a && this.u < b && this.u !== was && Math.random() < 0.5) dust.puff([-2 + Math.random() * 10, 4.3, 0.05], { size: 0.25, life: 1.6, a: 0.07, colour: '#9a8f7c' });
  }

  shadows() {
    const { light, frame } = this, near = this.bays.filter((b) => b.moves), list = [];
    this.frame++;
    if (this.state !== this.shaded && frame % 2 === 0 || frame % 9 === 0) list.push(light.sun);
    // a machine that drives takes its shadow out of the bay with it; after that nothing but the crew member moves there
    near.forEach((b) => { const every = b.drives ? 8 : 2; if ((frame + b.k * (every / 2)) % every === 0) list.push(light.bays[b.k]); });
    // and once more when everything stands
    const goes = this.box.moves; if ((goes && frame % 2) || (this.went && !goes)) list.push(light.box);
    if (this.evening) list.splice(0, 9, ...(frame % 2 ? [light.bays[(frame >> 1) % 2]] : [light.box]), ...(frame % 60 ? [] : [light.sun]));      // fighters move there all the time
    this.went = goes;
    if (frame < 4) list.splice(0, 9, light.sun, ...light.bays, light.box);
    this.shaded = this.state;
    if (list.length) light.shadows(list);
  }

  settle() {
    for (const w of [...this.waiting]) if (this.u === w.goal || this.to !== w.goal) { this.waiting.splice(this.waiting.indexOf(w), 1); if (this.u === w.goal) { if (!w.goal) this.leave(); this.tell(w.goal ? 'opened' : 'closed'); } w.done(this.u === w.goal); }
  }

  // ---- what others ask

  look(view, how) { this.eye.go(VIEWS[view] ? view : 'yard', how); }
  // what is under a point of the picture, for a hand that takes hold of it and for a pointer that only goes by
  pick(x, y, size) { return pick(this, x, y, size); }
  whoIs(x, y, size) { return whoIs(this, x, y, size); }
  sit(i, who) { return this.bays[i].sit(who); }
  bay(i) { return this.bays[i]; }
  gloves(i) { return this.bays[i].gloves; }
  arena() { return this.box.arena; }
  // Both machines drive from their bays into the box: over the scales one after the other, through the gate, to their squares. models: which ones,
  // when they are not the ones that were built here
  // from: 'gate': they stand in the lane before the gate already. No quicker than 4 m/s: from the gate that takes 8 s
  async enter(models = [], seconds = 34, { from = 'bay' } = {}) {
    models.forEach((model, k) => { if (model && this.bays[k].model !== model) this.bays[k].open(model); });
    const machines = (await Promise.all(this.bays.map((bay) => bay.leaves()))).filter(Boolean);
    if (machines.length) await this.box.enter(machines, seconds, { from });
    this.tell('entered');
  }
  // the gate by hand: 0 shut to 1 up, null by itself
  gate(open) { this.box.hold(open); }
  // The lamps over the box one by one, 0 to 1 each, for the evening of a fight; null: as always. The bays are dark meanwhile
  lamps(levels) {
    const evening = levels ? [levels.left ?? 0, levels.right ?? 0, levels.between ?? 0] : null;
    if (Boolean(evening) !== Boolean(this.evening)) { this.light.overBox(Boolean(evening)); this.frame = 0; }
    this.evening = evening; this.lit(this.state);
  }
}

export { LID, adopt, plain };
