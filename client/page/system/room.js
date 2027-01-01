// THE LIVE ROOMS, as the page uses them: client/house/live.js with its one camera, told what the server says by client/house/server.js.
// It is loaded after the first picture; until then `ready` is false and the paper covers everything (app.js).
//
//   const room = new Room(canvas)         await room.load(net, { simple })
//   room.now · room.end                   where the camera is, and where it will be, in the numbers of eye.js: the paper is drawn with them
//   room.go(box, { az, el, fill, free, ms, seat, cut })      metres of the house, degrees; free: the part of the window nothing lies over
//   room.homeShot(rows, free)             where it will be for the whole house, also before the rooms are there
//   room.home(rows, …)  room.store(col, …)  room.watch(agent, …)  room.letGo()
//   room.matrix('bench/<agent>')          from millimetres on the robot to metres of the house    room.head(agent) → Box3 of its owner, or null
//   room.lift(key, moves)                 parts of the robot on the bench, moved in millimetres; only for the picture
//   room.at(x, y)                         what is under a pixel, as the pointer means it: { kind, name, line, seat, agent }
//   room.on(what, fn)                     'ready' 'arrived' 'left' 'taken'
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { Eye } from '../../house/eye.js';
import { BENCH, homeBox, seatOf, shiftOf } from './building.js';
import { sound } from './sound.js';
import { Hall } from './hall.js';
import { photos } from './photo.js';
import { took } from './state.js';

const MIDDLE = (rows) => new Vector3(2.7, 0, rows * 1.5);
const V = Vector3, DEG = Math.PI / 180, MM = new V(0.001, 0.001, 0.001);

export class Room {
  constructor(canvas) { Object.assign(this, { canvas, live: null, eye: new Eye(), sharp: new V(2.7, 0, 1.5), lifted: null, waits: [], plain: false, front: null, slip: { now: 0, from: 0, to: 0, at: 1, s: 0 } }); }

  async load(net, { simple = false } = {}) {
    const [{ Live }, { Wire }, { choose }, { W }] = await Promise.all([import('../../house/live.js'), import('../../house/server.js'), import('../../house/choose.js'), import('../../house/plan.js')]);
    const { eye } = this, live = new Live(this.canvas, eye, { sharpest: Math.min(devicePixelRatio, 1.5), sound: sound.crew });
    live.plain = simple;
    if (this.size) live.resize(...this.size);
    for (const [what, fn] of this.waits) live.on(what, fn);
    // The house fetches each machine once for both of us
    // What is built is built on the bench, or in the bay when it is the yard: a car stands on no bench
    const yard = this.outside = new Hall(this);
    // The server knows which place is current even while the opening or closing is still on screen.
    const outside = () => net.state?.options?.limits?.arena?.place === 'yard';
    for (const name of ['open', 'change', 'test', 'tell', 'take']) {
      const work = live[name].bind(live);
      live[name] = (agent, value, ...more) => {
        if (name === 'open' || name === 'change') took(agent, value);
        if (outside()) yard[name]?.(agent, value, ...more); else work(agent, value, ...more);
      };
    }
    const fresh = live.fresh.bind(live), sit = live.sit.bind(live);
    live.fresh = () => { yard.fresh(); fresh(); };
    live.sit = (seat, who) => { sit(seat, who); yard.sit(seat, who && live.seats[seat]); };
    // The house has grown: whoever looks at all of it sees it as their page has laid it
    const home = live.home.bind(live);
    live.home = (how) => (this.front && !this.out ? this.home(this.front.rows, { ...this.front, ms: 0 }) : home(how));
    this.choose = choose;
    this.live = live;
    photos(this, W);
    this.wire = new Wire(net, live);
    if (net.state) this.wire.state(net.state);
    await live.load();
    if (this.large) this.yard(true, { cut: true });
  }

