// A track: an endless rubber band round a sprocket and rollers.
//
//   band_l: { type: 'track', use: 'track_l', to: 'sprocket_l', by: ['r1', 'r2', 'r3', 'r4', 'idler_l'] }
//   `use` the band, an item of the design (component of kind 'track'); its `at` counts for nothing, it lies where the wheels are.
//   `to` the link of the sprocket (toothed itself, or turned by a motor that has the teeth on it, like final-digger-1t7), `by` everything
//   else inside the band: items on links of their own, or rollers in feet that are bolted to the frame. The last one is the idler:
//   when it goes, the band goes.
//
//   wrapTracks(b, { finishRaw, setPlace })   for robot.js, right after placeBetweenPins(b): gives each band its shape round its wheels
//   solveTrack(b, d, drive, link)            for SOLVERS in mechanics.js. Fills drive.circles [{ link, r, at, axis }] (m, as at rest),
//                                            thick, width (m), grip, maxN, plane { path, width } (mm, for the page, like that of a belt) and slack
//   bandPath(circles) → { path, length }     the outline of circles [[x, y, r], …] with a rope pulled round them
//
// Component: { kind: 'track', spec: { pitch, links, w, grip, breakN, cord }, shape: { thick (mm, without lugs), lug } }
//   cord: mm from its inside to the steel cords in it, which do not get longer. A turn of the sprocket is worth what they go. Left out: see bandOf()

const { PI, hypot, cos, sin, round, min, max, abs } = Math;
const CORD = 10;                           // mm, in a thick band. Both bands of the store are drawn with their inside so far under `r`
const SAG = 0.025;                         // of its length a band may be too long: the tensioner takes that up,
const TAKES_UP = 30;                       // and at least so many mm: any of them moves its idler by 15
const TIGHT = 0.002;

const sub = (a, b) => a.map((x, k) => x - b[k]);
const add = (a, b) => a.map((x, k) => x + b[k]);
const mul = (a, s) => a.map((x) => x * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / (hypot(...a) || 1));
const tidy = (x, d = 0) => Number(x.toFixed(d));

/** What a band is, from its row: mm and N. */
export function bandOf(item) {
  const { spec } = item, shape = item.component?.shape ?? item.shape ?? {}, pitch = spec.pitch ?? 48, t = spec.t ?? shape.thick ?? 24;
  return {
    pitch, length: spec.length ?? (spec.links ? spec.links * pitch : 0), w: spec.w, t, lug: spec.lug ?? shape.lug ?? 0, grip: spec.grip ?? 0.45, maxN: spec.breakN ?? spec.maxN ?? 40000,
    cord: spec.cord ?? shape.cord ?? min(CORD, t / 2),                        // a thin band has them in the middle of its rubber
  };
}

export function bandPath(circles, sides = 96) {
  const points = circles.flatMap(([x, y, r]) => Array.from({ length: sides }, (_, k) => [x + r * cos((2 * PI * k) / sides), y + r * sin((2 * PI * k) / sides)]));
  points.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const path = [...half(points), ...half([...points].reverse())];
  const length = path.reduce((s, p, k) => { const q = path[(k + 1) % path.length]; return s + hypot(q[0] - p[0], q[1] - p[1]); }, 0);
  return { path, length };
}

/** Radius on which the inside of the band runs, mm: rollers on their outside, a sprocket a little under its pitch circle. */
export function innerRadius(item, cord = CORD) {
  const { spec } = item;
  const pitch = spec.pd ? spec.pd / 2 : spec.teeth && spec.pitch ? (spec.teeth * spec.pitch) / (2 * PI) : null;
  if (pitch) return pitch - cord;
  return spec.radius ?? (spec.od ? spec.od / 2 : max(...item.size) / 2);
}

const middleOf = (item) => item.toWorld(item.axis?.at ?? [0, 0, 0]);

