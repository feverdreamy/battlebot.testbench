// Belts and chains running on a robot, in place of makeLoop in client/look/loops.js: the same object, dressed like the display models.
//
//   makeLoop(loop, uses, wheels)     loop as in the model: { type, path (mm, closed), width, use } · uses: names that tell the pitch
//                                    wheels: [driver's part, driven part], as item.spec.part { entry, place }: without them nothing can
//                                      mesh
//   → { object, measure: { length }, radii, run(shift m, speed m/s, shutter s), dispose() }
//   radii { radius, small }          m, driven and driver where the belt runs. With these the wheels turn exactly as far as the belt runs
//
// Teeth sit in grooves and rollers in their seats, on both wheels and at any angle. The path is counted in teeth: on a wheel a tooth is
// as long as its groove is wide, and what the distance of the shafts leaves over is shared out along the two free runs, where half a
// tooth more or less in thirty is not seen.
import { BufferAttribute, InstancedMesh, Matrix4, Mesh, Object3D, Vector3 } from 'three';
import { PITCHES } from '../../core/catalog/formulas.js';
import { makeLoop as plainLoop } from '../look/loops.js';
import { levelFor } from './index.js';
import { Kit } from './kit.js';
import { stuffMaterial } from './stuff.js';
import { bent, Course, innerLink, outerLink, sectionOf, streaks, swing, unrolled } from './moving-bands.js';

const { PI, abs, atan2, cos, hypot, max, min, round, sin } = Math, TAU = 2 * PI;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function pitchNamed(loop, uses, wheels) {
  for (const w of wheels) if (PITCHES[w?.entry?.shape?.pitch]) return String(w.entry.shape.pitch);
  for (const w of wheels) if (w?.entry?.shape?.form === 'ribpulley') return 'pj';
  for (const use of [loop.use, ...uses]) for (const name of Object.keys(PITCHES)) if (use && new RegExp(`(^|[-#])${name}m?(-|$)`).test(use)) return name;
  return null;
}

// ---- where every tooth lies -------------------------------------------------------------------------------------

/** The path as arcs round the wheels and straight runs between them: exact at any length along it. The same use as Course */
class Track {
  constructor(arcs, normal) {
    this.normal = normal; this.frame = new Float64Array(9); this.parts = []; let s = 0;
    arcs.forEach((a, i) => {
      const next = arcs[(i + 1) % arcs.length], from = a.at(a.to), to = next.at(next.from), d = to.map((x, c) => x - from[c]),
        long = hypot(...d);
      a.s = s; s += a.r * (a.to - a.from); this.parts.push({ ...a, end: s }); a.leave = s;
      this.parts.push({ line: from, dir: d.map((x) => x / long), s, end: s + long }); s += long;
    });
    this.length = s;
  }

  look(s) {
    const { frame: f, normal: m, parts } = this, at = ((s % this.length) + this.length) % this.length,
      p = parts.find((q) => at <= q.end) ?? parts.at(-1);
    if (p.line) for (let c = 0; c < 3; c++) { f[3 + c] = p.dir[c]; f[c] = p.line[c] + p.dir[c] * (at - p.s); }
    else {
      const w = p.from + (at - p.s) / p.r, x = cos(w), y = sin(w);
      for (let c = 0; c < 3; c++) { f[c] = p.c[c] + p.r * (p.e[c] * x + p.g[c] * y); f[3 + c] = p.g[c] * x - p.e[c] * y; }
    }
    f[6] = f[4] * m[2] - f[5] * m[1]; f[7] = f[5] * m[0] - f[3] * m[2]; f[8] = f[3] * m[1] - f[4] * m[0];
    return f;
  }
}

/*
 * What the wheels say about a path: → { track, count, where(tooth) → mm along the track, teeth, radii }, or null when it does not run
 * round them. even: a chain has as many inner links as outer ones
 */
