// The list of jobs that turns what is shown on a bench into the machine the agent has now, the way a good mechanic would go
// about it: fetch and make what is needed, several small things on one trip, and put it together in an order that works.
//
//   plan(shown, view, { detail, … }) → { jobs, list }
//
// A job: { id, do, order, needs, acts, seconds, where, ends, keys, say, focus, … }
//   do      'clear' | 'takeoff' | 'load' | 'collect' | 'trip' | 'shop' | 'fit' | 'mount' | 'bolt' | 'under' | 'drill' | 'shift' | 'belt' | 'wire' | 'dress' | 'live' | 'lid' | 'work' | 'edges' | 'paint' | 'putaway' | 'program' | 'name'
//   order   smaller first, as far as `needs` allows    needs  ids of jobs that have to be finished before
//   where   the place it begins at, `ends` the one it ends at (places.js)
//   keys    the things of shown.js it is about
//   run     a machine that goes on working by itself afterwards: { machine, seconds }.  machine: the one whose run has to be over
//   focus   { at, r } in mm in the robot's frame: where to look
//   say     what is being done, in words
// It is made from data alone and always the same for the same input. pace.js decides when, how fast and by how many hands.
import { act, belt, below, BRISK, CARE, crosswise, fasten, goTo, join, layWire, look, mark, pick, place, RUSH, secondsOf, spotOf, spread, tieDown, unfasten } from './acts.js';
import { compare, placed, shifts } from './compare.js';
import { buildOrder, isCover, LAST_METAL } from './order.js';
import { MACHINES, machineFor, Places, runTime, toolPlace } from './places.js';
import { far, middle, overlaps } from './read.js';
import { isDeck, shuts } from './ways.js';
import { count, listed, the, words } from './words.js';

const CAPACITY = [9, 16, 80];            // how much fits into the crate for one trip, in small things
const AT = { takeoff: 0, load: 20, steps: 100, under: 700, wires: 1000, covers: 2000, rest: 3000, away: 4000 };

export function plan(shown, view, options = {}) {
  return new Planner(shown, view, options).run();
}

class Planner {
  constructor(shown, view, { detail = CARE, places = new Places(), again, crafts, crate = null, held = new Map(), seen = new Set(), extras = [], real = shown, cloud = false } = {}) {
    Object.assign(this, { shown, view, detail, places, again: again ?? new Set(), crafts: crafts ?? new Map(), crate, held, seen, extras, real, cloud });
    this.jobs = [];
    this.by = new Map();                 // what has been seen to → the job that does it
    this.repeat = new Set();             // the same thing for the second time is done with less ceremony
  }

  run() {
    this.list = this.compared();
    if (this.shown.clearing) this.clear();
    this.fresh = new Set(this.list.fresh.map((i) => i.id));
    this.row = buildOrder(this.view, this.fresh, { on: (id) => this.shown.item(id)?.at === 'robot', jig: (id) => this.shown.item(id)?.at === 'jig', jigs: this.detail < RUSH });
    this.there = new Map(this.shown.kind('item').filter((t) => placed(t) && !t.old).map((t) => [t.id, t.place ?? 'robot']));
    this.done = new Set([...this.view.fixings.values()].filter((f) => (this.shown.get(`fix:${f.id}`)?.n ?? 0) >= f.n).map((f) => f.id));
    this.under = [];
    this.takeOff();
    this.fetching();
    this.drilling();
    this.shifting();
    this.fitting();
    this.belts();
    this.leftOverFixings();
    this.wiring();
    this.handwork();
    this.painting();
    this.tidying();
    this.others();
    this.standing();
    this.lids();
    this.jobs.sort((a, b) => a.order - b.order);
    return { jobs: this.jobs, list: this.list, covers: this.row.covers };
  }

  compared() {
    const list = compare(this.shown, this.view, { again: this.again, crafts: this.crafts, crate: this.crate });
    list.old = list.old.filter((t) => this.real.has(t.key) && !this.inUse(t.key));      // the rest is still in somebody's hands; its turn comes when they are done
    return list;
  }

  // ---- making jobs

  // Somebody may still be busy with a job of that name from the last plan
  name(id) {
    this.names ??= new Set(this.held.values());
    while (this.names.has(id)) id += '+';
    return id;
  }

  add({ id: called, needs = [], acts, where = 'bench', ends = 'bench', keys = [], ...rest }) {
    const id = this.name(called);
    const touched = acts.flatMap((a) => a.marks.flatMap((m) => m.effects.map((e) => this.held.get(e.key))));       // hands are busy with it: after them
    const known = [...new Set([...needs, ...touched].filter(Boolean))];
    const job = { id, needs: known, acts, where, ends, keys, seconds: secondsOf(acts), ...rest };
    this.jobs.push(job);
    for (const key of keys) this.by.set(key, id);
    return job;
  }

  // Somebody is in the middle of doing something with it
  inUse(key) { return this.held.has(key); }

  // The job that sees to this, among the new ones or among those that hands are busy with already
  doer(key) { return this.by.get(key) ?? this.held.get(key) ?? null; }

  // How much care the next one of these gets: the first with all of it, the others a little less
  careFor(what) {
    const again = this.repeat.has(what);
    this.repeat.add(what);
    return Math.min(RUSH, this.detail + (again && this.detail === CARE ? BRISK : 0));
  }

  // The job after which a piece is in its place on the robot
  onRobot(id) {
    const item = this.view.items.get(id);
    let link = item && this.view.links[item.link], job = this.doer(`item:${id}`);
    for (; link && link.parent >= 0; link = this.view.links[link.parent]) if (this.row.subs.has(link.id)) job = this.doer(`mount:${link.id}`) ?? job;
    return job;
  }

  // ---- off with it

  // Another machine altogether: the old one is lifted off as it is
  clear() {
    const { shown } = this, keys = [...shown.things.values()].filter((t) => t.old && t.at !== 'machine' && this.real.has(t.key) && !this.inUse(t.key)).map((t) => t.key);
    const [a, b, c] = [[1.2, 0.8, 0.4], [1.2, 0.9, 0.5], [0.8, 0.5, 0.2]].map((x) => x[this.detail]);
    this.add({
      id: 'clear', do: 'clear', order: -10, keys: ['clear'], say: 'lifts the old machine off the bench in one piece and rolls it away',
      acts: [act('lift', a, { what: 'robot' }), act('rollAway', b, { to: 'bin', marks: [mark(0.9, ...keys.map((key) => ({ set: 'gone', key })), { set: 'power', on: false }, { set: 'cleared' })] }), act('wipe', c)],
    });
    for (const key of keys) shown.things.delete(key);
    Object.assign(shown, { power: false, clearing: false });
    this.list = this.compared();
  }

  takeOff() {
    const { list, shown } = this, items = list.old.filter((t) => t.kind === 'item' && placed(t)).reverse(), free = new Set(list.old.filter((t) => t.kind !== 'item' && t.at === 'robot' || t.kind === 'fix'));
    const wires = list.old.filter((t) => t.kind === 'wire');
    if (wires.length) this.pullWires(wires, free);
    this.undoes = new Map();             // a fastening that comes off → the job that sees to it
    items.forEach((t, i) => this.takeOffItem(t, i, free, shown));
    const rest = [...free];
    if (rest.length) {
      const d = this.careFor('unbolt'), names = [...new Set(rest.map((t) => ({ fix: 'some fastenings', loop: 'the belt', rope: 'the cable', pin: 'a pin' })[t.kind]))];
      this.add({
        id: `undo:${rest[0].key}`, do: 'takeoff', order: AT.takeoff + 8, keys: rest.map((t) => t.key), say: `undoes ${listed(names)}`,
        acts: rest.map((t) => (t.kind === 'fix' ? unfasten(t, d) : act('remove', [0.8, 0.5, 0.2][d], { key: t.key, marks: [mark(0.8, { set: 'gone', key: t.key })] }))),
      });
    }
  }

  pullWires(wires, free) {
    for (let i = 0; i < wires.length; i += 5) {
      const some = wires.slice(i, i + 5), each = [1.1, 0.6, 0.15][this.detail];
      for (const t of some) free.delete(t);
      this.add({
        id: `pull:${some[0].key}`, do: 'takeoff', order: AT.takeoff + i / 100, keys: some.map((t) => t.key), focus: { at: middle(some[0].of.path), r: 120 },
        say: `pulls ${some.length > 1 ? `${some.length} wires` : the(some[0].of.label ?? some[0].id)} out`,
        acts: some.map((t) => act('unplug', each, { key: t.key, points: t.of.ends.map((e) => ({ at: e.at, dir: e.dir })), marks: [mark(0.4, { set: 'end', key: t.key, i: 0, on: false }, { set: 'end', key: t.key, i: 1, on: false }), mark(0.9, { set: 'gone', key: t.key })] })),
      });
    }
  }

