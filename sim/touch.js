// What the stiff cells of soft machines run into during the small steps of form.js: walls, each other, and their own kind.
//
//   new Touch()
//     .planes(s, planes, h, time, loose)    corners of all cells of a skeleton against planes that give nothing
//     .between(a, b)  .within(s)       which cells of two skeletons, or of one, may meet in this step of the engine
//     .push(pair, h, time)             corners of either cell inside the other, and edges that cross
//     .arrive(h, time)                 after all pairs: what has come in during this small step
//     .begin()  .forget()              a new step of the engine; everybody has gone stiff
//     .met                             what two machines pushed each other with since press.js asked last, by pair of cells
//     .heat  .held                     J that rubbing and the giving of the surfaces have taken; J in the surfaces as springs
//
// A place that touches keeps the face it came in by for as long as it is inside. If it could change to a nearer one
// halfway, it would come out with a push it never paid for. For the same reason only the way it came in through that face
// counts, not how deep it lies: what overlapped when the machines woke is free, and so is what slid in from the side. But a
// round thing that turns in a bore, or a bar that slides along another over the border of two cells, hands its load from
// one place to the next: what the old one held as a spring, the new one starts with.

import { Hull, STEP } from './world.js';
import { NEAR, openings, movedPoints } from './skeleton.js';
import { OWN } from './seams.js';

const TOUCH = 0.05;          // stiffness of one place that touches, as k h² / m, m: what it feels like to push there
const DAMP = 0.9;            // of that spring, in small steps: hard metal gives little back
const RUB = 0.35;            // friction of torn metal on metal
const GRIP = 0.3;            // of what would stop the sliding at once, at most, in one small step
const CROWD = 12;            // so many places on one cell may push as hard as that; more of them share it, or they would throw it about
const WAIT = 8;             // small steps at most that two cells far apart are not looked at
const DEEP = 0.05;           // m, a place further inside than this pushes no harder
const { abs, max, min, sqrt } = Math;

const M = new Float64Array(9), N = new Float64Array(9);

// Corners of one cell seen from another (see()): L, where they are there; D, how far each is in front of a face, a column for every
// face that somebody has asked about (column()): of a pair that touches it is a few of them, 32 times a step of the engine.
const sight = () => ({ L: new Float64Array(300), D: new Float64Array(6000), has: new Int32Array(64), now: 0, n: 0, nf: 0, faces: null });
const MINE = sight(), THEIRS = sight();

export class Touch {
  constructor() { this.known = new Map(); this.walls = new Map(); this.fresh = []; this.pots = new Map(); this.met = new Map(); this.count = 0; this.heat = 0; this.held = 0; }

  begin() { this.count++; this.first = true; }
  forget() { this.known.clear(); this.walls.clear(); this.met.clear(); }

  /** What a cell is made of outside is not what it was (a tyre has gone): what was pressed in there holds nothing any more. */
  slacken(s, c) {
    const none = (free) => { const n = free.length / 3; for (let k = n; k < 2 * n; k++) if (free[k] > 0) free[k] = 0; };
    for (const p of this.known.values()) if (p.mine && ((p.a === s && p.i === c) || (p.b === s && p.j === c))) { none(p.mine.free); none(p.theirs.free); }
    for (let e = 0; e < 8; e++) { const it = this.walls.get(s.name * 8192 + c * 8 + e); if (it) none(it.free); }
  }

  // --- walls ----------------------------------------------------------------------------------------------------------

  // floor: for the engine's body as a whole the floor is the engine's business. But a cell that hangs through is not where the
  // engine thinks it is, and what has torn off nobody else holds. Tyres have a floor of their own (tread.js), and what turns on
  // an axle is only held up: what it rubs with there is the engine's.
  planes(s, planes, h, time, floor = false) {
    const { x, r, v, w, m, cells } = s;
    for (const c of floor ? s.low : s.beside) {
      const k = 3 * c, q = 9 * c, cell = cells[c], loose = !s.inMain[c];
      if (floor ? !loose && (!s.soft || cell.skip || cell.tyre) : cell.skip) continue;
      const P = armsOf(cell), tyre = floor ? null : cell.tyre, turns = floor && !loose && !!cell.spin;
      for (let e = 0; e < planes.length; e++) {
        const { n: [nx, ny, nz], d } = planes[e];
        if (x[k] * nx + x[k + 1] * ny + x[k + 2] * nz - d > cell.reach) continue;
        const free = this.wallMemory(s.name * 8192 + c * 8 + (floor ? 7 : e), P.length / 3), light = 1 / m[c], heavy = 1 / s.i[c];
        for (let i = 0; i < P.length; i += 3) {
          const a = P[i], b = P[i + 1], g = P[i + 2];
          const rx = r[q] * a + r[q + 1] * b + r[q + 2] * g, ry = r[q + 3] * a + r[q + 4] * b + r[q + 5] * g, rz = r[q + 6] * a + r[q + 7] * b + r[q + 8] * g;
          const deep = d - (x[k] + rx) * nx - (x[k + 1] + ry) * ny - (x[k + 2] + rz) * nz;
          if (deep <= 0) { const j = i / 3, t = free.length / 3; free[j] = free[t + j] = free[2 * t + j] = -1; continue; }
          const sz = v[k + 2] + w[k] * ry - w[k + 1] * rx, sx = turns ? 0 : v[k] + w[k + 1] * rz - w[k + 2] * ry, sy = turns ? 0 : v[k + 1] + w[k + 2] * rx - w[k] * rz;
          const j = i / 3;
          if (free[j] < 0) free[j] = max(0, deep - camein(sx * nx + sy * ny + sz * nz, h));
          const by = this.beyond(free, j, deep, tyre);
          if (free[2 * free.length / 3 + j] < 0) free[2 * free.length / 3 + j] = share(s, c) / (h * h * (light + heavy * ((ry * nz - rz * ny) ** 2 + (rz * nx - rx * nz) ** 2 + (rx * ny - ry * nx) ** 2)));
          this.rub(s, c, null, 0, nx, ny, nz, by, sx, sy, sz, rx, ry, rz, 0, 0, 0, free[2 * free.length / 3 + j], h, time, tyre, free[j]);
        }
      }
    }
  }

