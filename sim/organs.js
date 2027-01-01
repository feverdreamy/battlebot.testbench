// What is inside a component, and where: the cells of a pack, the transistors of a controller, the bell and the leads of
// a motor, the plug of a link. A hit does its harm to what it reaches, so this is a matter of places, not of dice.
//
//   anatomyOf(def)   def: a compiled item. null for plain parts, wheels and other things without an inside
//     .organs        [{ id, name, role, n, port, pad, outside, shape, tough, hole }]
//     .own(q)        a point of the robot frame (mm) in the component's own frame, .place(q) the way back
//     .nearest(q)    { organ, gap } for a point in the robot frame, mm
//     .solids()      the same shapes as solids in the robot frame, made once
//
//   shape   ['box', lo, hi] or ['tube', axis, u, v, r0, r1, from, to] in the component's own frame, mm
//   tough   J of crushing the organ stands before it no longer does its work
//   hole    mm3 that may be cut out of it before the same happens
//   outside sticks out of the hull: a passing tooth can take it without touching the body
//
// Shapes follow the drawings in core/catalog/forms. What isn't known from there (home-made packs, test rigs) is laid
// out inside the bounding box in the same way.

import * as geometry from '../core/geometry.js';
import { COMPONENTS } from '../core/catalog.js';

const { min, max, hypot, PI } = Math;
const known = new WeakMap();

export function anatomyOf(def) {
  if (!known.has(def)) known.set(def, build(def));
  return known.get(def);
}

function build(def) {
  const lay = LAYOUTS[layoutOf(def)];
  if (!lay || def.sticker) return null;
  const frame = frameOf(def);
  const organs = lay(viewOf(def, frame)).filter(Boolean);
  if (!organs.length) return null;
  return new Anatomy(def, organs, frame);
}

/** Which plan it is built to: its role in the circuit, or that of the thing it says it is. */
function layoutOf({ kind, spec = {} }) {
  const said = `${spec.type ?? ''} ${spec.part ?? ''}`.toLowerCase();
  if (kind === 'switch') return spec.type === 'link' || (spec.removable && spec.type !== 'key') ? 'link' : 'board';
  if (kind === 'ram') return spec.kind === 'electric' ? 'gearmotor' : 'ram';
  if (kind === 'extra') return /capacitor/.test(said) ? 'whole' : /relay|mosfet|sensor|limit|slip|contactor|controller|gyro/.test(said) ? 'board' : null;
  return { bec: 'board', pdb: 'board', fuse: 'board', light: 'whole', controller: 'board', sensor: 'board', mcu: 'board' }[kind] ?? kind;
}

// ---------------------------------------------------------------------------------------------- frames

function frameOf(def) {
  const { place } = def;
  if (!place?.r || !place.t) {
    const { min: lo = [-10, -10, -10], max: hi = [10, 10, 10] } = def;
    return { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: lo.map((x, k) => (x + hi[k]) / 2) };
  }
  return { r: Array.isArray(place.r[0]) ? place.r.flat() : place.r, t: place.t };
}

const outwards = ({ r, t }, q) => [0, 1, 2].map((k) => r[3 * k] * q[0] + r[3 * k + 1] * q[1] + r[3 * k + 2] * q[2] + t[k]);
const inwards = ({ r, t }, p) => {
  const d = p.map((x, k) => x - t[k]);
  return [0, 1, 2].map((k) => r[k] * d[0] + r[3 + k] * d[1] + r[6 + k] * d[2]);
};

/** The component as the layouts see it: its drawing if it has one, its box, its ports and its toughness. */
function viewOf(def, frame) {
  const entry = COMPONENTS[def.use];
  const { min: lo = [-10, -10, -10], max: hi = [10, 10, 10] } = def;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => inwards(frame, [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]));
  const box = [[0, 1, 2].map((k) => min(...corners.map((c) => c[k]))), [0, 1, 2].map((k) => max(...corners.map((c) => c[k])))];
  return {
    s: entry?.shape ?? def.shape ?? null, box, spec: def.spec ?? {}, ports: def.ports ?? {},
    tough: max(def.tough ?? 20, 0.5), volume: max(def.volume ?? 1000, 10),
  };
}

// ---------------------------------------------------------------------------------------------- layouts

const box = (lo, hi) => ['box', lo.map((x, k) => min(x, hi[k])), hi.map((x, k) => max(x, lo[k]))];
const tube = (axis, u, v, r0, r1, from, to) => ['tube', axis, u, v, r0, r1, min(from, to), max(from, to)];

