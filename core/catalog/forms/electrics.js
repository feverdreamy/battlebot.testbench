// Batteries, controllers, boards, switches and loose electronic parts.
// Origin: middle of the body, flat on XY, long side along X. Supply comes in at -X, load leaves at +X.
import {
  TINT, PHASES, circle, plate, spread, cylHull, boxHull, boundsOf,
} from '../kit.js';

const LEADS = { dc: [TINT.red, TINT.blackwire], battery: [TINT.red, TINT.blackwire], phase: PHASES,
  signal: [TINT.blackwire, TINT.red, TINT.white] };
const boxOf = (l, w, h) => [[-l / 2, -w / 2, -h / 2], [l / 2, w / 2, h / 2]];

// Bare pads or stubs of wire at one edge. side = -1 or 1 along X; rows run along Y.
function stub(k, { x, side, reach, y, z, od, n, type, pitch = od * 1.2 }) {
  const tints = LEADS[type];
  return Array.from({ length: n }, (_, i) => {
    const v = y + (i - (n - 1) / 2) * pitch;
    const end = x + side * reach;
    return [
      { solid: k.pipe([[x - side * od, v, z], [end - side * od * 0.8, v, z]], od / 2, 6), tint: tints[i % tints.length] },
      { solid: k.pipe([[end - side * od, v, z], [end, v, z]], od * 0.32, 5), tint: TINT.solder },
    ];
  }).flat();
}

const stubPads = ({ x, side, reach, y, z, od, n, pitch = od * 1.2 }) => Array.from({ length: n },
  (_, i) => [x + side * reach, y + (i - (n - 1) / 2) * pitch, z]);

const stubPort = (o) => ({
  type: o.type, pads: o.n, at: [o.x + o.side * o.reach, o.y, o.z], dir: [o.side, 0, 0], padsAt: stubPads(o),
});

// ---- batteries ----------------------------------------------------------------------------------

// Pouch cells stacked along Z in heat-shrink, main leads and balance plug at +X. s: { l, w, h, cells, lead, colour }
export const softpack = {
  tint: (s) => ({ main: { look: 'vinyl', colour: s.colour ?? '#1f2f6b' }, label: { look: 'vinyl', colour: '#e8e6df' },
    end: { look: 'vinyl', colour: '#d9a51e' }, plug: TINT.white }),
  main: (s) => ({ x: s.l / 2, side: 1, reach: Math.max(10, s.lead * 3.5), y: s.w * 0.18, z: s.h * 0.1, od: s.lead, n: 2,
    type: 'battery', pitch: Math.min(s.w * 0.4, s.lead * 1.6) }),
  build(k, s, t) {
    const n = Math.min(12, s.cells);
    const each = s.h / n;
    const y = s.w / 2;
    const dent = Math.min(1.2, each * 0.16);
    // Section across the pack: each cell bulges a little, the shrink-wrap dips between them.
    const right = [];
    for (let i = 0; i < n; i++) {
      const z = -s.h / 2 + i * each;
      right.push([y - (i ? dent : dent * 1.8), z], [y, z + each * 0.3], [y, z + each * 0.7]);
    }
    right.push([y - dent * 1.8, s.h / 2]);
    const outline = [...right, ...right.map(([a, b]) => [-a, b]).reverse()];
    const body = k.prism(outline, -s.l / 2 + 1.5, s.l / 2 - 1.5, { axis: 'x' });
    const ends = [-1, 1].map((side) => k.block([side < 0 ? -s.l / 2 : s.l / 2 - 1.6, -y * 0.92, -s.h * 0.44],
      [side < 0 ? -s.l / 2 + 1.6 : s.l / 2, y * 0.92, s.h * 0.44]));
    const label = k.block([-s.l * 0.32, -y * 0.72, s.h / 2 - 0.4], [s.l * 0.3, y * 0.72, s.h / 2 + 0.25]);
    const g = this.main(s);
    const pw = Math.min(s.w * 0.45, 3 + s.cells * 2.5);
    const px = s.l / 2 + g.reach * 0.75;
    const py = -s.w / 2 + pw / 2 + 1;
    const plug = k.block([px, py - pw / 2, g.z - 1.6], [px + 5, py + pw / 2, g.z + 3]);
    const ribbon = k.block([s.l / 2 - 1, py - pw * 0.38, g.z - 0.1], [px + 1, py + pw * 0.38, g.z + 1]);
    return [
      { solid: body, tint: t.main }, { solid: ends, tint: t.end }, { solid: label, tint: t.label },
      { solid: plug, tint: t.plug }, { solid: ribbon, tint: TINT.blackwire }, ...stub(k, g),
    ];
  },
  ports(s) { return { out: stubPort(this.main(s)) }; },
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, s.h))],
  box(s) {
    const g = this.main(s);
    return [[-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2 + Math.max(g.reach, g.reach * 0.75 + 5), s.w / 2, s.h / 2 + 0.25]];
  },
};