  takeOffItem(t, i, free, shown) {
    const d = this.careFor(`off:${t.of.use}`), acts = [];
    const attached = shown.kind('wire').filter((w) => !w.old && w.at === 'robot' && [w.of.from, w.of.to].some((port, k) => w.ends[k] && port.split('.')[0] === t.id));
    if (attached.length) {
      const off = attached.flatMap((w) => [w.of.from, w.of.to].flatMap((port, k) => (w.ends[k] && port.split('.')[0] === t.id ? [{ set: 'end', key: w.key, i: k, on: false }] : [])));
      acts.push(act('unplug', [0.4, 0.3, 0.1][d] + off.length * [0.4, 0.2, 0.05][d], { points: off.map((e) => shown.get(e.key).of.ends[e.i]), marks: spread(off, 0.3, 0.9) }));
    }
    for (const l of shown.kind('loop')) if (!l.old && l.at === 'robot' && [l.of.driver, l.of.driven].includes(t.id)) {
      acts.push(act('remove', [0.8, 0.5, 0.2][d], { key: l.key, marks: [mark(0.7, { set: 'to', key: l.key, at: 'tray' })] }));
      Object.assign(l, { at: 'tray', place: null });                                                 // the same belt goes on again afterwards
    }
    // nothing is lifted off before the last thing that holds it is undone, whoever does that
    const ofThis = (f) => [f.of.a, f.of.b].includes(t.id), id = `off:${t.key}`, first = [...this.undoes].filter(([f]) => ofThis(f)).map(([, job]) => job);
    for (const f of this.real.kind('fix')) if (f.old && ofThis(f) && this.held.has(f.key)) first.push(this.held.get(f.key));
    const fixes = [...free].filter((f) => f.kind === 'fix' && ofThis(f));
    for (const f of fixes) {
      acts.push(unfasten(f, d));
      free.delete(f);
      this.undoes.set(f, id);
    }
    const pulled = shown.kind('wire').filter((w) => w.old && [w.of.from, w.of.to].some((port) => port.split('.')[0] === t.id)).map((w) => this.by.get(w.key));
    // a part of its own that is not thrown away lies on the bench again as what it was before
    const loose = this.view.loose.get(t.of.use), keep = loose && !shown.has(`loose:${loose.id}`) && !this.by.has(`loose:${loose.id}`);
    const label = t.of.label ?? t.id.replaceAll('_', ' ');
    const putAside = t.of.damage ? { set: 'to', key: t.key, at: 'tray' } : { set: 'gone', key: t.key };
    acts.push(act('remove', [0.9, 0.6, 0.25][d], {
      key: t.key, to: keep || t.of.damage ? 'tray' : 'bin', at: this.view.middle(t.of.mesh),
      marks: [mark(0.35, { set: 'to', key: t.key, at: 'hands', who: '*' }), mark(0.9, keep ? { set: 'as', key: t.key, to: `loose:${loose.id}`, kind: 'loose', id: loose.id, of: loose.of, at: 'tray' } : putAside)],
    }));
    this.add({
      id, do: 'takeoff', order: AT.takeoff + 1 + i / 100, keys: [t.key, `off:${t.id}`, ...fixes.map((f) => f.key), ...(keep ? [`loose:${loose.id}`] : [])], acts, needs: [...pulled, ...first],
      focus: { at: this.view.middle(t.of.mesh), r: 120 }, say: `takes ${the(label)} off${keep ? ' and lays it aside' : ''}`,
    });
    if (keep) this.list.loose = this.list.loose.filter((l) => l !== loose);
  }

  // ---- getting hold of things

  // Everything that has to be there before it can be fitted, in the order it is needed: from the crate, the tray, a shelf or a machine
  fetching() {
    this.source = new Map();             // thing key → { from, effect(at) }: where it is picked up when its turn comes
    const wanted = [];
    this.row.steps.forEach((step, i) => { if (step.item) this.need(step.item, AT.steps + i, wanted); });
    for (const kind of ['loop', 'rope']) {
      for (const x of this.list[`${kind}s`]) {
        const key = `${kind}:${x.id}`, t = this.shown.get(key);
        if (t) continue;
        const base = { key, kind, id: x.id, of: x.of }, at = AT.steps + Math.max(...[x.of.driver, x.of.driven].map((id) => this.row.steps.findIndex((s) => s.item?.id === id)), 0);
        if (this.fromCrate(x.use)) this.source.set(key, { from: 'crate', effect: { set: 'new', ...base, crate: x.use } });
        else wanted.push({ ...base, place: `shelf:${x.section}`, at, bulk: 1, name: kind === 'loop' ? `the ${x.of.type}` : 'the cable' });
      }
    }
    for (const l of this.list.loose) if (!this.by.has(`loose:${l.id}`) && !this.crafts.has(l.id)) wanted.push(this.toMake({ key: `loose:${l.id}`, kind: 'loose', id: l.id, of: l.of }, l, AT.steps + 400, l.id.replaceAll('_', ' ')));
    this.making(wanted.filter((w) => w.machine));
    this.trips(wanted.filter((w) => !w.machine));
    this.shopping();
  }

  fromCrate(use) {
    if (!use || !((this.shown.crate.get(use) ?? 0) > (this.taken?.get(use) ?? 0))) return false;
    this.taken ??= new Map();
    this.taken.set(use, (this.taken.get(use) ?? 0) + 1);
    return true;
  }

  need(item, at, wanted) {
    const key = `item:${item.id}`, t = this.shown.item(item.id), base = { key, kind: 'item', id: item.id, of: item.of, link: item.linkId };
    if (t?.at === 'machine') { const job = this.fetchFrom(t.place); this.source.set(key, { from: 'tray', effect: { set: 'to', key }, job }); return; }
    if (t) { this.source.set(key, { from: t.at === 'crate' ? 'crate' : 'tray', effect: { set: 'to', key } }); return; }
    // one that lies on the bench already, made before anybody said where it goes
    const loose = `loose:${item.use}`, lying = this.shown.get(loose) ?? (this.view.loose.has(item.use) ? null : this.shown.get(loose));
    if (lying && !lying.old && !this.view.loose.has(item.use) && !this.used?.has(loose)) {
      (this.used ??= new Set()).add(loose);
      // fitted before anybody could see the last step of the work on it (the bend of a hood, the last holes): that first, then the fitting
      const late = this.crafts.get(item.use) ?? [], done = late.length && lying.at !== 'machine' ? this.workOnLoose(item.use, { id: item.use, of: late.at(-1).of }, late, at - 0.4) : null;
      if (done) { this.source.set(key, { from: 'tray', effect: { set: 'as', ...base, key: loose, to: key }, job: done }); return; }
      this.source.set(key, { from: 'tray', effect: { set: 'as', ...base, key: loose, to: key }, job: lying.at === 'machine' ? this.fetchFrom(lying.place) : this.held.get(loose) });
      return;
    }
    // worked on by hand and fitted before anybody could see the work: first the one, then the other
    if (this.crafts.has(item.use) && !this.used?.has(loose) && !this.shown.has(loose)) {
      (this.used ??= new Set()).add(loose);
      const steps = this.crafts.get(item.use), last = { id: item.use, of: steps.at(-1).of }, job = this.workOnLoose(item.use, last, steps, at - 0.4);
      this.source.set(key, { from: 'tray', effect: { set: 'as', ...base, key: loose, to: key }, job });
      return;
    }
    if (item.own && item.made?.process !== 'bought') { wanted.push(this.toMake(base, item, at, item.label)); return; }
    if (this.fromCrate(item.use)) { this.source.set(key, { from: 'crate', effect: { set: 'new', ...base, crate: item.use } }); return; }
    wanted.push({ ...base, place: `shelf:${item.section}`, at, bulk: item.long > 250 || item.mass > 1.5 ? 4 : item.long > 100 || item.mass > 0.4 ? 2 : 1, name: item.label, use: item.use });
  }

  toMake(base, thing, at, name) {
    return { ...base, machine: machineFor(thing.made, thing), at, name, made: thing.made, use: thing.use ?? thing.id, colour: thing.made?.colour ?? null };
  }

  // One load for a machine: everything of the same metal, from however many plates. In a hurry everything that machine has to make
  making(list) {
    const loads = new Map(), kinds = new Map();
    for (const w of list) kinds.set(w.machine, (kinds.get(w.machine) ?? new Set()).add(w.made?.material));
    for (const w of list) {
      const key = this.detail === CARE && kinds.get(w.machine).size <= 3 ? `${w.machine}|${w.made?.material}` : w.machine;
      if (!loads.has(key)) loads.set(key, []);
      loads.get(key).push(w);
    }
    // the slowest machine is started first, then there is time for everything else
    const row = [...loads.values()].sort((a, b) => runTime(b[0].machine, b.length) - runTime(a[0].machine, a.length)), last = new Map();
    row.forEach((load, i) => last.set(load[0].machine, this.load(load, i, last.get(load[0].machine) ?? this.busy(load[0].machine))));
  }