/** Share of the toughness of the whole that one organ has, and of its own volume that may go. */
const organ = (v, name, role, shape, share, gone = 0.12, more = {}) => {
  const hole = max(3, gone * volumeOf(shape));
  return { id: name, name, role, n: 0, shape, tough: max(0.3, share * v.tough), hole, ...more };
};

const LAYOUTS = {
  battery(v) {
    const { s, box: [lo, hi], spec, tough } = v;
    const series = max(1, spec.cells ?? Math.round((spec.volts ?? 11.1) / 3.7));
    const shapes = s?.form === 'roundpack' ? roundCells(s) : s?.form === 'pouchpack' ? pouches(s) : stacked(s, lo, hi, spec, series);
    const each = max(0.25, 1.5 / shapes.length) * tough;
    const hole = s?.form === 'roundpack' ? 60 : 25;                          // a steel can has to be opened, foil only nicked
    const cells = shapes.map((shape, k) => ({
      id: `cell ${(k % series) + 1}`, name: `cell ${(k % series) + 1}`, role: 'cell', n: k % series, shape, tough: each, hole,
    }));
    return [...cells, ...padsOf(v, 'the main leads')];
  },

  esc(v) {
    const { s, box: [lo, hi], spec } = v;
    if (s?.form !== 'shrinkesc') {
      const channels = max(1, spec.channels ?? 1);
      // Boards with several channels: a strip each along the board, the processor in the middle.
      const out = Array.from({ length: channels }, (_, k) => {
        const [x0, x1] = [0.15, 0.95].map((f) => lo[0] + f * (hi[0] - lo[0]));
        const y = (f) => lo[1] + (hi[1] - lo[1]) * f;
        return organ(v, channels > 1 ? `the transistors of channel ${k + 1}` : 'its transistors', 'fets', box([x0, y(k / channels), lo[2]], [x1, y((k + 1) / channels), hi[2]]), 0.5, 0.05, { n: k });
      });
      const c = lo.map((x, k) => (x + hi[k]) / 2), w = lo.map((x, k) => 0.14 * (hi[k] - x));
      return [organ(v, 'its processor', 'board', box([c[0] - w[0], c[1] - w[1], c[2] - w[2]], [c[0] + w[0], c[1] + w[1], hi[2]]), 0.35, 0.05), ...out, ...padsOf(v)];
    }
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const deck = -z + 0.45 * s.h;                       // logic below, transistors above it under the heat sink
    const cd = s.caps ? min(s.h * 0.62, (s.w * 0.9) / s.caps) : 0;
    return [
      organ(v, 'its board', 'board', box([-x, -y, -z], [x, y, deck]), 0.7, 0.04),
      organ(v, 'its transistors', 'fets', box([-0.3 * s.l, -y, deck], [x, y, z]), 0.9, 0.06),
      s.caps ? organ(v, 'its capacitors', 'caps', box([-x - 1.1 * cd, -y * 0.9, s.h * 0.16 - cd / 2], [-x + 2, y * 0.9, s.h * 0.16 + cd / 2]), 0.25, 0.1, { outside: true }) : null,
      ...padsOf(v),
    ];
  },

  receiver(v) {
    const { s, box: [lo, hi] } = v;
    const [x, y, z] = s ? [s.l / 2, s.w / 2, s.h / 2] : hi.map((h, k) => (h - lo[k]) / 2);
    const aerial = (side, k) => organ(v, `aerial ${k + 1}`, 'aerial',
      box([-x - 9 - 0.25 * 2 * x, side * y * 0.5 - 1.5, -1], [-x, side * y * 0.62 + 1.5, 4.5]), 0.12, 0.02, { n: k, outside: true });
    return [
      organ(v, 'its board', 'board', box([-x, -y, -z], [x - min(7, 0.4 * x), y, z]), 0.8, 0.04),
      ...(s ? [aerial(-1, 0), aerial(1, 1)] : []),
      ...padsOf(v),
    ];
  },

  link(v) {
    const { s, box: [lo, hi] } = v;
    if (s?.form === 'biglink') {                                               // posts on a base, the handle with its blade above them
      const top = lo[2] + 40;
      return [organ(v, 'its plug', 'plug', box([-0.4 * s.l, -0.4 * s.w, top], [0.4 * s.l, 0.4 * s.w, hi[2]]), 0.35, 0.02, { outside: true }), organ(v, 'its socket', 'contact', box(lo, [hi[0], hi[1], top]), 1, 0.12), ...padsOf(v)];
    }
    const f = s ?? { l: hi[0] - lo[0], w: hi[1] - lo[1], h: 0.4 * (hi[2] - lo[2]), lead: 3 };
    const top = s ? s.h * 1.25 + s.lead * 2.6 : hi[2];
    return [
      organ(v, 'its plug', 'plug', box([-0.3 * f.l, -0.44 * f.w, 0.45 * f.h], [0.3 * f.l, 0.44 * f.w, top]), 0.35, 0.02, { outside: true }),
      organ(v, 'its socket', 'contact', box([-f.l / 2, -f.w / 2, -f.h / 2], [f.l / 2, f.w / 2, 0.45 * f.h]), 1, 0.12),
      ...padsOf(v),
    ];
  },

  board(v) {
    const { box: [lo, hi] } = v;
    return [organ(v, 'its board', 'board', box(lo, hi), 1, 0.06), ...padsOf(v)];
  },

  whole(v) { return [organ(v, 'it', 'board', box(...v.box), 1, 0.15)]; },

  motor(v) {
    const { s } = v;
    const outrunner = s?.form === 'outrunner' || (!s && (v.spec.leads === 3 || v.spec.type === 'outrunner'));
    const f = roundMotor(v);
    if (outrunner) {
      const wall = max(1.2, 0.11 * f.r);
      const back = f.from + max(1.6, 0.1 * f.r) + max(1.5, 0.07 * (f.to - f.from));
      return [
        organ(v, 'its bell', 'bell', tube('y', f.u, f.v, f.r - 2.2 * wall, f.r, back, f.to), 0.45, 0.1),
        organ(v, 'its windings', 'windings', tube('y', f.u, f.v, 0, f.r - 2.2 * wall, back, f.to), 0.6, 0.02),
        organ(v, 'its base', 'bearing', tube('y', f.u, f.v, 0, f.r, f.from, back), 0.5, 0.2),
        ...padsOf(v, 'the leads'),
      ];
    }
    const brushed = (v.spec.type ?? '') === 'brushed' || s?.form === 'brushedcan';
    return canOf(v, f, brushed);
  },

  gearmotor(v) {
    const { s, box: [lo, hi], spec } = v;
    // The drive of a truck's wheel is drawn from the face between its motor and its gears.
    const f = s?.form === 'wheeldrive' ? { from: -s.lm, mid: 0, to: s.lg, r: s.dg / 2, rm: s.d / 2, v: 0 } : s?.lg ? { mid: (s.lm - s.lg) / 2, from: -(s.lg + s.lm) / 2, to: (s.lg + s.lm) / 2, r: s.d / 2, rm: s.dm / 2, v: s.off ? -s.off : 0 }
      : { mid: (lo[1] + hi[1]) / 2, from: lo[1], to: hi[1], r: (hi[2] - lo[2]) / 2, rm: 0.9 * (hi[2] - lo[2]) / 2, v: (lo[2] + hi[2]) / 2 };
    const gears = organ(v, 'its gearbox', 'gears', tube('y', 0, f.v, 0, f.r, f.mid, f.to), 0.6, 0.06);
    if (spec.type === 'brushless') {
      return [gears, organ(v, 'its bell', 'bell', tube('y', 0, f.v, 0.75 * f.rm, f.rm, f.from, f.mid), 0.3, 0.1),
        organ(v, 'its windings', 'windings', tube('y', 0, f.v, 0, 0.75 * f.rm, f.from, f.mid), 0.4, 0.02), ...padsOf(v, 'the leads')];
    }
    return [gears, ...canOf(v, { u: 0, v: f.v, r: f.rm, from: f.from, to: f.mid }, true)];
  },

  servo(v) {
    const { box: [lo, hi] } = v;
    const at = (f) => lo[1] + f * (hi[1] - lo[1]);
    return [
      organ(v, 'its gears', 'gears', box([lo[0], at(0.62), lo[2]], [hi[0], hi[1], hi[2]]), 0.6, 0.06),
      organ(v, 'its motor', 'windings', box([lo[0], at(0.15), lo[2]], [hi[0], at(0.62), hi[2]]), 0.7, 0.06),
      organ(v, 'its board', 'board', box(lo, [hi[0], at(0.15), hi[2]]), 0.3, 0.05),
      ...padsOf(v, 'its lead'),
    ];
  },

  tank(v) {
    const { s, box: [lo, hi] } = v;
    const r = s ? s.d / 2 : (hi[0] - lo[0]) / 2;
    const [a, b] = s ? [-s.length / 2, s.length / 2] : [lo[1], hi[1]];
    return [
      organ(v, 'its shell', 'shell', tube('y', 0, 0, max(0, r - 6), r, a, b), 1, 0, { hole: 1e9 }),       // see hurt.js: any hole leaks
      organ(v, 'its valve', 'neck', box([-r * 0.6, b, -r * 0.6], [hi[0], hi[1], r * 0.6]), 0.4, 0.15),
    ];
  },

  ram(v) {
    const { box: [lo, hi], s } = v;
    const r = s ? (s.od ?? s.bore * 1.18 ?? 30) / 2 : (hi[0] - lo[0]) / 2;
    const mid = lo[1] + 0.62 * (hi[1] - lo[1]);
    return [
      organ(v, 'its barrel', 'barrel', tube('y', 0, 0, 0, r, lo[1], mid), 0.7, 0.03),
      organ(v, 'its rod', 'rod', tube('y', 0, 0, 0, max(3, 0.4 * r), mid, hi[1]), 0.45, 0.4),
    ];
  },

  regulator(v) { return [organ(v, 'its body', 'gasbody', box(...v.box), 1, 0.05)]; },

  valve(v) {
    const { s, box: [lo, hi] } = v;
    const z = s ? s.h / 2 : lo[2] + 0.45 * (hi[2] - lo[2]);
    return [
      organ(v, 'its body', 'gasbody', box(lo, [hi[0], hi[1], z]), 1, 0.05),
      organ(v, 'its coil', 'coil', box([lo[0] * 0.5, lo[1], z], [hi[0] * 0.5, hi[1], hi[2]]), 0.35, 0.06),
    ];
  },
};

