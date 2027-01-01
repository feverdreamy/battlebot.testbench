// Long pushes that lead to nothing. Two machines lean on each other for ten seconds, the rotor of one runs, and it reaches past
// the other by a hand's breadth: whoever wrote the program cannot see that in a list of hits, because there were none. So the
// report says when, how long, at what angle and by how many millimetres. It only looks at the machines and never touches them:
// a fight goes the same way with and without it.
const EVERY = 0.5;          // s between two looks
const LONG = 5;             // s, a push that is worth a line
const CLOSE = 0.05;         // m between their outlines, at most, for two of 13.6 kg. This and BITE go with the weight (sim/scale.js)
const SLOW = 0.25;          // m/s, faster than that they are still going somewhere
const TURNING = 0.3;        // of its top speed: a rotor that stands still has another problem than its aim
const QUICK = 10;           // m/s at the tip: a crank that walks is no weapon
const BITE = 25;            // J, a hit after which it was no miss
const MOST = 2;             // lines for one side in one fight

const { hypot, atan2, abs, min, max, round } = Math;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const wrap = (deg) => ((deg + 180) % 360 + 360) % 360 - 180;

export class Pushing {
  constructor(bout) {
    this.bout = bout;
    this.scale = bout.judge?.scale ?? { L: 1, J: 1 };
    this.next = 0;
    this.since = [null, null];                                     // the push each side is in: { t, looks: [{ off, miss, id }] }
    this.found = [[], []];
    this.rotors = bout.machines.map((machine) => rotorsOf(machine.robot));
  }

  heard(event) {
    if (event.e === 'hit' && event.J >= BITE * this.scale.J && this.since[event.by]) this.since[event.by] = null;
  }

  look() {
    const { bout: { time, machines }, rotors } = this;
    if (time < this.next) return;
    this.next = time + EVERY;
    const near = together(machines, CLOSE * this.scale.L);
    machines.forEach((me, i) => {
      const turning = near ? rotors[i].filter(({ link }) => running(me, link)) : [];
      if (!turning.length) return this.ended(i, time);
      const push = this.since[i] ??= { t: time, looks: [] };
      if (time - push.t >= LONG / 2) push.looks.push({ off: bearing(me, machines[1 - i]), ...nearest(me, turning, machines[1 - i]) });
      return undefined;
    });
  }

  ended(i, time) {
    const push = this.since[i];
    this.since[i] = null;
    if (!push || time - push.t < LONG) return;
    const seen = push.looks.filter((look) => Number.isFinite(look.miss)).sort((a, b) => a.miss - b.miss);
    if (!seen.length) return;
    const middle = push.looks.map((look) => look.off).sort((a, b) => a - b)[push.looks.length >> 1];
    this.found[i].push({ t: push.t, s: time - push.t, off: middle, miss: seen[0].miss, id: seen[0].id });
  }

  // → for each side the longest pushes, the first one first, as lines for whoever built that machine
  told(names) {
    this.since.forEach((push, i) => this.ended(i, this.bout.time));
    return this.found.map((list, i) => [...list].sort((a, b) => b.s - a.s).slice(0, MOST).sort((a, b) => a.t - b.t).map((push) => inWords(push, names[1 - i])));
  }
}

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function inWords({ t, s, off, miss, id }, them) {
  const mm = round(miss * 1000), way = abs(off) < 8 ? 'straight ahead of you' : `${round(abs(off))} degrees to the ${off > 0 ? 'left' : 'right'} of your front`;
  return `${clock(t)}, ${round(s)} s: you leaned on ${them}, which was ${way}, and ${id} ${mm < 2 ? 'touched it without biting' : `passed ${mm} mm from the nearest of it`}.`;
}

// ---- what is measured

// Driven rotors with teeth: [{ link, slabs: [{ r, from, to }] }], the space each swings through
const rotorsOf = (robot) => robot.links.filter((link) => link.type === 'spin' && !link.wheel && link.topRpm > 0)
  .map((link) => ({ link, slabs: (link.sweep?.slabs ?? []).filter((slab) => slab.teeth > 0 && slab.r * link.topRpm * 2 * Math.PI / 60 > QUICK) })).filter(({ slabs }) => slabs.length);

const running = (machine, link) => {
  const now = machine.links[link.index];
  return !!now?.spin && !now.loose && abs(machine.w[link.index]) > TURNING * link.topRpm * 2 * Math.PI / 60;
};

