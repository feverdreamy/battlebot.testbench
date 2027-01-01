// How the acts of the stage (client/stage/README.md) are played in a bay: by the two steel hands, the driver, the welding arm, burner, saw and
// forklift. What is light, or thin, or has to be laid by hand is done by the crew member on the machine (helper.js).
//
//   play.perform(who, act, control) → true when it is played here
//
// An act is a generator: const dt = yield, once per picture. control.hit() at the moments that count; when it is over the stage is told.
import { Quaternion, Vector3 } from 'three';
import { placeIn } from './carry.js';
import { boxIn, NEEDS_HOLD } from './grip.js';
import { clamp, mix, smooth } from './kit.js';
import { LANE, LINES, STORE } from './plan.js';
import { fits } from './press.js';
import { WAY } from './stand.js';
import { boxOf } from '../stage/read.js';

// From here on it is work for the steel hands: kg, mm (length), mm (thread), mm (seam). BIG.md says 40 kg; but a bar as long as three of the
// crew is nothing for their own hands either
export const HEAVY = 8, LONG = 420, BIG_BOLT = 12, LONG_SEAM = 300;
const ERRAND = { trip: 'fetch', putaway: 'fetch', load: 'make', collect: 'gather' }, M = 0.001;
// what the steel does. Everything else is for the crew member (stand.js)
const STEEL = new Set(['goTo', 'look', 'pick', 'place', 'bolt', 'unbolt', 'weld', 'remove', 'laydown', 'putBack', 'setdown', 'flurry']);
const number = (text) => Number(/[\d.]+/.exec(String(text ?? ''))?.[0]) || 0;
const hits = (act, control) => { for (let k = 0; k < act.marks.length; k++) control.hit(); };

export class Play {
  constructor(bay) { Object.assign(this, { bay, tasks: new Map(), rest: 0, errors: [] }); }

  perform(who, act, control) {
    this.drop(who);
    if (!act) return false;
    const { bay } = this, job = control.job.do, how = who !== 'you' ? this[`${ERRAND[job]}_${act.act}`] : job === 'work' && this.lies(control.job) ? this[`craft_${act.act}`] : STEEL.has(act.act) && this[act.act];
    const run = how ? how.call(this, act, control, who) : null;
    if (!run) return who === 'you' && bay.stand_ ? bay.stand_.perform(who, act, control) : false;
    this.tasks.set(who, { run: who === 'you' && act.act !== 'flurry' ? this.led(run) : run, control, act });
    return true;                                             // it begins with the next picture: before that the stage does not listen (pace.js, control)
  }

  // The steel moves only while somebody leads it: back to the control stand first
  * led(run) {
    const stand = this.bay.stand_;
    if (stand?.worker) { stand.lead(); for (let t = 0; t < 3 && !stand.there; t += yield); }
    yield* run;
  }

  drop(who) {
    const task = this.tasks.get(who);
    if (who === 'you') this.bay.stand_?.perform(who, null);
    if (!task) return;
    this.tasks.delete(who); task.run.return?.();
    if (who === 'you' && !task.over) { this.bay.carry.stop(); this.bay.torch.on = 0; }
  }

  go(who, dt) {
    const task = this.tasks.get(who);
    if (task && task.run.next(dt).done) { task.over = true; this.tasks.delete(who); task.control.done(); }
  }

  update(dt) {
    for (const who of [...this.tasks.keys()]) this.go(who, dt);
    // nothing to do for a while: the driver goes back into its stand, and the hands go home
    this.rest = this.tasks.has('you') || this.tidy ? 0 : this.rest + dt;
    if (this.rest > 2.5 && !this.home) { this.home = true; this.tidy = this.away(); this.tidy.next(0); }
    if (this.tasks.has('you')) { this.tidy?.return(); this.tidy = null; this.home = false; }
    if (this.tidy?.next(dt).done) this.tidy = null;
    if (this.trucking?.next(dt).done) this.trucking = null;
    if (this.parked > 2 && this.bay.donor.where === 'bay' && this.bay.donor.empty) this.trucking ??= this.bay.donor.clear();
    // the forklift does not stand in the way when nothing is to be fetched
    const { truck } = this.bay; this.parked = this.trucking || this.tasks.has('spare1') || truck.path ? 0 : (this.parked ?? 0) + dt;
    if (this.parked > 3 && Math.hypot(truck.x - truck.home.x, truck.y - truck.home.y) > 0.5) truck.along([truck.home], truck.home.turn);
  }
  * away() { const { carry, torch } = this.bay; torch.home(); yield* this.free(); yield* carry.putTool(); yield* carry.home(); }