  /** Which cells can reach the floor, and which a wall, within one step of the engine. */
  shore(s, walls, floor) {
    const { x, cells, n } = s, near = (planes) => {
      const out = [];
      for (let c = 0; c < n; c++) {
        const k = 3 * c, far = cells[c].reach + 0.05 + 2 * STEP * (abs(s.v[k]) + abs(s.v[k + 1]) + abs(s.v[k + 2]));
        if (planes.some(({ n: [a, b, g], d }) => x[k] * a + x[k + 1] * b + x[k + 2] * g - d < far)) out.push(c);
      }
      return out;
    };
    s.beside = near(walls);
    s.low = near(floor);
  }

  wallMemory(key, n) {
    let it = this.walls.get(key);
    if (!it) this.walls.set(key, it = { free: new Float64Array(3 * n).fill(-1), seen: this.count });
    if (it.seen < this.count - 1) it.free.fill(-1);
    it.seen = this.count;
    return it.free;
  }

  /**
   * The depth that counts. free[k]: how much of it does not. Between two steps of the engine a body is set down a hair
   * beside where we left it: in the first small step after that the depth goes on from what it was (second third of the
   * list). The last third is how stiff the place is: settled when it is touched, so that the spring gives back what it took.
   */
  beyond(free, k, deep, tyre) {
    const n = free.length / 3;
    if (this.first && free[n + k] >= 0) moveOver(free, k, deep, tyre);
    else if (deep < free[k]) free[k] = deep;
    return free[n + k] = deep - free[k];
  }

  // One place: n points out of what it is in. (rx ry rz) from the middle of the cell, (tx ty tz) from that of the other.
  rub(s, c, o, oc, nx, ny, nz, deep, vx, vy, vz, rx, ry, rz, tx, ty, tz, stiff, h, time, tyre = null, before = 0) {
    const vn = vx * nx + vy * ny + vz * nz, crowd = o ? max(s.had[c], o.had[oc]) : s.had[c];
    s.hits[c]++;
    if (o) o.hits[oc]++;
    // Rubber first, where there is some, and then the rim. before: what it was squashed by already when it came to us.
    const rim = tyre ? max(0, tyre.stop - before) : 0, hard = max(0, min(deep - rim, DEEP)), rubber = tyre ? min(deep, rim + DEEP) : 0, give = stiff * hard + (tyre ? tyre.k * rubber : 0);
    const F = max(0, give - (tyre && !hard ? tyre.c : stiff * DAMP * min(1, CROWD / crowd) * h) * vn);
    if (!(F > 0)) return;
    const ax = vx - vn * nx, ay = vy - vn * ny, az = vz - vn * nz, slide = sqrt(ax * ax + ay * ay + az * az);
    // How hard this place can be pushed along before it would slide the other way in the next small step.
    const light = 1 / s.m[c] + (rx * rx + ry * ry + rz * rz) / s.i[c] + (o ? 1 / o.m[oc] + (tx * tx + ty * ty + tz * tz) / o.i[oc] : 0);
    const R = slide > 1e-9 ? min(RUB * F, min(GRIP, 0.8 / crowd) * slide / (h * light)) / slide : 0;
    const fx = F * nx - R * ax, fy = F * ny - R * ay, fz = F * nz - R * az, k = 3 * c;
    // Of that what only takes: rubbing, and what the surface does not give back. What it takes is known when the step is done (move).
    const D = F - give, dx = D * nx - R * ax, dy = D * ny - R * ay, dz = D * nz - R * az, { fd, td } = s;
    s.f[k] += fx; s.f[k + 1] += fy; s.f[k + 2] += fz;
    s.t[k] += ry * fz - rz * fy; s.t[k + 1] += rz * fx - rx * fz; s.t[k + 2] += rx * fy - ry * fx;
    fd[k] += dx; fd[k + 1] += dy; fd[k + 2] += dz;
    td[k] += ry * dz - rz * dy; td[k + 1] += rz * dx - rx * dz; td[k + 2] += rx * dy - ry * dx;
    s.felt[c] = time;
    if (o) {
      const l = 3 * oc;
      o.f[l] -= fx; o.f[l + 1] -= fy; o.f[l + 2] -= fz;
      o.t[l] -= ty * fz - tz * fy; o.t[l + 1] -= tz * fx - tx * fz; o.t[l + 2] -= tx * fy - ty * fx;
      const { fd: gd, td: hd } = o;
      gd[l] -= dx; gd[l + 1] -= dy; gd[l + 2] -= dz;
      hd[l] -= ty * dz - tz * dy; hd[l + 1] -= tz * dx - tx * dz; hd[l + 2] -= tx * dy - ty * dx;
      o.felt[oc] = time;
    }
    if (o && o.machine !== s.machine && !s.cells[c].spin && !o.cells[oc].spin) this.note(s, c, o, oc, F * h, -vn, nx, ny, nz, rx, ry, rz);
    this.held += 0.5 * stiff * hard * hard + (tyre ? 0.5 * tyre.k * rubber * rubber : 0);
    if (tyre && vn < 0) tyre.hard -= h * stiff * hard * vn;
    if (o === s) return;                       // its own parts lying on each other keep nobody awake
    s.touched = time;
    if (o) o.touched = time;
  }