  // The job after which a machine that is running now is free again
  busy(machine) { return this.shown.machines.has(machine) || [...this.shown.things.values()].some((t) => t.at === 'machine' && t.place === machine) ? this.fetchFrom(machine) : null; }

  load(load, i, before) {
    const { machine } = load[0], m = MACHINES[machine], d = this.careFor('load'), { places } = this, keys = load.map((w) => w.key);
    const stock = [...new Set(load.map((w) => w.made?.material).filter(Boolean))], bring = machine !== 'printer' && machine !== 'plotter';
    const gauges = new Set(load.map((w) => w.made?.thickness)), thick = gauges.size === 1 && load[0].made?.thickness ? `${load[0].made.thickness} mm ` : '', id = this.name(`load:${keys[0]}`);
    const acts = bring ? [goTo('rack', places.walk('bench', 'rack')), pick(['stock'], 'rack', d, [], { what: 'stock', materials: stock, thickness: load[0].made?.thickness ?? null })] : [];
    const names = listed(load.map((w) => w.name), 4), effects = load.map(({ key, kind, id: thing, of, link }) => ({ set: 'new', key, kind, id: thing, of, link, at: 'machine', place: machine }));
    acts.push(goTo(machine, places.walk(bring ? 'rack' : 'bench', machine)), act('machine', [1.1, 0.7, 0.35][d], {
      machine, materials: stock, keys, marks: [mark(0.7, { set: 'machine', machine, keys, how: { material: stock[0], thickness: load[0].made?.thickness ?? null, make: load[0].made?.make ?? null, motion: m.motion, see: m.see } }, ...effects)],
    }));
    this.add({
      id, do: 'load', order: AT.load + i, needs: [before, this.held.get(`machine:${machine}`)], acts, ends: machine, keys: keys.map((k) => `load:${k}`), run: { machine, seconds: runTime(machine, load.length) * [1, 0.7, 0.4][this.detail] },
      say: `${bring ? `takes ${thick}${stock.length ? listed(stock.map(words.material), 3) : 'a blank'} to` : 'sets up'} ${m.name} for ${names}`,
    });
    return this.collect(machine, load, [id], Math.min(...load.map((w) => w.at)) - 0.7);
  }

  // Fetches what a machine has made. More than two hands can hold goes into the crate
  collect(machine, load, needs, order) {
    const d = this.careFor('collect'), keys = load.map((w) => w.key), { places } = this, id = this.name(`collect:${keys[0]}`);
    const acts = [
      goTo(machine, places.walk('bench', machine)),
      pick(keys, machine, d, keys.map((key) => ({ set: 'to', key, at: 'trip', who: '*' })), { off: machine }),
      goTo('bench', places.walk(machine, 'bench')),
    ];
    acts[1].marks.at(-1).effects.push({ set: 'machine', machine });
    if (this.detail === CARE && ['waterjet', 'mill', 'lathe'].includes(machine)) acts.push(act('grind', 0.9, { keys, what: 'edges' }));
    acts.push(act('laydown', [0.6, 0.4, 0.2][d], { keys, to: 'tray', marks: [mark(0.7, ...keys.map((key) => ({ set: 'to', key, at: 'tray' })))] }));
    for (const w of load) this.source.set(w.key, { from: 'tray', effect: { set: 'to', key: w.key }, job: id });
    this.add({ id, do: 'collect', order, needs, machine, acts, where: machine, keys: keys.map((k) => `get:${k}`), things: keys, say: `fetches ${listed(load.map((w) => w.name), 4)} from ${MACHINES[machine].name}` });
    return id;
  }

  // What is in a machine from before
  fetchFrom(machine) {
    const have = [...this.shown.things.values()].filter((t) => t.at === 'machine' && t.place === machine), id = this.name(`collect:${have[0]?.key}`);
    if (!have.length || this.jobs.some((j) => j.id === id)) return have.length ? id : null;
    const load = have.map((t) => ({ key: t.key, name: t.of.label ?? t.id.replaceAll('_', ' ') }));
    return this.collect(machine, load, have.map((t) => this.held.get(`load:${t.key}`)), AT.steps - 0.8);
  }

  trips(list) {
    list.sort((a, b) => a.at - b.at);
    const loads = [];
    let room = 0;
    for (const w of list) {
      if (!loads.length || room < w.bulk) { loads.push([]); room = CAPACITY[this.detail]; }
      loads.at(-1).push(w);
      room -= w.bulk;
    }
    for (const load of loads) this.trip(load);
  }

  trip(load) {
    const { places } = this, d = this.careFor('trip'), stops = places.round([...new Set(load.map((w) => w.place))]), id = this.name(`trip:${load[0].key}`), acts = [];
    let here = 'bench';
    for (const stop of stops) {
      const mine = load.filter((w) => w.place === stop);
      acts.push(goTo(stop, places.walk(here, stop)));
      if (d === CARE && mine.some((w) => w.use)) acts.push(look(mine.map((w) => w.use).filter(Boolean), d, { at: stop }));
      acts.push(pick(mine.map((w) => w.key), stop, d, mine.map(({ key, kind, id: thing, of, link }) => ({ set: 'new', key, kind, id: thing, of, link, at: 'trip', who: '*' }))));
      here = stop;
    }
    const to = load.length > 2 ? 'crate' : 'tray';
    acts.push(goTo('bench', places.walk(here, 'bench')), act('laydown', [0.5, 0.35, 0.2][d], { keys: load.map((w) => w.key), to, marks: [mark(0.7, ...load.map((w) => ({ set: 'to', key: w.key, at: to })))] }));
    for (const w of load) this.source.set(w.key, { from: to, effect: { set: 'to', key: w.key }, job: id });
    this.add({ id, do: 'trip', order: Math.min(...load.map((w) => w.at)) - 0.6, acts, where: stops[0], keys: load.map((w) => `get:${w.key}`), things: load.map((w) => w.key), crate: load.length > 2, say: `fetches ${words.things(load)} from the store` });
  }

  // What the agent has chosen for its crate, before it says what for
  shopping() {
    const more = this.list.crate.filter((c) => c.by > 0), less = this.list.crate.filter((c) => c.by < 0), { places } = this, d = this.careFor('shop');
    if (more.length) {
      const stops = places.round([...new Set(more.map((c) => this.shelfOf(c.id)))]), acts = [];
      let here = 'bench';
      for (const stop of stops) {
        const mine = more.filter((c) => this.shelfOf(c.id) === stop);
        acts.push(goTo(stop, places.walk(here, stop)), look(mine.map((c) => c.id), Math.min(d, BRISK), { at: stop }));
        acts.push(pick(mine.map((c) => c.id), stop, d, [], { what: 'choice', weigh: d === CARE }));
        here = stop;
      }
      // it counts when it stands on the bench
      acts.push(goTo('bench', places.walk(here, 'bench')), act('laydown', [0.5, 0.35, 0.2][d], { keys: more.map((c) => c.id), to: 'crate', what: 'choice', marks: [mark(0.7, ...more.map((c) => ({ set: 'crate', id: c.id, by: c.by })))] }));
      this.add({ id: `shop:${more[0].id}`, do: 'shop', order: AT.steps - 1, acts, where: stops[0], ends: 'bench', keys: more.map((c) => `crate:${c.id}`), crate: true, say: `puts ${listed(more.map((c) => `${c.by > 1 ? `${c.by} × ` : ''}${this.nameOf(c.id)}`), 5)} in the crate` });
    }
    if (less.length) this.add({ id: `back:${less[0].id}`, do: 'putaway', order: AT.away - 1, keys: less.map((c) => `crate:${c.id}`), say: `puts ${listed(less.map((c) => this.nameOf(c.id)), 3)} back`, acts: [act('putBack', [1.2, 0.7, 0.2][d], { what: less.map((c) => c.id), marks: [mark(0.8, ...less.map((c) => ({ set: 'crate', id: c.id, by: c.by })))] })] });
  }

  shelfOf(id) { return this.places.shelfOf(id); }
  nameOf(id) { return this.places.nameOf(id); }

  // ---- putting it together

