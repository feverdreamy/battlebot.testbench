// THE YARD, as the page uses it (client/yard/README.md): the hall that opens round the house when the limits are those of large machines. It has
// two bays, and what the house does for a room it does for a bay, with the same words, so that no screen has to know where somebody builds.
//
//   const hall = new Hall(room)        await hall.come()      it is made, the first time that takes a while, and the house opens
//   hall.prepare(still)                all of that but the opening, before anybody goes there: still() is asked now and then, and says whether anybody may yet
//   hall.on                            true from the moment it opens until the house is closed again      await hall.go()
//   sit open change tell test          what the server says about an agent, also while the hall is still being made
//   matrix head missing doing          where the machine and its builder are, what is not on it yet, what is being done
//   go look watch now end moving       the camera, in the numbers of the paper (eye.js)
//   post(seat, name, { free, ms })     a place from which one watches a bay: 'bay' 'person' 'hands' 'back' 'above' (client/yard/eye.js, POSTS). It goes along
//                                      with the person and with the hands, until one slides or flies away from them. posted: where one is, or null
import { Group, Matrix4, Mesh, Vector3 } from 'three';

const DEG = Math.PI / 180, V = Vector3, MM = new V(0.001, 0.001, 0.001), NEAR = 5.3;        // NEAR: whoever looks into a bay stands behind the house, not in it

export class Hall {
  constructor(room) { Object.assign(this, { room, yard: null, on: false, wanted: false, people: new Map(), models: new Map(), ready: false }); }

  // cut: the page has just been opened, and it is open already. Otherwise it waits until somebody can see it happen
  async come({ cut = false } = {}) {
    this.wanted = true;
    this.room.changed?.('making');
    await this.prepare();
    this.early = null;                                                     // the next time its shapes and shadows have to be brought back to the card
    if (!this.wanted) return;
    const still = this.yard.still;
    this.ready = true;
    for (const [seat, who] of this.people) this.yard.sit(seat, who);
    for (const [id, model] of this.models) this.bay(id)?.open(model);
    await this.warm();
    if (!this.wanted) return;
    while (!cut && this.wanted && (this.room.asleep || document.hidden)) { this.room.changed?.('waits'); await new Promise((r) => setTimeout(r, 200)); }
    if (!this.wanted) return;
    this.on = true;
    this.yard.still = still || cut;
    const opened = this.yard.open();
    this.yard.still = still;
    this.room.changed?.('opens');
    await opened;
    if (this.wanted) this.room.changed?.('open');
  }
  prepare(still = () => true) {
    this.near = still;
    return (this.early ??= this.make().then((done) => { if (!done) this.early = null; }, (error) => { this.early = null; throw error; }));
  }
  async make() {
    const { live } = this.room, on = () => this.wanted || this.near();
    if (!this.yard) {
      const [{ Yard }, places] = await Promise.all([import('../../yard/yard.js'), import('../../yard/eye.js')]);
      this.yard ??= new Yard(live, { sound: live.sound ?? null }); this.places = places;
    }
    if (!on()) return false;
    await this.yard.ready();
    if (!on()) return false;
    await this.warm();
    return true;
  }
  // Whatever is drawn for the first time makes the picture wait for its shaders, up to four seconds each: the first metal in the hall, the first
  // gloves. So one of everything is made now, out of sight, together with the machines and the people who are in there already
  async warm() {
    const { yard, room: { live } } = this, { renderer, camera, picture } = live;
    const make = (what, scene) => { renderer.setRenderTarget(picture.targets.main); const done = renderer.compileAsync(what, camera, scene); renderer.setRenderTarget(null); return done; };
    this.first ??= this.oneOfAll(make);
    await Promise.all(yard.bays.map((bay) => bay.stand_?.worker?.figure.ready));
    await Promise.all([this.first, make(yard.scene, yard.scene)]);
  }
  async oneOfAll(make) {
    const { yard, room: { live } } = this, [{ forWarmUp }, { clearMaterial, stuffMaterial }, look, { gloveFinish }, { adopt, roomOfHall }] = await Promise.all([import('../../parts/worn.js'), import('../../parts/stuff.js'), import('../../look/surface.js'), import('../../crew/glove.js'), import('../../yard/light.js')]);
    const some = forWarmUp(), shape = some.children[0].geometry, one = (material) => new Mesh(shape, material), shared = [stuffMaterial(), clearMaterial()];
    // What the store sells has one material for the whole page. The house goes on using it, so only copies of it are made for the hall, and for the
    // house as it will be once the first of these parts lies in the hall
    live.light.adopt(some);
    const copies = shared.map((m) => { const own = m.userData; m.userData = {}; const c = m.clone(); m.userData = own; return one(Object.assign(c, { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey, defines: { ...m.defines } })); });
    const glove = gloveFinish(roomOfHall, {}), all = [forWarmUp().children.find((m) => !shared.includes(m.material)), one(look.solidMaterial(null)), one(look.solidMaterial(null, { quality: 'low' })), one(look.clearMaterial(null)), one(glove.skin)];
    const both = adopt(new Group().add(...copies, one(glove.depth))), hall = adopt(new Group().add(...all));
    this.kept = [both, hall];                                              // as long as they are kept the card keeps their shaders
    await Promise.all([make(both, live.scene), make(both, yard.scene), make(hall, yard.scene)]);
  }
  async leave() {
    this.wanted = false;
    if (!this.on) return;
    const { yard } = this, { still } = yard;
    yard.still = still || this.room.asleep;                                // behind a sheet that covers everything nobody sees it close
    const closed = yard.close();
    yard.still = still;
    await closed;
    if (this.wanted) return;
    this.on = false;
    this.room.changed?.('closed');
  }