// Round cells standing or lying in any arrangement. s: { d, h, at: [[x,y,z]], axis, lead, links: [[i,j]] , wrap }
export const roundpack = {
  tint: (s) => ({ main: { look: 'vinyl', colour: s.colour ?? '#2c7a4b' }, cap: TINT.bright,
    strip: { look: 'steel-stainless', colour: '#b9bcbf' } }),
  bounds(s) {
    const half = [s.d / 2, s.d / 2, s.d / 2];
    half[{ x: 0, y: 1, z: 2 }[s.axis]] = s.h / 2;
    return boundsOf([s.at.flatMap((p) => boxHull(p.map((v, i) => v - half[i]), p.map((v, i) => v + half[i])))]);
  },
  main(s) {
    const [min, max] = this.bounds(s);
    return { x: max[0], side: 1, reach: Math.max(9, s.lead * 3.5), y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2,
      od: s.lead, n: 2, type: 'battery', pitch: s.lead * 1.7 };
  },
  build(k, s, t) {
    const n = s.at.length > 28 ? 6 : s.at.length > 14 ? 7 : s.at.length > 8 ? 9 : 14;
    const frame = { x: ([x, y, z]) => [y, z, x], y: ([x, y, z]) => [x, z, y], z: ([x, y, z]) => [x, y, z] }[s.axis];
    const cells = s.at.map((p) => {
      const [u, v, h] = frame(p);
      return k.rod(s.d / 2, h - s.h / 2 + 0.6, h + s.h / 2 - 0.6, { axis: s.axis, n, u, v });
    });
    // Strip covers the plus end of every cell but the last, and of those with their neighbour out of reach.
    const reach = (i) => i < s.at.length - 1 && Math.hypot(...s.at[i + 1].map((v, a) => v - s.at[i][a])) <= s.d * 1.12;
    const caps = s.at.map((p, i) => {
      if (reach(i)) return null;
      const [u, v, h] = frame(p);
      const up = i % 2 ? -1 : 1;
      return k.rod(s.d * 0.24, up > 0 ? h : h - s.h / 2, up > 0 ? h + s.h / 2 : h, { axis: s.axis, n: 6, u, v });
    }).filter(Boolean);
    // Nickel strip from cell to cell, alternating ends, the way a series pack is welded.
    const strips = s.at.slice(1).map((p, i) => {
      const [a, b] = [frame(s.at[i]), frame(p)];
      if (!reach(i)) return null;
      const z = i % 2 ? a[2] - s.h / 2 : a[2] + s.h / 2;
      const len = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      const [dx, dy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const w = s.d * 0.18;
      const quad = [[a[0] - dy * w, a[1] + dx * w], [a[0] + dy * w, a[1] - dx * w], [b[0] + dy * w, b[1] - dx * w],
        [b[0] - dy * w, b[1] + dx * w]];
      return k.prism(quad, z - (i % 2 ? 0.4 : 0.9), z + (i % 2 ? 0.9 : 0.4), { axis: s.axis });
    }).filter(Boolean);
    const pieces = [{ solid: cells, tint: t.main }, { solid: caps, tint: t.cap }];
    if (strips.length) pieces.push({ solid: strips, tint: t.strip });
    // Cells that stand apart are joined by a piece of cable.
    const far = s.at.slice(1).filter((p, i) => Math.hypot(...p.map((v, a) => v - s.at[i][a])) > s.d * 1.12);
    if (far.length) pieces.push({ solid: far.map((p) => k.pipe([s.at[s.at.indexOf(p) - 1], p], Math.max(1.2, s.lead * 0.4),
      6)), tint: TINT.blackwire });
    return [...pieces, ...stub(k, { ...this.main(s), x: this.main(s).x - 0.5, reach: this.main(s).reach + 0.5 }),
      ...this.root(k, s)];
  },
  // The leads start on a small insulating plate against the outermost cells.
  root(k, s) {
    const [min, max] = this.bounds(s);
    const g = this.main(s);
    const w = Math.min(max[1] - min[1], s.lead * 5);
    const h = Math.min(max[2] - min[2], s.lead * 3);
    return [{ solid: k.block([max[0] - s.d * 0.5, g.y - w / 2, g.z - h / 2], [max[0] + 0.8, g.y + w / 2, g.z + h / 2]),
      tint: TINT.pcbBlack }];
  },
  ports(s) { return { out: stubPort(this.main(s)) }; },
  hulls(s) {
    const [min, max] = this.bounds(s);
    if (s.at.length <= 3) return s.at.map((p) => {
      const [u, v, h] = { x: [p[1], p[2], p[0]], y: [p[0], p[2], p[1]], z: p }[s.axis];
      return cylHull(s.d / 2, h - s.h / 2, h + s.h / 2, { axis: s.axis, u, v });
    });
    return [boxHull(min, max)];
  },
  box(s) {
    const [min, max] = this.bounds(s);
    return [[min[0], min[1], min[2]], [this.main(s).x + this.main(s).reach, max[1], max[2]]];
  },
};

// Pouch cells anywhere: one brick here, two there, cable between them. The main leads leave the last cell.
// s: { l, w, h (one cell), at: [[x, y, z, degrees about Z]], lead, colour }
export const pouchpack = {
  tint: (s) => ({ main: { look: 'vinyl', colour: s.colour ?? '#1f2f6b' }, end: { look: 'vinyl', colour: '#d9a51e' } }),
  // Turns a point of a cell's own frame into the pack's.
  put([x, y, z, deg = 0], [u, v, h]) {
    const a = (deg * Math.PI) / 180;
    return [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a), z + h];
  },
  main(s) {
    const od = s.lead;
    return { x: s.l / 2, side: 1, reach: Math.max(10, od * 3.5), y: 0, z: 0, od, n: 2, type: 'battery',
      pitch: Math.min(s.w * 0.4, od * 1.6) };
  },
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const place = (solid, at) => k.move(k.turn(solid, 0, 0, at[3] ?? 0), at[0], at[1], at[2]);
    const bag = k.block([-x + 1, -y, -z], [x - 1, y, z], s.at.length > 8 ? 0 : Math.min(1.5, z * 0.5), 'x');
    const end = k.block([x - 1.5, -y * 0.92, -z * 0.8], [x, y * 0.92, z * 0.8]);
    const cells = s.at.map((at) => place(bag, at));
    const ends = s.at.map((at) => place(end, at));
    const links = s.at.slice(1).map((at, i) => {
      const before = s.at[i];
      const path = [this.put(before, [x - 3, -y * 0.5, 0]), this.put(before, [x + 3, -y * 0.5, 0]),
        this.put(at, [x + 3, y * 0.5, 0]), this.put(at, [x - 3, y * 0.5, 0])];
      return k.pipe(path, Math.max(0.8, Math.min(s.lead * 0.4, z * 0.8)), s.at.length > 8 ? 4 : 5);
    });
    const last = s.at.at(-1);
    const leads = stub(k, { ...this.main(s), x: x - 1, reach: this.main(s).reach + 1 }).map(({ solid, tint }) =>
      ({ solid: place(solid, last), tint }));
    return [{ solid: cells, tint: t.main }, { solid: ends, tint: t.end },
      ...(links.length ? [{ solid: links, tint: TINT.red }] : []), ...leads];
  },
  ports(s) {
    const port = stubPort(this.main(s));
    const last = s.at.at(-1);
    const dir = this.put([0, 0, 0, last[3] ?? 0], port.dir);
    return { out: { ...port, at: this.put(last, port.at), dir, padsAt: port.padsAt.map((p) => this.put(last, p)) } };
  },
  corners(s, at) {
    const pts = boxHull(...boxOf(s.l, s.w, s.h));
    return pts.map((p) => this.put(at, p));
  },
  // Neighbours in the chain share a hull, so that no pack has more than twelve.
  hulls(s) {
    const size = Math.ceil(s.at.length / 12);
    return Array.from({ length: Math.ceil(s.at.length / size) },
      (_, i) => s.at.slice(i * size, (i + 1) * size).flatMap((at) => this.corners(s, at)));
  },
  box(s) {
    const x = s.l / 2 + 3 + Math.max(0.8, s.lead * 0.4);
    const tips = s.at.slice(0, s.at.length > 1 ? undefined : 0).flatMap((at) =>
      [this.put(at, [x, s.w * 0.25, 0]), this.put(at, [x, -s.w * 0.25, 0])]);
    return boundsOf([[...s.at.flatMap((at) => this.corners(s, at)), ...tips, ...this.ports(s).out.padsAt]]);
  },
  rough: true,
};