  // New holes in something that is on the robot already, all of them before the first piece that needs one is put on
  drilling() {
    for (const item of this.list.drilled) {
      const bolts = this.list.fixes.filter((f) => [f.a, f.b].includes(item.id)).flatMap((f) => f.bolts.map((b) => ({ at: b.at, dir: b.dir, d: +String(f.size ?? 'M4').slice(1) })));
      const bores = [...this.fresh].map((id) => this.view.items.get(id)).filter((i) => (i.kind === 'shaft' || i.kind === 'bearing') && i.link === item.link && overlaps(i.box, item.box, 0)).map((i) => ({ at: i.mid, dir: [0, 1, 0], d: Math.min(...i.size) }));
      const points = [...bolts, ...bores], key = `item:${item.id}`, effect = { set: 'of', key, of: item.of };
      if (!points.length) { this.list.dress.push({ key, of: item.of, kind: 'item', x: item }); continue; }
      const d = this.careFor('drill'), first = Math.min(...this.row.steps.map((s, i) => (s.item && this.view.partners.get(item.id).has(s.item.id) ? i : 400)));
      this.add({
        id: `drill:${item.id}`, do: 'drill', order: AT.steps + first - 0.3, needs: [this.onRobot(item.id)], keys: [`drill:${item.id}`], focus: spotOf(this.view, [item]), mess: 1,
        acts: [...(d === CARE ? [act('measure', 0.9, { points: points.slice(0, 3) })] : []), act('drill', Math.min([3.5, 1.8, 0.5][d], 0.4 + points.length * [0.45, 0.2, 0.03][d]), { key, points: points.slice(0, 24), marks: [mark(0.6, effect)] })],
        say: `drills ${count(points.length, 'hole')} into ${the(item.label)}`,
      });
    }
  }

  fitting() {
    const { row } = this;
    row.steps.forEach((step, i) => (step.mount ? this.mount(step.mount, AT.steps + i) : this.fit(step.item, (row.covers.has(step.item.id) || step.item.sticker ? AT.covers : AT.steps) + i)));
    const covers = this.under.filter((f) => [f.a, f.b].some((id) => row.covers.has(id))), frame = this.under.filter((f) => !covers.includes(f));
    this.fromBelow(frame, AT.under);
    this.fromBelow(covers, AT.covers + 500);
  }

  // Which fixings can be made now that this piece is there: those whose other half is in its place as well
  ready(item, where) {
    const out = [];
    for (const f of this.view.fixings.values()) {
      if (this.done.has(f.id) || (f.a !== item.id && f.b !== item.id)) continue;
      const other = f.a === item.id ? f.b : f.a;
      if (other && this.there.get(other) !== where) continue;
      this.done.add(f.id);
      if (f.below && where === 'robot' && item.kind !== 'wheel') this.under.push(f);
      else out.push(f);
    }
    return out;
  }

  fit(item, order) {
    const where = this.row.subs.has(item.linkId) && !item.sticker ? `jig:${item.linkId}` : 'robot', key = `item:${item.id}`, d = this.careFor(`fit:${item.use}`), source = this.source.get(key), at = where === 'robot' ? 'robot' : 'jig';
    const spot = { at, place: where === 'robot' ? null : where };
    this.there.set(item.id, where);
    const fixes = this.ready(item, where), partners = [...this.view.partners.get(item.id)];
    const { effect, from, job } = source;
    const taken = effect.set === 'to' ? { ...effect, at: 'hands', who: '*', of: item.of } : { ...effect, at: 'hands', who: '*' };
    const acts = [pick([key], from, d, [taken])];
    if (d === CARE) acts.push(look([item.id], d, { key, why: 'turns it over' }));
    acts.push(place(this.view, item, where, d, [{ set: 'to', key, ...spot }]));
    if (item.sticker) acts.push(act('rub', [0.8, 0.5, 0.2][d], { key, at: item.mid }));
    const rest = this.first(fixes, d, spot, acts);
    const onto = fixes.length ? null : this.view.ridesOn(item), rides = onto && this.there.has(onto.id) ? onto : null;
    if (rides && ['hub', 'collar', 'pulley', 'gear', 'sprocket'].includes(item.kind)) acts.push(act('setscrew', [0.8, 0.5, 0.25][d], { key, at: item.mid, dir: [0, 0, -1] }));
    const alone = where === 'robot' && !fixes.length && !rides && this.there.size > 1 && !this.touches(item);
    if (alone) acts.push(act('stand', [1, 0.7, 0.3][d], { at: item.mid, items: [item.id] }));
    const old = this.list.old.filter((t) => t.kind === 'item' && placed(t) && (t.id === item.id || overlaps(this.view.boxOf(t.of.mesh), item.box, -2)));
    const needs = [job, this.held.get(key), this.held.get(`fix:${fixes[0]?.id}`), ...old.map((t) => this.by.get(t.key)), ...partners.flatMap((id) => [this.doer(`drill:${id}`), ...(this.there.has(id) ? [this.doer(`item:${id}`), this.shiftOf?.get(id)] : [])]), ...this.leansOn(item)];
    const { id } = this.add({
      id: `fit:${item.id}`, do: 'fit', order, needs, acts, keys: [key, ...fixes.filter((f) => !rest.flat().includes(f)).map((f) => `fix:${f.id}`)], focus: spotOf(this.view, [item]), item: item.id, jig: where === 'robot' ? null : where,
      say: words.fit(this.view, item, fixes, where, { cover: this.row.covers.has(item.id), rides, alone }),
    });
    rest.forEach((some, i) => this.add({
      id: `more:${some[0].id}`, do: 'bolt', order: order + 0.1 + i / 100, needs: [id], keys: some.map((f) => `fix:${f.id}`), focus: { at: middle(some.map((f) => f.at)), r: 90 },
      acts: some.map((f) => fasten(f, d, { ...this.partly(f), at: spot.at, where: spot.place })), say: words.more(this.view, item, some),
    }));
  }

  // A chassis that forty bolts go into: a few hold it, and then everybody who has a hand free drives in the rest. → what is left, in shares
  first(fixes, d, spot, acts) {
    const share = [6, 4.5, Infinity][d], left = [];
    let seconds = 0;
    for (const f of fixes) {
      const a = fasten(f, d, { ...this.partly(f), at: spot.at, where: spot.place });
      if (seconds + a.seconds > share && seconds > 0) {
        const last = left.at(-1);
        if (last && last.seconds + a.seconds <= share) { last.list.push(f); last.seconds += a.seconds; } else left.push({ list: [f], seconds: a.seconds });
      } else { acts.push(a); seconds += a.seconds; }
    }
    return left.map((l) => l.list);
  }


  touches(item) { return [...this.there.keys()].some((id) => id !== item.id && overlaps(this.view.items.get(id)?.box ?? NOWHERE, item.box, 1.5)); }

  partly(f) { const t = this.shown.get(`fix:${f.id}`); return { from: t?.n >= 1 || f.type === 'weld' ? Math.floor(t?.n ?? 0) : 0, exists: !!t }; }

  // What a piece needs besides its fastenings: the shaft it turns on, the motor its hub sits on, the arm it hangs on
  leansOn(item) {
    const out = [], { view, row } = this;
    for (const before of row.before?.get(item.id) ?? []) out.push(this.doer(before.startsWith('mount:') ? before : `item:${before}`));
    for (let link = view.links[item.link]; link && link.parent >= 0; link = view.links[link.parent]) if (row.subs.has(link.id) && (item.sticker || link.id !== item.linkId)) out.push(this.doer(`mount:${link.id}`));
    return out;
  }

  mount(link, order) {
    const { view, row } = this, to = row.subs.get(link), jig = `jig:${link}`, target = to === 'robot' ? { at: 'robot', place: null } : { at: 'jig', place: to }, d = this.careFor('mount');
    const items = [...view.items.values()].filter((i) => this.there.get(i.id) === jig), l = view.links.find((x) => x.id === link);
    const fixes = [...view.fixings.values()].filter((f) => this.done.has(f.id) && items.some((i) => i.id === f.a) && !this.under.includes(f));
    const keys = [...items.map((i) => `item:${i.id}`), ...fixes.map((f) => `fix:${f.id}`)], effects = keys.map((key) => ({ set: 'to', key, ...target }));
    for (const i of items) this.there.set(i.id, to);
    const before = [...(row.before?.get(`mount:${link}`) ?? [])].map((b) => this.doer(b.startsWith('mount:') ? b : `item:${b}`));
    const needs = [...before, ...items.map((i) => this.doer(`item:${i.id}`)), ...keys.map((k) => this.doer(k))];
    this.add({
      id: `mount:${link}`, do: 'mount', order, needs, keys: [`mount:${link}`], focus: spotOf(view, items), link, jig,
      acts: [act('lift', [0.8, 0.5, 0.25][d], { what: jig, both: true }), act('mount', [1.8, 1.1, 0.5][d], { link, to, items: items.map((i) => i.id), axis: l.axis, from: [0, 0, 1], both: true, marks: [mark(0.85, ...effects)] }), ...(d === CARE && l.type === 'spin' ? [act('spin', 1.1, { link, why: 'does it turn freely?' })] : [])],
      say: `lifts ${the(l.label ?? link)} off the jig and sets it into ${to === 'robot' ? 'the robot' : the(view.links.find((x) => `jig:${x.id}` === to)?.label ?? 'arm')}`,
    });
  }

