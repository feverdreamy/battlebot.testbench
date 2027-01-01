// Plays the acts of the stage with members of the crew (client/crew). Translates one into the other: millimetres in the frame of the
// robot into metres in the hall, and the moments of the crew ("placed", "fixed") into the moments that count here. No three.js.
//
//   const stage = new Stage({ …, perform: (...x) => play(...x) });
//   const play = player({ worker: (who) => …, point, way, spot, object, stage });
//
//   worker(who)   the crew's worker for 'you', 'spare1' …, or null: then the clock plays it, unseen
//   point(p)      [x, y, z] in mm on the robot → [x, y, z] in m in the hall. way(v): the same for a direction
//   spot(name)    a place of places.js → { at: what is worked at or taken there, stand: where the middle of a body goes }, in m
//   object(key)   the mesh that is carried for 'item:base', or null. turn: how the robot stands, as a quaternion [x, y, z, w]
//   watch()       where the robot is while it is tested
//   frame(act)    { point, way, turn } when what the act is about is not on the robot but beside it (a group on its jig); null: as above
const FASTEST = 2.2;          // above that the crew brings more pairs of hands by itself; here the stage does that
const SLOWEST = 0.5;

const size3 = (v, k) => v.map((x) => Math.max(0.002, x * k));
const idOf = (key) => String(key ?? '').replace(/~\d+$/, '').replace(/^[a-z]+:/, '');
const number = (text, or) => Number(/[\d.]+/.exec(String(text ?? ''))?.[0]) || or;
const UP = [0, 0, 1];