  // Two machines push each other here: with how many N s, which way and where, and how fast they came together at most, m/s.
  // An edge goes in by that (press.js). What turns has teeth, and they strike (contact.js).
  note(s, c, o, d, j, v, nx, ny, nz, rx, ry, rz) {
    const one = idOf(s, c), two = idOf(o, d), side = one < two ? 1 : -1, k = 3 * c, key = keyOf(one, two);
    let it = this.met.get(key);
    if (!it) this.met.set(key, it = { a: side > 0 ? [s, c] : [o, d], b: side > 0 ? [o, d] : [s, c], j: 0, v: 0, n: [0, 0, 0], p: [0, 0, 0] });
    it.j += j;
    if (v > it.v) it.v = v;
    it.n[0] += side * j * nx; it.n[1] += side * j * ny; it.n[2] += side * j * nz;
    it.p[0] += j * (s.x[k] + rx); it.p[1] += j * (s.x[k + 1] + ry); it.p[2] += j * (s.x[k + 2] + rz);
  }

  // --- who may meet -----------------------------------------------------------------------------------------------------

  /** Pairs of cells of two skeletons that can touch within one step of the engine. */
  between(a, b) {
    const out = [], P = boxesOf(a), Q = boxesOf(b);
    for (let i = 0; i < a.n; i++) for (let j = 0; j < b.n; j++) if (!a.cells[i].skip && !b.cells[j].skip && meet(P, i, Q, j, 0.05)) this.maybe(a, i, b, j, P, Q, out);
    return out;
  }

  /** The same within one machine: parts that nothing ties together, and what a torn seam held together. */
  within(s) {
    s.apart ??= strangers(s);
    let shut = 0;
    for (let e = 0; e < s.open.length; e++) shut += s.open[e] > 0;
    const parted = s.gone.length * 4096 - shut;
    if (parted !== s.parted) { s.parted = parted; s.also = partedPairs(s); }
    const P = boxesOf(s), out = [];
    const look = ([i, j, gap = 0]) => { if (s.strayedBy(i, j) > gap - 0.001 && meet(P, i, P, j, 0.05)) this.maybe(s, i, s, j, P, P, out); };
    s.apart.forEach(look);
    s.also.forEach(look);
    return out;
  }

  maybe(a, i, b, j, P, Q, out) {
    const by = closing(a, i, b, j);
    if (!meet(P, i, Q, j, by)) return;
    const mine = shapesOf(a, a.cells[i]), theirs = shapesOf(b, b.cells[j]);
    for (let k = 0; k < mine.length; k++) for (let l = 0; l < theirs.length; l++) {
      const pair = this.pairOf(a, i, b, j, mine[k], theirs[l], 16384 * k + l);
      if (!this.isApart(pair, by)) { pair.speed = (by - 0.001) / (1.5 * STEP) + 2; pair.wait = 0; out.push(pair); }
    }
  }

  pairOf(a, i, b, j, I, J, pieces) {
    const key = (a.name % 2048) * 2 ** 40 + (b.name % 2048) * 2 ** 28 + 16 * (i * 16384 + j) + pieces;
    let it = this.known.get(key);
    if (!it || it.a !== a || it.b !== b) {
      it = { a, i, b, j, I, J, side: 0, face: 0, seen: -1, near: false, mine: null, theirs: null };          // most never meet and need no memory
      this.known.set(key, it);
    }
    if (it.seen < this.count - 1 && it.near) { clear(it.mine); clear(it.theirs); it.near = false; }
    it.seen = this.count;
    return it;
  }

  /** Is there a face of either cell with the whole of the other further than `by` in front of it? */
  isApart(p, by) {
    relate(p);
    see(p.I, p.J, M, MINE);
    if (inFront(MINE, by)) return true;
    see(p.J, p.I, N, THEIRS);
    return inFront(THEIRS, by);
  }

  // --- pushing ------------------------------------------------------------------------------------------------------------

  push(p, h, time) {
    // So far apart that they cannot have met yet.
    if (p.wait > 0) { p.wait--; return; }
    relate(p);
    // Nearly always the face that parted them last time parts them still.
    if (p.side ? stillApart(p.I, p.J, M, p.face) : stillApart(p.J, p.I, N, p.face)) { if (p.near) this.part(p); p.wait = min(WAIT, Math.floor(0.7 * gap / (p.speed * h))); return; }
    // Corners of i seen from j, and how far each is in front of each face of j; and the other way round.
    see(p.I, p.J, M, MINE);
    if (inFront(MINE, 0)) { p.side = 1; p.face = widest(MINE); if (p.near) this.part(p); return; }
    see(p.J, p.I, N, THEIRS);
    if (inFront(THEIRS, 0)) { p.side = 0; p.face = widest(THEIRS); if (p.near) this.part(p); return; }
    const { a: s, b: o, i, j } = p;
    p.near = true;
    this.places(s, i, o, j, p.I, p.J, MINE, p.mine ??= memory(p.I), h, time);
    this.places(o, j, s, i, p.J, p.I, THEIRS, p.theirs ??= memory(p.J), h, time);
  }