// The wheels of a band in its own plane: origin at the sprocket, u and v in the plane, n along the axles.
function wheelsOf(b, d) {
  const linkOf = (i) => i.design.link ?? (i.design.spin ? i.id : 'frame');
  const round = (i) => i.spec.teeth || i.spec.radius || i.spec.pd;
  const on = (id) => b.items.find((i) => i.id === id && round(i)) ?? b.items.find((i) => linkOf(i) === id && round(i));
  const turner = Object.values(b.design.drives ?? {}).find((x) => x && x !== d && x.to === d.to && x.from);
  const names = [d.to, ...(Array.isArray(d.by) ? d.by : [])], items = names.map((id, k) => on(id) ?? (k === 0 && turner ? b.items.find((i) => i.id === turner.from && i.spec.teeth) : null));
  const missing = names.filter((_, k) => !items[k]);
  if (missing.length || items.length < 2) return { missing, items };
  const axisOf = (i) => unit(i.dirWorld([0, 1, 0])), n = axisOf(items[0]);                     // whatever turns has its axle along its own Y
  const c0 = middleOf(items[0]);
  const flat = abs(n[2]) > 0.9 ? [1, 0, 0] : cross([0, 0, 1], n), u = unit(sub(flat, mul(n, dot(flat, n)))), v = cross(n, u);
  const places = items.map((i) => sub(middleOf(i), c0));
  return {
    items, n, u, v, c0, missing,
    centres: places.map((p) => [dot(p, u), dot(p, v)]),
    out: places.map((p) => dot(p, n)), bent: items.filter((i) => abs(dot(axisOf(i), n)) < 0.9998),
  };
}

export function wrapTracks(b, { finishRaw, setPlace }) {
  for (const [id, d] of Object.entries(b.design.drives ?? {})) {
    if (d?.type !== 'track') continue;
    const band = b.items.find((i) => i.id === d.use), w = wheelsOf(b, d);
    if (!band || band.kind !== 'track' || w.missing.length || !w.centres) continue;             // solveTrack says what is wrong
    const { t, lug, pitch, w: wide, cord } = bandOf(band);
    const circles = w.centres.map(([x, y], k) => [x, y, innerRadius(w.items[k], cord)]);
    band.line = null;
    band.pinned = true;
    band.wrapped = id;
    const place = asSold(band, w, circles);
    if (place) { setPlace(band, place); continue; }
    const key = `${band.use}|round|${circles.flat().map((x) => x.toFixed(1)).join(',')}`;
    band.raw = b.cached('raw', key, () => finishRaw({ ...band.raw, ...bandSolid(b.wasm, circles, { t, lug, w: wide, pitch }), tree: null, pieces: null, walls: null }, key));
    Object.assign(band, { ownFaces: band.raw.faces, size: band.raw.size });
    const r = [0, 1, 2].map((k) => [w.u[k], w.v[k], w.n[k]]);
    setPlace(band, { r, t: w.c0 });
  }
}

// Round a sprocket and an idler of the same size it lies as it does in the store, with its windows and steel cores: there it goes as
// it is, sprocket at its own -X. null: these wheels want another shape.
function asSold(band, w, circles) {
  const { r } = band.component?.shape ?? {}, [first, last] = [circles[0], circles.at(-1)], { length } = bandOf(band);
  if (!r || !length || !w.items[0].spec.teeth) return null;                      // windows are for teeth: without them it is drawn to fit its wheels
  if (abs(first[2] - (r - CORD)) > 3 || abs(last[2] - (r - CORD)) > 6) return null;
  const c = hypot(last[0] - first[0], last[1] - first[1]), own = (length - 2 * PI * r) / 2;
  if (abs(c - own) > 0.012 * length) return null;
  const dir = [(last[0] - first[0]) / c, (last[1] - first[1]) / c];
  if (circles.some(([x, y, q]) => abs((y - first[1]) * dir[0] - (x - first[0]) * dir[1]) + q > r - CORD + 6)) return null;
  const X = add(mul(w.u, dir[0]), mul(w.v, dir[1]));
  let Y = w.n, Z = cross(X, Y);
  if (Z[2] < 0) { Y = mul(Y, -1); Z = mul(Z, -1); }
  const middle = add(w.c0, add(mul(w.u, (first[0] + last[0]) / 2), mul(w.v, (first[1] + last[1]) / 2)));
  return { r: [0, 1, 2].map((k) => [X[k], Y[k], Z[k]]), t: middle };
}