  // Everything that is screwed on from underneath, in one go: the robot is tipped up once and not for every bolt
  fromBelow(list, order) {
    const each = [8, 14, 18][this.detail];
    for (let i = 0; i < list.length; i += each) {
      const some = nearest(list.slice(i, i + each)), d = this.careFor('under'), n = some.reduce((s, f) => s + f.n, 0);
      const acts = some.map((f) => fasten(f, Math.max(d, some.length > 3 ? BRISK : CARE), this.partly(f)));
      if (this.detail === RUSH) for (const a of acts) a.seconds = Math.min(a.seconds, 0.2);
      this.add({
        id: `under:${some[0].id}`, do: 'under', order: order + i / 100, needs: some.flatMap((f) => [this.onRobot(f.a), this.onRobot(f.b)]), keys: some.map((f) => `fix:${f.id}`),
        focus: { at: middle(some.map((f) => f.at)), r: 200 }, reach: 'below',
        acts: [act('tip', [1, 0.7, 0.3][d], { up: true }), ...acts, act('tip', [0.8, 0.6, 0.25][d], { up: false })],
        say: `tips it up and drives ${count(n, 'bolt')} in from below, for ${listed([...new Set(some.map((f) => this.view.items.get(this.view.items.get(f.a)?.own && f.b ? f.b : f.a)?.label ?? f.a))], 3)}`,
      });
    }
  }

  // What only stands there on a stand, fixed to nothing, would hang in the air while the robot is turned over: it comes after that, unless a bolt
  // from below is for something that needs it
  standing() {
    const under = this.jobs.filter((j) => j.do === 'under');
    for (const job of this.jobs) if (job.do === 'fit' && job.acts.some((a) => a.act === 'stand')) for (const u of under) if (!this.neededBy([u]).includes(job.id)) job.needs.push(u.id);
  }

  belts() {
    const { view } = this, at = (id) => { const i = this.row.steps.findIndex((s) => s.item?.id === id || (s.mount && this.view.items.get(id)?.linkId === s.mount)); return i < 0 ? 0 : i; };
    for (const l of this.list.loops) {
      const key = `loop:${l.id}`, t = this.shown.get(key), d = this.careFor('belt'), source = this.source.get(key) ?? { from: 'tray', effect: { set: 'to', key } }, ends = [l.of.driver, l.of.driven];
      const drive = view.drives.find((x) => x.id === l.id), name = the(drive?.label ?? `${l.id.replaceAll('_', ' ')} ${l.of.type}`);
      this.add({
        id: `belt:${l.id}`, do: 'belt', order: AT.steps + Math.max(...ends.map(at)) + 0.5, needs: [source.job, this.held.get(key), ...ends.flatMap((id) => [this.onRobot(id), this.shiftOf?.get(id)])], keys: [key], focus: { at: middle(l.of.path), r: 150 },
        acts: [pick([key], source.from, d, [{ ...source.effect, at: 'hands', who: '*' }]), belt(l, d, [{ set: 'to', key, at: 'robot', of: l.of }]), ...(d === CARE ? [act('spin', 0.9, { link: drive?.to, why: 'does it run straight?' })] : [])],
        say: `${l.of.type === 'chain' ? 'lays' : 'pulls'} ${name} over ${t && t.at === 'robot' ? `its ${l.of.type === 'chain' ? 'sprockets' : 'pulleys'} again` : `both ${l.of.type === 'chain' ? 'sprockets' : 'pulleys'}`}`,
      });
    }
    for (const r of this.list.ropes) {
      const key = `rope:${r.id}`, d = this.careFor('rope'), source = this.source.get(key) ?? { from: 'tray', effect: { set: 'to', key } };
      this.add({ id: `rope:${r.id}`, do: 'belt', order: AT.steps + 420, needs: [source.job, ...r.of.on.map((link) => this.doer(`mount:${link}`)), ...this.allFitted()], keys: [key], focus: { at: middle([r.of.base, r.of.tip]), r: 120 }, acts: [pick([key], source.from, d, [{ ...source.effect, at: 'hands', who: '*' }]), act('rope', [1.8, 1.1, 0.4][d], { base: r.of.base, tip: r.of.tip, marks: [mark(0.8, { set: 'to', key, at: 'robot', of: r.of })] })], say: 'hooks the cable in at both ends' });
    }
    for (const p of this.list.pins) {
      const key = `pin:${p.id}`, d = this.careFor('pin'), links = [p.of.a, p.of.b].map((k) => view.links[k]?.id);
      const first = links.flatMap((id) => [...view.items.values()].filter((i) => i.linkId === id).map((i) => this.onRobot(i.id)));
      this.add({ id: `pin:${p.id}`, do: 'belt', order: AT.steps + 410, needs: first, keys: [key], focus: { at: p.of.at, r: 60 }, acts: [act('pin', [1, 0.6, 0.25][d], { points: [{ at: p.of.at }], axis: p.of.axis, marks: [mark(0.75, { set: 'new', key, kind: 'pin', id: p.id, of: p.of, at: 'robot' })] })], say: `puts ${the(p.of.label ?? p.id)} through` });
    }
  }

  allFitted() { return this.jobs.filter((j) => ['fit', 'mount'].includes(j.do) && j.order < AT.covers).map((j) => j.id); }

  // Both halves have been there for a while and only the fastening is new
  leftOverFixings() {
    const left = this.list.fixes.filter((f) => !this.done.has(f.id) && this.there.has(f.a) && (!f.b || this.there.has(f.b)));
    this.fromBelow(left.filter((f) => f.below), AT.under + 5);
    for (const f of left) {
      if (f.below) continue;
      const d = this.careFor('refix'), a = this.view.items.get(f.a), b = this.view.items.get(f.b);
      this.add({
        id: `bolt:${f.id}`, do: 'bolt', order: AT.under - 20, needs: [f.a, f.b].filter(Boolean).flatMap((id) => [this.onRobot(id), this.shiftOf?.get(id), this.doer(`drill:${id}`)]), keys: [`fix:${f.id}`], focus: { at: f.at, r: 80 },
        acts: [fasten(f, d, { ...this.partly(f), ...(this.there.get(f.a) === 'robot' ? {} : { at: 'jig', where: this.there.get(f.a) }) })], say: words.joint(f, a, b),
      });
    }
  }

  shifting() {
    this.shiftOf = new Map();
    for (const { by, items } of shifts(this.list.moved)) {
      const ids = new Set(items.map((i) => i.id)), key = `shift:${items[0].id}`, d = this.careFor('shift'), all = this.shown.kind('item').filter(placed).length === items.length;
      const inner = this.shown.kind('fix').filter((t) => !t.old && [t.of.a, t.of.b].some((id) => ids.has(id))), outer = this.list.old.filter((t) => t.kind === 'fix' && [t.of.a, t.of.b].some((id) => ids.has(id)));
      const effects = [...items.map((i) => ({ set: 'of', key: `item:${i.id}`, of: i.of })), ...inner.filter((t) => this.view.fixings.has(t.id)).map((t) => ({ set: 'of', key: t.key, of: this.view.fixings.get(t.id) }))];
      const undo = outer.map((t) => this.by.get(t.key)), dist = Math.hypot(...by);
      this.add({
        id: key, do: 'shift', order: AT.takeoff + 12, needs: undo, keys: [key, ...items.map((i) => `drill:${i.id}`)], focus: spotOf(this.view, items),
        acts: [act('shift', [1.4, 0.9, 0.35][d] + (items.length > 4 ? 0.4 : 0), { items: [...ids], by, both: items.length > 1 || heavy2(items[0]), marks: [mark(0.7, ...effects)] })],
        say: all ? 'sets the whole machine down a little differently' : `moves ${listed(items.map((i) => the(i.label)), 3)}${dist >= 1 ? ` by ${Math.round(dist)} mm` : ' round'}`,
      });
      for (const id of ids) this.shiftOf.set(id, key);
    }
  }

  // ---- wires last, the longest first; and the battery when everything else is connected