  // They have come apart altogether.
  part(p) {
    const { a, i, b, j, I, J, mine, theirs } = p;
    for (const [s, c, o, d, F, mem] of [[a, i, b, j, J, mine], [b, j, a, i, I, theirs]]) for (let k = 0; k < mem.face.length; k++) if (mem.face[k] >= 0) this.leave(s, c, o, d, F, mem, k);
    p.near = false;
  }

  // A place is out again. What it still held as a spring waits for whoever takes over between these two parts.
  leave(s, c, o, d, { faces }, mem, k) {
    const { free } = mem, n = free.length / 3, by = free[n + k], stiff = free[2 * n + k];
    if (by > 0 && stiff > 0) {
      const f = 4 * mem.face[k], R = o.r, z = 9 * d, tyre = s === o ? null : both(s.cells[c].tyre, o.cells[d].tyre);
      const [one, two] = [idOf(s, c), idOf(o, d)], side = one < two ? 1 : -1, J = heldBy(by, by + free[k], stiff, tyre);
      let pot = this.pots.get(keyOf(one, two));
      if (!pot) this.pots.set(keyOf(one, two), pot = { J: 0, n: [0, 0, 0] });
      pot.J += J;
      for (let a = 0; a < 3; a++) pot.n[a] += J * side * (R[z + 3 * a] * faces[f] + R[z + 3 * a + 1] * faces[f + 1] + R[z + 3 * a + 2] * faces[f + 2]);
    }
    mem.face[k] = free[k] = free[n + k] = free[2 * n + k] = -1;
  }

  // Corners and edges of cell c of s in cell d of o. S: the corners seen from there. What has kept the last one out keeps the next
  // one out as well nearly always, so that face is asked first.
  places(s, c, o, d, C, F, S, mem, h, time) {
    const { arms, edges } = C, { faces } = F, { D, has, now, n, nf } = S;
    let door = 0;
    for (let k = 0; k < n; k++) {
      if (has[door] !== now) column(S, door);
      let out = D[door * n + k] > 0;
      for (let f = 0; f < nf && !out; f++) { if (has[f] !== now) column(S, f); if (D[f * n + k] > 0) { out = true; door = f; } }
      if (out) { if (mem.face[k] >= 0) this.leave(s, c, o, d, F, mem, k); continue; }
      const a = arms[3 * k], b = arms[3 * k + 1], g = arms[3 * k + 2];
      if (mem.face[k] < 0) this.enter(s, c, o, d, a, b, g, F, S, k, k, 0, 0, mem, k, h);
      else { const f = mem.face[k]; this.at(s, c, o, d, a, b, g, faces, 4 * f, -D[f * n + k], mem.free, k, h, time); }
    }
    // Edges that go right through while both their ends are outside: two bars that cross. The push acts in the middle of
    // what is inside.
    for (let e = 0; e < edges.length; e += 2) {
      const a = edges[e], b = edges[e + 1], q = n + e / 2;
      let t0 = 0, t1 = 1;
      if (has[door] !== now) column(S, door);
      if (D[door * n + a] >= 0 && D[door * n + b] >= 0) { t0 = 1; t1 = 0; }
      for (let f = 0; f < nf && t0 < t1; f++) {
        if (has[f] !== now) column(S, f);
        const x = D[f * n + a], y = D[f * n + b];
        if (x >= 0 && y >= 0) { t0 = 1; t1 = 0; door = f; } else if (x > 0) t0 = max(t0, x / (x - y)); else if (y > 0) t1 = min(t1, x / (x - y));
      }
      if (!(t1 > t0) || t0 === 0 || t1 === 1) { if (mem.face[q] >= 0) this.leave(s, c, o, d, F, mem, q); continue; }
      // It stays the same spot of the edge while that is inside. When it has slid out another takes over, pressed in as deep as
      // the last one was: a spot that wandered along a slanted edge would be lifted by nobody.
      const known = mem.face[q] >= 0, stays = known && mem.spot[e / 2] > t0 && mem.spot[e / 2] < t1, g = stays ? mem.spot[e / 2] : mem.spot[e / 2] = (t0 + t1) / 2;
      const u = 3 * a, v = 3 * b, lx = arms[u] + g * (arms[v] - arms[u]), ly = arms[u + 1] + g * (arms[v + 1] - arms[u + 1]), lz = arms[u + 2] + g * (arms[v + 2] - arms[u + 2]);
      if (!known) { this.enter(s, c, o, d, lx, ly, lz, F, S, a, b, g, C.long[e / 2], mem, q, h); continue; }
      const f = mem.face[q], x = D[f * n + a], deep = -(x + g * (D[f * n + b] - x));
      if (deep <= 0) { this.leave(s, c, o, d, F, mem, q); continue; }
      if (!stays) moveOver(mem.free, q, deep, s === o ? null : both(s.cells[c].tyre, o.cells[d].tyre));
      this.at(s, c, o, d, lx, ly, lz, faces, 4 * f, deep, mem.free, q, h, time);
    }
  }