/** The band as a solid with its lugs, in the plane of its wheels, and the boxes it is made of for collisions. */
export function bandSolid(wasm, circles, { t, lug = 0, w, pitch = 48 }) {
  const { CrossSection, Manifold } = wasm;
  const grown = (more) => bandPath(circles.map(([x, y, r]) => [x, y, r + more])).path;
  const outer = new CrossSection([grown(t)]), inner = new CrossSection([grown(0.3)]);
  const ring = outer.subtract(inner), body = ring.extrude(w, 0, 0, [1, 1], true);
  let solid = body;
  if (lug > 0) {
    const bars = alongPath(grown(t), 2 * pitch).map(({ p, angle }) => {
      const bar = Manifold.cube([0.9 * pitch, 2 * lug, 0.96 * w], true), turned = bar.rotate([0, 0, (angle * 180) / PI]), put = turned.translate([p[0], p[1], 0]);
      bar.delete();
      turned.delete();
      return put;
    });
    const all = Manifold.union([body, ...bars]), hole = inner.extrude(2 * w, 0, 0, [1, 1], true);
    solid = all.subtract(hole);
    for (const x of [...bars, all, hole, body]) x.delete();
  }
  for (const x of [outer, inner, ring]) x.delete();
  return { solid, hulls: pieces(grown(t + lug), grown(0), w) };
}

// Points every so many mm along a closed path, with the direction there.
function alongPath(path, step) {
  const total = path.reduce((s, p, k) => s + hypot(...sub(path[(k + 1) % path.length], p)), 0), n = max(6, round(total / step));
  const out = [];
  let k = 0, gone = 0;
  for (let i = 0; i < n; i++) {
    const want = ((i + 0.5) * total) / n;
    for (;;) {
      const a = path[k % path.length], b = path[(k + 1) % path.length], l = hypot(b[0] - a[0], b[1] - a[1]);
      if (gone + l >= want || k > 2 * path.length) {
        const f = l ? (want - gone) / l : 0;
        out.push({ p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) });
        break;
      }
      gone += l;
      k++;
    }
  }
  return out;
}

