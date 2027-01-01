// Print on real surfaces, for the graphics card. core/fun/wrap.js cuts the drawing along the triangles of the surface; here it gets
// the corners
// the look material wants. Which finish of print is which stuff stands in INKS.
//
//   printGeometry(print, art, { layer })   → BufferGeometry in the robot's frame, metres. layer: what lies over what, 0..7
//   refresh(geometry, print, at)           after follow(): only places and directions, starting at this corner of a shared sheet
//   flatPrint(kit, art, { lift, layer })   the same drawing on a flat thing that is being modelled, in the kit's frame
import { BufferAttribute, BufferGeometry } from 'three';
import { tintBytes } from '../parts/stuff.js';
import { LOOK, stuffId } from './material.js';

export const INKS = {
  print: 'vinyl', vinyl: 'vinyl', gloss: 'gloss', matte: 'flat', metal: 'foil', spray: 'spray', brush: 'brushed', chalk: 'chalk',
  rust: 'rust', wet: 'wet', glow: 'lit'
};
const { max, min, round } = Math, S = 32767;
const inkOf = (finish) => stuffId(INKS[finish] ?? 'vinyl');
// place in the pile: a print of many layers must not climb out of its own share of the depth
const depthOf = (layer, n, count) => min(255, round(layer * 26 + (n / max(1, count)) * 24) + 20);

export function printGeometry(print, art, { layer = 0 } = {}) {
  const n = print.count, g = new BufferGeometry(), kind = new Uint8Array(n * 4), tint = new Uint8Array(n * 4),
    grain = new Int8Array(n * 4), uv = new Float32Array(print.st);
  const { picture } = art;                                  // it lies on the one white layer the drawing has; here y goes down, as in the file
  if (picture) for (let k = 0; k < n; k++) { uv[k * 2] = uv[k * 2] / picture.w + 0.5; uv[k * 2 + 1] = 0.5 - uv[k * 2 + 1] / picture.h; }
  const inks = art.layers.map((l) => ({ id: inkOf(l.finish), rgb: tintBytes(l.colour) }));
  for (let k = 0; k < n; k++) {
    const l = print.layer[k], ink = inks[l];
    kind.set([ink.id, picture ? LOOK.photo : LOOK.laid, 255, round(255 * min(1, max(0, print.alpha[k])))], k * 4);
    tint.set([...ink.rgb, depthOf(layer, l, art.layers.length)], k * 4);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new BufferAttribute(new Int16Array(n * 4), 4, true));
  g.setAttribute('aUv', new BufferAttribute(uv, 2));
  g.setAttribute('aGrain', new BufferAttribute(grain, 4, true));
  g.setAttribute('aKind', new BufferAttribute(kind, 4));
  g.setAttribute('aTint', new BufferAttribute(tint, 4, true));
  g.setIndex(new BufferAttribute(Uint32Array.from({ length: n }, (_, k) => k), 1));
  refresh(g, print); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}

export function refresh(g, print, at = 0) {
  const pos = g.attributes.position, nrm = g.attributes.normal, { p, n, count } = print;
  for (let k = 0; k < count; k++) for (let j = 0; j < 3; j++) {
    pos.array[(at + k) * 3 + j] = (p[k * 3 + j] + n[k * 3 + j] * 0.05) / 1000;
    nrm.array[(at + k) * 4 + j] = n[k * 3 + j] * S;
  }
  pos.needsUpdate = nrm.needsUpdate = true;
  g.boundingBox = g.boundingSphere = null;
}

/** art: with triangles (trianglesOf). Sits in the plane of the kit's frame */
export function flatPrint(kit, art, { lift = 0.05, layer = 0, scale = 1, x = 0, y = 0, on = null } = {}) {
  art.layers.forEach((l, n) => {
    const pen = {
      ...kit.pen({ stuff: INKS[l.finish] ?? 'vinyl', colour: l.colour, pattern: 'laid' }),
      param: depthOf(layer, n, art.layers.length), soft: false
    },
      t = l.tris;
    if (!t.length) return;
    kit.start(pen, t.length / 3, t.length / 9); const first = kit.pile.n;
    for (let k = 0; k < t.length; k += 3) {
      const u = t[k] * scale + x, v = t[k + 1] * scale + y, z = on ? on(u, v) : 0;
      kit.now = { ...pen, edge: t[k + 2] };
      kit.corner(u, v, z + lift, 0, 0, 1, u, v, 1, 0, 0, t[k + 2]);
    }
    for (let k = 0; k < t.length / 3; k += 3) {
      const a = k * 3, up = (t[a + 3] - t[a]) * (t[a + 7] - t[a + 1]) - (t[a + 4] - t[a + 1]) * (t[a + 6] - t[a]) > 0;
      kit.tri(first + k, first + k + (up ? 1 : 2), first + k + (up ? 2 : 1));
    }
  });
}