  /**
   * Something has come in: a corner (from === to), or an edge that goes right through and is there at `part` between its ends.
   * Its way out is the face it has crossed last. When that is only where its cell ends and the next one of the same part
   * begins, or when it was inside before, it is the nearest that is a surface of the part.
   */
  enter(s, c, o, d, a, b, g, F, S, from, to, part, long, mem, k, h) {
    const { faces } = F, { D, has, now: at0, n, nf } = S, z = 9 * d, R = o.r, [vx, vy, vz] = speedAt(s, c, o, d, a, b, g);
    const ex = R[z] * vx + R[z + 3] * vy + R[z + 6] * vz, ey = R[z + 1] * vx + R[z + 4] * vy + R[z + 7] * vz, ez = R[z + 2] * vx + R[z + 5] * vy + R[z + 8] * vz;
    let last = -1, late = -1, near = -1, least = -Infinity;
    for (let f = 0; f < nf; f++) {
      if (has[f] !== at0) column(S, f);
      const x = D[f * n + from], y = D[f * n + to], now = x + part * (y - x);
      // The way out for an edge lies across it: a face it runs into head-on is not one.
      if (long && abs(y - x) / long >= 0.7) continue;
      const was = now - h * (faces[4 * f] * ex + faces[4 * f + 1] * ey + faces[4 * f + 2] * ez), at = was > 0 ? was / (was - now) : -1;
      if (at > late) { late = at; last = f; }
      if (now > least && !isInner(o, F, f)) { least = now; near = f; }
    }
    const f = last >= 0 && !isInner(o, F, last) ? last : near >= 0 ? near : last;
    if (f < 0) return;
    const x = D[f * n + from], deep = -(x + part * (D[f * n + to] - x));
    if (deep <= 0) return;
    mem.face[k] = f;
    this.fresh.push({ s, c, o, d, a, b, g, faces, f: 4 * f, deep, free: mem.free, k });
  }

  arrive(h, time) {
    for (const { s, c, o, d, a, b, g, faces, f, deep, free, k } of this.fresh) this.at(s, c, o, d, a, b, g, faces, f, deep, free, k, h, time);
    this.fresh.length = 0;
    if (this.pots.size) this.pots.clear();
  }

  // How much of its depth counts for a place that has just come in: the way it came, and what another one has left behind.
  takeOver(s, c, o, d, nx, ny, nz, came, deep, stiff, tyre) {
    if (!this.pots.size || deep <= came) return came;
    const one = idOf(s, c), two = idOf(o, d), pot = this.pots.get(keyOf(one, two)), side = one < two ? 1 : -1;
    if (!pot || !(pot.J > 0) || side * (pot.n[0] * nx + pot.n[1] * ny + pot.n[2] * nz) < 0.5 * Math.hypot(...pot.n)) return came;
    const J = pot.J + heldBy(came, deep, stiff, tyre), by = reach(J, deep, stiff, tyre);
    if (!(by > came)) return came;
    pot.J = max(0, J - heldBy(by, deep, stiff, tyre));
    return by;
  }

  at(s, c, o, d, a, b, g, faces, f, deep, free, k, h, time) {
    const { r, x, v, w } = s, { r: R, x: X, v: V, w: Q } = o, q = 9 * c, z = 9 * d, i = 3 * c, j = 3 * d;
    const rx = r[q] * a + r[q + 1] * b + r[q + 2] * g, ry = r[q + 3] * a + r[q + 4] * b + r[q + 5] * g, rz = r[q + 6] * a + r[q + 7] * b + r[q + 8] * g;
    const tx = rx + x[i] - X[j], ty = ry + x[i + 1] - X[j + 1], tz = rz + x[i + 2] - X[j + 2];
    const e = faces[f], l = faces[f + 1], m = faces[f + 2];
    const nx = R[z] * e + R[z + 1] * l + R[z + 2] * m, ny = R[z + 3] * e + R[z + 4] * l + R[z + 5] * m, nz = R[z + 6] * e + R[z + 7] * l + R[z + 8] * m;
    const vx = v[i] + w[i + 1] * rz - w[i + 2] * ry - V[j] - Q[j + 1] * tz + Q[j + 2] * ty, vy = v[i + 1] + w[i + 2] * rx - w[i] * rz - V[j + 1] - Q[j + 2] * tx + Q[j] * tz, vz = v[i + 2] + w[i] * ry - w[i + 1] * rx - V[j + 2] - Q[j] * ty + Q[j + 1] * tx;
    const tyre = s === o ? null : both(s.cells[c].tyre, o.cells[d].tyre), p = 2 * free.length / 3 + k;
    if (free[p] < 0) free[p] = min(share(s, c), share(o, d)) / (h * h * (1 / s.m[c] + 1 / o.m[d] + ((ry * nz - rz * ny) ** 2 + (rz * nx - rx * nz) ** 2 + (rx * ny - ry * nx) ** 2) / s.i[c] + ((ty * nz - tz * ny) ** 2 + (tz * nx - tx * nz) ** 2 + (tx * ny - ty * nx) ** 2) / o.i[d]));
    if (free[k] < 0) free[k] = max(0, deep - this.takeOver(s, c, o, d, nx, ny, nz, camein(vx * nx + vy * ny + vz * nz, h), deep, free[p], tyre));
    const by = this.beyond(free, k, deep, tyre);
    this.rub(s, c, o, d, nx, ny, nz, by, vx, vy, vz, rx, ry, rz, tx, ty, tz, free[p], h, time, tyre, free[k]);
  }
}