function together(machines, close) {
  const [a, b] = machines.map(({ frame }) => frame);
  if ([a, b].some(({ vel }) => hypot(...vel) > SLOW)) return false;
  const [dx, dy] = sub(b.com, a.com), away = hypot(dx, dy) || 1, dir = [dx / away, dy / away, 0];
  return away - machines[0].extent(dir) - machines[1].extent(dir.map((v) => -v)) < close;
}

// Degrees from the front of `me` to the other one, + = to its left
function bearing(me, them) {
  const front = me.robot.design?.driver?.front ?? 0, [dx, dy] = sub(them.frame.com, me.frame.com);
  return wrap((atan2(dy, dx) - me.heading()) * 180 / Math.PI - (me.up() < 0 ? -front : front));
}

// How far the teeth pass from the nearest part of the other one that is still on it
function nearest(me, rotors, them) {
  let best = { miss: Infinity, id: null };
  for (const { link, slabs } of rotors) {
    const { spin } = me.links[link.index], { c, axis } = spin.placed(), wide = max(...slabs.map((s) => hypot(s.r, max(abs(s.from), abs(s.to)))));
    for (const body of them.bodies) {
      if (body.loose) continue;
      const at = body.toLocal(c), a = body.dirToLocal(axis);
      for (const item of body.items) for (const hull of item.hulls) {
        if (hypot(...sub(hull.centre, at)) - hull.reach - wide >= best.miss) continue;
        for (const slab of slabs) {
          const miss = apart(slab, at, a, hull.points);
          if (miss < best.miss) best = { miss, id: link.id };
        }
      }
    }
  }
  return best;
}

// Distance between the round slab a tooth sweeps and a convex piece, both in the frame of the piece (GJK: the point nearest to
// the origin in the difference of the two, found by going from corner to corner)
export function apart({ r, from, to }, c, axis, points) {
  const far = (d) => {                                             // of slab minus piece, furthest along d
    const along = dot(d, axis), side = sub(d, axis.map((v) => v * along)), wide = hypot(...side), up = along > 0 ? to : from;
    let k = 0, most = -Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const s = -(points[i] * d[0] + points[i + 1] * d[1] + points[i + 2] * d[2]);
      if (s > most) { most = s; k = i; }
    }
    return [0, 1, 2].map((n) => c[n] + axis[n] * up + (wide > 1e-12 ? side[n] / wide * r : 0) - points[k + n]);
  };
  let corners = [far([1, 0, 0])], v = corners[0];
  for (let turn = 0; turn < 40; turn++) {
    const size = dot(v, v);
    if (size < 1e-10) return 0;
    const w = far(v.map((x) => -x));
    if (size - dot(v, w) < 1e-4 * size) break;                     // nothing lies nearer than that
    ({ v, corners } = closest([...corners, w]));
    if (corners.length === 4) return 0;                            // the origin is inside: they overlap
  }
  return hypot(...v);
}

// The point of a corner, edge, triangle or tetrahedron that is nearest to the origin, and the corners it takes
function closest(corners) {
  let best = null;
  for (let set = 1; set < 1 << corners.length; set++) {
    const some = corners.filter((_, k) => set & (1 << k)), share = shares(some);
    if (!share) continue;
    const v = [0, 1, 2].map((n) => some.reduce((sum, p, k) => sum + p[n] * share[k], 0)), size = dot(v, v);
    if (!best || size < best.size - 1e-15) best = { v, size, corners: some };
  }
  return best;
}

// Weights of the corners at the foot of the origin on the plane through them, or null when that lies outside of them
function shares(some) {
  const [o, ...rest] = some, n = rest.length;
  if (!n) return [1];
  const e = rest.map((p) => sub(p, o)), rows = e.map((a) => [...e.map((b) => dot(a, b)), -dot(a, o)]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (abs(rows[k][i]) > abs(rows[p][i])) p = k;
    [rows[i], rows[p]] = [rows[p], rows[i]];
    if (abs(rows[i][i]) < 1e-18) return null;
    for (let k = 0; k < n; k++) if (k !== i) { const f = rows[k][i] / rows[i][i]; for (let m = i; m <= n; m++) rows[k][m] -= f * rows[i][m]; }
  }
  const out = rows.map((row, i) => row[n] / row[i]), first = 1 - out.reduce((sum, x) => sum + x, 0);
  return min(first, ...out) < -1e-9 ? null : [first, ...out];
}