// Convex boxes round the loop: long ones on the straights, one for every quarter of a right angle in the bends.
function pieces(outer, inner, w) {
  const out = [], turn = (k) => { const a = outer[k % outer.length], b = outer[(k + 1) % outer.length]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  const nearest = (p) => inner.reduce((a, q) => (hypot(q[0] - p[0], q[1] - p[1]) < hypot(a[0] - p[0], a[1] - p[1]) ? q : a));
  let start = 0;
  for (let k = 1; k <= outer.length; k++) {
    const bend = abs(Math.atan2(sin(turn(k) - turn(start)), cos(turn(k) - turn(start))));
    if (k < outer.length && bend < 0.4) continue;
    const [a, b] = [outer[start], outer[k % outer.length]], mid = outer[floorMid(start, k) % outer.length];
    out.push([a, mid, b, nearest(b), nearest(a)].flatMap(([x, y]) => [[x, y, -w / 2], [x, y, w / 2]]));
    start = k;
  }
  return out;
}
const floorMid = (a, b) => Math.floor((a + b) / 2);

export function solveTrack(b, d, drive, link) {
  const wrong = (say) => { drive.works = false; b.report.warn(d.id, say, { rank: 40, dead: true, cause: `drive-${d.id}` }); };
  const band = b.items.find((i) => i.id === d.design.use), w = wheelsOf(b, d.design);
  if (!band || band.kind !== 'track') return wrong(`${d.id}: say which band with use: the id of a track, an item like track-rubber-230.`);
  if (w.missing.length) return wrong(`${d.id}: there is no ${w.missing.join(', ')}. to: the sprocket, by: every roller in the band, the idler last.`);
  if (w.items.length < 3) return wrong(`${d.id}: a band needs a sprocket, an idler and at least one roller between them: by: ['roller_1', …, 'idler'].`);
  if (link && abs(dot(unit(link.axis), w.n)) < 0.9998) {
    return wrong(`${d.id}: ${link.id} does not turn about the axle of ${w.items[0].id}. Give it links: { ${link.id}: { on: 'frame', type: 'spin', at: [${w.c0.map((x) => tidy(x, 1)).join(', ')}], axis: [${w.n.map((x) => tidy(x, 3)).join(', ')}] } }.`);
  }
  if (w.bent.length) return wrong(`${d.id}: the axle of ${w.bent[0].id} is not parallel to that of ${w.items[0].id}, so the band walks off.`);
  const { t, lug, pitch, length: has, w: wide, grip, maxN, cord } = bandOf(band), off = w.out.findIndex((x) => abs(x) > 0.1 * wide);
  if (off > 0) return wrong(`${d.id}: ${w.items[off].id} is ${tidy(abs(w.out[off]))} mm out of line with ${w.items[0].id}. All wheels of a band stand in one line.`);
  if (w.items[0].spec.pitch && pitch && w.items[0].spec.pitch !== pitch) {
    return wrong(`${d.id}: ${band.id} has a pitch of ${pitch} mm and ${w.items[0].id} ${w.items[0].spec.pitch}. They have to be the same.`);
  }
  const circles = w.centres.map(([x, y], k) => [x, y, innerRadius(w.items[k], cord) + cord]);
  const { path, length } = bandPath(circles), slack = has ? has / length - 1 : 0;
  const idler = w.items.at(-1);
  if (slack < -TIGHT) return wrong(`${d.id}: ${band.id} is ${tidy(has)} mm round and needs ${tidy(length)}. Move ${idler.id} ${tidy((length - has) / 2)} mm in.`);
  if (slack > SAG && has - length > TAKES_UP) return wrong(`${d.id}: ${band.id} hangs: ${tidy(has)} mm round, ${tidy(length)} of it taken up. Move ${idler.id} ${tidy((has - length) / 2)} mm out.`);
  const n = link && dot(link.axis, w.n) < 0 ? mul(w.n, -1) : w.n;                // the way round that its sprocket counts
  const linkOf = (item, k) => (k === 0 ? drive.to : item.link), inM = (p) => p.map((x) => tidy(x / 1000, 5));
  Object.assign(drive, {
    works: true, use: band.index, ratio: 1, eff: 0.96, slack: tidy(slack, 4), length: tidy(length, 1),
    by: w.items.slice(1).map((i) => i.link),
    circles: w.items.map((i, k) => ({ link: linkOf(i, k), item: i.index, r: tidy(innerRadius(i, cord) / 1000, 5), at: inM(middleOf(i)), axis: n.map((x) => tidy(x, 5)) })),
    thick: (t + lug) / 1000, cord: cord / 1000, width: wide / 1000, grip, maxN,
    plane: { path: path.map(([x, y]) => add(w.c0, add(mul(w.u, x), mul(w.v, y))).map((q) => tidy(q, 2))), width: wide },
  });
  for (const item of w.items) b.exempt(band, item);                             // teeth in its windows, rollers on its inside
  // What drives, stands and steers is the sprocket with its band: robot.links[k].track says so, r (m) is what a turn of it is worth.
  if (link) link.track = { item: band.index, r: tidy((innerRadius(w.items[0], cord) + cord) / 1000, 5) };
  for (const item of w.items) if (item.link > 0 && item.link !== drive.to) b.links[item.link].banded = true;
  hang(b, band, w, maxN);
  if (link && !link.drives?.length && !Object.values(b.design.drives).some((x) => x !== d.design && x?.to === d.design.to)) {
    b.report.warn(d.id, `${d.id}: nothing turns ${d.design.to}. A band only passes on what its sprocket gets.`, { rank: 60 });
  }
  return undefined;
}

// Nothing screws a band down. It stays on the machine because it goes round wheels that do: held by what carries the idler.
function hang(b, band, w, maxN) {
  const at = w.items.at(-1).middle, far = (i) => hypot(...[0, 1, 2].map((k) => max(i.box.min[k] - at[k], 0, at[k] - i.box.max[k])));
  const carrier = b.items.filter((i) => i !== band && i.link === band.link && !w.items.includes(i) && i.kind !== 'track').reduce((a, i) => (!a || far(i) < far(a) ? i : a), null);
  if (!carrier) return;
  // Sideways it slips off its wheels with what one run of it holds. In its own plane it lies on them: a blow presses it against every
  // one of them, rubber on steel, and none of that is pull in its cords. `path`: it is held at each of them (skeleton.js), `area` (mm2):
  // over all of its length, so that a blow in its middle does not pry it off like a plate on one bolt (loads.js).
  const span = max(...w.centres.map(([x, y]) => max(...w.centres.map(([p, q]) => hypot(p - x, q - y)))));
  b.addJoint({ a: band.index, b: carrier.index, type: 'round', n: 1, size: null, grade: null, at: [...at], bolts: [], shearN: maxN * w.items.length, tensileN: maxN, normal: [...w.n], path: w.items.map((i) => [...i.middle]), area: round(span * span), soft: 0, weakest: 'the band tears' });
}