// ------------------------------------------------------------------------------------------------------------- shapes

// How deep something can have come in during one small step, at a speed of vn out of what it is in (m).
const camein = (vn, h) => max(0, -vn) * h + 1e-6;

// J in a place that is pressed in by `by` and lies `deep` inside, as rub() pushes.
function heldBy(by, deep, stiff, tyre) {
  const rim = tyre ? max(0, tyre.stop - deep + by) : 0, hard = max(0, min(by - rim, DEEP)), rubber = tyre ? min(by, rim + DEEP) : 0;
  return 0.5 * stiff * hard * hard + (tyre ? 0.5 * tyre.k * rubber * rubber : 0);
}

// The other way round: how far J press something in that lies `deep` inside. Over the rim first, or without one, and then with
// rubber alone.
function reach(J, deep, stiff, tyre) {
  const hard = tyre ? min(DEEP, max(0, deep - tyre.stop)) : min(DEEP, deep), by = sqrt(2 * J / (stiff + (tyre ? tyre.k : 0)));
  return !tyre || by < hard ? min(hard, by) : min(deep, sqrt(2 * max(0, J - 0.5 * stiff * hard * hard) / tyre.k));
}

// The same place, but it lies elsewhere all of a sudden: it holds what it held.
function moveOver(free, k, deep, tyre) {
  const n = free.length / 3, by = free[n + k];
  free[k] = max(0, deep - (tyre ? reach(heldBy(by, by + free[k], free[2 * n + k], tyre), deep, free[2 * n + k], tyre) : by));
}

const idOf = (s, c) => (s.name % 2048) * 8192 + (s.cells[c].item?.index ?? 8191), keyOf = (a, b) => (a < b ? a * 2 ** 24 + b : b * 2 ** 24 + a);

// How fast a spot of cell c goes against cell d, in the world.
function speedAt(s, c, o, d, a, b, g) {
  const { r, x, v, w } = s, { x: X, v: V, w: Q } = o, q = 9 * c, i = 3 * c, j = 3 * d;
  const rx = r[q] * a + r[q + 1] * b + r[q + 2] * g, ry = r[q + 3] * a + r[q + 4] * b + r[q + 5] * g, rz = r[q + 6] * a + r[q + 7] * b + r[q + 8] * g;
  const tx = rx + x[i] - X[j], ty = ry + x[i + 1] - X[j + 1], tz = rz + x[i + 2] - X[j + 2];
  return [v[i] + w[i + 1] * rz - w[i + 2] * ry - V[j] - Q[j + 1] * tz + Q[j + 2] * ty, v[i + 1] + w[i + 2] * rx - w[i] * rz - V[j + 1] - Q[j + 2] * tx + Q[j] * tz, v[i + 2] + w[i] * ry - w[i + 1] * rx - V[j + 2] - Q[j] * ty + Q[j + 1] * tx];
}

// Is face f only where one cell of a part ends and the next begins? Not any more when the seam there has torn.
const isInner = (o, { inner }, f) => { const e = inner[f] - 1; return e >= 0 && !!(o.live[e] || o.open[e]); };

// Two tyres against each other: each gives half.
const both = (a, b) => (a && b ? { k: a.k / 2, c: a.c / 2, stop: a.stop + b.stop, hard: 0 } : a ?? b);

const share = (s, c) => TOUCH * min(1, CROWD / (s.hits[c] + 1));

const memory = ({ arms, edges }) => { const n = arms.length / 3 + edges.length / 2; return { face: new Int16Array(n).fill(-1), free: new Float64Array(3 * n).fill(-1), spot: new Float64Array(edges.length / 2) }; };
const clear = (m) => { m.face.fill(-1); m.free.fill(-1); };

/** Corners of a cell from its middle. */
function armsOf(cell) {
  if (cell.arms) return cell.arms;
  const P = cell.points, out = cell.arms = new Float64Array(P.length);
  for (let i = 0; i < P.length; i++) out[i] = P[i] - cell.com[i % 3];
  return out;
}

/** A cell as convex bodies: nearly always one. None when it has no body to speak of. */
function shapesOf(s, cell) {
  if (cell.shapes) return cell.shapes;
  const own = cell.spin ? null : s.byItem.get(cell.item), open = own && openings(own.form, cell.k);
  const list = open ? open.map((P) => shapeOf(cell, movedPoints(own.T0[cell.k], P))).filter(Boolean) : [];
  if (!list.length) list.push(shapeOf(cell, cell.points));
  cell.shapes = list.filter(Boolean);
  // Where the cell goes on into the next one of the same part: which seam is behind that face, plus one.
  const { com } = cell, ends = s.ties.map((t, e) => (t.kind !== OWN || (t.i !== cell.index && t.j !== cell.index) ? null : { e, n: t.n, at: t.i === cell.index ? t.at : t.there })).filter(Boolean);
  for (const S of cell.shapes) S.inner = Int16Array.from({ length: S.faces.length / 4 }, (_, f) => {
    const [a, b, c, d] = S.faces.subarray(4 * f, 4 * f + 4);
    return 1 + (ends.find(({ n, at }) => abs(a * n[0] + b * n[1] + c * n[2]) > 0.95 && abs(a * (at[0] - com[0]) + b * (at[1] - com[1]) + c * (at[2] - com[2]) - d) < 0.003)?.e ?? -1);
  });
  return cell.shapes;
}