  // ---- what an act is about

  rec(key) { return this.bay.seen.of(key); }
  item(id) { return this.bay.stage.view.items.get(id); }
  heavy(key) { const rec = this.rec(key); return Boolean(rec?.node && isHeavy(rec.of)); }

  // where a part is when it is in its place, in the bay
  placeOf(key, to = 'robot') {
    const rec = this.rec(key), { stands, seen } = this.bay;
    if (to !== 'robot' && to) { const { inner } = seen.jig(to), at = placeIn(this.bay.group, inner); return { p: rec.piece.mid.clone().applyQuaternion(at.q).add(at.p), q: at.q }; }
    return { p: rec.piece.mid.clone().applyQuaternion(stands.root.quaternion).add(stands.root.position).setZ(rec.piece.mid.z + stands.root.position.z - stands.sag), q: stands.turn.clone() };
  }
  way(v) { return this.bay.stands.way(v ?? [0, 0, 1]).normalize(); }

  // ---- by the steel hands

  goTo(a, control) { return ['pen', 'box', 'door'].includes(a.to) ? null : this.pause(0.1); }
  * pause(seconds) { yield* this.bay.carry.wait(seconds); }

  // The hands are free after this. What they hold rests on something already, or it was on its way when somebody thought of something else: then it is
  // laid down first
  * free() {
    const { carry, seen } = this.bay, { load } = carry;
    if (!load) return;
    if (load.down) yield* carry.drop();
    else if (!load.node.parent) carry.letGo();
    else yield* this.aside(seen.lying.room(load.rec));
  }
  * aside(spot, there = null) {
    const { carry } = this.bay, { at, q } = spot.slot;
    yield* carry.bring({ p: at.clone().add(spot.holder.position), q }, UP);
    there?.();
    yield* carry.drop({ weight: false });
  }

  look(a) { return this.bay.carry.load && a.key ? this.pause(Math.min(0.5, a.seconds)) : undefined; }

  pick(a, control) {
    const key = a.keys?.[0], next = control.job.acts.find((b) => ['place', 'mount'].includes(b.act) && b.key === key);
    if (a.keys?.length !== 1 || !this.heavy(key) || !this.rec(key).node.parent) return undefined;
    return this.lift(a, control, key, next);
  }
  * lift(a, control, key, next) { yield* this.fetch(this.rec(key), next ? { goes: this.placeOf(key, next.to), out: this.way(next.from) } : {}); hits(a, control); }
  * fetch(rec, to) {
    const { carry, donor } = this.bay;
    // it may hang on them already, because they were stopped on the way
    if (carry.load?.rec === rec && !carry.load.down) return;
    yield* this.free();
    if (donor.has(rec)) yield* this.strip(rec, to);
    else yield* carry.take(rec, to);
  }

  // Out of an old machine: the way it comes off, then straight up until it is free of it
  * strip(rec, to) {
    const { carry, donor } = this.bay;
    while (donor.where !== 'bay') yield;
    const out = donor.out(rec), level = Math.abs(out.z) < 0.5, first = level ? out.clone().multiplyScalar(0.42) : new Vector3(0, 0, 0.16);
    yield* carry.take(rec, { ...to, face: level ? out : null, first: first.toArray() });
    this.bay.tell('step', { what: 'strip', at: this.bay.world(carry.load.p), kg: carry.load.kg });
    yield* carry.move([{ p: carry.load.p.clone().setZ(Math.max(carry.load.p.z, 1.55 + carry.load.size.z / 2)) }], { top: 1.1 });
  }

  place(a, control) { const rec = this.rec(a.key); return rec?.node?.parent && (this.bay.carry.load?.rec === rec || this.heavy(a.key)) ? this.set(a, control) : undefined; }
  * set(a, control) {
    const { carry } = this.bay, after = control.job.acts[control.job.acts.indexOf(a) + 1], id = a.key.slice(5);
    // the stage may have lost patience while it was picked up
    yield* this.fetch(this.rec(a.key), { goes: this.placeOf(a.key, a.to), out: this.way(a.from) });
    yield* carry.bring(this.placeOf(a.key, a.to), this.way(a.from));
    hits(a, control);
    // as long as nothing else holds it the hands stay on it
    yield* carry.drop({ keep: Boolean(after?.holds?.includes(id)) && ['bolt', 'weld', 'strap', 'press'].includes(after.act) });
  }