function meshed(path, wheels, even) {
  const course = new Course(path), m = course.normal, mid = [0, 1, 2].map((c) => path.reduce((n, p) => n + p[c], 0) / path.length);
  const n = path.length, arcs = wheels.map((w) => {
    const s = w?.entry?.shape, { place: q } = w ?? {}; if (!q || !s) return null;
    const deep = dot(mid, m), at = [q[9], q[10], q[11]], c = at.map((x, i) => x + m[i] * (deep - dot(at, m))),
      r = w.entry.spec.pd / 2 || s.d / 2;
    let e = [q[0], q[3], q[6]]; const lean = dot(e, m), l = hypot(...e.map((x, i) => x - m[i] * lean)); if (l < 0.5) return null;
    e = e.map((x, i) => (x - m[i] * lean) / l);             // towards groove 0
    const g = [m[1] * e[2] - m[2] * e[1], m[2] * e[0] - m[0] * e[2], m[0] * e[1] - m[1] * e[0]],
      on = path.map((p) => abs(hypot(...p.map((x, i) => x - c[i])) - r) < 0.12 + r * 0.004),
        first = on.findIndex((yes, i) => yes && !on[(i + n - 1) % n]);
    if (first < 0) return null; const angle = (i) => { const p = path[i % n].map((x, j) => x - c[j]); return atan2(dot(p, g), dot(p, e));
      };
    let last = first, turn = 0; while (on[(last + 1) % n] && last - first < n) { turn += (((angle(last + 1) - angle(last)) % TAU) + TAU) % TAU; last++; }
    if (turn > TAU || turn < 0.2) return null; const from = angle(first);
    return { c, e, g, r, teeth: s.teeth ?? 0, from, to: from + turn, first,
      at: (a) => c.map((x, i) => x + r * (e[i] * cos(a) + g[i] * sin(a))) };
  });
  if (arcs.length !== 2 || arcs.some((a) => !a)) return null;
  const [a, b] = arcs, track = new Track([a, b], m),
    // a chain is a polygon round its wheels: their radii are not quite as their teeth are, and it is the teeth that count
    radii = { radius: b.r / 1000, small: (a.teeth && b.teeth ? (b.r * a.teeth) / b.teeth : a.r) / 1000 };
    if (!a.teeth || !b.teeth) return { track, radii };
  const tooth = (w, angle) => (angle * w.teeth) / TAU, mm = a.pitch ?? (TAU * a.r) / a.teeth, there = b.s - a.leave,
    back = track.length - b.leave;
  // the free runs should hold this many teeth; which groove of the second wheel comes first, and how many teeth there are in all, has
  // to be whole
  const free = there / mm + back / mm, turned = tooth(a, a.to - a.from) + tooth(b, b.to - b.from),
    count = even ? 2 * round((free + turned) / 2) : round(free + turned),
      want = tooth(a, a.to) + there / mm + ((count - free - turned) * there) / (there + back),
    whole = round(want - tooth(b, b.from)), knots = [[tooth(a, a.from), a.s], [tooth(a, a.to), a.leave], [tooth(b, b.from) + whole, b.s],
      [tooth(b, b.to) + whole, b.leave], [tooth(a, a.from) + count, track.length]], start = knots[0][0];
  const where = (u) => {
    const v = start + ((((u - start) % count) + count) % count); let i = 1; while (i < 4 && v > knots[i][0]) i++;
    const [p, q] = [knots[i - 1], knots[i]]; return p[1] + ((q[1] - p[1]) * (v - p[0])) / (q[0] - p[0]);
  };
  // the wheels turn as the belt runs: teeth for each metre that the driven one's groove goes
  return { track, count, where, radii, perMetre: 1000 / ((TAU * b.r) / b.teeth) };
}

/** Nobody knows the wheels: teeth of nearly the right size, all the way round */
function spreadOut(path, mm, even) {
  const track = new Course(path), count = even ? 2 * round(track.length / mm / 2) : round(track.length / mm);
  return { track, count, where: (u) => (u / count) * track.length, radii: null, perMetre: 1000 / (track.length / count) };
}

// ---- drawing ----------------------------------------------------------------------------------------------------

/** What both have in common: it picks its level from the camera that draws it, and does nothing while nobody looks */
class Running {
  constructor(lay, middle) {
    Object.assign(this, { lay, levels: {}, level: null, state: [0, 0, 0], stale: true, measure: { length: lay.track.length / 1000 },
      radii: lay.radii });
    // not a Group: the renderer would never ask it for its level
    this.object = new Object3D(); this.object.name = 'loop';
    this.object.isLOD = true; this.object.autoUpdate = true; this.eye = new Vector3();
    this.object.update = (camera) => this.look(camera); this.spots = Array.from({ length: 12 }, (_, i) => {
      const f = lay.track.look((i / 12) * lay.track.length); return new Vector3(f[0], f[1], f[2]).multiplyScalar(0.001);
    });
    this.middle = middle;
  }