// act → [what the crew does, the event that counts]. Without an event everything happens at the end
export const PLAY = {
  goTo: (a, x) => [{ act: 'goTo', at: x.spot(a.to).stand, face: x.spot(a.to).at }],
  look: (a, x) => [{ act: 'look', at: x.where(a), seconds: a.seconds }],
  pick: (a, x) => [{ act: 'pick', item: a.keys[0], from: x.lies(a.keys[0], a.from), size: x.size(a.keys[0]), object: x.object?.(a.keys[0]) ?? undefined }, 'picked'],
  place: (a, x) => [{ act: 'place', item: a.key, at: x.on(a.to, a.at), from: x.lies(a.key), dir: x.way(a.from.map((v) => -v)), size: size3(a.size, x.metre), turn: x.turn, fromTurn: x.turn, object: x.object?.(a.key) ?? undefined }, 'placed'],
  laydown: (a, x) => [{ act: 'place', item: a.keys[0], at: x.spot(a.to).at, size: x.size(a.keys[0]) }, 'placed'],
  // fixing
  bolt: (a, x) => (a.way === 'all at once'
    ? [{ act: 'press', at: x.point(middle(a.points)), dir: x.way(a.points[0].dir) }]
    : [{ act: 'bolt', points: x.points(a.points, a.size), tool: a.tool === 'wrench' ? 'spanner' : undefined }, 'fixed']),
  setscrew: (a, x) => [{ act: 'bolt', points: x.points([a], a.size), tool: 'hexkey' }, 'fixed'],
  weld: (a, x) => [{ act: 'weld', path: a.path.map(x.point), seconds: Math.max(0.6, a.seconds * 0.7) }, 'progress'],
  glue: (a, x) => [{ act: 'glue', points: [{ at: x.point(a.at) }] }, 'glued'],
  solder: (a, x) => [{ act: 'solder', points: Array.from({ length: Math.min(3, a.conductors ?? 1) }, () => ({ at: x.point(a.at), out: x.way((a.dir ?? UP).map((v) => -v)) })) }],
  plug: (a, x) => (a.at ? [{ act: 'plug', at: x.point(a.at), dir: x.way(a.dir ?? [0, 0, -1]) }, 'plugged'] : null),
  belt: (a, x) => [{ act: 'belt', a: x.wheel(a.driver), b: x.wheel(a.driven), axis: x.axis(a.driver), width: a.width, chain: a.kind === 'chain' }, 'belted'],
  wire: (a, x) => [{ act: 'wire', path: a.path.map(x.point), colour: x.colour(a.key), seconds: Math.max(0.5, a.seconds) }, 'progress'],
  rope: (a, x) => [{ act: 'wire', path: [a.base, a.tip].map(x.point), colour: '#8b9098', seconds: a.seconds }],
  // trying and measuring
  measure: (a, x) => { const [p, q] = x.pair(a); return [{ act: 'measure', a: p, b: q }]; },
  probe: (a, x) => { const [p, q] = x.pair(a); return [{ act: 'probe', a: p, b: q, seconds: a.seconds }]; },
  tug: (a, x) => [{ act: 'bolt', points: x.points(a.points.slice(0, 2)), tool: 'spanner' }],
  spin: (a, x) => { const l = x.link(a.link); return l ? [{ act: 'machine', what: 'wheel', at: x.point(l.at), axis: x.way(l.axis), r: 0.05, turns: 2 }] : null; },
  test: (a, x) => [{ act: 'test', seconds: 3600, watch: x.watch, patience: 1e3 }],
  // at the machines
  machine: (a, x) => [{ act: 'machine', what: 'button', at: x.spot(a.machine).at, dir: [0, 0, -1] }],
  work: (a, x) => (a.machine === 'bench' || a.tool === 'file' ? [{ act: 'file', edge: x.edge(a) }] : [{ act: 'machine', what: 'lever', at: x.spot(a.machine).at }]),
  grind: (a, x) => [a.with === 'file' ? { act: 'file', edge: x.edge(a) } : { act: 'grind', edge: x.edge(a), seconds: a.seconds }],
  sawStock: (a, x) => [{ act: 'file', edge: x.edge(a), strokes: 4 }],
  watch: (a, x) => [{ act: 'look', at: x.spot(a.machine).at, seconds: a.seconds }],
  paint: (a, x) => [{ act: 'paint', at: x.where(a), colour: a.colour, seconds: a.seconds }],
  // the robot as a whole
  lift: (a, x) => (a.what === 'robot' ? [{ act: 'press', at: x.point(x.heart()), wide: true }] : null),
  setdown: (a, x) => [{ act: 'press', at: x.spot(a.where).at, wide: true }],
  mount: (a, x) => { const l = x.link(a.link); return l ? [{ act: 'place', item: `jig:${a.link}`, from: x.on(`jig:${a.link}`, l.at), at: x.point(l.at), dir: [0, 0, -1], size: [0.12, 0.12, 0.08] }, 'placed'] : null; },
  // by themselves
  examine: (a, x) => [{ act: 'pick', item: a.key ?? `sample:${a.id}`, from: a.key ? x.lies(a.key) : x.spot(a.at).at, size: x.size(a.key), object: x.object?.(a.key ?? `sample:${a.id}`) ?? undefined }],
  point: (a, x) => [{ act: 'point', at: x.where(a), seconds: a.seconds }],
  read: (a, x) => [{ act: 'read', seconds: a.seconds, what: a.at ? 'tablet' : 'sheet' }],
  sketch: (a) => [{ act: 'read', seconds: a.seconds, what: 'sheet' }],
  write: (a) => [{ act: 'read', seconds: a.seconds, what: 'sheet' }],
  type: (a) => [{ act: 'type', seconds: a.seconds }],
  talk: (a) => [{ act: 'talk', text: a.text, seconds: a.seconds }],
  addTo: (a, x) => [{ act: 'press', at: x.where(a) }],
  think: (a) => [{ act: 'think', seconds: a.seconds }],
  near: (a) => [{ act: 'think', seconds: a.seconds }],
  scratch: (a) => [{ act: 'shrug', seconds: a.seconds }],
  wipe: (a) => [{ act: 'gesture', name: 'dust', seconds: a.seconds }],
  tidy: (a) => [{ act: 'gesture', name: 'dust', seconds: a.seconds }],
  drink: (a) => [{ act: 'gesture', name: 'stretch', seconds: a.seconds }],
  lean: (a) => [{ act: 'gesture', name: 'twiddle', seconds: a.seconds }],
  sit: (a) => [{ act: 'gesture', name: 'twiddle', seconds: a.seconds }],
  cheer: () => [{ act: 'cheer' }], sulk: () => [{ act: 'sulk' }],
};
// With a second hand to hold on
Object.assign(PLAY, {
  drill: (a, x) => [{ act: 'drill', points: x.points(a.points.slice(0, 4)) }, 'drilled'],
  unbolt: (a, x) => [{ act: 'undo', points: x.points(a.points.slice(0, 6), a.size) }, 'unscrewed'],
  tug: (a, x) => [{ act: 'check', points: x.points(a.points.slice(0, 3)) }, 'checked'],
  loosen: (a, x) => (a.points.length ? [{ act: 'undo', points: x.points(a.points.slice(0, 6), a.size) }, 'unscrewed'] : null),
  tighten: (a, x) => (a.points.length ? [{ act: 'bolt', points: x.points(a.points.slice(0, 6), a.size) }, 'fixed'] : null),
  lidOff: (a, x) => [{ act: 'press', at: x.point(x.heart()), wide: true }], lidOn: (a, x) => [{ act: 'press', at: x.point(x.heart()), wide: true }],
  unplug: (a, x) => (a.points.length ? [{ act: 'pullOut', points: x.points(a.points.slice(0, 4)) }, 'pulled'] : null),
});
for (const name of ['strap', 'mounts', 'tie', 'rub', 'stand', 'dress', 'mask']) PLAY[name] = (a, x) => [{ act: 'smoothOver', at: x.where(a), seconds: Math.max(0.6, a.seconds * 0.7) }, 'smoothed'];
// These still have no act of their own: a hand that pushes at the right place, or levers
for (const name of ['press', 'pin', 'shift', 'tip', 'remove']) PLAY[name] = (a, x) => [{ act: 'press', at: x.where(a), dir: a.dir ? x.way(a.dir) : undefined, seconds: Math.max(0.5, a.seconds * 0.6) }, 'pressed'];
for (const name of ['cutSeam', 'pry', 'pull', 'unstrap', 'unpin']) PLAY[name] = (a, x) => [{ act: 'pry', at: x.where(a), dir: a.points?.[0]?.dir ? x.way(a.points[0].dir) : undefined }];