  on(what, fn) { this.waits.push([what, fn]); this.live?.on(what, fn); }
  get ready() { return !!this.live?.ready; }
  get camera() { return this.eye.camera; }
  get inStore() { return !!this.live?.house?.aisles?.includes(this.live.house.focus); }
  get asleep() { return this.live?.asleep ?? true; }
  set asleep(on) { if (!this.live) return; if (this.live.asleep && !on && this.live.picture) this.live.picture.fresh = true; this.live.asleep = on; }
  set simple(on) { this.plain = on; if (this.live) this.live.simple = on; }
  resize(w, h) { this.size = [w, h]; Object.assign(this.slip, { now: 0, from: 0, to: 0, at: 1 }); if (this.live) this.live.resize(w, h); else this.eye.resize(w, h, { left: 0, top: 0, right: w, bottom: h }); }
  // Large machines are built outside, in the yard (hall.js). Asked for while the rooms are not there yet it opens as soon as they are
  yard(on, how) {
    // Wire reloads the destination from the server. Never carry a machine through the closing doors.
    this.large = on;
    if (!this.ready || !on === !this.hall?.wanted) return;
    this.hall ??= this.outside;
    (on ? this.hall.come(how) : this.hall.leave()).catch((e) => { console.error(e.stack ?? e); this.failed?.(on); });
  }
  // Somebody may be about to choose large machines: the hall is made now and not when they click. still(): do they still think of it?
  soon(still) { if (this.ready && !this.large) this.outside.prepare(still).catch((e) => console.warn(`The hall could not be made in advance: ${e.message}`)); }
  get out() { return this.hall?.on ? this.hall : null; }

  // On a window that stands upright the room is seen above the sheet, in a small piece at its top. A camera that looks straight ahead would have to
  // stand far below the thing for that, under the table or under the ground. So the whole picture is slipped up instead, as far as the sheet covers
  // the place it leaves: what one looks at is in the middle of the picture, and that middle is in the middle of the free part
  slipOf(free) { const [w, h] = this.size ?? [2, 1]; return free && (w < 760 || w / h < 0.95) ? Math.round(Math.max(0, Math.min(h / 2 - (free.top + free.bottom) / 2, h - free.bottom))) : 0; }
  slipped(free) { const up = this.slipOf(free); return up ? { ...free, top: free.top + up, bottom: free.bottom + up } : free; }
  slipTo(free, ms) { const { slip } = this; Object.assign(slip, { from: slip.now, to: this.slipOf(free), at: ms > 0 ? 0 : 1, s: ms / 1000 }); if (ms <= 0) slip.now = slip.to; }
  // most: as far as it may go up without a gap at the bottom
  slips(dt, most) {
    const { slip } = this, k = (slip.at = Math.min(1, slip.at + dt / Math.max(0.01, slip.s))), up = Math.max(0, Math.min(most, slip.from + (slip.to - slip.from) * k * k * (3 - 2 * k)));
    if (up === slip.now && slip.shown === up) return;
    slip.now = slip.shown = up;
    this.canvas.style.transform = up ? `translateY(${-up}px)` : '';
  }

  // ---- the camera in the numbers of the paper