  bolt(a, control) { return number(a.size) >= BIG_BOLT && a.points.length && !a.points.some((p) => p.dir?.[2] > 0.7) ? this.drive(a, control) : undefined; }
  * drive(a, control, back = false) {
    const { carry, stands } = this.bay, list = a.points.map((p) => ({ at: stands.toBay(p.at), dir: this.way(p.dir) })), side = this.gunHand(list), begun = this.bay.stage.pace.now, driven = Math.min(carry.toolIn(this.gunHand(list)) ? 3 : 2, list.length), mine = Array.from({ length: driven }, (_, i) => Math.round((i * (list.length - 1)) / Math.max(1, driven - 1))), one = a.marks.length === list.length;
    if (carry.load && (!carry.load.down || carry.load.grips.length > 1 || carry.load.grips[0].side === side)) yield* this.free();
    yield* carry.fetchTool(side);
    for (const [k, p] of list.entries()) {
      // not all of them: the others were run in by hand, the driver tightens these
      if (mine.includes(k) && (k === mine[0] || this.bay.stage.pace.now - begun < 12)) {
        const before = list[mine[mine.indexOf(k) - 1]], near = before ? p.at.distanceTo(before.at) < 0.9 : false;
        yield* carry.fly([carry.driving(side, p.at, p.dir, 0.14)], { clear: near ? 0 : carry.clear() + (Math.abs(p.dir.z) > 0.6 ? 0.7 : 0) });
        yield* carry.arrive([side], 0.04, 0.6);
        yield* carry.fly([carry.driving(side, p.at, p.dir, 0)], { top: 0.6 });
        this.driving = true;
        yield* carry.wait(0.32);
        this.driving = false;
        carry.of(side).knock(p.dir.x * -0.12, p.dir.y * -0.12, p.dir.z * -0.12);
        this.bay.tell('step', { what: 'bolt', at: this.bay.world(p.at), kg: 1 });
        yield* carry.fly([carry.driving(side, p.at, p.dir, 0.14)], { top: 0.9 });
      }
      if (one && !back) control.hit();
    }
    hits(a, control);
    if (carry.load) yield* carry.drop();
    // it goes back to its stand now if nothing else is to be driven and there is time for it
    const next = control.job.acts[control.job.acts.indexOf(a) + 1];
    if (!['bolt', 'unbolt'].includes(next?.act) && this.bay.stage.pace.now - begun < 10) yield* carry.putTool();
  }
  // the hand that is free, or the one on the side of the bolts
  gunHand(list) {
    const { load, tool } = this.bay.carry, x = list.reduce((s, p) => s + p.at.x - 0.8 * p.dir.x, 0) / list.length;
    if (load?.grips.length === 1) return load.grips[0].side === 'R' ? 'L' : 'R';
    return tool && Math.abs(x) < 0.5 ? tool.side : x >= 0 ? 'R' : 'L';
  }
  unbolt(a, control) { return this.bolt(a, control) && this.drive(a, control, true); }

  weld(a, control) { return a.path?.length > 1 && a.long >= LONG_SEAM * 0.95 ? this.seam(a, control) : undefined; }
  * seam(a, control) {
    const { torch, stands, carry } = this.bay, path = a.path.map((p) => stands.toBay(p)), seconds = clamp(a.long / 110, 2.2, 9) / this.bay.hurry; let done = 0;
    torch.start(path);
    for (let t = 0; t < 4 && !torch.there; t += yield);
    torch.on = 1;
    for (let t = 0; t < seconds;) {
      t += yield; torch.follow(t / seconds);
      while (done < Math.floor((t / seconds) * a.marks.length + 0.02) && done < a.marks.length) { control.hit(); done++; }
      if (Math.random() < 0.02) this.bay.tell('weld', { at: this.bay.world(torch.tip), kg: 0 });
    }
    torch.on = 0; hits(a, control);
    if (carry.load) yield* carry.drop();
    const next = control.job.acts[control.job.acts.indexOf(a) + 1];
    if (next?.act !== 'weld') torch.home();
  }

  remove(a, control) { return this.heavy(a.key) ? this.off(a, control) : undefined; }
  * off(a, control) {
    const { carry, seen } = this.bay, rec = this.rec(a.key);
    yield* this.free();
    yield* carry.take(rec, { goes: placeIn(this.bay.group, rec.node) });
    const spot = seen.lying.room(rec);
    yield* carry.move([{ p: carry.load.p.clone().setZ(carry.clear() + 0.4) }]);
    yield* this.aside(spot, () => hits(a, control));
  }
  laydown(a, control) { return this.bay.carry.load ? this.back(a, control) : undefined; }
  * back(a, control) { const { carry, seen } = this.bay; yield* this.aside(seen.lying.room(carry.load.rec), () => hits(a, control)); }
  putBack(a, control) { return this.laydown(a, control); }
  setdown() { return this.pause(0.6); }