  wiring() {
    const { view } = this, live = new Set(view.live.map((l) => `${l.wire}/${l.i}`)), row = [...this.list.wires].sort((a, b) => b.long - a.long);
    const jobs = row.map((w, i) => this.wire(w, i, live)).filter(Boolean);
    this.safe(jobs);
    const joins = view.live.filter((l) => row.some((w) => w.id === l.wire));
    if (joins.length || (view.power && this.list.power)) {
      const d = this.careFor('live'), acts = joins.map((l) => join(view.wires.get(l.wire), l.i, d, { live: true })), last = acts.at(-1) ?? act('plug', [0.7, 0.5, 0.2][d], { live: true, marks: [mark(0.8)] });
      if (!acts.length) acts.push(last);
      last.marks.at(-1).effects.push({ set: 'power', on: true });
      if (d < RUSH) acts.push(act('look', [1.2, 0.5][d], { ids: [], why: 'the lights come on' }));
      const batteries = [...view.items.values()].filter((i) => i.kind === 'battery');
      this.add({ id: 'live', do: 'live', order: AT.wires + 500, needs: [...jobs, ...batteries.map((i) => this.onRobot(i.id))], keys: ['power', ...joins.map((l) => `live:${l.wire}`)], focus: spotOf(view, batteries), acts, say: 'connects the battery, last of all: the lights come on' });
    } else if (this.list.power) this.add({ id: 'dead', do: 'live', order: AT.takeoff + 0.5, keys: ['power'], acts: [act('unplug', [0.6, 0.4, 0.2][this.detail], { points: [], marks: [mark(0.8, { set: 'power', on: false })] })], say: 'pulls the safety link' });
    // what is under a lid is wired before the lid goes on
    const wires = this.jobs.filter((j) => j.do === 'wire' || j.do === 'live').map((j) => j.id);
    const waits = (id, job) => this.jobs.find((j) => j.id === id).needs.includes(job.id);
    for (const job of this.jobs) if (job.do === 'fit' && job.order >= AT.covers) job.needs = [...new Set([...job.needs, ...wires.filter((id) => !waits(id, job))])];
    this.dressing();
  }

  // Nobody solders on a robot with the battery connected. In a great hurry it is not shown
  safe(jobs) {
    const hot = this.jobs.filter((j) => jobs.includes(j.id) && j.acts.some((a) => a.act === 'solder'));
    if (!hot.length || !this.shown.power || this.detail === RUSH || !this.view.power) return;
    const links = [...this.view.items.values()].filter((i) => i.kind === 'switch' || i.kind === 'battery').slice(0, 1);
    const { id } = this.add({ id: 'safe', do: 'live', order: AT.wires - 1, keys: ['power'], focus: spotOf(this.view, links), acts: [act('unplug', [0.9, 0.5][this.detail], { points: links.map((i) => ({ at: i.mid })), live: true, marks: [mark(0.8, { set: 'power', on: false })] })], say: 'pulls the safety link first: nobody solders on a live robot' });
    for (const j of hot) j.needs.push(id);
    this.list.power = true;
  }

  wire(w, i, live) {
    const key = `wire:${w.id}`, t = this.shown.get(key), d = this.careFor(`wire:${w.of.kind}`), acts = [];
    if (!t || t.laid < 1) acts.push(act('reel', [0.7, 0.4, 0.15][d], { key, awg: w.of.awg, colours: w.of.colours, kind: w.of.kind, marks: t ? [] : [mark(0.6, { set: 'new', key, kind: 'wire', id: w.id, of: w.of, at: 'hands', who: '*' })] }), layWire(w, d));
    else if (!this.view.same('wire', t.of, w.of)) acts.push(act('dress', 0.3, { keys: [key], marks: [mark(0.6, { set: 'of', key, of: w.of })] }));
    this.list.dress = this.list.dress.filter((x) => x.key !== key);
    const off = (id) => this.list.old.some((o) => o.kind === 'item' && o.id === id && placed(o));       // its component is being swapped: that end comes off with it
    const open = [0, 1].filter((k) => !live.has(`${w.id}/${k}`) && (!t?.ends[k] || t.laid < 1 || off(k ? w.to : w.from)));
    for (const k of open) acts.push(join(w, k, d));
    const ties = !t || t.laid < 1 ? tieDown(w, d) : null;
    if (ties) acts.push(ties);
    if (!acts.length) return null;
    return this.add({
      id: `wire:${w.id}`, do: 'wire', order: AT.wires + i, needs: [this.held.get(key), ...[w.from, w.to].flatMap((id) => [this.onRobot(id), this.shiftOf?.get(id)])], keys: [key], focus: { at: middle(w.of.path), r: Math.max(80, w.long / 3) }, acts,
      say: words.wire(w, open, !t || t.laid < 1),
    }).id;
  }

  // ---- the lid

  // Nobody solders through a lid that is on already, and no motor goes down through one: its screws come out, it lies beside the robot with
  // all that hangs on it, and goes on again when what goes under it is in. When all of it goes together in a cloud it stays on, and what is
  // off already goes on in any case
  lids() {
    const { shown, held, view } = this, busy = [...new Set(held.values())].filter((id) => /^(open|close|wire|live)\b/.test(id));
    const wires = this.jobs.filter((j) => j.do === 'wire' || j.do === 'live'), late = this.jobs.filter((j) => AT_ROBOT.has(j.do) && j.order >= AT.covers), others = this.jobs.filter((j) => AT_ROBOT.has(j.do) && !late.includes(j));
    const now = held.get('lid') ?? '', opening = now.startsWith('open:') && this.hanging(view.items.get(now.slice(5).replace(/\++$/, '')));
    let ids = shown.lid?.ids ?? (opening || null), open = now.startsWith('close') ? false : shown.open || Boolean(opening);
    const { lid, inside } = this.overWhat(others, ids), early = new Set();
    if (inside.length && !ids && lid) {
      ids = lid;
      // what is screwed on from below is done before that, or it would wait until the lid is on again
      const at = Math.min(...inside.map((j) => j.order)) - 0.2, under = others.filter((j) => j.do === 'under' && !this.neededBy([j]).some((id) => inside.some((x) => x.id === id)));
      const first = [...this.neededBy([...inside, ...under]), ...under.map((j) => j.id)], { id } = this.open(ids, at, [...busy, ...first], 'to get something in under it');
      for (const j of under) { j.order = at - 0.1; early.add(j.id); }
      for (const j of inside) j.needs.push(id);
      open = true;
    } else for (const j of inside) j.needs.push(...busy.filter((id) => id.startsWith('open')));
    // something is to be put on it, or the robot is turned over: it goes on again first
    const before = new Set([...early, ...this.neededBy([...inside, ...others.filter((j) => early.has(j.id))]), ...inside.map((j) => j.id)]), after = others.filter((j) => !before.has(j.id) && (!inside.length || !this.beside(j, ids ?? [])));
    if (open && after.length) {
      const { id } = this.close('close:now', inside.length ? Math.max(...inside.map((j) => j.order)) + 0.3 : -5, [...busy, ...inside.map((j) => j.id)], ids ?? []);          // a name of its own: it may come off and go on once more in the same plan
      for (const j of after) j.needs.push(id);
      ids = open = null;
    }
    if (!open && !this.cloud) {
      ids = this.over(wires.filter((j) => j.do === 'wire' && j.acts.some((a) => ['wire', 'solder', 'plug'].includes(a.act))));
      if (ids) { const { id } = this.open(ids, AT.wires - 2, [...others.map((j) => j.id), ...busy], 'to get at the wires'); for (const j of wires) j.needs.push(id); }
    }
    if (!open && !ids) return;
    // when nothing else is left to do at the robot: what the agent does next may go in under it as well
    const { id } = this.close('close', AT.covers + 400, [...busy, ...wires.map((j) => j.id), ...others.map((j) => j.id)], ids ?? []);
    for (const j of late) j.needs.push(id);
  }

  open(ids, order, needs, why) {
    const d = this.careFor('lid'), item = this.view.items.get(ids[0]), id = this.jobs.some((j) => j.id === `open:${ids[0]}`) ? `open:${ids[0]}+` : `open:${ids[0]}`;
    return this.add({
      id, do: 'lid', order, needs, keys: ['lid'], focus: spotOf(this.view, [item]),
      acts: [this.screws('loosen', ids, d), act('lidOff', [1.5, 1.1, 0.5][d], { ids, size: this.sizeOf(ids), marks: [mark(0.35, { set: 'lid', ids })] })],
      say: `takes ${the(item.label)} off again ${why}`,
    });
  }

  // The lid that lies over what is to be fitted now, and the jobs that have to wait until it is off. off: ids of the lid that is off already
  overWhat(others, off) {
    const { view, shown } = this, none = { lid: null, inside: [] }, on = (id) => shown.item(id)?.at === 'robot' && !shown.item(id).old;
    if (this.cloud) return none;
    const fits = others.filter((j) => j.do === 'fit' && !j.jig).map((job) => ({ job, item: view.items.get(job.item) }));
    let best = none;
    for (const deck of view.items.values()) {
      if (!on(deck.id) || !isDeck(deck) || (off && !off.includes(deck.id))) continue;
      const inside = fits.filter(({ item }) => item.box.max[2] < deck.box.min[2] + 3 && shuts(view, item, deck)).map((x) => x.job), lid = inside.length > best.inside.length ? off ?? this.hanging(deck) : null;
      if (lid && (off || (lid.length <= 8 && deck.long < 700))) best = { lid, inside };
    }
    return best;
  }