  shot({ at, az, el }, sharp = this.live?.lens?.at ?? this.sharp, up = 0) {
    const { eye } = this, { width, height } = eye.size, back = new V(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el));
    const dist = Math.max(0.15, at.clone().sub(sharp).dot(back)), p = at.clone().addScaledVector(back, -dist);
    return { x: p.x, y: p.y, z: p.z, az: az / DEG - 90, el: el / DEG, dist, f: height / 2 / Math.tan((eye.lens(at) * DEG) / 2), sx: width / 2, sy: height / 2 - up, blur: 0 };
  }
  get now() { return this.out ? this.out.now : this.shot(this.eye.now, undefined, this.slip.now); }
  get end() { return this.out ? this.out.end : this.shot(this.eye.flight?.to ?? this.eye.goal, undefined, this.slip.to); }
  get moving() { return this.out ? this.out.moving : !!this.eye?.flight; }

  aim(place, at, free, ms) {
    const { live, eye } = this;
    if (free) this.slipTo(free, ms);
    live.letGo();
    this.front = null;
    if (place) live.house.focus = place;
    live.lens.at.copy(at);
    // whatever a hand held before does not count for a place somebody has chosen
    Object.assign(eye, { held: undefined, turning: false });
    if (free) eye.resize(eye.size.width, eye.size.height, this.slipped(free));
  }
  // Straight to the place from which this box just fills that much of the free part, also from right above
  go(box, { az = -110, el = 20, fill = 0.9, free, ms = 1100, seat = 0, cut = false }) {
    if (this.out) { this.slipTo(free, cut ? 0 : ms); return this.out.go(box, { az, el, fill, free: this.slipped(free), ms, cut }); }
    const { eye, live } = this, mid = box.getCenter(new V()), want = { box, az: (az + 90) * DEG, el: el * DEG, fill };
    this.aim(live.house.room(seat), mid, free, cut ? 0 : ms);
    const seen = eye.frame(want), cell = eye.held;
    eye.held = [seatOf(seat).col, seatOf(seat).row];
    seen.at = eye.keepOut(seen.at);
    eye.held = cell;
    eye.glide(seen, mid, { cut: cut || ms <= 0, seconds: ms / 1000 });
  }
  // The whole house, from the street. Asked before the rooms are there it says where it will be seen: the page draws it there meanwhile
  whole(rows, free) {
    const { eye } = this, { size } = eye;
    if (!this.live?.house) eye.of(2, rows);
    eye.size = { ...size, free: this.slipped(free) };
    const seen = eye.frame({ box: homeBox(rows), az: 0, el: eye.home.el, fill: 1 });
    eye.size = size;
    return seen;
  }
  homeShot(rows, free) { return this.shot(this.whole(rows, free), MIDDLE(rows), this.slipOf(free)); }
  home(rows, { free, ms = 1100, cut = false } = {}) {
    if (this.out) { this.slipTo(free, cut ? 0 : ms); return this.out.look('yard', { ms, cut }); }
    const { live, eye } = this;
    this.aim(null, MIDDLE(rows), free, cut ? 0 : ms);
    live.house.focus = null;
    this.front = { rows, free };
    eye.glide(this.whole(rows, free), MIDDLE(rows), { cut: cut || ms <= 0, seconds: ms / 1000 });
  }
  store(col, { free, ms = 1200, cut = false, box = null } = {}) {
    if (this.out) { this.slipTo(free, cut ? 0 : ms); return this.out.look('store', { ms, cut }); }
    const { live, eye } = this, aisle = live.house.aisles[Math.min(col, live.house.aisles.length - 1)], [x, z] = aisle.shift;
    const b = box ? box.clone().translate(new V(x, 0, z)) : new Box3(new V(x - 1.95, 3.8, z), new V(x + 1.5, 4.15, z + 2.2));
    this.aim(aisle, b.getCenter(new V()), free, cut ? 0 : ms);
    eye.go({ box: b, az: 0, el: 0.05, fill: 0.98 }, { cut: cut || ms <= 0, seconds: ms / 1000 });
  }
  // In the yard: one of the places from which one watches a bay (hall.js)
  post(seat, name, { free, ms = 1200, cut = false }) { this.slipTo(free, cut ? 0 : ms); this.out.post(seat, name, { free: this.slipped(free), ms, cut }); }
  watch(agent, how) { this.front = null; if (this.out) this.out.watch(agent, how); else this.live?.watch(agent, how); }
  letGo() { if (this.out) this.out.watching = null; else this.live?.letGo(); }
  get watching() { return this.out ? this.out.watching ?? null : this.live?.operator?.maker?.who?.id ?? this.live?.wish?.id ?? null; }

  // ---- what stands where

  agentOf(key) { return key?.startsWith('bench/') ? key.slice(6) : null; }
  // from millimetres in the robot to metres in the house, or null while nobody works there yet
  matrix(key) {
    if (this.out) return this.out.matrix(this.agentOf(key));
    const r = this.live?.house && this.live.resident(this.agentOf(key));
    if (!r) return null;
    const root = r.bench.robot(), [x, z] = r.room.shift;
    root.updateWorldMatrix(true, false);
    return new Matrix4().makeTranslation(x, 0, z).multiply(root.matrixWorld).scale(MM);
  }
  // The robot as the paper has it while its bench is not there yet: on the mat, looking to the right
  static guess(seat) { const s = shiftOf(seat); return new Matrix4().makeTranslation(s.x, 0, s.z + BENCH.top + 0.012).scale(new V(0.001, 0.001, 0.001)); }
  // Whether the house has this room. It grows when somebody comes in, and that takes some seconds
  built(seat) { const { col, row } = seatOf(seat ?? 0), h = this.live?.house; return !!this.out || (!!h && col < h.cols && row < h.rows); }
  head(agent) {
    if (this.out) return null;                                      // in the yard they stand beside the machine, a long way off
    const { live } = this, r = live?.resident?.(agent);
    if (!r?.present || r.room.place !== r.room) return null;
    const p = r.worker?.figure?.pos, [x, z] = r.room.shift;
    return p && Math.hypot(p.x, p.y) < 1.6 ? new Box3().setFromCenterAndSize(new V(p.x + x, p.y, p.z + z), new V(0.4, 0.3, 0.5)) : null;
  }
  missing(agent) { return this.out ? this.out.missing(agent) : this.live?.house ? this.live.missing(agent) : []; }
  doing(agent) { return this.out ? this.out.doing(agent) : this.live?.house ? this.live.doing(agent) : null; }
  // Hands need longer than thoughts: how many seconds the bench is behind its owner, and what lets it catch up at once (null while a bench can't)
  catchUp(agent) {
    const resident = this.out ? null : this.live?.resident?.(agent), bench = this.out ? this.out.bay(agent) : resident?.bench, behind = bench?.doing?.().behind ?? 0;
    return typeof bench?.hurry === 'function' ? { behind, now: () => (resident ?? bench)[resident ? 'now' : 'hurry']() } : null;
  }
  // What the agent does between two changes: { tool, about, at }. The hands at the bench show it, as soon as a bench knows how
  does(m) { if (this.large) this.outside?.bay(m.agent)?.does?.(m); else if (this.live?.house) this.live.does?.(m.agent, m); }
  photograph(agent, view) { return this.live.photograph(agent, view); }
  spin(key, link, angle) { if (this.out) return; this.live?.house && this.live.spin(this.agentOf(key), link, angle); }

  at(x, y) {
    if (this.out) { const who = this.out.whoIs(x, y + this.slip.now); return who && { kind: 'person', name: who.name, line: null, seat: who.thing.seat, agent: who.id, point: who.point }; }
    const { live, eye } = this, hit = this.ready && live.things.pick(x, y + this.slip.now, live.camera, eye.size), thing = hit?.thing && this.choose(hit.thing, live.camera, eye.size);
    if (!thing) return hit ? { kind: null, point: hit.point } : null;
    const place = live.house.rooms.includes(thing.place) ? thing.place : null;
    return { kind: thing.kind, name: thing.name, line: thing.line, seat: place?.seat ?? null, agent: place?.who?.id ?? null, point: hit.point };
  }

  // Taken apart: the parts on the bench are moved only while the picture is made, so nobody who works there notices
  lift(key, moves) {
    const r = !this.out && this.live?.resident?.(this.agentOf(key));
    this.lifted = moves && r ? { r, moves } : null;
    if (this.live?.picture) this.live.picture.fresh = true;
  }
  raise() {
    const { r, moves } = this.lifted, root = r.bench.robot(), q = new Quaternion(), p = new Quaternion(), done = [];
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(q);
    for (const { id, node } of r.bench.parts()) {
      const by = moves.get(id);
      if (!by || !node.parent) continue;
      node.parent.getWorldQuaternion(p);
      const v = new V(...by).multiplyScalar(0.001).applyQuaternion(q).applyQuaternion(p.invert());
      done.push([node, node.position.clone()]);
      node.position.add(v);
    }
    return () => { for (const [node, at] of done) node.position.copy(at); };
  }

  step(dt) { this.live.step(dt); if (this.out) this.out.step(dt); }
  draw() { const back = this.lifted && this.raise(); this.live.picture.render(this.live.clock); back?.(); }
}