// One bare pouch cell: foil bag with a sealed edge and two tabs at +X. s: { l, w, h }
export const pouch = {
  tint: () => ({ main: { look: 'aluminium', colour: '#b9bec4' }, plus: { look: 'aluminium', colour: null },
    minus: TINT.copper }),
  tab: (s) => ({ x: s.l / 2 + Math.max(6, s.l * 0.12), y: s.w * 0.24, w: Math.max(3, s.w * 0.2) }),
  build(k, s, t) {
    const bag = k.block([-s.l / 2 + 1, -s.w / 2 + 1.5, -s.h / 2], [s.l / 2 - s.l * 0.06, s.w / 2 - 1.5, s.h / 2],
      s.h * 0.35, 'x');
    const seal = k.block([-s.l / 2, -s.w / 2, -0.3], [s.l / 2, s.w / 2, 0.3]);
    const g = this.tab(s);
    const tab = (y) => k.block([s.l / 2 - 1, y - g.w / 2, -0.25], [g.x, y + g.w / 2, 0.25]);
    return [{ solid: [bag, seal], tint: t.main }, { solid: tab(g.y), tint: t.plus }, { solid: tab(-g.y), tint: t.minus }];
  },
  ports(s) {
    const g = this.tab(s);
    return { out: { type: 'battery', pads: 2, at: [g.x, 0, 0], dir: [1, 0, 0], padsAt: [[g.x, g.y, 0], [g.x, -g.y, 0]] } };
  },
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, s.h))],
  box(s) { return [[-s.l / 2, -s.w / 2, -s.h / 2], [this.tab(s).x, s.w / 2, s.h / 2]]; },
};

// ---- speed controllers in heat-shrink: finned heat sink on top, capacitors at the supply end ----
// s: { l, w, h, in: wire od, out: wire od, phases: 2|3, fins, caps, colour }

const escStubs = (s) => {
  const many = s.motors ?? 1;
  const out = Array.from({ length: many }, (_, i) => ({
    x: s.l / 2, side: 1, reach: Math.max(8, s.out * 3), y: ((i - (many - 1) / 2) * s.w) / many, z: -s.h * 0.12,
    od: s.out, n: s.phases ?? 3, type: 'phase', pitch: Math.min(s.out * 1.35, (s.w * 0.92) / many / (s.phases ?? 3)),
  }));
  return {
    supply: { x: -s.l / 2, side: -1, reach: Math.max(8, s.in * 3), y: -s.w * 0.14, z: -s.h * 0.12, od: s.in, n: 2, type: 'dc',
      pitch: Math.min(s.in * 1.5, s.w * 0.4) },
    signal: Array.from({ length: many }, (_, i) => ({
      x: -s.l / 2, side: -1, reach: 7, y: s.w * 0.36 - i * 4.6, z: -s.h * 0.2, od: 1.2, n: 3, type: 'signal', pitch: 1.3,
    })),
    out,
  };
};