  // Too much for the time there is: the lamp over the bay goes down for a moment, and when it comes up again it is done
  flurry(a, control) { return this.cut(a, control); }
  * cut(a, control) {
    const { bay } = this, long = Math.max(2.2, a.seconds); let n = 0;
    try {
      for (let t = 0; t < long;) {
        t += yield; bay.dip = Math.min(1, t / 0.7, (long - t) / 0.7);
        if (t > 0.72 && bay.carry.load) bay.carry.letGo();
        while (t > 0.8 && n < a.marks.length && n < ((t - 0.8) / (long - 1.7)) * a.marks.length) { control.hit(); n++; }
      }
      hits(a, control);
    } finally { bay.dip = 0; }
  }

  // ---- the forklift: what the agent has bought

  fetch_goTo(a, control) {
    if (a.to === 'shelf:donor') return this.toDonor(a, control);
    return a.to.startsWith('shelf:') || a.to === 'rack' ? this.out(a) : this.pause(0.05);
  }
  // The old machine is brought as a whole (strip.js)
  * toDonor(a, control) {
    const { donor } = this.bay, { acts } = control.job, { keys } = acts.slice(acts.indexOf(a)).find((b) => b.act === 'pick'), of = keys.map((key) => donor.parts.get(key.slice(5))).find(Boolean);
    while (this.trucking) yield;
    this.trucking = donor.fetch(of?.donor ?? 'hatchback');
    while (this.trucking) yield;
  }
  * out(a) {
    while (this.trucking) yield;
    if (this.bay.donor.where === 'forks') { this.trucking = this.bay.donor.bring(); while (this.trucking) yield; }
    const { truck } = this.bay, n = [...a.to].reduce((s, c) => s + c.charCodeAt(0), 0) % 3;
    this.stop = null; truck.lift = 0.08;
    truck.along([this.pass, { x: this.bay.out > 0 ? STORE.right.x - 3.1 : STORE.x + 3.1, y: STORE.right.y[n] }], this.bay.out > 0 ? 0 : Math.PI);
    while (truck.path) yield;
    this.stop = a.to;
  }
  // where the forklift turns off the lane to the store: behind the columns
  get pass() { const { machine } = this.bay.place; return { x: machine[0] + this.bay.on(17.6), y: LANE + 1.6 }; }
  fetch_look() { return this.pause(0.3); }
  // inside the container, where it is dark, the forks go under it
  * fetch_pick(a, control) {
    const { bay } = this, { truck, seen, donor } = bay;
    while (this.trucking) yield;
    // the stage has lost patience on the way: it has to be there all the same before it can take anything
    if (a.from !== 'shelf:donor' && this.stop !== a.from) yield* this.out({ to: a.from });
    hits(a, control); seen.sync(0);
    const recs = a.keys.map((key) => this.rec(key)).filter((rec) => rec?.node);
    if (a.from === 'shelf:donor') { donor.fill(recs); return; }
    truck.load ??= []; let wide = truck.load.reduce((s, l) => s + l.w + 0.08, 0);
    for (const rec of recs) { const q = seen.lying.turnOf(rec), s = boxIn(rec.piece.size, q); seen.theirs.add(rec.node); truck.load.push({ rec, q, w: s.x, d: s.y, h: s.z }); wide += s.x + 0.08; }
    // side by side, and what lies there already moves over
    let x = -(wide - 0.08) / 2;
    for (const l of truck.load) {
      const { node } = l.rec, here = node.parent === truck.forks;
      l.x = x + l.w / 2; x += l.w + 0.08; l.from = here ? node.position.y : -l.x; node.visible = true; truck.forks.add(node); node.quaternion.copy(QUARTER).multiply(l.q); node.position.set(0.95, l.from, 0.05 + l.h / 2);
    }
    truck.wide = wide - 0.08; truck.deep = Math.max(0, ...truck.load.map((l) => l.d));
    bay.tell('take', { at: [truck.x, truck.y, 0.3], kg: recs.reduce((s, r) => s + (r.of?.mass ?? 0), 0) });
    truck.lift = 0.22;
    for (let t = 0; t < 0.5;) { t += yield; for (const l of truck.load ?? []) l.rec.node.position.y = mix(l.from, -l.x, smooth(0, 0.5, t)); }
  }
  // The forklift finishes this even when the stage has thought of something else meanwhile
  fetch_laydown(a, control) { return this.watch(a, control); }
  * watch(a, control) {
    const { donor, truck } = this.bay;
    if (donor.where === 'forks') this.trucking ??= donor.bring();
    else if (truck.load?.length) this.trucking ??= this.unload(a, control);
    while (this.trucking) yield;
    hits(a, control);
  }
  * unload(a, control) {
    const { bay } = this, { truck, seen, group } = bay, { lying } = seen, [x, y] = lying.forLoad(truck.wide, truck.deep) ?? [bay.on(6), LINES.racks.y], X = group.position.x + x, Y = group.position.y + y;
    lying.kept = [{ x, y, w: truck.wide, d: truck.deep }];
    truck.along([...((truck.x - this.pass.x) * bay.out > -1 ? [this.pass] : []), { x: X, y: LANE + 0.6 }], -Math.PI / 2);
    truck.lift = 0.62;
    while (truck.path) yield;
    truck.near = true; truck.creep(X, Y + 0.95, 1.6);
    while (truck.path) yield;
    truck.lift = LINES.racks.high - 0.05 + 0.02;
    while (!truck.there) yield;
    hits(a, control); lying.kept = null;
    // what has been needed in the meantime is not on the forks any more
    for (const l of truck.load.filter(({ rec }) => rec.node.parent === truck.forks)) {
      const { rec } = l, spot = lying.put(rec, l.q, { x: l.w, y: l.d, z: l.h }, [x + l.x, y], LINES.racks.high);
      spot.holder.updateWorldMatrix(true, false); spot.holder.attach(rec.node); seen.theirs.delete(rec.node); rec.still = false;
    }
    bay.tell('land', { at: bay.world([x, y, LINES.racks.high]), kg: truck.load.reduce((s, l) => s + (l.rec.of?.mass ?? 0), 0) });
    truck.load = null; truck.lift = LINES.racks.high - 0.07; yield* this.pause(0.3);
    truck.creep(X, LANE + 0.6, 1.8, true);
    while (truck.path) yield;
    truck.near = false; truck.lift = 0.06;
  }