function canOf(v, f, brushed) {
  const brushes = f.from + 0.2 * (f.to - f.from);
  return [
    organ(v, brushed ? 'its brushes' : 'its end cap', brushed ? 'brushes' : 'bearing', tube('y', f.u, f.v, 0, f.r, f.from, brushes), 0.35, 0.08),
    organ(v, 'its can', 'can', tube('y', f.u, f.v, 0.82 * f.r, f.r, brushes, f.to), 0.7, 0.25),
    organ(v, 'its windings', 'windings', tube('y', f.u, f.v, 0, 0.82 * f.r, brushes, f.to), 0.8, 0.02),
    ...padsOf(v, 'the leads'),
  ];
}

function roundMotor({ s, box: [lo, hi] }) {
  if (s?.d && s?.l) return { u: 0, v: 0, r: s.d / 2, from: -s.l / 2, to: s.l / 2 };
  return { u: (lo[0] + hi[0]) / 2, v: (lo[2] + hi[2]) / 2, r: min(hi[0] - lo[0], hi[2] - lo[2]) / 2, from: lo[1], to: hi[1] };
}

/** Pouches on top of each other, in the order of their voltage. */
function stacked(s, lo, hi, spec, series) {
  const n = series * max(1, s?.form === 'softpack' ? 1 : spec.parallel ?? 1);
  const [a, b] = s?.l ? [[-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2 - 1.5, s.w / 2, s.h / 2]] : [lo, hi];
  const size = a.map((x, k) => b[k] - x);
  const thin = s?.l ? 2 : size.indexOf(min(...size));
  return Array.from({ length: n }, (_, i) => {
    const [p, q] = [[...a], [...b]];
    p[thin] = a[thin] + (size[thin] * i) / n;
    q[thin] = a[thin] + (size[thin] * (i + 1)) / n;
    return box(p, q);
  });
}