export const shrinkesc = {
  tint: (s) => ({ main: { look: 'vinyl', colour: s.colour ?? '#17191d' },
    sink: { look: 'aluminium', colour: s.sinkColour ?? null }, label: { look: 'vinyl', colour: '#d8dade' },
    cap: { look: 'vinyl', colour: '#26303f' }, top: TINT.alu }),
  build(k, s, t) {
    const g = escStubs(s);
    const sinkH = s.fins ? s.h * 0.4 : 0;
    const top = s.h / 2 - sinkH;
    const body = k.block([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, top], Math.min(2, s.h * 0.2), 'x');
    const pieces = [{ solid: body, tint: t.main }];
    if (s.fins) {
      const w = s.w * 0.86;
      const step = w / (s.fins * 2 - 1);
      const comb = [[-w / 2, top - 0.5]];
      for (let i = 0; i < s.fins; i++) {
        const y = -w / 2 + i * 2 * step;
        if (i) comb.push([y, top + sinkH * 0.3]);
        comb.push([y, s.h / 2], [y + step, s.h / 2]);
        if (i < s.fins - 1) comb.push([y + step, top + sinkH * 0.3]);
      }
      comb.push([w / 2, top - 0.5]);
      pieces.push({ solid: k.prism(comb.reverse(), -s.l * 0.36, s.l * 0.4, { axis: 'x' }), tint: t.sink });
    } else pieces.push({ solid: k.block([-s.l * 0.3, -s.w * 0.34, top - 0.3], [s.l * 0.3, s.w * 0.34, top + 0.2]),
      tint: t.label });
    // Capacitors lie across the supply leads.
    const caps = s.caps ?? 0;
    const cd = Math.min(s.h * 0.62, (s.w * 0.9) / Math.max(1, caps));
    for (let i = 0; i < caps; i++) {
      const y = (i - (caps - 1) / 2) * cd * 1.06;
      const z = s.h * 0.16;
      pieces.push({ solid: k.rod(cd / 2, -s.l / 2 - cd * 1.1, -s.l / 2 + 1, { axis: 'x', n: 12, u: y, v: z }),
        tint: t.cap });
      pieces.push({ solid: k.rod(cd * 0.38, -s.l / 2 - cd * 1.1 - 0.3, -s.l / 2 - cd, { axis: 'x', n: 8, u: y, v: z }),
        tint: t.top });
    }
    return [...pieces, ...stub(k, g.supply), ...g.out.flatMap((o) => stub(k, o)), ...g.signal.flatMap((o) => stub(k, o))];
  },
  ports(s) {
    const g = escStubs(s);
    const out = { in: stubPort(g.supply) };
    g.out.forEach((o, i) => { out[i ? `motor${i + 1}` : 'motor'] = stubPort(o); });
    g.signal.forEach((o, i) => { out[i ? `signal${i + 1}` : 'signal'] = stubPort(o); });
    return out;
  },
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, s.h))],
  box(s) {
    const g = escStubs(s);
    const cd = s.caps ? Math.min(s.h * 0.62, (s.w * 0.9) / s.caps) : 0;
    const back = s.l / 2 + Math.max(g.supply.reach, cd * 1.1 + 0.3, 7);
    const top = s.fins ? s.h / 2 : s.h / 2 + 0.2;
    return [[-back, -s.w / 2, -s.h / 2], [s.l / 2 + g.out[0].reach, s.w / 2, Math.max(top, cd ? s.h * 0.16 + cd / 2 : 0)]];
  },
};

// ---- anything on a circuit board ----------------------------------------------------------------
/*
 * s: { l, w, t: board thickness, h: tallest part, colour,
 *      chips: [[x, y, l, w, h, tint?]], caps: [[x, y, d, h]], holes: [[x, y, d]],
 *      pads: { port: { type, at: [x, y], n, pitch, size, along: 'x'|'y', dir } },      tinned pads on the edge
 *      pins: { port: { type, at, n, pitch, dir } },                                       rows of header pins
 *      posts: { port: { type, at, n, pitch, d, dir } } }                                  threaded studs
 */
const along = (p, i) => {
  const off = (i - (p.n - 1) / 2) * p.pitch;
  return p.along === 'x' ? [p.at[0] + off, p.at[1]] : [p.at[0], p.at[1] + off];
};

const padSize = (p) => p.size ?? Math.min(5, p.pitch * 0.62);

// Height over everything that stands on it.
const boardHeight = (s) => s.t + Math.max(0.4, ...[
  ...(s.chips ?? []).map((c) => c[4]), ...(s.caps ?? []).map((c) => c[3] + 0.2),
  ...Object.values(s.pads ?? {}).map((p) => (padSize(p)) * 0.3 - 0.1),
  ...Object.values(s.pins ?? {}).map((p) => p.tall ?? 7), ...Object.values(s.posts ?? {}).map((p) => p.tall ?? p.d * 1.7),
]);

export const board = {
  tint: (s) => ({ main: { look: 'fibreglass', colour: s.colour ?? '#173f2c' }, chip: TINT.chip,
    cap: { look: 'vinyl', colour: '#26303f' }, pad: TINT.solder, pin: TINT.brass, shell: { look: 'abs', colour: '#1a1b1e' },
    copper: TINT.copper }),
  zs: (s) => ({ low: -boardHeight(s) / 2, top: -boardHeight(s) / 2 + s.t }),
  build(k, s, t) {
    const { low, top } = this.zs(s);
    const holes = (s.holes ?? []).map(([x, y, d]) => circle(d / 2, 8, x, y));
    const pieces = [{ solid: k.prism([plate(s.l, s.w, Math.min(1.5, s.w * 0.08)), ...holes], low, top, { axis: 'z' }),
      tint: t.main }];
    for (const [x, y, l, w, h, tint] of s.chips ?? []) {
      pieces.push({ solid: k.block([x - l / 2, y - w / 2, top - 0.1], [x + l / 2, y + w / 2, top + h]),
        tint: tint ? TINT[tint] : t.chip });
    }
    for (const [x, y, d, h] of s.caps ?? []) {
      pieces.push({ solid: k.rod(d / 2, top - 0.1, top + h, { axis: 'z', n: 12, u: x, v: y }), tint: t.cap });
      pieces.push({ solid: k.rod(d * 0.36, top + h - 0.5, top + h + 0.2, { axis: 'z', n: 8, u: x, v: y }), tint: TINT.alu });
    }
    const tin = [];
    for (const p of Object.values(s.pads ?? {})) {
      const size = padSize(p);
      for (let i = 0; i < p.n; i++) {
        const [x, y] = along(p, i);
        tin.push(k.lathe([[0, 0], [size * 0.56, 0], [size * 0.42, size * 0.18], [0, size * 0.3]], 6, 'z'));
        tin.push(k.move(tin.pop(), x, y, top - 0.1));
      }
    }
    if (tin.length) pieces.push({ solid: tin, tint: t.pad });
    const metal = [];
    for (const p of Object.values(s.pins ?? {})) {
      const span = (p.n - 1) * p.pitch + p.pitch;
      const [a, b] = p.along === 'x' ? [span / 2, p.pitch / 2] : [p.pitch / 2, span / 2];
      pieces.push({ solid: k.block([p.at[0] - a, p.at[1] - b, top - 0.1], [p.at[0] + a, p.at[1] + b, top + p.pitch * 0.9]),
        tint: t.shell });
      for (let i = 0; i < p.n; i++) {
        const [x, y] = along(p, i);
        metal.push(k.block([x - 0.32, y - 0.32, top + 1], [x + 0.32, y + 0.32, top + (p.tall ?? 7)]));
      }
    }
    if (metal.length) pieces.push({ solid: metal, tint: t.pin });
    const studs = [];
    for (const p of Object.values(s.posts ?? {})) {
      for (let i = 0; i < p.n; i++) {
        const [x, y] = along(p, i);
        studs.push(k.rod(p.d / 2, top - 0.1, top + (p.tall ?? p.d * 1.7), { axis: 'z', n: 8, u: x, v: y }));
        studs.push(k.rod(p.d * 0.95, top - 0.1, top + p.d * 0.7, { axis: 'z', n: 6, u: x, v: y }));
      }
    }
    if (studs.length) pieces.push({ solid: studs, tint: t.pin });
    return pieces;
  },
  ports(s) {
    const { top } = this.zs(s);
    const out = {};
    const put = (name, p, z) => {
      out[name] = { type: p.type, pads: p.n, at: [p.at[0], p.at[1], z], dir: p.dir ?? [1, 0, 0],
        padsAt: Array.from({ length: p.n }, (_, i) => [...along(p, i), z]) };
    };
    for (const [name, p] of Object.entries(s.pads ?? {})) put(name, p, top - 0.1 + (padSize(p)) * 0.3);
    for (const [name, p] of Object.entries(s.pins ?? {})) put(name, { dir: [0, 0, 1], ...p }, top + (p.tall ?? 7));
    for (const [name, p] of Object.entries(s.posts ?? {})) put(name, p, top + (p.tall ?? p.d * 1.7));
    return out;
  },
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, boardHeight(s)))],
  box: (s) => boxOf(s.l, s.w, boardHeight(s)),
};

