// What there is to see at one bench at this moment: every thing once, and where it is. Nothing here knows about time or about
// who does it; the plan says what changes (effects, plain data) and the clock says when. The renderer follows `things`, or the
// list of news since it last looked.
//
// A thing: { key, kind, id, of, at, place, who, … }
//   kind   'item' (a piece of the robot) | 'loose' (made, belongs to nothing yet) | 'fix' (bolts, a weld, glue …) | 'loop' | 'rope' | 'pin' | 'wire'
//   of     what the renderer draws: the entry of the model (items[], loose[], loops[], wires[] …) as it was when hands last touched it
//   at     'trip'    in the hands or the crate of `who`, on the way
//          'crate'   in the crate on the bench      'tray'  lying loose beside the robot
//          'hands'   in the hands of `who`, at the bench
//          'machine' in the machine `place`, being made
//          'jig'     in its place in a sub-assembly that is being put together beside the robot (`place`: 'jig:<link>')
//          'robot'   in its place on the robot
//   n      of a fix: how many of its bolts are in, or for a seam the share that is done, 0 … of.n
//   laid   of a wire: how far along its route it lies, 0 … 1.   ends: [joined, joined]
//   old    it is on its way out: the robot has another one now, or none
//
// lid: { ids } while a lid lies beside the robot, with all that hangs on it, so that hands get at the wires. Its things still count as
// 'robot'. out: key of a fix → how many of its screws are in just now, less than its n. open: either of the two
//
// Items at the robot or in a jig rest where their model has them (robot frame, mm). Which of them still wait for their
// first fastener: waiting(). What is held: holding(who).

import { boxOf, overlaps } from './read.js';

const PHYSICAL = new Set(['item', 'loose', 'loop', 'rope', 'wire']);      // things a hand can have hold of

export class Shown {
  constructor() {
    this.things = new Map();
    this.crate = new Map();         // catalogue id → how many the agent has chosen and not used yet
    this.machines = new Map();      // machine → { keys, k } while it runs
    this.robot = 'bench';           // or 'carried' | 'pen' | 'box'
    this.power = false;             // the battery is connected
    this.clearing = false;          // all of what stands there is about to be lifted off in one piece
    this.version = 0;
    this.news = [];
    this.faults = [];               // what should never happen; the tests want this empty
    this.lid = null;
    this.out = new Map();
    this.retired = 0;
    this.renames = [];              // [key it had, key it has] since the stage last looked: whoever is at work on it has to know
  }

  // A copy to plan with. Things are copied, what they show is shared
  copy() {
    const c = new Shown();
    for (const [key, thing] of this.things) c.things.set(key, { ...thing, ...(thing.ends ? { ends: [...thing.ends] } : {}) });
    c.crate = new Map(this.crate);
    c.machines = new Map([...this.machines].map(([name, m]) => [name, { ...m }]));
    c.out = new Map(this.out);
    Object.assign(c, { lid: this.lid, robot: this.robot, power: this.power, clearing: this.clearing, version: this.version, retired: this.retired });
    return c;
  }

  get(key) { return this.things.get(key) ?? null; }
  has(key) { return this.things.has(key); }
  item(id) { return this.get(`item:${id}`); }
  kind(kind) { return [...this.things.values()].filter((t) => t.kind === kind); }
  get open() { return Boolean(this.lid) || this.out.size > 0; }

  // ---- what the renderer asks

  resting() { return [...this.things.values()].filter((t) => t.at === 'robot' || t.at === 'jig'); }
  holding(who) { return [...this.things.values()].filter((t) => (t.at === 'hands' || t.at === 'trip') && t.who === who); }

  // Placed, but no bolt, weld or glue holds it yet
  waiting() {
    const held = new Set(this.kind('fix').filter((f) => f.n > 0).flatMap((f) => [f.of.a, f.of.b]));
    return this.kind('item').filter((t) => (t.at === 'robot' || t.at === 'jig') && !held.has(t.id)).map((t) => t.id);
  }