const roundCells = (s) => s.at.map((p) => {
  const [u, v, h] = { x: [p[1], p[2], p[0]], y: [p[0], p[2], p[1]], z: p }[s.axis];
  return tube(s.axis, u, v, 0, s.d / 2, h - s.h / 2, h + s.h / 2);
});

/** Cells that lie turned get the box round them. */
const pouches = (s) => s.at.map(([x, y, z, deg = 0]) => {
  const [c, d] = [Math.abs(Math.cos((deg * PI) / 180)), Math.abs(Math.sin((deg * PI) / 180))];
  const [hx, hy] = [(s.l * c + s.w * d) / 2, (s.l * d + s.w * c) / 2];
  return box([x - hx, y - hy, z - s.h / 2], [x + hx, y + hy, z + s.h / 2]);
});

/** Where wires end: a hit there takes the joint, and with it one wire or one phase. */
function padsOf({ ports, tough }, what = null) {
  const out = [];
  const big = Math.cbrt(max(1, tough / 60));                       // lugs grow with what they are on
  for (const [port, { type, at, pads = 1 }] of Object.entries(ports)) {
    if (!at || type === 'gas') continue;
    const r = type === 'signal' ? 2.5 : 4 * big;
    out.push({
      id: `pad ${port}`, name: what ?? `its joint for ${port}`, role: 'pad', n: 0, port, pads, outside: true,
      shape: box(at.map((x) => x - r), at.map((x) => x + r)), tough: type === 'signal' ? 0.6 : 3 * big ** 3, hole: type === 'signal' ? 6 : 25 * big ** 3,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- the thing itself

class Anatomy {
  constructor(def, organs, frame) {
    this.def = def;
    this.organs = organs;
    this.frame = frame;
    this.parts = null;
  }

  own(q) { return inwards(this.frame, q); }

  place(q) { return outwards(this.frame, q); }

  /** The organ a point is in, or else the nearest to it. Of two that both hold it, the smaller. */
  nearest(q) {
    const p = this.own(q);
    let best = null, least = Infinity;
    for (const o of this.organs) {
      const gap = gapTo(o.shape, p), rank = gap + 1e-6 * volumeOf(o.shape) ** (1 / 3);
      if (rank < least) { least = rank; best = { organ: o, gap }; }
    }
    return best;
  }

  middle(o) { return this.place(middleOf(o.shape)); }

  solids() { return (this.parts ??= this.organs.map((o) => solidOf(o.shape, this.frame))); }

  free() {
    this.parts?.forEach((x) => x.delete());
    this.parts = null;
    known.delete(this.def);
  }
}

export function gapTo(shape, p) {
  if (shape[0] === 'box') {
    const [, lo, hi] = shape;
    return hypot(...p.map((x, k) => max(lo[k] - x, 0, x - hi[k])));
  }
  const [, axis, u, v, r0, r1, from, to] = shape;
  const [a, b, h] = split(axis, p);
  const r = hypot(a - u, b - v);
  return hypot(max(r0 - r, 0, r - r1), max(from - h, 0, h - to));
}

const split = (axis, p) => (axis === 'x' ? [p[1], p[2], p[0]] : axis === 'y' ? [p[0], p[2], p[1]] : p);
const joinUp = (axis, [u, v, h]) => (axis === 'x' ? [h, u, v] : axis === 'y' ? [u, h, v] : [u, v, h]);

function middleOf(shape) {
  if (shape[0] === 'box') return shape[1].map((x, k) => (x + shape[2][k]) / 2);
  // The middle of a ring is in its hole: a place on it, then.
  const [, axis, u, v, r0, r1, from, to] = shape;
  return joinUp(axis, [u, v + (r0 > 0.05 * r1 ? (r0 + r1) / 2 : 0), (from + to) / 2]);
}

export function volumeOf(shape) {
  if (shape[0] === 'box') return shape[1].reduce((s, x, k) => s * max(shape[2][k] - x, 0.1), 1);
  const [, , , , r0, r1, from, to] = shape;
  return PI * (r1 * r1 - r0 * r0) * max(to - from, 0.1);
}

function solidOf(shape, { r, t }) {
  const { Manifold } = geometry.wasm();
  let raw;
  if (shape[0] === 'box') {
    const [, lo, hi] = shape;
    raw = Manifold.cube(hi.map((x, k) => max(x - lo[k], 0.1))).translate(lo);
  } else {
    const [, axis, u, v, r0, r1, from, to] = shape;
    raw = Manifold.cylinder(to - from, r1, r1, 20);
    if (r0 > 0.05 * r1) {
      const core = Manifold.cylinder(to - from + 2, r0, r0, 20).translate([0, 0, -1]);
      const ring = raw.subtract(core);
      raw.delete();
      core.delete();
      raw = ring;
    }
    // (u, v, h) → own frame: columns are where each of the three goes.
    const cols = [joinUp(axis, [1, 0, 0]), joinUp(axis, [0, 1, 0]), joinUp(axis, [0, 0, 1])];
    const o = joinUp(axis, [u, v, from]);
    const lain = raw.transform([...cols[0], 0, ...cols[1], 0, ...cols[2], 0, ...o, 1]);
    raw.delete();
    raw = lain;
  }
  const out = raw.transform([r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, ...t, 1]);
  raw.delete();
  return out;
}