// ---- plastic boxes with pin sockets: receivers --------------------------------------------------
// s: { l, w, h, ch, pitch }. Servo sockets along the +X face, supply socket beside them, aerial at -X.

export const receiver = {
  tint: (s) => ({ main: { look: 'abs', colour: s.colour ?? '#202226' }, label: { look: 'vinyl', colour: '#c7cbd1' },
    pin: TINT.brass, aerial: TINT.blackwire }),
  slot(s, i) { return -s.w / 2 + s.w * 0.08 + ((s.w * 0.84) / (s.ch + 1)) * (i + 0.5); },
  build(k, s, t) {
    const x = s.l / 2;
    const deep = Math.min(7, s.l * 0.2);
    const pitchY = (s.w * 0.84) / (s.ch + 1);
    const zs = [-1, 0, 1].map((i) => i * s.h * 0.24);
    const mouth = k.block([x - deep, -s.w * 0.44, -s.h * 0.38], [x + 1, s.w * 0.44, s.h * 0.38]);
    const shell = k.cut(k.block([-x, -s.w / 2, -s.h / 2], [x, s.w / 2, s.h / 2], Math.min(1.5, s.h * 0.15), 'x'), mouth);
    // more than 16 rows of three pins would be too heavy to draw: there each row is one piece
    const pins = [], rows = s.ch > 16 ? [[zs[0] - 0.3, zs[2] + 0.3]] : zs.map((z) => [z - 0.3, z + 0.3]);
    for (let i = 0; i <= s.ch; i++) for (const [from, to] of rows) {
      const y = this.slot(s, i);
      pins.push(k.block([x - deep - 0.5, y - pitchY * 0.14, from], [x, y + pitchY * 0.14, to]));
    }
    const label = k.block([-x * 0.7, -s.w * 0.36, s.h / 2 - 0.3], [x * 0.45, s.w * 0.36, s.h / 2 + 0.15]);
    const aerials = [-0.28, 0.28].map((f) => k.pipe([[-x + 1, s.w * f, 0], [-x - 9, s.w * f, 0],
      [-x - 9 - s.l * 0.25, s.w * f * 1.7, 4]], 0.7, 5));
    return [{ solid: shell, tint: t.main }, { solid: pins, tint: t.pin }, { solid: label, tint: t.label },
      { solid: aerials, tint: t.aerial }];
  },
  ports(s) {
    const out = {};
    for (let i = 0; i <= s.ch; i++) {
      const y = this.slot(s, i);
      const port = { type: 'signal', pads: 3, at: [s.l / 2, y, 0], dir: [1, 0, 0],
        padsAt: [-1, 0, 1].map((j) => [s.l / 2, y, j * s.h * 0.24]) };
      out[i === s.ch ? 'power' : `ch${i + 1}`] = port;
    }
    return out;
  },
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, s.h))],
  box: (s) => [[-s.l / 2 - 9 - s.l * 0.25 - 0.4, -Math.max(s.w / 2, s.w * 0.476 + 0.7), -s.h / 2],
    [s.l / 2, Math.max(s.w / 2, s.w * 0.476 + 0.7), Math.max(s.h / 2 + 0.15, 4.7)]],
};

// ---- switches, links, fuses ---------------------------------------------------------------------
// All of them pass both conductors through: + goes through the switch, - runs straight past it.

const through = (s) => ({
  in: { x: -s.l / 2, side: -1, reach: Math.max(7, s.lead * 2.5), y: 0, z: 0, od: s.lead, n: 2, type: 'dc',
    pitch: Math.max(s.lead * 1.3, s.w * 0.42) },
  out: { x: s.l / 2, side: 1, reach: Math.max(7, s.lead * 2.5), y: 0, z: 0, od: s.lead, n: 2, type: 'dc',
    pitch: Math.max(s.lead * 1.3, s.w * 0.42) },
});
const throughPorts = (s) => ({ in: stubPort(through(s).in), out: stubPort(through(s).out) });
const throughBox = (s, top) => {
  const g = through(s);
  return [[-s.l / 2 - g.in.reach, -s.w / 2, -s.h / 2], [s.l / 2 + g.out.reach, s.w / 2, top ?? s.h / 2]];
};