const middle = (list) => [0, 1, 2].map((k) => list.reduce((s, p) => s + (p.at ?? p)[k], 0) / list.length);

// own: { <act>: (act, x, { who, control }) → [what, event, { <event>: fn }] }, for whoever has more to show than what is above. undefined: as above; null: unseen
export function player({ worker, point: onRobot, way: usualWay, spot, object = null, turn: usualTurn, frame = null, watch = null, metre = 0.001, stage, own = {} }) {
  const about = (point, way, turn) => { const x = {
    point, way, spot, object, turn, watch, metre,
    at: (other) => about(other.point ?? point, other.way ?? way, other.turn ?? turn),                  // the same somewhere else
    item: (key) => stage.view.items.get(idOf(key)) ?? stage.shown.get(key)?.of,
    link: (id) => stage.view.links.find((l) => l.id === id),
    size: (key) => { const s = x.item(key)?.size; return s ? size3(s, metre) : [0.08, 0.06, 0.04]; },
    heart: () => stage.view.heart,
    // where a piece lies now, if it is not on the robot
    lies: (key, from = null) => { const t = stage.shown.get(key), place = from ?? (t && !['robot', 'hands', 'trip'].includes(t.at) ? t.place ?? t.at : 'tray'); return spot(place, key).at; },
    on: (to, at) => (to && to !== 'robot' ? spot(to).at : point(at)),
    points: (list, size) => list.map((p) => ({ at: point(p.at), dir: way(p.dir ?? [0, 0, -1]), size: number(size, 4), length: p.length ?? 12 })),
    pair: (a) => (a.points?.length > 1 ? [point(a.points[0].at), point(a.points[1].at)] : x.edge(a)),
    where: (a) => {
      if (a.at && Array.isArray(a.at)) return point(a.at);
      if (typeof a.at === 'string') return spot(a.at).at;
      if (a.points?.length) return point(a.points[0].at);
      const item = x.item(a.key ?? a.keys?.[0] ?? a.ids?.[0] ?? a.items?.[0]);
      return point(item?.mid ?? x.heart());
    },
    edge: (a) => { const at = a.key || a.keys ? x.lies(a.key ?? a.keys[0]) : x.where(a), half = (x.size(a.key ?? a.keys?.[0])[0] || 0.08) / 2; return [[at[0] - half, at[1], at[2]], [at[0] + half, at[1], at[2]]]; },
    wheel: (id) => { const i = x.item(id); return { at: point(i.mid), r: (Math.max(...i.size) / 2) * metre }; },
    axis: (id) => { const s = x.item(id).size, d = [Math.abs(s[1] - s[2]), Math.abs(s[0] - s[2]), Math.abs(s[0] - s[1])], k = d.indexOf(Math.min(...d)); return way([0, 1, 2].map((i) => (i === k ? 1 : 0))); },
    colour: (key) => stage.shown.get(key)?.of.colours?.[0] ?? '#1d1e22',
  }; return x; };
  const usual = about(onRobot, usualWay, usualTurn);
  const jobs = new Map();       // who → the job of the crew that is played now

  return function perform(who, act, control) {
    const w = worker(who);
    if (!w) return false;
    if (jobs.has(who)) { jobs.delete(who); w.stop(); }
    if (!act) return false;
    const other = frame?.(act), x = other ? about(other.point, other.way, other.turn) : usual;
    const mine = own[act.act]?.(act, x, { who, control }), said = mine === undefined ? PLAY[act.act]?.(act, x) : mine;
    // something to pass the time with that has nothing to be done with: it is left out
    if (mine === null && control.job.do === 'idle') act.seconds = 0.05;
    if (!said) return false;
    w.plays = act.act;                                                    // what the stage calls it: a tool is kept at hand if more of that is to come
    const [what, event, more = {}] = said, job = w.do(clean(what));
    jobs.set(who, job);
    // whoever only passes the time takes the time it takes. quick: so many times quicker, when there is a lot of it
    if (control.job.do === 'idle') act.seconds = (job.def.seconds?.(job.act) ?? act.seconds) / (act.quick ?? 1);
    // the crew's own time for it, and how much quicker it has to be to be done when the stage has to be done with it
    const long = act.open ? 1 : (job.def.seconds?.(job.act) ?? 2) / Math.max(0.1, act.seconds);
    w.speed = Math.min(FASTEST, Math.max(SLOWEST, act.open ? 1 : long * control.speed));
    let hits = 0;
    const hit = (to) => { while (hits < Math.min(to, act.marks.length)) { hits++; control.hit(); } };
    // what it had to do before anybody stopped it counts; what is reported while it is being stopped does not
    const mineStill = (fn) => (e) => { if (jobs.get(who) === job) fn(e); };
    if (event) job.when(event, mineStill(({ index, k }) => hit(event === 'progress' ? Math.floor(k * act.marks.length + 0.05) : index == null ? act.marks.length : hits + 1)));
    for (const [name, fn] of Object.entries(more)) job.when(name, mineStill(fn));
    job.done.then(({ why }) => { if (jobs.get(who) !== job || why === 'stopped') return; jobs.delete(who); control.done(); });
    return true;
  };
}