/** Corners from the middle of the cell, faces (n, d from there too, each once) and edges. */
function shapeOf(cell, points) {
  if (points.length < 12) return null;
  const hull = new Hull(Float32Array.from(points));
  if (!hull.ok) return null;
  const arms = points === cell.points ? armsOf(cell) : Float64Array.from(points, (x, i) => x - cell.com[i % 3]), faces = [], { planes } = hull;
  for (let i = 0; i < planes.length; i += 4) {
    const [a, b, c] = [planes[i], planes[i + 1], planes[i + 2]], d = planes[i + 3] - a * cell.com[0] - b * cell.com[1] - c * cell.com[2];
    let known = false;
    for (let j = 0; j < faces.length && !known; j += 4) known = a * faces[j] + b * faces[j + 1] + c * faces[j + 2] > 0.9995 && abs(d - faces[j + 3]) < 3e-4;
    if (!known) faces.push(a, b, c, d);
  }
  const edges = cell.spin ? [] : edgesOf(arms, faces, cell.wide), long = [];
  for (let e = 0; e < edges.length; e += 2) long.push(Math.hypot(...[0, 1, 2].map((k) => arms[3 * edges[e] + k] - arms[3 * edges[e + 1] + k])));
  return { arms, faces: Float64Array.from(faces), edges: Int32Array.from(edges), long };
}

// Two corners that share two faces and are far enough apart for something to fit between them.
function edgesOf(P, F, wide) {
  const n = P.length / 3, out = [], on = [];
  for (let k = 0; k < n; k++) { const s = []; for (let f = 0; f < F.length; f += 4) if (abs(F[f] * P[3 * k] + F[f + 1] * P[3 * k + 1] + F[f + 2] * P[3 * k + 2] - F[f + 3]) < 3e-4) s.push(f); on.push(s); }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let same = 0;
    for (const f of on[i]) if (on[j].includes(f)) same++;
    if (same >= 2 && Math.hypot(P[3 * i] - P[3 * j], P[3 * i + 1] - P[3 * j + 1], P[3 * i + 2] - P[3 * j + 2]) > 0.2 * wide) out.push(i, j);
  }
  return out;
}

// From the frame of cell i into that of cell j (M, and N for the way back), with the way between their middles.
const G = new Float64Array(3), H = new Float64Array(3);
function relate({ a, i, b, j }) {
  const { x: X, r: P } = a, { x: Y, r: Q } = b, I = 3 * i, J = 3 * j, p = 9 * i, q = 9 * j;
  const gx = X[I] - Y[J], gy = X[I + 1] - Y[J + 1], gz = X[I + 2] - Y[J + 2];
  for (let k = 0; k < 3; k++) {
    for (let l = 0; l < 3; l++) { const e = Q[q + k] * P[p + l] + Q[q + 3 + k] * P[p + 3 + l] + Q[q + 6 + k] * P[p + 6 + l]; M[3 * k + l] = e; N[3 * l + k] = e; }
    G[k] = Q[q + k] * gx + Q[q + 3 + k] * gy + Q[q + 6 + k] * gz;
    H[k] = -(P[p + k] * gx + P[p + 3 + k] * gy + P[p + 6 + k] * gz);
  }
}

let gap = 0;            // how far, when it is

// Is the whole of C in front of face f of F? T turns C into the frame of F, g is where its middle is there.
function stillApart(C, F, T, f) {
  const { faces } = F, { arms } = C, k = 4 * f;
  if (k >= faces.length) return false;
  const g = T === M ? G : H, a = faces[k], b = faces[k + 1], c = faces[k + 2];
  const x = a * T[0] + b * T[3] + c * T[6], y = a * T[1] + b * T[4] + c * T[7], z = a * T[2] + b * T[5] + c * T[8], d = faces[k + 3] - a * g[0] - b * g[1] - c * g[2];
  gap = Infinity;
  for (let i = 0; i < arms.length; i += 3) { const by = x * arms[i] + y * arms[i + 1] + z * arms[i + 2] - d; if (by <= 0) return false; if (by < gap) gap = by; }
  return true;
}

// The corners of C in the frame of F, into S. T turns them there.
function see(C, F, T, S) {
  const { arms } = C, { faces } = F, n = arms.length / 3, nf = faces.length / 4, g = T === M ? G : H;
  if (n * nf > S.D.length) S.D = new Float64Array(2 * n * nf);
  if (nf > S.has.length) S.has = new Int32Array(2 * nf);
  if (3 * n > S.L.length) S.L = new Float64Array(6 * n);
  S.n = n; S.nf = nf; S.faces = faces; S.now++;
  const { L } = S, t0 = T[0], t1 = T[1], t2 = T[2], t3 = T[3], t4 = T[4], t5 = T[5], t6 = T[6], t7 = T[7], t8 = T[8], g0 = g[0], g1 = g[1], g2 = g[2];
  for (let k = 0; k < 3 * n; k += 3) {
    const a = arms[k], b = arms[k + 1], c = arms[k + 2];
    L[k] = t0 * a + t1 * b + t2 * c + g0; L[k + 1] = t3 * a + t4 * b + t5 * c + g1; L[k + 2] = t6 * a + t7 * b + t8 * c + g2;
  }
}