// Removable link: a plug with a loop of wire in it. Pull the loop and the robot is dead.
export const linkplug = {
  tint: () => ({ main: { look: 'nylon', colour: '#e8c21c' }, plug: { look: 'nylon', colour: '#d9b013' }, loop: TINT.red,
    pin: TINT.brass }),
  loopTop: (s) => s.h * 0.5 + s.h * 0.75 + s.lead * 2.6,
  build(k, s, t) {
    const socket = k.block([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h * 0.45], s.h * 0.16, 'x');
    const plug = k.block([-s.l * 0.3, -s.w * 0.44, s.h * 0.35], [s.l * 0.3, s.w * 0.44, s.h * 1.1], s.w * 0.12, 'z');
    const r = s.l * 0.2;
    const z = s.h * 1.1;
    const top = this.loopTop(s) - s.lead / 2;
    const path = [[-r, 0, z - 1], [-r, 0, z + (top - z) * 0.45], [-r * 0.6, 0, z + (top - z) * 0.88], [0, 0, top],
      [r * 0.6, 0, z + (top - z) * 0.88], [r, 0, z + (top - z) * 0.45], [r, 0, z - 1]];
    return [
      { solid: socket, tint: t.main }, { solid: plug, tint: t.plug }, { solid: k.pipe(path, s.lead / 2, 8), tint: t.loop },
      ...stub(k, through(s).in), ...stub(k, through(s).out),
    ];
  },
  ports: throughPorts,
  hulls(s) { return [boxHull([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h * 0.45]),
    boxHull([-s.l * 0.3, -s.w * 0.44, s.h * 0.45], [s.l * 0.3, s.w * 0.44, this.loopTop(s)])]; },
  box(s) { return throughBox(s, this.loopTop(s)); },
};

// Screw switch: turn an Allen key and a brass bridge clamps the two bars together.
export const screwswitch = {
  tint: (s) => ({ main: { look: 'delrin', colour: s.colour ?? '#1d1f23' }, bar: TINT.brass, screw: TINT.black }),
  top: (s) => s.h / 2 + s.h * 0.35,
  build(k, s, t) {
    const body = k.block([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h / 2], s.h * 0.14, 'x');
    const slot = k.block([-s.l * 0.34, -s.w * 0.26, s.h * 0.1], [s.l * 0.34, s.w * 0.26, s.h / 2 + 1]);
    const bar = k.block([-s.l * 0.3, -s.w * 0.2, s.h * 0.05], [s.l * 0.3, s.w * 0.2, s.h * 0.42]);
    const r = s.w * 0.24;
    const head = k.prism([circle(r, 14), circle(r * 0.5, 6)], s.h * 0.4, this.top(s), { axis: 'z' });
    const floor = k.rod(r * 0.8, s.h * 0.4, s.h * 0.55, { axis: 'z', n: 10 });
    return [{ solid: k.cut(body, slot), tint: t.main }, { solid: bar, tint: t.bar }, { solid: [head, floor], tint: t.screw },
      ...stub(k, through(s).in), ...stub(k, through(s).out)];
  },
  ports: throughPorts,
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, s.h))],
  box(s) { return throughBox(s, this.top(s)); },
};

// Battery isolator with a turning key on top.
export const keyswitch = {
  tint: () => ({ main: { look: 'abs', colour: '#24262b' }, key: { look: 'abs', colour: '#c3271e' }, stud: TINT.copper }),
  top: (s) => s.h * 0.5 + s.h * 0.75,
  build(k, s, t) {
    const R = s.w / 2;
    const base = k.rod(R, -s.h / 2, s.h * 0.3, { axis: 'z', n: 26 });
    const flange = k.prism([plate(s.l, s.w * 0.5, 3), circle(2.2, 6, -s.l * 0.42, 0), circle(2.2, 6, s.l * 0.42, 0)],
      -s.h / 2, -s.h / 2 + 3, { axis: 'z' });
    const neck = k.rod(R * 0.5, s.h * 0.2, s.h * 0.62, { axis: 'z', n: 18 });
    const key = k.block([-R * 0.95, -R * 0.2, s.h * 0.55], [R * 0.95, R * 0.2, this.top(s)], R * 0.14, 'z');
    return [{ solid: [base, flange, neck], tint: t.main }, { solid: key, tint: t.key }, ...stub(k, this.lead(s, -1)),
      ...stub(k, this.lead(s, 1))];
  },
  lead: (s, side) => ({ x: side * s.w * 0.42, side, reach: s.l / 2 - s.w * 0.42 + Math.max(8, s.lead * 2), y: 0,
    z: -s.h * 0.08, od: s.lead, n: 2, type: 'dc', pitch: s.lead * 1.6 }),
  ports(s) { return { in: stubPort(this.lead(s, -1)), out: stubPort(this.lead(s, 1)) }; },
  hulls(s) { return [cylHull(s.w / 2, -s.h / 2, s.h * 0.3, { axis: 'z' }),
    boxHull([-s.w * 0.475, -s.w * 0.1, s.h * 0.3], [s.w * 0.475, s.w * 0.1, this.top(s)])]; },
  box(s) { const x = s.w * 0.42 + this.lead(s, 1).reach; return [[-x, -s.w / 2, -s.h / 2], [x, s.w / 2, this.top(s)]]; },
};