// Leaves out what is not there, so that the crew uses its own idea of it
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

// How long an act is when the crew plays it. acts: ACTS of the crew, which takes its time over a screw; at `brisk` times its usual pace it
// still looks calm. Give this to the stage as `timing`, so that what is planned is what the hands can do.
export function crewTiming(acts, brisk = 1.5) {
  const one = [1], as = (name, points) => acts[name].seconds({ points }) / brisk;
  const OURS = {
    drill: (a) => as('drill', a.points.slice(0, 4)), unbolt: (a) => as('undo', a.points.slice(0, 6)), tug: (a) => as('check', a.points.slice(0, 3)), unplug: (a) => (a.points.length ? as('pullOut', a.points.slice(0, 4)) : 0),
    loosen: (a) => (a.points.length ? as('undo', a.points.slice(0, 6)) : 0), tighten: (a) => (a.points.length ? as('bolt', a.points.slice(0, 6)) : 0), lidOff: () => as('place') + 0.5, lidOn: () => as('place') + 0.5,
    weld: (a) => a.seconds + 0.6,
    tip: () => as('turnOver') + 0.7,                                       // the tool goes out of the hands first
    laydown: () => as('place'), place: () => as('place'), addTo: () => as('place'), pick: () => as('pick'), press: () => as('press'), belt: () => as('belt'), plug: () => as('plug'), setscrew: () => as('bolt', one), glue: () => as('glue', one),
    bolt: (a) => (a.way === 'all at once' ? as('press') : as('bolt', a.points)), solder: (a) => as('solder', Array(Math.min(3, a.conductors ?? 1)).fill(1)),
  };
  return (a) => (OURS[a.act] ? Math.max(a.seconds, OURS[a.act](a)) : null);
}