  // ---- who is here, and what they build

  fresh() {
    this.models.clear();
    for (const bay of this.yard?.bays ?? []) bay.fresh();
  }
  seatOf(id) { for (const [seat, who] of this.people) if (who?.id === id) return seat; return null; }
  bay(id) { const seat = this.seatOf(id); return this.ready && seat !== null ? this.yard.bay(seat) : null; }
  sit(seat, who) {
    if (who && !who.name) who = null;                                      // still at the door: a bay is given to somebody with a name
    if (seat > 1 || (this.people.get(seat)?.id ?? null) === (who?.id ?? null)) return;
    if (who) this.people.set(seat, who); else { this.models.delete(this.people.get(seat)?.id); this.people.delete(seat); }
    if (this.ready) { this.yard.sit(seat, who); if (!who) this.empty(this.yard.bay(seat)); }
  }
  // Whoever has gone home stands at no control stand any more, and nothing lies in their bay
  empty(bay) {
    bay.open(null);
    const stand = bay.stand_;
    if (!stand?.worker) return;
    stand.rest(); stand.crew.remove(stand.worker);
    Object.assign(stand, { worker: null, play: null });
  }
  open(id, model) { this.models.set(id, model); this.bay(id)?.open(model); }
  change(id, model, change) { this.models.set(id, model); this.bay(id)?.change(model, change); }
  tell(id, state) { this.bay(id)?.agent(state); }
  test(id, film) { this.bay(id)?.test(film); }

  missing(id) { return this.bay(id)?.missing() ?? []; }
  doing(id) { return this.bay(id)?.doing() ?? null; }
  matrix(id) {
    const root = this.bay(id)?.stands?.root;
    if (!root) return null;
    root.updateWorldMatrix(true, false);
    return new Matrix4().copy(root.matrixWorld).scale(MM);
  }

  // ---- the camera

  view({ eye, at, fov }, up) {
    const { width, height } = this.room.eye.size, back = eye.clone().sub(at), dist = back.length();
    back.divideScalar(dist);
    return { x: at.x, y: at.y, z: at.z, az: Math.atan2(back.y, back.x) / DEG, el: Math.asin(back.z) / DEG, dist, f: height / 2 / Math.tan((fov * DEG) / 2), sx: width / 2, sy: height / 2 - up, blur: 0 };
  }
  get now() { return this.view(this.yard.eye, this.room.slip.now); }
  get end() { const { flight } = this.yard.eye; return this.view(flight ? { eye: flight.eye, at: flight.at, fov: flight.fov } : this.yard.eye, this.room.slip.to); }
  get moving() { return !!this.yard.eye.flight; }