// Bolt-down strip fuse in a holder with a clear window.
export const stripfuse = {
  tint: (s) => ({ main: { look: 'abs', colour: '#24262b' }, link: { look: 'brass', colour: '#c9ccd0' },
    window: { look: 'polycarbonate', colour: s.colour ?? '#d8842a' }, bolt: TINT.steel, bus: TINT.copper }),
  build(k, s, t) {
    const y = s.w * 0.22;
    const tray = k.block([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h * 0.05], 1.5, 'x');
    const strip = k.block([-s.l * 0.44, y - s.w * 0.13, s.h * 0.02], [s.l * 0.44, y + s.w * 0.13, s.h * 0.12]);
    const window = k.block([-s.l * 0.17, y - s.w * 0.2, s.h * 0.02], [s.l * 0.17, y + s.w * 0.2, s.h / 2], 1.2, 'x');
    const bus = k.block([-s.l * 0.44, -y - s.w * 0.09, s.h * 0.02], [s.l * 0.44, -y + s.w * 0.09, s.h * 0.12]);
    const nuts = [-1, 1].map((side) => k.rod(s.w * 0.12, 0, s.h * 0.34, { axis: 'z', n: 6, u: side * s.l * 0.33, v: y }));
    return [{ solid: tray, tint: t.main }, { solid: strip, tint: t.link }, { solid: window, tint: t.window },
      { solid: bus, tint: t.bus }, { solid: nuts, tint: t.bolt }, ...stub(k, this.lead(s, -1)), ...stub(k, this.lead(s, 1))];
  },
  lead: (s, side) => ({ ...through(s).out, x: side * s.l * 0.42, reach: s.l * 0.08 + Math.max(7, s.lead * 2.5), side,
    z: s.h * 0.07, pitch: s.w * 0.44 }),
  ports(s) { return { in: stubPort(this.lead(s, -1)), out: stubPort(this.lead(s, 1)) }; },
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, s.h))],
  box(s) { const x = s.l * 0.42 + this.lead(s, 1).reach; return [[-x, -s.w / 2, -s.h / 2], [x, s.w / 2, s.h / 2]]; },
};

// ---- lights -------------------------------------------------------------------------------------
export const lightbar = {
  tint: (s) => ({ main: { look: 'polycarbonate', colour: s.colour ?? '#ff3b2a' }, base: TINT.alu }),
  build(k, s, t) {
    const lens = k.prism([[-s.w / 2, -s.h * 0.2], [s.w / 2, -s.h * 0.2], [s.w * 0.42, s.h * 0.25], [s.w * 0.2, s.h / 2],
      [-s.w * 0.2, s.h / 2], [-s.w * 0.42, s.h * 0.25]], -s.l / 2, s.l / 2, { axis: 'x' });
    const base = k.block([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, -s.h * 0.15]);
    return [{ solid: lens, tint: t.main }, { solid: base, tint: t.base }, ...stub(k, this.lead(s))];
  },
  lead: (s) => ({ x: -s.l / 2, side: -1, reach: 7, y: 0, z: -s.h * 0.2, od: Math.min(1.4, s.h * 0.4), n: 2, type: 'dc' }),
  ports(s) { return { in: stubPort(this.lead(s)) }; },
  hulls: (s) => [boxHull(...boxOf(s.l, s.w, s.h))],
  box: (s) => [[-s.l / 2 - 7, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h / 2]],
};

// ---- loose parts --------------------------------------------------------------------------------

// Big relay in a can: two studs on top for the load, two thin leads for the coil.
export const contactor = {
  tint: () => ({ main: { look: 'abs', colour: '#26282d' }, can: TINT.bright, stud: TINT.copper, coil: TINT.blue }),
  build(k, s, t) {
    const R = s.w / 2;
    const [a, b] = [-s.h / 2, s.h / 2 - s.stud * 1.6];
    const can = k.rod(R * 0.96, a, b - s.h * 0.2, { axis: 'z', n: 26 });
    const cap = k.rod(R, b - s.h * 0.22, b, { axis: 'z', n: 26 });
    const wall = k.block([-R * 0.1, -R * 0.95, b - 1], [R * 0.1, R * 0.95, s.h / 2 - 1]);
    const feet = k.prism([plate(s.l, R * 0.7, 2), circle(2.5, 6, -s.l * 0.42, 0), circle(2.5, 6, s.l * 0.42, 0)], a, a + 2.5,
      { axis: 'z' });
    const studs = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const at = { axis: 'z', u: x * R * 0.52, v: y * R * 0.42 };
      studs.push(k.rod(s.stud / 2, b - 1, s.h / 2, { ...at, n: 8 }),
        k.rod(s.stud * 0.9, b - 1, b + s.stud * 0.7, { ...at, n: 6 }));
    }
    return [{ solid: [cap, wall], tint: t.main }, { solid: [can, feet], tint: t.can }, { solid: studs, tint: t.stud },
      ...stub(k, this.coil(s))];
  },
  coil: (s) => ({ x: -s.w * 0.4, side: -1, reach: s.l / 2 - s.w * 0.4 + 9, y: 0, z: -s.h * 0.2, od: 1.4, n: 2, type: 'signal',
    pitch: 2.4 }),
  ports(s) {
    const R = s.w / 2;
    const post = (x) => ({ type: 'dc', pads: 2, at: [x * R * 0.52, 0, s.h / 2], dir: [x, 0, 0],
      padsAt: [[x * R * 0.52, R * 0.42, s.h / 2], [x * R * 0.52, -R * 0.42, s.h / 2]] });
    return { in: post(-1), out: post(1), coil: stubPort(this.coil(s)) };
  },
  hulls: (s) => [cylHull(s.w / 2, -s.h / 2, s.h / 2, { axis: 'z' })],
  box: (s) => [[-s.l / 2 - 9, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h / 2]],
};

