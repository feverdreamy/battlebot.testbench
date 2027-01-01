// The press of a bay. It works only for plates that are really bent: a flat sheet goes in over the rollers, the ram comes down and forms it into
// the bed, the bed lifts it out again, and it rolls out in its new shape. It stands in a pit, so its bed is as high as the rollers in front of it.
// Its frame is that of the bay: `o` outwards from the machine, y back, z up from the floor.
import { Group, Mesh, Vector3 } from 'three';
import { along, clamp, mix, plain, Shape, smooth } from './kit.js';
import { LINES } from './plan.js';

const { press: P } = LINES;
const UP = 1.75, POSTS = [0.86, 1.32];                       // m: how high the ram hangs over the floor, and where the four posts stand
export const FITS = { long: 2.4, wide: 2.1, high: 1.1 };     // m: what has room between them
const THIN = 0.004;

// What stands still: base, bed, four posts, the head with the cylinder in it, the pump beside it, and the stack of sheets
export function pressFrame(block, rod, pipe) {
  const { at, y, high: z } = P, [a, b] = POSTS;
  block('blue', [at, y, 0.19], [2.30, 3.20, 0.38], { bevel: 0.05 });
  block('steel', [at, y, z - 0.02], [2.14, 2.36, 0.04], { bevel: 0.006 });
  block('blue', [at, y, 4.10], [2.10, 3.20, 1.15], { bevel: 0.08 });
  for (const p of [-a, a]) for (const q of [-b, b]) {
    rod('chrome', [at + p, y + q, 0.36], [at + p, y + q, 3.60], 0.125, { seg: 22 });
    for (const h of [0.38, 4.66]) rod('mill', [at + p, y + q, h], [at + p, y + q, h + 0.20], 0.22, { seg: 6 });
  }
  rod('mill', [at, y, 4.60], [at, y, 5.08], 0.50, { seg: 30 });
  for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2; rod('steel', [at + Math.cos(t) * 0.41, y + Math.sin(t) * 0.41, 5.08], [at + Math.cos(t) * 0.41, y + Math.sin(t) * 0.41, 5.15], 0.05, { seg: 6 }); }
  block('yellow', [at - 1.155, y, 0.20], [0.02, 3.0, 0.10], { bevel: 0.006 });
  // the pump, and the hose up to the cylinder
  block('dark', [at - 0.1, y + 2.22, 0.78], [1.20, 0.78, 1.50], { bevel: 0.05 });
  rod('dark', [at - 0.1, y + 2.22, 1.50], [at - 0.1, y + 2.22, 1.98], 0.22, { seg: 20 });
  pipe('hose', along([[at + 0.36, y + 2.22, 1.5], [at + 0.40, y + 2.25, 3.4], [at + 0.25, y + 1.6, 4.95], [at + 0.10, y + 0.46, 4.94]], 16), 0.05);
  // the button box on one of the posts
  block('dark', [at - 1.06, y - b, 1.30], [0.16, 0.22, 0.36], { bevel: 0.025 });
  block('red', [at - 1.145, y - b, 1.38], [0.03, 0.09, 0.09], { bevel: 0.012 });
  stack(block);
}

// Sheets of three kinds that wait beside the rollers, as high as these
function stack(block) {
  const { stack: { o, y } } = P, mid = (o[0] + o[1]) / 2;
  for (const q of [0.22, 0.78]) block('frame', [mid, mix(y[0], y[1], q), 0.15], [o[1] - o[0] - 0.1, 0.12, 0.30], { bevel: 0.012 });
  for (let k = 0; k < 6; k++) block(['mill', 'steel', 'rust'][k % 3], [mid + (k % 2) * 0.03, (y[0] + y[1]) / 2 - (k % 3) * 0.02, 0.31 + k * 0.019], [o[1] - o[0] - 0.05 * (k % 3), y[1] - y[0], 0.017], { bevel: 0.002 });
}

export class Press {
  constructor(parent, bay) {
    this.bay = bay; this.job = null;
    const [a, b] = POSTS, ram = new Shape();
    ram.block('mill', [0, 0, 0.35], [2.10, 3.04, 0.50], { bevel: 0.05 });
    ram.block('steel', [0, 0, 0.05], [1.90, 2.20, 0.10], { bevel: 0.012 });
    for (const p of [-a, a]) for (const q of [-b, b]) ram.rod('mill', [p, q, -0.02], [p, q, 0.74], 0.19, { seg: 18 });
    ram.rod('chrome', [0, 0, 0.55], [0, 0, 3.25], 0.31, { seg: 30 });
    this.ram = new Group(); this.ram.add(ram.mesh()); parent.add(this.ram);
    // the opening in the bed: as large as what is formed in it
    this.pit = new Mesh(new Shape().block('dark', [0, 0, 0], [1, 1, 1], { bevel: 0 }).geometry(), plain); this.pit.receiveShadow = true;
    this.holder = new Group(); parent.add(this.pit, this.holder);
    this.show(0);
  }

