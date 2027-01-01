// Keeps loose wire ends out of solid things: boxes, round parts and plates, on every link of a machine, and of the other machine too.
//
//   const solids = new Solids(built)
//   solids.fresh()                    once a picture: things have moved
//   Solids.around(rope, [a, b])       what is near this rope → push(point, k), or null when nothing is
import { Matrix4, Vector3 } from 'three';

const THIN = 0.018, GAP = 0.0012;                           // m

export class Solids {
  constructor(owner) { this.owner = owner; this.list = null; this.at = new Map(); }

  fresh() { this.at.clear(); }
  forget() { this.list = null; }

  // Every part as a box or a cylinder in its own directions (m, robot frame at rest)
  read() {
    const { owner } = this, list = [];
    for (const item of owner.states) {
      if (item.gone || item.spec.sticker || item.coil) continue; const { frame, raw } = item, link = owner.linkList[item.spec.link], spins = link?.type === 'spin'; if (!raw.i.length) continue;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], axes = [frame.x, frame.y, frame.z]; let volume = 0;
      for (let k = 0; k < raw.v.length; k += 3) axes.forEach((a, c) => { const s = ((raw.v[k] - frame.origin.x) * a.x + (raw.v[k + 1] - frame.origin.y) * a.y + (raw.v[k + 2] - frame.origin.z) * a.z) / 1000; lo[c] = Math.min(lo[c], s); hi[c] = Math.max(hi[c], s); });
      if (spins && !(frame.round && Math.abs(frame.z.dot(_a.fromArray(link.axis))) > 0.99)) continue;          // a bar on a rotor is everywhere and nowhere
      const wide = hi.map((x, c) => x - lo[c]), t = wide.indexOf(Math.min(...wide)), plate = !frame.round && wide[t] < THIN && Math.max(...wide) > 0.05;
      volume = volumeOf(raw) / 1e9; if (!plate && !frame.round && volume < wide[0] * wide[1] * wide[2] * 0.35) continue;                                // a bracket or a frame: mostly air
      if (frame.round && volume < Math.PI * frame.radius ** 2 * frame.half * 2e-9 * 0.3) continue;              // a ring or a tube
      list.push({ item, link: item.spec.link, axes, origin: frame.origin.clone().multiplyScalar(0.001), lo, hi, r: frame.round ? frame.radius / 1000 : 0, plate, t, reach: Math.hypot(...wide) / 2, middle: frame.min.clone().add(frame.max).multiplyScalar(0.0005) });
    }
    return list;
  }

  place(link) {
    let p = this.at.get(link); if (p) return p; const there = new Matrix4().copy(this.owner.inRoot(this.owner.linkNodes[link] ?? null)); this.at.set(link, (p = { there, back: there.clone().invert() })); return p;
  }

  near(centre, reach, out) {
    this.list ??= this.read();
    for (const s of this.list) { if (s.item.gone) continue; const p = this.place(s.link); if (_a.copy(s.middle).applyMatrix4(p.there).distanceTo(centre) < reach + s.reach) out.push({ s, ...p, was: null }); }
  }

  static around(rope, all) {
    _c.set(0, 0, 0); for (const q of rope.p) _c.add(q); _c.divideScalar(rope.p.length); let reach = 0; for (const q of rope.p) reach = Math.max(reach, q.distanceTo(_c));
    const near = []; for (const solids of all) solids?.near(_c, reach + 0.03, near); if (!near.length) return null;
    const sides = (rope.sides ??= new Map());               // which side of a plate each point was on
    return (q, k) => { for (const n of near) push(q, k, n, sides); };
  }
}

function push(q, k, { s, there, back }, sides) {
  _p.copy(q).applyMatrix4(back).sub(s.origin); const u = s.axes.map((a) => _p.dot(a)), { lo, hi } = s;
  if (s.plate) {                                            // too thin to push out of: a point that would go through stays on the side it was on
    const { t } = s; if ([0, 1, 2].some((c) => c !== t && (u[c] < lo[c] || u[c] > hi[c]))) { sides.get(s)?.delete(k); return; }
    const mid = (lo[t] + hi[t]) / 2, off = u[t] - mid, seen = sides.get(s) ?? sides.set(s, new Map()).get(s), side = seen.get(k) ?? (off < 0 ? -1 : 1), clear = (hi[t] - lo[t]) / 2 + GAP; seen.set(k, side);
    if (off * side >= clear || Math.abs(off) > 0.09) { if (Math.abs(off) > 0.09) seen.delete(k); return; } u[t] = mid + side * clear;
  } else if (s.r) {
    const r = Math.hypot(u[0], u[1]); if (r > s.r || u[2] < lo[2] || u[2] > hi[2]) return; const out = [s.r - r, u[2] - lo[2], hi[2] - u[2]], least = out.indexOf(Math.min(...out));
    if (least) u[2] = least === 1 ? lo[2] - GAP : hi[2] + GAP; else { const grow = (s.r + GAP) / (r || 1e-6); u[0] = r ? u[0] * grow : s.r; u[1] *= grow; }
  } else {
    if (u.some((x, c) => x < lo[c] || x > hi[c])) return; let best = 0, least = Infinity; u.forEach((x, c) => { if (x - lo[c] < least) { least = x - lo[c]; best = c * 2; } if (hi[c] - x < least) { least = hi[c] - x; best = c * 2 + 1; } });
    const c = best >> 1; u[c] = best & 1 ? hi[c] + GAP : lo[c] - GAP;
  }
  q.copy(s.origin); s.axes.forEach((a, c) => q.addScaledVector(a, u[c])); q.applyMatrix4(there);
}

function volumeOf({ v, i }) {                               // mm³
  let sum = 0; for (let t = 0; t < i.length; t += 3) { const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3; sum += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) + v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]); }
  return Math.abs(sum) / 6;
}
const _a = new Vector3(), _c = new Vector3(), _p = new Vector3();