// Small parts with two or three legs. style: 'can' capacitor, 'tab' diode or transistor in a TO-220 case, 'block' resistor in a finned case, 'cube' relay
export const leaded = {
  tint: (s) => ({
    main: { can: { look: 'vinyl', colour: s.colour ?? '#25324a' }, tab: TINT.chip,
      block: { look: 'aluminium', colour: '#b98a2e' }, cube: { look: 'abs', colour: s.colour ?? '#1f4e9c' } }[s.style],
    metal: TINT.bright, leg: TINT.solder,
  }),
  legs: (s) => ({ x: s.l / 2, reach: Math.max(5, s.l * 0.25), r: Math.max(0.35, s.w * 0.03) }),
  // Each port is a set of legs: [[side, y], ...]
  plan: (s) => s.legs ?? { a: [[-1, 0]], b: [[1, 0]] },
  build(k, s, t) {
    const g = this.legs(s);
    const pieces = [];
    if (s.style === 'can') {
      pieces.push({ solid: k.rod(s.h / 2, -s.l / 2, s.l / 2 - 1, { axis: 'x', n: 20 }), tint: t.main });
      pieces.push({ solid: k.rod(s.h * 0.42, -s.l / 2 - 0.4, -s.l / 2 + 1, { axis: 'x', n: 14 }), tint: t.metal });
      pieces.push({ solid: k.rod(s.h * 0.44, s.l / 2 - 1.5, s.l / 2, { axis: 'x', n: 16 }), tint: TINT.rubber });
    } else if (s.style === 'tab') {
      pieces.push({ solid: k.block([-s.l * 0.1, -s.w / 2, -s.h * 0.3], [s.l / 2, s.w / 2, s.h / 2]), tint: t.main });
      pieces.push({ solid: k.prism([plate(s.l, s.w, 1), circle(s.w * 0.18, 10, -s.l * 0.32, 0)], -s.h / 2, -s.h * 0.2,
        { axis: 'z' }), tint: t.metal });
    } else if (s.style === 'block') {
      const n = 5;
      const comb = [[-s.w / 2, -s.h / 2], [s.w / 2, -s.h / 2]];
      for (let i = n - 1; i >= 0; i--) {
        const y = -s.w * 0.36 + (i * s.w * 0.72) / (n - 1);
        comb.push([y + s.w * 0.05, 0], [y + s.w * 0.05, s.h / 2], [y - s.w * 0.05, s.h / 2], [y - s.w * 0.05, 0]);
      }
      pieces.push({ solid: k.prism(comb, -s.l / 2, s.l / 2, { axis: 'x' }), tint: t.main });
    } else {
      pieces.push({ solid: k.block([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h / 2], 1, 'z'), tint: t.main });
      pieces.push({ solid: k.block([-s.l * 0.35, -s.w * 0.35, s.h / 2 - 0.3], [s.l * 0.35, s.w * 0.35, s.h / 2 + 0.1]),
        tint: TINT.white });
    }
    const legs = Object.values(this.plan(s)).flat().map(([side, y]) =>
      k.pipe([[side * (g.x - 1), y * s.w, 0], [side * (g.x + g.reach), y * s.w, 0]], g.r, 5));
    pieces.push({ solid: legs, tint: t.leg });
    return pieces;
  },
  ports(s) {
    const g = this.legs(s);
    const out = {};
    for (const [name, legs] of Object.entries(this.plan(s))) {
      const pads = legs.map(([side, y]) => [side * (g.x + g.reach), y * s.w, 0]);
      const mid = pads.reduce((a, p) => a.map((v, i) => v + p[i] / pads.length), [0, 0, 0]);
      out[name] = { type: s.types?.[name] ?? 'dc', pads: pads.length, at: mid, dir: [legs[0][0], 0, 0], padsAt: pads };
    }
    return out;
  },
  hulls: (s) => [s.style === 'can' ? cylHull(s.h / 2, -s.l / 2, s.l / 2, { axis: 'x' }) : boxHull(...boxOf(s.l, s.w, s.h))],
  box(s) {
    const g = this.legs(s);
    const sides = Object.values(this.plan(s)).flat().map(([side]) => side);
    const lo = -s.l / 2 - (sides.includes(-1) ? g.reach : s.style === 'can' ? 0.4 : 0);
    const hi = s.l / 2 + (sides.includes(1) ? g.reach : 0);
    return [[lo, -s.w / 2, -s.h / 2], [hi, s.w / 2, s.h / 2 + (s.style === 'cube' ? 0.1 : 0)]];
  },
};

// Microswitch with a lever.
export const microswitch = {
  tint: (s) => ({ main: { look: 'abs', colour: s.colour ?? '#1b1c1f' }, lever: TINT.bright, tab: TINT.brass }),
  build(k, s, t) {
    const body = k.prism([plate(s.l, s.h * 0.8, 0.8, 0, -s.h * 0.1), circle(s.h * 0.13, 8, -s.l * 0.24, -s.h * 0.3),
      circle(s.h * 0.13, 8, s.l * 0.24, -s.h * 0.3)], -s.w / 2, s.w / 2);
    const lever = k.pipe([[-s.l * 0.38, 0, s.h * 0.28], [-s.l * 0.3, 0, s.h * 0.36], [s.l * 0.62, 0, s.h * 0.5 - 0.6]],
      0.6, 4);
    const tabs = this.tabs(s).map((x) => k.block([x - s.l * 0.05, -s.w * 0.18, -s.h * 0.5 - s.h * 0.35],
      [x + s.l * 0.05, s.w * 0.18, -s.h * 0.45]));
    return [{ solid: body, tint: t.main }, { solid: lever, tint: t.lever }, { solid: tabs, tint: t.tab }];
  },
  tabs: (s) => [-s.l * 0.36, 0, s.l * 0.36],
  ports(s) {
    const z = -s.h * 0.85;
    const tab = (x) => ({ type: 'dc', pads: 1, at: [x, 0, z], dir: [0, 0, -1], padsAt: [[x, 0, z]] });
    const [common, , contact] = this.tabs(s);
    return { in: tab(common), out: tab(contact) };
  },
  hulls: (s) => [boxHull([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h * 0.3])],
  box: (s) => [[-s.l / 2, -s.w / 2, -s.h * 0.85], [s.l * 0.62 + 0.1, s.w / 2, s.h * 0.5]],
};