  // All jobs that have to be done before one of these
  neededBy(list) {
    const out = new Set(), by = new Map(this.jobs.map((j) => [j.id, j])), todo = list.flatMap((j) => j.needs);
    while (todo.length) { const id = todo.pop(); if (out.has(id)) continue; out.add(id); todo.push(...(by.get(id)?.needs ?? [])); }
    return [...out].filter((id) => by.has(id) && !list.some((j) => j.id === id));
  }

  // Can this be done while the lid lies beside the robot? What is put on the lid or screwed to it cannot, and nobody turns an open robot over
  beside(job, ids) {
    if (!['fit', 'bolt', 'drill', 'takeoff', 'shift'].includes(job.do)) return false;
    const about = job.keys.flatMap((key) => { const f = this.view.fixings.get(key.slice(4)) ?? this.shown.get(key)?.of; return key.startsWith('fix:') ? [f?.a, f?.b] : [key.slice(key.indexOf(':') + 1).replace(/~\d+$/, '')]; });
    return !about.some((id) => ids.includes(id)) && !(job.do === 'fit' && [...this.view.partners.get(job.item) ?? []].some((p) => ids.includes(p)));
  }

  close(name, order, needs, all = []) {
    const d = this.careFor('lid'), item = this.view.items.get(all[0]) ?? this.shown.item(all[0]);
    const acts = [...(all.length ? [act('lidOn', [1.5, 1.1, 0.5][d], { ids: all, size: this.sizeOf(all), marks: [mark(0.85, { set: 'lid' })] })] : []), this.screws('tighten', all, d)].filter(Boolean);
    return this.add({ id: name, do: 'lid', order, needs, keys: ['lid'], focus: item?.mid ? spotOf(this.view, [item]) : null, acts, say: `puts ${item?.label ? the(item.label) : 'the lid'} on again` });
  }

  // The screws between a lid and the rest, out or in again: marks tell how many of each fixing are in
  screws(name, ids, d) {
    const { shown } = this, out = name === 'loosen', list = shown.kind('fix').filter((t) => (!out && shown.out.has(t.key)) || (t.n > 0 && t.of.bolts?.length && ids.includes(t.of.a) !== ids.includes(t.of.b)));
    const points = [], effects = [];
    let k = 0;                                                        // in a hurry one sees every third
    for (const t of list) {
      const bolts = crosswise(t.of.bolts.filter((b) => b.drawn !== false)), row = out ? [...bolts].reverse() : bolts;
      row.forEach((b, i) => { if (d < RUSH || k++ % 3 === 0) points.push({ at: b.at, dir: b.dir, length: b.length }); effects.push({ set: 'screws', key: t.key, n: out ? ((bolts.length - i - 1) * t.n) / bolts.length : i === bolts.length - 1 ? 1e9 : ((i + 1) * t.n) / bolts.length }); });
      if (!bolts.length && !out) effects.push({ set: 'screws', key: t.key, n: 1e9 });
    }
    return act(name, points.length ? [0.6, 0.4, 0.3][d] + points.length * [0.35, 0.2, 0.05][d] : 0.05, { points, size: list[0]?.of.size, holds: list[0] ? [list[0].of.a, list[0].of.b] : [], marks: effects.length ? spread(effects, 0.2, 0.95) : [] });
  }

  sizeOf(ids) { const all = ids.map((id) => this.view.items.get(id)).filter(Boolean); return all.length ? [0, 1, 2].map((k) => Math.max(...all.map((i) => i.box.max[k])) - Math.min(...all.map((i) => i.box.min[k]))) : [200, 200, 5]; }

  // The lid that lies over the ends of these wires, with all that hangs on it
  over(wires) {
    const { view, shown } = this, ends = wires.flatMap((j) => { const w = view.wires.get(j.id.replace(/^wire:|\+$/g, '')); return w ? w.of.ends.map((e) => e.at) : []; });
    if (wires.length < 2) return null;
    const on = (id) => shown.item(id)?.at === 'robot' && !shown.item(id).old;
    const above = (i) => ends.filter((p) => p[2] < i.box.max[2] && [0, 1].every((k) => p[k] > i.box.min[k] && p[k] < i.box.max[k])).length;
    const [lid] = [...view.items.values()].filter((i) => on(i.id) && isCover(view, i) && above(i) >= 2).sort((a, b) => above(b) - above(a));
    return lid ? this.hanging(lid) : null;
  }

  // A lid and what hangs on nothing but it. null: it does not come off with a screwdriver, or a wire ends on it
  hanging(lid) {
    if (!lid) return null;
    const { view, shown } = this, on = (id) => shown.item(id)?.at === 'robot' && !shown.item(id).old, wired = new Set([...view.wires.values()].flatMap((w) => [w.from, w.to]));
    const ids = new Set([lid.id]);
    for (let more = true; more;) {
      more = false;
      for (const i of view.items.values()) {
        const partners = [...view.partners.get(i.id)];
        if (!ids.has(i.id) && on(i.id) && partners.length && partners.every((p) => ids.has(p)) && i.link === lid.link) { ids.add(i.id); more = true; }
      }
    }
    const seam = shown.kind('fix').filter((t) => ids.has(t.of.a) !== ids.has(t.of.b)), good = seam.every((t) => t.of.type === 'bolts' && !t.of.below && !t.old);
    return good && ![...ids].some((id) => wired.has(id)) ? [...ids] : null;
  }

  // Wires that lie a little differently since something beside them has changed, and what nobody would notice otherwise
  dressing() {
    const list = this.list.dress;
    if (!list.length) return;
    const wires = list.filter((x) => x.kind === 'wire'), others = list.filter((x) => x.kind !== 'wire'), d = this.careFor('dress');
    const seconds = Math.min([2.2, 1.3, 0.35][d], 0.4 + list.length * [0.3, 0.15, 0.02][d]), names = [...new Set(others.map((x) => (x.kind === 'item' ? the(x.x.label) : `the ${x.x.of?.type ?? x.kind}`)))];
    this.add({
      id: `dress:${list[0].key}`, do: 'dress', order: AT.wires + 400, keys: list.map((x) => `dress:${x.key}`), needs: [...this.shiftOf.values()], focus: { at: middle(list.map((x) => (x.of.path ? middle(x.of.path) : x.x.mid ?? x.of.at))), r: 160 },
      acts: [act('dress', seconds, { keys: list.map((x) => x.key), points: list.map((x) => ({ at: x.of.path ? middle(x.of.path) : x.x.mid ?? x.of.at })), marks: spread(list.map((x) => ({ set: 'of', key: x.key, of: x.of })), 0.2, 0.95) })],
      say: [wires.length ? `lays ${count(wires.length, 'wire')} a little differently` : '', others.length ? `goes over ${listed(names, 3)} once more` : ''].filter(Boolean).join(', '),
    });
  }

  // ---- parts worked on by hand, step by step

  handwork() {
    let i = 0;
    for (const [part, steps] of this.crafts) {
      const loose = this.view.loose.get(part), items = this.list.worked.filter((x) => x.use === part);
      if (!steps.length || (!loose && !items.length)) continue;
      if (loose) this.workOnLoose(part, loose, steps, AT.steps + 401 + i++);
      else this.workInPlace(part, items, visitsOf(steps, this.careFor('work')), steps, AT.steps - 2 + i++ / 10);
    }
    // changed without anybody saying how
    for (const l of this.list.crafted) {
      if (this.crafts.get(l.id)?.length || this.by.has(`loose:${l.id}`)) continue;
      this.add({ id: `paint:loose:${l.id}`, do: 'paint', order: AT.rest, keys: [`loose:${l.id}`], acts: [act('paint', [1.4, 0.8, 0.2][this.detail], { keys: [`loose:${l.id}`], colour: l.of.colour, marks: [mark(0.7, { set: 'of', key: `loose:${l.id}`, of: l.of })] })], say: `goes over ${the(l.id.replaceAll('_', ' '))} once more` });
    }
  }