  look(camera) {
    this.eye.setFromMatrixPosition(camera.matrixWorld); this.object.worldToLocal(this.eye); let d = Infinity;
    for (const p of this.spots) d = min(d, p.distanceTo(this.eye)); d /= camera.zoom || 1;
    this.show(levelFor(0.01, max(0, d - 0.03), this.level) === 'near' ? 'near' : 'middle');
  }

  show(level) {
    if (level !== this.level) {
      this.object.clear(); this.level = level; this.stale = true;
      this.object.add(...(this.levels[level] ??= this.make(level)).meshes);
      this.object.updateMatrixWorld(true);                   // the renderer is past that when it asks for a level
    }
    if (this.stale) { this.stale = false; this.draw(this.levels[level], ...this.state); }
  }

  /** shift: m that it has run · speed m/s · for how many seconds the shutter is open */
  run(shift, speed = 0, seconds = 1 / 120) {
    const { count, perMetre = 1000 } = this.lay, u = shift * perMetre, mm = 1000 / perMetre, far = abs(speed) * seconds * perMetre,
      smear = min(1, max(0, far - 0.3) / 0.7), flap = min(0.7, abs(speed) * 0.03);
    // running so fast that no tooth can be told from the next, it looks the same in every picture, but for a little flutter
    this.state = [smear >= 1 ? 0 : count ? u % count : u, smear, flap * sin(shift * 40), mm]; this.stale = true;
  }

  dispose() { for (const l of Object.values(this.levels)) for (const m of l.meshes) l.free(m); this.levels = {}; this.object.clear(); }
}

const meshOf = (geometry) => {
  const mesh = new Mesh(geometry, stuffMaterial()); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'loop'; return mesh;
};

class Belt extends Running {
  constructor(lay, pitch, w) { super(lay); this.pitch = pitch; this.w = w; }

  make(level) {
    const { pitch, w, lay } = this, g = sectionOf(pitch), { track } = lay, long = track.length,
      name = g.slick ? `PJ  ${round(w / g.rib)} ribs`
      : `HTD ${g.mm}M  ${round(lay.count * g.mm)}-${w}`, steps = g.slick ? cuts(track, level === 'near' ? 0.09 : 0.2) : null, parts = [];
    const say = { say: name, every: max(70, name.length * 4.5 + 40) };
    if (g.slick) {                                           // ribs look the same all along: only what is printed on them moves
      parts.push([unrolled({ level, pitch, w, long, steps }), false]);
      if (level === 'near') parts.push([unrolled({ level, pitch, w, long, steps, ...say, only: 'print' }), true]);
    } else parts.push([unrolled({ level, pitch, w, teeth: lay.count, ...say }), true]);
    const where = g.slick ? (x) => x : (x) => lay.where(x / g.mm - 0.5), meshes = [], writes = [];
    for (const [kit, moves] of parts) {
      const piles = [...kit.piles.values()], { groups } = kit.finish({ dark: 0.8, keep: true });
      groups.forEach(({ geometry }, i) => {
        const at = geometry.attributes.position, to = new BufferAttribute(new Float32Array(at.count * 3), 3);
        geometry.setAttribute('normal', to);
        meshes.push(meshOf(geometry)); writes.push({ write: bent(piles[i], track, pitch, where), at, to, moves, done: false });
      });
    }
    return { meshes, writes, free: (m) => m.geometry.dispose() };
  }

  draw({ meshes, writes }, u, smear, flap) {
    const mm = sectionOf(this.pitch).mm;
    writes.forEach((w, i) => {
      if (!w.moves && w.done && w.flap === flap) return;
      w.write(w.at.array, w.to.array, this.lay.count ? u * mm : u, smear, flap); w.at.needsUpdate = w.to.needsUpdate = true;
      if (!w.done) { meshes[i].geometry.computeBoundingSphere(); meshes[i].geometry.boundingSphere.radius += 0.003; }
      w.done = true; w.flap = flap;
    });
  }
}