// How far each corner is in front of face f.
function column(S, f) {
  const { L, D, faces, n } = S, k = 4 * f, a = faces[k], b = faces[k + 1], c = faces[k + 2], d = faces[k + 3], to = f * n;
  for (let i = 0, l = 0; i < n; i++, l += 3) D[to + i] = a * L[l] + b * L[l + 1] + c * L[l + 2] - d;
  S.has[f] = S.now;
}

// Is there a face with every corner further than `by` in front of it? The first corner that is not settles it for that face.
function inFront({ L, faces, n, nf }, by) {
  const end = 3 * n;
  for (let f = 0; f < nf; f++) {
    const k = 4 * f, a = faces[k], b = faces[k + 1], c = faces[k + 2], d = faces[k + 3];
    let l = 0;
    while (l < end && !(a * L[l] + b * L[l + 1] + c * L[l + 2] - d <= by)) l += 3;
    if (l === end) return true;
  }
  return false;
}

// The face with the widest gap in front of it.
function widest(S) {
  const { D, n, nf } = S;
  let best = -Infinity, found = 0;
  for (let f = 0; f < nf; f++) {
    column(S, f);
    let least = Infinity;
    for (let i = f * n; i < f * n + n; i++) if (D[i] < least) least = D[i];
    if (least > best) { best = least; found = f; }
  }
  return found;
}

/** The box round each cell where it is now, six numbers each. */
function boxesOf(s) {
  const { x, r, cells, n } = s, out = s.round ??= new Float64Array(6 * n);
  for (let c = 0; c < n; c++) {
    const P = armsOf(cells[c]), q = 9 * c;
    for (let k = 0; k < 3; k++) {
      const e = r[q + 3 * k], f = r[q + 3 * k + 1], g = r[q + 3 * k + 2];
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < P.length; i += 3) { const d = e * P[i] + f * P[i + 1] + g * P[i + 2]; if (d < lo) lo = d; if (d > hi) hi = d; }
      out[6 * c + k] = x[3 * c + k] + lo;
      out[6 * c + k + 3] = x[3 * c + k] + hi;
    }
  }
  return out;
}

const meet = (P, i, Q, j, by) => {
  for (let k = 0; k < 3; k++) if (P[6 * i + k] > Q[6 * j + k + 3] + by || Q[6 * j + k] > P[6 * i + k + 3] + by) return false;
  return true;
};

/** How far two cells can come nearer in one engine step, with something to spare (m). */
function closing(a, i, b, j) {
  let v = 0;
  for (let k = 0; k < 3; k++) v += (a.v[3 * i + k] - b.v[3 * j + k]) ** 2;
  const spin = (s, c) => (abs(s.w[3 * c]) + abs(s.w[3 * c + 1]) + abs(s.w[3 * c + 2])) * s.cells[c].reach;
  return 0.001 + 1.5 * STEP * (sqrt(v) + spin(a, i) + spin(b, j));
}

// Pairs of cells that nothing ties together and that don't touch as they are built.
function strangers(s) {
  const { cells, ties, n } = s, tied = new Set(ties.flatMap((t) => [t.i * 4096 + t.j, t.j * 4096 + t.i])), out = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = cells[i], b = cells[j];
    if (tied.has(i * 4096 + j) || neighbours(s, a, b) || a.points.length < 12 || b.points.length < 12) continue;
    let sum = 0;
    for (let k = 0; k < 3; k++) sum += max(a.box[k] - b.box[k + 3], b.box[k] - a.box[k + 3], 0) ** 2;
    const gap = sqrt(sum);
    if (gap > NEAR || (gap < 0.0015 && laps(s, a, b))) continue;
    out.push([i, j, gap]);
  }
  return out;
}

// Two places apart on one and the same part: folded right up, one runs into the other, and that is counted in the seams.
function neighbours(s, a, b) {
  if (a.item !== b.item || a.spin || b.spin) return false;
  const { grid } = s.byItem.get(a.item).form.cells, p = grid[a.k], q = grid[b.k];
  return max(abs(p[0] - q[0]), abs(p[1] - q[1])) < 3;
}

function laps(s, a, b) {
  const into = (x, y) => shapesOf(s, y).some((S) => {
    const { faces: F } = S, c = y.com, P = x.points;
    for (let i = 0; i < P.length; i += 3) {
      let out = -Infinity;
      for (let f = 0; f < F.length; f += 4) out = max(out, F[f] * (P[i] - c[0]) + F[f + 1] * (P[i + 1] - c[1]) + F[f + 2] * (P[i + 2] - c[2]) - F[f + 3]);
      if (out < 0.0015) return true;
    }
    return false;
  });
  return into(a, b) || into(b, a);
}

// Pairs of cells whose last tie has gone.
function partedPairs(s) {
  const held = new Set(), out = new Map();
  s.ties.forEach((t, e) => { if (s.live[e]) held.add(t.i * 4096 + t.j); });
  for (const e of s.gone) if (s.open[e]) held.add(s.ties[e].i * 4096 + s.ties[e].j);
  for (const e of s.gone) { const { i, j } = s.ties[e], key = i * 4096 + j; if (!held.has(key)) out.set(key, [i, j]); }
  return [...out.values()];
}