  // One round from tool to tool with the piece in the hands, beginning at the rack if there is nothing yet
  workOnLoose(part, loose, steps, order) {
    const key = `loose:${part}`, acts = [], { places } = this, had = this.shown.get(key), d = this.careFor('work');
    const visits = visitsOf(steps.slice(steps[0].step.do === 'stock' && !had ? 1 : 0), d), label = the(part.replaceAll('_', ' '));
    if (!visits.length && had && this.view.same('loose', had.of, loose.of)) return null;
    // what is done to it at the bench is done to it where it lies
    if (places.stays && had?.at === 'tray' && visits.length && visits.every((v) => !places.walk('bench', v.place))) {
      const there = visits.flatMap((v, k) => {
        const of = k === visits.length - 1 ? loose.of : v.of, marks = [mark(0.6, { set: 'of', key, of })], work = act('work', v.seconds, { key, machine: 'bench', steps: v.steps, tool: v.steps[0].do });
        // what is joined on is brought and put there first
        return v.steps.some((s) => s.do === 'join') ? [act('addTo', [1.6, 1.2, 0.5][d], { key, of, marks }), work] : [{ ...work, marks }];
      });
      return this.add({ id: `work:${part}`, do: 'work', order, needs: [this.held.get(key)], keys: [key], things: [key], where: 'bench', acts: there, crafted: { part, n: steps.length }, mess: 1, say: `${words.steps(visits)} ${label}${words.stepsOf(steps)}` }).id;
    }
    let here = had ? 'bench' : 'rack';
    if (had) acts.push(pick([key], 'tray', d, [{ set: 'to', key, at: 'hands', who: '*' }]));
    else acts.push(goTo('rack', places.walk('bench', 'rack')), act('sawStock', [1.8, 1, 0.3][d], { key, marks: [mark(0.8, { set: 'new', key, kind: 'loose', id: part, of: visits.length ? steps[0].of : loose.of, at: 'hands', who: '*' })] }));
    visits.forEach((v, k) => {
      if (v.place !== here) acts.push(goTo(v.place, places.walk(here, v.place)));
      here = v.place;
      const of = k === visits.length - 1 ? loose.of : v.of;
      acts.push(act('work', v.seconds, { key, machine: v.place, steps: v.steps, tool: v.steps[0].do, marks: [mark(0.6, { set: 'of', key, of })] }));
    });
    if (places.walk(here, 'bench')) acts.push(goTo('bench', places.walk(here, 'bench')));
    acts.push(act('laydown', [0.5, 0.35, 0.15][this.detail], { keys: [key], to: 'tray', marks: [mark(0.7, { set: 'to', key, at: 'tray', of: loose.of })] }));
    const say = had ? `${words.steps(visits)} ${label}${words.stepsOf(steps)}` : `saws off stock for ${label}${visits.length ? ` and ${words.steps(visits)} it${words.stepsOf(steps)}` : ''}`;
    const { id } = this.add({ id: `work:${part}`, do: 'work', order, needs: [this.held.get(key)], keys: [key], things: [key], where: had ? 'bench' : 'rack', acts, crafted: { part, n: steps.length }, mess: 1, say });
    // what has just been cut has sharp edges: the one who stays at the bench takes them off, when there is time for it
    if (places.stays && d < RUSH && visits.length) this.add({ id: `edges:${part}`, do: 'edges', order: order + 0.5, needs: [id], keys: [`edges:${part}`], things: [key], acts: [act('grind', [6.5, 3.5][d], { keys: [key], what: 'edges', with: 'file' })], say: `takes the sharp edges off ${label} with a file` });
    return id;
  }

  workInPlace(part, items, visits, steps, order) {
    const keys = items.map((i) => `item:${i.id}`), acts = visits.length ? visits.map((v) => act('work', v.seconds, { key: keys[0], machine: 'bench', steps: v.steps, tool: v.steps[0].do, at: items[0].mid })) : [act('work', 0.8, { key: keys[0], machine: 'bench', steps: [], tool: 'file', at: items[0].mid })];
    acts.at(-1).marks = [mark(0.6, ...items.map((i) => ({ set: 'of', key: `item:${i.id}`, of: i.of })))];
    this.add({ id: `work:${part}`, do: 'work', order, needs: keys.map((k) => this.held.get(k)), keys: keys.map((k) => `work:${k}`), focus: spotOf(this.view, items), acts, crafted: { part, n: steps.length }, mess: 1, say: `${words.steps(visits)} ${the(items[0].label)}, right there on the robot` });
  }

  painting() {
    const groups = new Map();
    for (const i of this.list.painted) {
      const c = i.of.colour ?? 'bare';
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(i);
    }
    let n = 0;
    for (const [colour, items] of groups) {
      const d = this.careFor('paint'), effects = items.map((i) => ({ set: 'of', key: `item:${i.id}`, of: i.of }));
      this.add({
        id: `paint:${items[0].id}`, do: 'paint', order: AT.rest + n++, keys: items.map((i) => `paint:${i.id}`), needs: items.map((i) => this.onRobot(i.id)), focus: spotOf(this.view, items),
        acts: [...(d === CARE ? [act('mask', 0.9, { items: items.map((i) => i.id) })] : []), act('paint', Math.min([4, 2, 0.6][d], 0.8 + items.length * [0.3, 0.15, 0.03][d]), { keys: items.map((i) => `item:${i.id}`), colour, points: items.map((i) => ({ at: i.mid })), marks: spread(effects, 0.15, 0.95) })],
        say: `sprays ${listed(items.map((i) => the(i.label)), 3)}`,
      });
    }
  }

  // ---- the rest

  // Fetched or made, and not wanted any more
  tidying() {
    const left = this.list.old.filter((t) => !this.by.has(t.key) && t.at !== 'machine' && (['item', 'loose', 'loop', 'rope'].includes(t.kind)) && !placed(t) && !(t.kind === 'loop' && t.at === 'robot'));
    if (left.length) this.add({ id: `away:${left[0].key}`, do: 'putaway', order: AT.away, keys: left.map((t) => t.key), needs: [], acts: [act('putBack', Math.min(1.8, [0.8, 0.5, 0.2][this.detail] + left.length * 0.12), { what: left.map((t) => t.key), marks: [mark(0.85, ...left.map((t) => ({ set: 'gone', key: t.key })))] })], say: `puts ${listed(left.map((t) => the(t.of.label ?? t.id.replaceAll('_', ' '))), 3)} away again: not needed after all` });
    // made parts that are at the bench, but not in their place
    const lying = this.list.lying.filter((l) => !this.by.has(`loose:${l.id}`) && this.shown.get(`loose:${l.id}`).at !== 'machine');
    if (lying.length) this.add({ id: `lay:${lying[0].id}`, do: 'putaway', order: AT.away - 2, keys: lying.map((l) => `loose:${l.id}`), acts: [act('laydown', 0.4, { keys: lying.map((l) => `loose:${l.id}`), to: 'tray', marks: [mark(0.7, ...lying.map((l) => ({ set: 'to', key: `loose:${l.id}`, at: 'tray', of: l.of })))] })], say: 'lays them out on the bench' });
    for (const [machine] of this.shown.machines) this.fetchFrom(machine);
    for (const t of this.shown.things.values()) if (t.at === 'machine') this.fetchFrom(t.place);
  }

  // Things that change nothing one can see on the robot: a program, a name
  others() {
    for (const x of this.extras) {
      const d = this.detail, acts = x.do === 'program' ? [act('type', [2.6, 1.6, 0.4][d], { on: 'laptop', what: 'program' }), act('plug', [0.8, 0.5, 0.2][d], { at: middle([...this.view.items.values()].filter((i) => i.kind === 'receiver').map((i) => i.mid).slice(0, 1)), end: 'usb' })] : [act('write', [1.6, 1, 0.3][d], { text: x.text })];
      this.add({ id: `${x.do}:${x.n}`, do: x.do, order: AT.rest + 100 + x.n / 1000, keys: [`${x.do}:${x.n}`], extra: x, acts, say: x.do === 'program' ? 'loads the program into the receiver' : `writes the name on the plate: ${x.text}` });
    }
  }
}

const AT_ROBOT = new Set(['fit', 'mount', 'bolt', 'under', 'drill', 'shift', 'belt', 'takeoff', 'clear', 'paint']);
const NOWHERE = { min: [1e9, 1e9, 1e9], max: [1e9, 1e9, 1e9] };
const heavy2 = (item) => item.long > 160 || item.mass > 1.2;

// Steps of craft with the same tool are done on one visit. In a hurry there are no more visits than places
function visitsOf(steps, detail) {
  const out = [];
  for (const s of steps) {
    const place = toolPlace(s.step), last = out.at(-1), same = last && last.place === place && last.steps[0].do === s.step.do;
    if (same && last.steps.length < [6, 12, 99][detail]) { last.steps.push(s.step); last.of = s.of; } else out.push({ place, steps: [s.step], of: s.of });
  }
  const limit = [6, 4, 2][detail];
  while (out.length > limit) {                                  // too many different tools for the time there is: the shortest visits are left out of the picture
    const k = out.slice(0, -1).reduce((best, v, i) => (v.steps.length < out[best].steps.length ? i : best), 0);
    out.splice(k, 1);
  }
  for (const v of out) v.seconds = Math.min([4, 2.2, 0.5][detail], [1.1, 0.7, 0.25][detail] + (v.steps.length - 1) * [0.5, 0.25, 0.03][detail]);
  return out;
}

function nearest(list) {
  const left = [...list], out = [left.shift()];
  while (left.length) {
    let best = 0;
    left.forEach((f, i) => { if (far(f.at, out.at(-1).at) < far(left[best].at, out.at(-1).at)) best = i; });
    out.push(left.splice(best, 1)[0]);
  }
  return out;
}

export { LAST_METAL, below };