// Where a ribbed belt has to be able to bend: close together on the wheels, wide apart between them
function cuts(track, bend) {
  const out = []; for (const p of track.parts ?? [{ s: 0, end: track.length, r: 20, from: 0, to: track.length / 20 }]) {
    const n = p.line ? 6 : Math.ceil((p.to - p.from) / bend); for (let i = 0; i < n; i++) out.push(p.s + ((p.end - p.s) * i) / n);
  }
  return [...out, track.length];
}

const links = new Map();                                    // geometry of one link, for as long as the page lives
function linkOf(chain, which, level) {
  const key = `${chain} ${which} ${level}`; if (!links.has(key)) {
    const k = new Kit({ level }); if (which === 'inner') innerLink(k, chain); else outerLink(k, chain, { clip: which === 'clip' });
    links.set(key, k.finish().groups[0].geometry);
  }
  return links.get(key);
}

class Chain extends Running {
  constructor(lay, chain) { super(lay); this.chain = chain; this.mm = PITCHES[chain].mm; this.pins = new Float64Array(lay.count * 3); }

  make(level) {
    const { chain, lay } = this, half = lay.count / 2, material = stuffMaterial();
    const many = (which, n, how) => {
      const mesh = new InstancedMesh(linkOf(chain, which, how), material, n); mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = 'loop'; return mesh;
    };
    const k = new Kit({ level }); streaks(k, chain, lay.track);
    const blur = meshOf(k.finish().groups[0].geometry), rows = [many('inner', half, 'middle'), many('outer', half, 'middle')];
    if (level === 'near') rows.push(many('inner', half, 'near'), many('outer', half, 'near'), many('clip', 1, 'near'));
    return { meshes: [...rows, blur], rows, blur, free: (m) => { if (m === blur) m.geometry.dispose(); else m.dispose(); } };
  }

  draw({ rows, blur }, u, smear, flap) {
    const gone = smear > 0.85; blur.visible = gone; for (const r of rows) r.visible = !gone; if (gone) return;
    const { lay: { track, count, where }, pins, mm } = this, n = track.normal, e = new Matrix4().elements;
    for (let i = 0; i < count; i++) {
      const s = where(i + u), f = track.look(s), k = flap * swing(track, s);
      for (let c = 0; c < 3; c++) pins[i * 3 + c] = f[c] + f[6 + c] * k;
    }
    const eye = this.eye, last = rows.length > 2 ? count - 1 : -1; for (const r of rows) r.count = 0;
    for (let i = 0; i < count; i++) {
      const a = i * 3, b = ((i + 1) % count) * 3, x = pins[b] - pins[a], y = pins[b + 1] - pins[a + 1], z = pins[b + 2] - pins[a + 2],
        l = hypot(x, y, z);
      // along the chain it is as long as from pin to pin: a hair more or less than it should be, and no pin ever leaves its hole
      e[0] = x / mm; e[1] = y / mm; e[2] = z / mm; e[4] = n[0]; e[5] = n[1]; e[6] = n[2];
      e[8] = (y * n[2] - z * n[1]) / l; e[9] = (z * n[0] - x * n[2]) / l; e[10] = (x * n[1] - y * n[0]) / l;
      e[12] = pins[a] / 1000; e[13] = pins[a + 1] / 1000; e[14] = pins[a + 2] / 1000;
      // only what somebody has right in front of him gets its small roundings, and one link of all is the one it is joined with
      const by = last > 0 && hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z) < 0.28,
        r = rows[by && i === last ? 4 : (i % 2) + (by ? 2 : 0)];
      r.instanceMatrix.array.set(e, r.count++ * 16);
    }
    for (const r of rows) r.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------------------------

export function makeLoop(loop, uses = [], wheels = []) {
  const pitch = pitchNamed(loop, uses, wheels); if (!pitch) return plainLoop(loop, uses);
  const chain = loop.type === 'chain', p = PITCHES[pitch], lay = meshed(loop.path, wheels, chain) ?? spreadOut(loop.path, p.mm, chain);
  if (p.slick) { delete lay.count; lay.perMetre = 1000; }
  return chain ? new Chain(lay, pitch) : new Belt(lay, pitch, loop.width ?? 9);
}