  // ---- burner and saw: what the agent has made

  make_goTo() { return this.pause(0.05); }
  * make_pick() { this.bay.burner.fresh(); yield* this.pause(0.5); }
  * make_machine(a, control) {
    hits(a, control); this.bay.seen.sync(0);
    const seconds = Math.max(5, (control.job.run?.seconds ?? 8) / this.bay.hurry), recs = (a.keys ?? []).map((key) => this.rec(key)).filter((rec) => rec?.node);
    this.bay.works.cut(recs, seconds);
    yield* this.pause(0.4);
  }
  gather_goTo() { return this.pause(0.05); }
  * gather_pick(a, control) { for (let t = 0; t < 22 && this.bay.works.busy; t += yield); hits(a, control); this.bay.works.keep(a.keys.map((key) => this.rec(key)).filter(Boolean)); }
  gather_grind() { return this.pause(0.05); }
  // ---- a part that is made step by step (craft.js). It lies where it is while the crew member works on it; what has to be bent goes to the press

  // is it about a part that is not on the machine?
  lies(job) { return job.keys?.[0]?.startsWith('loose:'); }
  // what the stage takes to be in somebody's hands stays where it lies, and only this moves it
  keeps(rec) { rec.cut = true; this.bay.seen.theirs.add(rec.node); }
  // the stage gives it its new shape → what it looks like now
  reshape(a, control, rec) { hits(a, control); this.bay.seen.theirs.delete(rec.node); this.bay.seen.sync(0); this.keeps(rec); return rec.node; }

