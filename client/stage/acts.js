// The movements a job is made of, how long each takes when nobody hurries, and at which moment of it something changes.
//
// An act: { act, seconds, marks: [{ k, effects }], … what the hands need to know }
//   k        the moment, 0 … 1 of the act. Whoever plays the act calls hit(i) at the moment the eye sees it
//   effects  what then changes in shown.js. who: '*' stands for whoever does the job
// Every act has three lengths: [with care, brisk, when there is a lot to do]. The middle one leaves out the looking at things,
// the last one takes all bolts of a joint in one go with the four-spindle driver.
import { add, dot, far, middle, mul, sub, unit } from './read.js';

export const CARE = 0, BRISK = 1, RUSH = 2;

export const mark = (k, ...effects) => ({ k, effects });
export const act = (name, seconds, more = {}) => ({ act: name, seconds, marks: [], ...more });

const by = (detail, ...lengths) => lengths[detail];

export const goTo = (to, seconds) => act('goTo', seconds, { to });
export const look = (ids, detail, more = {}) => act('look', by(detail, 0.8, 0.35, 0), { ids, ...more });

export function pick(keys, from, detail, effects, more = {}) {
  const each = by(detail, 0.55, 0.4, 0.12), seconds = by(detail, 0.15, 0.1, 0.1) + each * keys.length;
  return act('pick', Math.min(seconds, by(detail, 6, 4, 1.6)), { keys, from, marks: spread(effects, 0.15, 0.95), ...more });
}

// One moment for each effect, evenly between two moments of the act
export const spread = (effects, from, to) => effects.map((e, i) => mark(effects.length > 1 ? from + ((to - from) * i) / (effects.length - 1) : (from + to) / 2, ...[e].flat()));

// Where a piece comes from when it goes to its place: a unit vector, the way back out of the machine
export function wayIn(view, item) {
  const out = sub(item.mid, view.heart), link = view.links[item.link];
  const round = ['bearing', 'shaft', 'hub', 'collar', 'pulley', 'gear', 'sprocket', 'wheel'].includes(item.kind);
  if (round) {                                                        // along its own axis: the way it is the same all round
    const s = item.size, axis = item.kind === 'shaft' ? s.indexOf(Math.max(...s)) : link && link.type !== 'frame' ? main(link.axis) : odd(s);
    const v = [0, 0, 0];
    v[axis] = Math.sign(out[axis]) || 1;
    return v;
  }
  const wall = wallSide(view, item);                                  // a wall comes from its side
  return wall ? [0, 1, 2].map((k) => (k === wall.axis ? wall.side : 0)) : [0, 0, 1];
}

// A plate that stands upright, away from the middle: { axis it is thin along, side, how far out }. null: it is none
export function wallSide(view, item) {
  const s = item.size, axis = s.indexOf(Math.min(...s)), out = item.mid[axis] - view.heart[axis];
  return item.own && s[axis] < 0.25 * Math.max(...s) && axis !== 2 && Math.abs(out) > 15 ? { axis, side: Math.sign(out), far: Math.abs(out) } : null;
}
const main = (axis) => axis.map(Math.abs).indexOf(Math.max(...axis.map(Math.abs)));
const odd = (s) => { const d = [Math.abs(s[1] - s[2]), Math.abs(s[0] - s[2]), Math.abs(s[0] - s[1])]; return d.indexOf(Math.min(...d)); };

export const heavy = (item) => item.long > 160 || item.mass > 1.2;

export function place(view, item, to, detail, effects) {
  const seconds = by(detail, 1.4, 0.9, 0.4) + (heavy(item) ? by(detail, 0.6, 0.3, 0.1) : 0);
  return act('place', seconds, { key: `item:${item.id}`, to, at: item.mid, from: wayIn(view, item), size: item.size, both: heavy(item), marks: [mark(0.8, ...effects)] });
}

// ---- fixing

// The order bolts go in: always the one furthest from those that are in already, as on a wheel, so that nothing pulls crooked
export function crosswise(bolts) {
  const left = [...bolts], out = [left.shift()];
  while (left.length) {
    let best = 0, most = -1;
    left.forEach((b, i) => {
      const d = Math.min(...out.slice(-2).map((o) => far(o.at, b.at)));
      if (d > most + 0.1) [best, most] = [i, d];
    });
    out.push(left.splice(best, 1)[0]);
  }
  return out.filter(Boolean);
}