  fly(view, ms, cut) { this.posted = null; this.yard.eye.go(view, { cut: cut || ms <= 0, seconds: ms / 1000 }); }
  look(name, { ms = 1400, cut = false } = {}) { this.posted = null; this.yard.look(name, { cut: cut || ms <= 0 }); }
  // The place from which this box fills that much of the free part. Whoever would have to stand inside the house for it takes a wider lens
  go(box, { az = -110, el = 20, fill = 0.9, free, ms = 1400, cut = false }) {
    const { width, height } = this.room.eye.size, r = free ?? { left: 0, top: 0, right: width, bottom: height }, e = Math.max(4, el) * DEG;
    const back = new V(Math.cos(az * DEG) * Math.cos(e), Math.sin(az * DEG) * Math.cos(e), Math.sin(e)), right = new V(-back.y, back.x, 0).normalize(), up = new V().crossVectors(back, right);
    const mid = box.getCenter(new V()), corners = Array.from({ length: 8 }, (_, k) => new V(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z)), d = new V();
    const wide = Math.max(40, (r.right - r.left) * fill), high = Math.max(40, (r.bottom - r.top) * fill), at = mid.clone();
    let fov = 42, dist = 8;
    for (let n = 0; n < 6; n++) {
      const f = height / 2 / Math.tan((fov * DEG) / 2), b = [1e9, 1e9, -1e9, -1e9];
      for (const c of corners) { d.copy(c).sub(at); const deep = Math.max(0.3, dist - d.dot(back)), x = (d.dot(right) * f) / deep, y = (d.dot(up) * f) / deep; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
      // the middle of what one sees comes to the middle of the free part, then the way there is made longer or shorter
      const dx = (b[0] + b[2]) / 2 - ((r.left + r.right) / 2 - width / 2), dy = (b[1] + b[3]) / 2 + ((r.top + r.bottom) / 2 - height / 2);
      at.addScaledVector(right, (dx * dist) / f).addScaledVector(up, (dy * dist) / f);
      dist = Math.min(40, Math.max(1.2, dist * Math.max((b[2] - b[0]) / wide, (b[3] - b[1]) / high)));
      const most = back.y < -0.05 ? (at.y - NEAR) / -back.y : 40;
      if (dist > most && most > 1) { fov = Math.min(74, (2 * Math.atan((Math.tan((fov * DEG) / 2) * dist) / most)) / DEG); dist = most; }
    }
    this.fly({ eye: at.clone().addScaledVector(back, dist).toArray(), at: at.toArray(), fov }, ms, cut);
  }
  // Over their shoulder at the control stand
  watch(id, { cut = false } = {}) {
    const bay = this.bay(id);
    if (!bay) return;
    const [x, y] = bay.place.machine, put = ([a, b, c]) => [x + a * bay.out, y + b, c + bay.group.position.z];
    this.watching = id;
    this.fly({ eye: put([-3.5, -7.0, 2.2]), at: put([-0.6, -2.0, 1.35]), fov: 38 }, 1200, cut);
  }

  post(seat, name, { free, ms = 1200, cut = false } = {}) {
    const { yard, places } = this, bay = yard.bay(seat), { eye } = yard;
    if (!bay || !places.POSTS[name]) return;
    let view = places.POSTS[name], from = null, whom = null;
    const who = bay.stand_?.worker?.figure, there = !who || bay.stand_.there;
    if (name === 'person') {
      if (!who?.group.visible) return this.post(seat, 'bay', { free, ms, cut });
      from = who.pos.clone(); whom = () => who.pos;
      if (!there) {                                                        // out at the machine: from beside them, and never from between them and the containers
        const [x, y] = bay.place.machine, away = new V((from.x - x) * bay.out, from.y - y, 0);
        if (away.length() < 0.3) away.set(0, -1, 0);
        away.normalize();
        const side = new V(-away.y, away.x, 0).multiplyScalar(away.y > 0 ? -1 : 1), stand = away.multiplyScalar(1.5).addScaledVector(side, 2.2);
        view = { eye: [stand.x, stand.y, 0.9], at: [0, 0, 0], fov: 42 };
      }
    }
    if (name === 'hands') { const hand = this.handOf(bay); from = hand.clone(); whom = () => this.handOf(bay); }
    const seen = places.post(seat, view, from), at = new V(...seen.at);
    eye.keepOut(from = new V(...seen.eye));
    this.fly(this.laid({ eye: from, at, fov: seen.fov }, free), ms, cut);
    eye.follow(whom);
    this.posted = { seat, name, there, free, since: 0 };
  }
  // The steel hand that has more to do; the other one has to be busier for a moment before one looks over to it
  handOf(bay) {
    const { R, L } = bay.hands, now = (bay.led ??= { hand: R, k: 0 }), other = now.hand === R ? L : R, more = (h) => h.busy + (h.load ? 0.4 : 0);
    now.k = more(other) > more(now.hand) + 0.15 ? now.k + 1 : 0;
    if (now.k > 90) { now.hand = other; now.k = 0; }
    return now.hand.root.localToWorld((now.at ??= new V()).copy(now.hand.at.x));
  }
  // The same place with the same things in sight, but in the free part of the window: the camera turns a little aside for it and takes a wider lens
  laid({ eye, at, fov }, free) {
    const { width, height } = this.room.eye.size, r = free ?? { left: 0, top: 0, right: width, bottom: height }, half = Math.tan((fov * DEG) / 2);
    const f = Math.max(height / 2 / Math.tan(52 * DEG), Math.min((r.bottom - r.top) / 2 / half, (r.right - r.left) / 2 / (half * 1.3))), dx = (r.left + r.right) / 2 - width / 2, dy = (r.top + r.bottom) / 2 - height / 2;
    const back = eye.clone().sub(at), dist = back.length(), to = at.clone(); back.divideScalar(dist);
    const right = new V(-back.y, back.x, 0).normalize(), up = new V().crossVectors(back, right);
    to.addScaledVector(right, (-dx * dist) / f).addScaledVector(up, (dy * dist) / f);
    return { eye: eye.toArray(), at: to.toArray(), fov: (2 * Math.atan(height / 2 / f)) / DEG };
  }

  // ---- the hand on the picture (hand.js, client/house/hands.js)

  pick(x, y) { return this.yard.pick(x, y, this.room.eye.size); }
  whoIs(x, y) { const hit = this.yard.whoIs(x, y, this.room.eye.size), who = hit && this.people.get(hit.thing.seat); return who ? { ...hit, id: who.id, name: who.name } : null; }

  step(dt) {
    const { yard, posted } = this;
    if (posted && this.on) {
      // they have gone from the stand to the machine, or back: one goes round to where their face is again, unless a hand has the camera
      const there = yard.bay(posted.seat)?.stand_?.there ?? true;
      if (posted.name !== 'person' || yard.eye.taken || there === posted.there) posted.since = 0;
      else if ((posted.since += dt) > 1.5) this.post(posted.seat, 'person', { free: posted.free, ms: 1800 });
    }
    yard?.update(dt);
  }
}