  // the steel hands lay it on the rollers of the press
  craft_goTo(a, control) { return a.to === 'brake' ? this.toPress(this.rec(control.job.keys[0])) : this.pause(0.05); }
  * toPress(rec) {
    if (!rec?.node?.parent) return;
    const { carry, works } = this.bay, { rollers: [r0, r1], y, high } = LINES.press, { q } = placeIn(this.bay.group, rec.node), s = boxIn(rec.piece.size, q);
    if (!fits({ w: s.x, d: s.y, h: s.z })) return;
    yield* this.free();
    const goes = { p: new Vector3(this.bay.on((r0 + r1) / 2), y, high + s.z / 2), q };
    yield* carry.take(rec, { goes });
    yield* carry.bring(goes, UP);
    yield* carry.drop({ stay: true });                       // it goes out of the way while the sheet rolls in (bend)
    this.keeps(rec); works.inPress = rec;
  }
  * craft_pick(a, control) { const rec = this.rec(a.keys[0]); if (rec?.node) this.keeps(rec); hits(a, control); yield* this.pause(0.05); }
  * craft_sawStock(a, control) {
    const { works, seen } = this.bay;
    hits(a, control); seen.sync(0);
    const rec = this.rec(a.key);
    if (!rec?.node) return;
    works.cut([rec], 6 / this.bay.hurry);
    for (let t = 0; t < 14 && works.busy; t += yield);
  }
  craft_work(a, control) { return a.machine === 'brake' && this.bay.works.inPress === this.rec(a.key) ? this.bend(a, control) : undefined; }
  * bend(a, control) {
    const { works, group, carry } = this.bay, home = carry.home(), rec = this.rec(a.key), { q } = placeIn(group, rec.node), was = boxIn(rec.piece.size, q), next = a.marks.find((m) => m.of)?.of;
    works.inPress = null;
    for (let t = 0, dt = 0; t < 1.3; t += dt) { dt = yield; home.next(dt); }
    // how large it will be is known from the shape that the stage is about to give it
    const box = next?.mesh ? boxOf(next.mesh) : null, will = box ? boxIn(new Vector3(...box.max.map((v, k) => (v - box.min[k]) * M)), q) : was;
    works.press.bend([works.sheet({ rec, node: rec.node, w: will.x, d: will.y, h: Math.max(will.z, was.z) }, { t: was.z, from: { w: was.x, d: was.y }, sheet: true, formed: () => this.reshape(a, control, rec) })], 6);
    for (let t = 0, dt = 0; t < 10 && works.press.job; t += dt) { dt = yield; home.next(dt); }
    hits(a, control);
  }
  * craft_laydown(a, control) {
    const rec = this.rec(a.keys[0]); hits(a, control);
    if (rec) this.bay.works.free([rec]);
    yield* this.pause(0.2);
  }

  * gather_laydown(a, control) { hits(a, control); this.bay.works.free(a.keys.map((key) => this.rec(key)).filter(Boolean)); yield* this.pause(0.2); }
}

const UP = new Vector3(0, 0, 1), QUARTER = new Quaternion().setFromAxisAngle(UP, Math.PI / 2);         // the forks look along x, the bay along -y

const isHeavy = (of) => (of?.mass ?? 0) >= HEAVY || Math.max(...(of?.size ?? [0])) >= LONG;

// Seconds an act takes here, so that what is planned is what the bay can do (Stage, timing)
const ON_FOOT = { pick: 8, place: 8, bolt: 1.6, weld: 1.6, plug: 1.6, wire: 1.6, strap: 1.6, glue: 1.6, solder: 1.6, setscrew: 1.6, belt: 1.6, paint: 1.6 };
export function timing(view, small = null) {
  const big = (key) => isHeavy(view()?.items.get(String(key ?? '').replace(/~\d+$/, '').slice(5)));
  const OURS = {
    // out of an old machine it takes longer: it stands at the edge of the bay
    pick: (a) => (big(a.keys?.[0]) ? (view()?.items.get(a.keys[0].slice(5))?.section === 'donor' ? 13 : 9) : null), place: (a) => (big(a.key) ? 10 : null), remove: (a) => (big(a.key) ? 14 : null),
    bolt: (a) => (number(a.size) >= BIG_BOLT ? 5 + 3 * Math.min(3, a.points.length) : null), weld: (a) => (a.long >= LONG_SEAM * 0.95 ? 3 + clamp(a.long / 110, 2.2, 9) : null),
    laydown: () => 10, flurry: () => 3.6,
    // made step by step: sawn or burned, bent under the press; the other steps by the crew member, who has to get there first
    sawStock: () => 9, work: (a) => (a.machine === 'brake' ? 8 : a.seconds + WAY),       // the way to the press: bay.js, places
  };
  // the crew member has to get there first
  return (a) => OURS[a.act]?.(a) ?? (a.act === 'goTo' ? null : (small?.(a) ?? a.seconds) + (ON_FOOT[a.act] ?? 0));
}

// Rows that are too heavy to be taken by their shape alone, and do not say where they are taken
export const withoutHold = (rows) => rows.filter((row) => row.mass > NEEDS_HOLD && !row.hold?.length);
export { M };