const FIXING = {
  bolts(f, detail, from) {
    const points = crosswise(f.bolts).slice(from).map((b) => ({ at: b.at, dir: b.dir, length: b.length, nut: !!b.nut }));
    const large = +String(f.size ?? 'M4').slice(1) >= 8, all = detail === RUSH;
    const seconds = all ? 0.5 : by(detail, 0.4, 0.3) + points.length * by(detail, 0.7, 0.36) * (large ? 1.4 : 1);
    return act('bolt', seconds, { points, size: f.size, grade: f.grade, tool: points.some((p) => p.nut) || large ? 'wrench' : 'driver', way: all ? 'all at once' : 'one by one', count: points.length });
  },
  weld(f, detail) {
    const path = f.path ?? [f.at, add(f.at, [10, 0, 0])], long = path.reduce((s, p, i) => (i ? s + far(p, path[i - 1]) : 0), 0);
    return act('weld', Math.min(by(detail, 4.5, 2.2, 0.8), 0.6 + long / by(detail, 70, 160, 500)), { path, long, count: 1 });
  },
  glue: (f, detail) => act('glue', by(detail, 1.2, 0.7, 0.4), { at: f.at, dir: f.dir, count: 1 }),
  press: (f, detail) => act('press', by(detail, 1.1, 0.7, 0.4), { at: f.at, dir: f.dir, count: 1 }),
  clamp: (f, detail) => act('setscrew', by(detail, 0.9, 0.5, 0.3), { at: f.at, dir: f.dir, count: 1 }),
  strap: (f, detail, from) => act('strap', by(detail, 0.3, 0.2, 0.3) + (f.n - from) * by(detail, 0.4, 0.2, 0), { at: f.at, count: f.n - from }),
  rubber: (f, detail, from) => act('mounts', by(detail, 0.3, 0.2, 0.3) + (f.n - from) * by(detail, 0.3, 0.15, 0), { at: f.at, count: f.n - from }),
  pins: (f, detail, from) => act('pin', by(detail, 0.6, 0.45, 0.2) * (f.n - from), { points: f.path.slice(from).map((at) => ({ at })), count: f.n - from }),
};

const SEAM = 6;           // steps in which a weld is seen to grow

// f: a fixing of the model. from: how many of its bolts are in already. at, where: 'robot' or a jig
export function fasten(f, detail, { from = 0, at = 'robot', where = null, exists = false } = {}) {
  const key = `fix:${f.id}`, a = FIXING[f.type](f, detail, from), first = exists ? [] : [{ set: 'new', key, kind: 'fix', id: f.id, of: f, at, place: where }];
  const steps = f.type === 'weld' ? Array.from({ length: SEAM }, (_, i) => (i + 1) / SEAM) : Array.from({ length: a.count }, (_, i) => from + i + 1);
  const from0 = a.count > 1 || f.type === 'weld' ? 0.16 : 0.7;
  a.marks = steps.map((n, i) => mark(steps.length > 1 ? from0 + ((0.95 - from0) * i) / (steps.length - 1) : from0, ...(i ? [] : first), { set: 'fix', key, n }));
  return Object.assign(a, { fix: key, holds: [f.a, f.b] });
}

export function unfasten(thing, detail) {
  const f = thing.of, n = thing.n;
  const points = f.bolts.length ? f.bolts.slice(0, n).map((b) => ({ at: b.at, dir: b.dir })) : [{ at: f.at, dir: f.dir }];
  const name = { bolts: 'unbolt', weld: 'cutSeam', glue: 'pry', press: 'pull', clamp: 'unbolt', strap: 'unstrap', rubber: 'unstrap', pins: 'unpin' }[f.type];
  const seconds = Math.min(by(detail, 3, 1.4, 0.4), by(detail, 0.25, 0.2, 0.2) + points.length * by(detail, 0.35, 0.16, 0.05));
  return act(name, seconds, { points, size: f.size, fix: thing.key, marks: [mark(0.9, { set: 'gone', key: thing.key })] });
}

// ---- belts, wires

export function belt(loop, detail, effects) {
  const { path, width, type, driver, driven } = loop.of;
  return act('belt', by(detail, 2.4, 1.5, 0.7), { path, width, kind: type, driver, driven, at: middle(path), marks: [mark(0.75, ...effects)] });
}

const LAID = 5;           // steps in which a wire is seen to lie down

export function layWire(wire, detail) {
  const key = `wire:${wire.id}`, seconds = Math.min(by(detail, 3.2, 1.8, 0.45), by(detail, 0.7, 0.4, 0.25) + wire.long / by(detail, 260, 480, 2000));
  const steps = detail === RUSH ? [1] : Array.from({ length: LAID }, (_, i) => (i + 1) / LAID);
  return act('wire', seconds, { key, path: wire.of.path, od: wire.of.od, kind: wire.of.kind, long: wire.long, marks: spread(steps.map((k) => ({ set: 'laid', key, k })), 0.15, 0.98) });
}

export function tieDown(wire, detail) {
  const ties = wire.of.ties ?? [];
  return ties.length && detail < RUSH ? act('tie', Math.min(2, 0.2 + ties.length * by(detail, 0.3, 0.15)), { points: ties.map((at) => ({ at })) }) : null;
}

const SOLDERED = new Set(['solder']);
export function join(wire, i, detail, { live = false } = {}) {
  const end = wire.of.ends[i], port = i ? wire.of.to : wire.of.from, solder = SOLDERED.has(end.type), n = wire.of.conductors ?? 1;
  const seconds = solder ? by(detail, 0.5, 0.3, 0.2) + n * by(detail, 0.45, 0.25, 0.08) : by(detail, 0.6, 0.45, 0.2);
  return act(solder ? 'solder' : 'plug', seconds, {
    key: `wire:${wire.id}`, port, end: end.type, at: end.at, dir: end.dir, conductors: n, strain: !!end.strain, live,
    marks: [mark(0.8, { set: 'end', key: `wire:${wire.id}`, i, on: true })],
  });
}

// ---- taking a look at the whole list

export const secondsOf = (acts) => acts.reduce((sum, a) => sum + a.seconds, 0);
export const spotOf = (view, items) => ({ at: middle(items.map((i) => i.mid)), r: Math.max(60, ...items.map((i) => i.long * 0.7)) });
export const below = (dir) => dot(unit(dir), [0, 0, 1]) > 0.7;
export const outOf = (v, k) => mul(v, k);