  show(low) {
    this.ram.position.set(this.bay.on(P.at), P.y, UP - (UP - P.high - 0.012) * low);
    this.pit.visible = Boolean(this.piece); if (!this.piece) return;
    const { w, d } = this.piece;
    this.pit.position.set(this.bay.on(P.at), P.y, P.high + 0.0005); this.pit.scale.set(w + 0.03, d + 0.03, 0.002);
  }

  // pieces: [{ node, w, d, h, t (of the sheet), over(), from?: { w, d } (of the sheet), sheet?: is there one on the rollers already, formed?() → node }]
  bend(pieces, seconds) { this.job = { pieces, each: clamp(seconds / pieces.length, 5.6, 8), t: 0, k: -1 }; }

  // One after the other. u: how far it is with this one, 0 … 1
  update(dt) {
    const { job } = this;
    if (!job) { this.piece = null; this.show(0); return; }
    job.t += dt;
    const k = Math.min(job.pieces.length - 1, Math.floor(job.t / job.each)), u = clamp(job.t / job.each - k), p = job.pieces[k], [r0, r1] = P.rollers, roll = (r0 + r1) / 2;
    if (k !== job.k) { this.leave(job.pieces[job.k]); job.k = k; this.piece = p; this.hold(p); }
    const low = smooth(0.40, 0.56, u) * (1 - smooth(0.66, 0.84, u)), form = smooth(0.52, 0.64, u), out = smooth(0.82, 0.94, u);
    if (u > 0.55 && !p.formed_) { p.formed_ = true; this.form(p); this.bay.tell('land', { at: this.bay.world([this.bay.on(P.at), P.y, P.high]), kg: 1500 }); }
    // from the stack onto the rollers, and on into the press
    const side = p.sheet ? 0 : 1 - smooth(0, 0.16, u), { stack: { y } } = P, o = mix(roll, P.at, smooth(0.16, 0.38, u));
    const z = P.high + p.t + (p.h - p.t) * out, flat = p.formed_ ? form : 0, from = p.from ?? p;
    this.holder.position.set(this.bay.on(o), mix(P.y, (y[0] + y[1]) / 2, side), z);
    this.holder.scale.set(mix(from.w / p.w, 1, flat), mix(from.d / p.d, 1, flat), mix(Math.min(1, p.t / p.h), 1, flat));
    if (u >= 0.95 || job.t >= job.each * job.pieces.length) this.leave(p);
    this.show(low);
    if (job.t >= job.each * job.pieces.length) { this.job = null; this.piece = null; }
  }

  // It hangs under its upper side: that stays where it is while the edges are pushed down into the bed
  hold(p) {
    const { node } = p; this.holder.scale.set(1, 1, 1); this.holder.add(node); node.quaternion.copy(p.q); node.position.set(0, 0, -p.h / 2); node.visible = true;
  }
  // From here on it is the bent one. Under the ram nobody sees it change
  form(p) { const node = p.formed?.(); if (node && node !== p.node) { p.node.removeFromParent(); p.node = node; this.hold(p); } }
  leave(p) { if (!p || p.gone) return; p.gone = true; this.holder.scale.set(1, 1, 1); this.holder.updateWorldMatrix(true, true); p.over(); }
}

// Does it come out of the press? The steps of its making say so (craft.js: bends), and there has to be room for it
export const bent = (rec) => Boolean(rec.of?.work?.bends?.length);
export const fits = ({ w, d, h }) => w <= FITS.long && d <= FITS.wide && h <= FITS.high && h > THIN;
export const thickness = (rec, h) => Math.min(h, Math.max(0.001, (rec.of?.work?.bends?.[0]?.t ?? 5) * 0.001));

// Of something folded: how thick its sheet is, and on which side of its thinnest direction the large flat face lies (1 or -1), because that is where
// the lifting magnet holds it. null for everything else
const sheets = new WeakMap();
export function sheetOf(rec) {
  if (!bent(rec) || !rec.node) return null;
  if (!sheets.has(rec.of)) {
    const size = rec.piece.size.toArray(), thin = size.indexOf(Math.min(...size)), t = thickness(rec, size[thin]);
    sheets.set(rec.of, { t, side: middleOf(rec.node).getComponent(thin) < 0 ? -1 : 1 });
  }
  return sheets.get(rec.of);
}

// The middle of the surface of everything under this node, in its own frame
function middleOf(node) {
  node.updateWorldMatrix(true, true);
  const sum = new Vector3(), [a, b, c] = [0, 1, 2].map(() => new Vector3()), side = new Vector3(), back = node.matrixWorld.clone().invert(); let all = 0;
  node.traverse((o) => {
    const { position } = o.geometry?.attributes ?? {}, index = o.geometry?.index; if (!o.isMesh || !position) return;
    const m = back.clone().multiply(o.matrixWorld), n = index?.count ?? position.count, at = (v, i) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(m);
    for (let i = 0; i + 2 < n; i += 3) { at(a, i); at(b, i + 1); at(c, i + 2); const area = side.copy(b).sub(a).cross(c.clone().sub(a)).length(); all += area; sum.addScaledVector(a.add(b).add(c), area / 3); }
  });
  return sum.multiplyScalar(1 / Math.max(all, 1e-9));
}