  // Pieces that are where the agent wants them although nothing is there yet to hold them (the plate they belong on comes later).
  // Somebody has to hold them up: a stand with a clamp under each. → [{ items: [ids], at: [x, y, z] }], z: how high the stand reaches
  // all: the biggest group too, which as a rule stands on the bench
  // lid: without what hangs on the lid that is off just now
  stands(all = false, lid = false) {
    if (!lid && this.standing?.version === this.version) return all ? this.standing.all : this.standing.list;
    const placed = this.kind('item').filter((t) => t.at === 'robot' && !(lid && this.lid?.ids.includes(t.id))), group = new Map(placed.map((t) => [t.id, t.id])), box = new Map(placed.map((t) => [t.id, boxOf(t.of.mesh)]));
    const root = (id) => { while (group.get(id) !== id) id = group.get(id); return id; };
    const join = (a, b) => { if (group.has(a) && group.has(b)) group.set(root(a), root(b)); };
    for (const f of this.kind('fix')) if (f.n > 0 && f.of.b) join(f.of.a, f.of.b);
    placed.forEach((a, i) => { for (const b of placed.slice(0, i)) if (root(a.id) !== root(b.id) && overlaps(box.get(a.id), box.get(b.id), 1.5)) join(a.id, b.id); });
    const groups = new Map();
    for (const t of placed) groups.set(root(t.id), [...(groups.get(root(t.id)) ?? []), t.id]);
    const low = (ids) => ids.reduce((a, b) => (box.get(b).min[2] < box.get(a).min[2] ? b : a));
    const every = [...groups.values()].sort((a, b) => b.length - a.length).map((ids) => { const { min, max } = box.get(low(ids)); return { items: ids, at: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]] }; });
    const list = every.slice(1);
    if (lid) return all ? every : list;
    this.standing = { version: this.version, list, all: every };
    return all ? every : list;
  }

  // ---- changes

  fault(say) { this.faults.push(say); }

  // effect: { set, key, … }. Returns the thing it was about
  apply(effect, time = 0) {
    this.version++;
    const thing = this[`do_${effect.set}`](effect);
    this.news.push({ time, ...effect });
    if (this.news.length > 600) this.news.splice(0, 200);
    return thing;
  }

  take(key, effect) {
    const thing = this.things.get(key);
    if (!thing) this.fault(`${effect.set}: there is no ${key}`);
    return thing;
  }

  // Comes into being: off a shelf, out of the crate, off a reel, or as stock in a machine
  do_new({ key, kind, id, of, link, at, place = null, who = null, crate = null }) {
    if (this.things.has(key)) this.fault(`new: ${key} is there already`);
    if (crate) {
      const left = (this.crate.get(crate) ?? 0) - 1;
      if (left < 0) this.fault(`new: no ${crate} in the crate`);
      if (left > 0) this.crate.set(crate, left);
      else this.crate.delete(crate);
    }
    const thing = { key, kind, id, of, at, place, who };
    if (link !== undefined) thing.link = link;
    if (kind === 'fix') thing.n = 0;
    if (kind === 'wire') Object.assign(thing, { laid: 0, ends: [false, false] });
    this.things.set(key, thing);
    return thing;
  }

  // Goes somewhere else. `of` when it is seen in another shape from here on
  do_to({ key, at, place = null, who = null, of }) {
    const thing = this.take(key, { set: 'to' });
    if (thing) Object.assign(thing, { at, place, who }, of ? { of } : {});
    return thing;
  }

  // The same thing in another shape or colour: holes drilled, painted, a wire that lies a little differently
  do_of({ key, of }) {
    const thing = this.take(key, { set: 'of' });
    if (thing) thing.of = of;
    return thing;
  }

  // A made part becomes a piece of the robot, or a piece that was taken off lies on the bench as a part again
  do_as({ key, to, kind, id, of, link, at, place = null, who = null }) {
    const thing = this.take(key, { set: 'as' });
    if (!thing) return null;
    this.things.delete(thing.key);
    if (this.things.has(to)) this.fault(`as: ${to} is there already`);
    const next = { key: to, kind, id, of, at, place, who, ...(link !== undefined ? { link } : {}) };
    this.things.set(to, next);
    return next;
  }

  do_fix({ key, n }) {
    const thing = this.take(key, { set: 'fix' });
    if (thing) thing.n = n;
    return thing;
  }

  do_laid({ key, k }) {
    const thing = this.take(key, { set: 'laid' });
    if (thing) Object.assign(thing, { laid: k, at: 'robot', who: null, place: null });
    return thing;
  }

  do_end({ key, i, on = true }) {
    const thing = this.take(key, { set: 'end' });
    if (thing) thing.ends[i] = on;
    return thing;
  }

  do_gone({ key }) {
    const thing = this.take(key, { set: 'gone' });
    if (thing) this.things.delete(thing.key);
    this.out.delete(key);
    return thing;
  }

  do_crate({ id, by }) {
    const n = (this.crate.get(id) ?? 0) + by;
    if (n > 0) this.crate.set(id, n);
    else this.crate.delete(id);
  }

  do_machine({ machine, keys = null, how = null }) {
    if (keys) this.machines.set(machine, { keys, how, k: 0 });
    else this.machines.delete(machine);
  }

  do_cleared() { this.clearing = false; this.shut(); }
  // ids: null when it is on again
  do_lid({ ids = null }) { this.lid = ids ? { ids: this.along(ids) } : null; }
  // With all that hangs on nothing but it at this moment: what has been screwed on since the lifting was planned comes along, or it would
  // stay behind in the air
  along(ids) {
    const all = new Set(ids), fixes = this.kind('fix').filter((f) => f.n > 0 && !f.old && f.of.a && f.of.b), on = this.kind('item').filter((t) => t.at === 'robot' && !t.old);
    for (let more = true; more;) {
      more = false;
      for (const t of on) {
        const mine = all.has(t.id) ? [] : fixes.filter((f) => f.of.a === t.id || f.of.b === t.id);
        if (mine.length && mine.every((f) => all.has(f.of.a === t.id ? f.of.b : f.of.a))) { all.add(t.id); more = true; }
      }
    }
    return [...all];
  }
  do_screws({ key, n }) { if (n < (this.things.get(key)?.n ?? 0)) this.out.set(key, n); else this.out.delete(key); }
  shut() { this.lid = null; this.out.clear(); }
  do_robot({ at }) { this.robot = at; }
  do_power({ on }) { this.power = on; }

  // ---- making room for another one of the same name

  // The thing goes on under another key until hands have taken it away. Both can be seen for a moment: the old one going, the new one coming
  retire(key) {
    const thing = this.things.get(key);
    if (!thing) return null;
    this.things.delete(key);
    const old = `${key}~${++this.retired}`;
    this.renames.push([key, old]);
    this.things.set(old, Object.assign(thing, { key: old, old: true }));
    if (this.out.has(key)) { this.out.set(old, this.out.get(key)); this.out.delete(key); }
    return old;
  }

  // Wanted after all, before anybody got to it
  restore(old, key) {
    const thing = this.things.get(old);
    if (!thing || this.things.has(key)) return null;
    this.things.delete(old);
    delete thing.old;
    this.renames.push([old, key]);
    thing.key = key;
    this.things.set(key, thing);
    return thing;
  }

  // ---- everything at once

  // Shows this machine as it is, finished. For a page that was opened late, or a tab that was away
  settle(view, crate = new Map()) {
    this.things.clear();
    this.renames = [];
    this.machines.clear();
    const put = (kind, id, of, more = {}) => this.things.set(`${kind}:${id}`, { key: `${kind}:${id}`, kind, id, of, at: 'robot', place: null, who: null, ...more });
    for (const item of view.items.values()) put('item', item.id, item.of, { link: item.linkId });
    for (const f of view.fixings.values()) put('fix', f.id, f, { n: f.n });
    for (const kind of ['loop', 'rope', 'pin']) for (const [id, x] of view[`${kind}s`]) put(kind, id, x.of);
    for (const [id, w] of view.wires) put('wire', id, w.of, { laid: 1, ends: [true, true] });
    for (const [id, l] of view.loose) put('loose', id, l.of, { at: 'tray' });
    this.crate = new Map(crate);
    this.power = view.power;
    this.robot = 'bench';
    this.clearing = false;
    this.shut();
    this.version++;
    this.news.push({ set: 'all' });
  }

  // What is not (yet) as the model has it, in words. Empty: the bench shows exactly the agent's machine
  differences(view, crate = null) {
    const out = [];
    const wanted = new Set();
    const need = (kind, id, of, extra) => {
      const key = `${kind}:${id}`, thing = this.things.get(key);
      wanted.add(key);
      if (!thing) out.push(`${key} is missing`);
      else if (thing.of !== of && !view.same(kind, thing.of, of)) out.push(`${key} is an older one`);
      else if (extra && extra(thing)) out.push(`${key} ${extra(thing)}`);
    };
    const resting = (t) => (t.at === 'robot' ? null : `is at ${t.place ?? t.at}`);
    for (const item of view.items.values()) need('item', item.id, item.of, resting);
    for (const f of view.fixings.values()) need('fix', f.id, f, (t) => (t.n < f.n ? `has ${t.n} of ${f.n}` : null));
    for (const kind of ['loop', 'rope', 'pin']) for (const [id, x] of view[`${kind}s`]) need(kind, id, x.of, resting);
    for (const [id, w] of view.wires) need('wire', id, w.of, (t) => resting(t) ?? (t.laid < 1 || !t.ends[0] || !t.ends[1] ? 'is not connected' : null));
    for (const [id, l] of view.loose) need('loose', id, l.of, (t) => (t.at === 'tray' ? null : `is at ${t.place ?? t.at}`));
    for (const key of this.things.keys()) if (!wanted.has(key)) out.push(`${key} should not be there`);
    if (this.open) out.push('its lid is off');
    if (this.power !== view.power) out.push(`the battery is ${this.power ? '' : 'not '}connected`);
    if (crate) {
      for (const id of new Set([...crate.keys(), ...this.crate.keys()])) {
        if ((crate.get(id) ?? 0) !== (this.crate.get(id) ?? 0)) out.push(`${this.crate.get(id) ?? 0} of ${crate.get(id) ?? 0} ${id} in the crate`);
      }
    }
    return out;
  }

  // Whether what is shown makes sense in itself: nothing held by nobody, no bolt in the air, no wire to a part that is not there
  check() {
    const out = [...this.faults];
    const where = (id) => this.things.get(`item:${id}`)?.at;
    for (const t of this.things.values()) {
      if ((t.at === 'hands' || t.at === 'trip') && !t.who) out.push(`${t.key} is held by nobody`);
      if (PHYSICAL.has(t.kind) && t.at === 'machine' && !this.machines.get(t.place)?.keys.some((k) => k === t.key || (t.old && t.key.startsWith(`${k}~`)))) out.push(`${t.key} is in ${t.place}, which is not working on it`);
      if (t.old) continue;
      if (t.kind === 'fix' && t.n > 0) for (const id of [t.of.a, t.of.b]) if (id && !['robot', 'jig'].includes(where(id)) && !this.leaving(id)) out.push(`${t.key} holds ${id}, which is at ${where(id) ?? 'nowhere'}`);
      if (t.kind === 'wire') t.ends.forEach((on, i) => { const id = owner(i ? t.of.to : t.of.from); if (on && where(id) !== 'robot' && !this.leaving(id)) out.push(`${t.key} is joined to ${id}, which is at ${where(id) ?? 'nowhere'}`); });
    }
    return out;
  }

  leaving(id) { return [...this.things.values()].some((t) => t.old && t.kind === 'item' && t.id === id); }
}

const owner = (port) => String(port ?? '').split('.')[0];
