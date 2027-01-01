// Small standard things that every machine has and nobody wants to model twice: screws, solder joints, plugs, zip ties, chain.
// All in millimetres. A screw, plug or joint stands at the origin and points along +Z: away from the surface, along the wire.
import { BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, Path, Quaternion, Shape, ShapeGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { bytesOf, lookIndex, PAINT, stockColour } from './surface.js';
import { moved, skinOf } from './skin.js';

const M = (x = 0, y = 0, z = 0) => new Matrix4().makeTranslation(x, y, z);
const upright = (g) => g.rotateX(Math.PI / 2);                 // three's cylinders stand along Y
const cylinder = (r0, r1, h, n = 20, open = false) => upright(new CylinderGeometry(r1, r0, h, n, 1, open)).translate(0, 0, h / 2);
const lathe = (points, n = 20) => upright(new LatheGeometry(points.map(([r, z]) => new Vector2(r, z)), n));
const painted = (look, hex) => ({ look: lookIndex(look), colour: hex ? bytesOf(hex) : stockColour(look), paint: PAINT.moulded });
const raw = (look) => ({ look: lookIndex(look), colour: [255, 255, 255], paint: 0 });

// ISO 4762 socket cap screws: head diameter, head height, key width
export const SCREWS = { M2: [3.8, 2, 1.5], 'M2.5': [4.5, 2.5, 2], M3: [5.5, 3, 2.5], M4: [7, 4, 3], M5: [8.5, 5, 4], M6: [10, 6, 5], M8: [13, 8, 6], M10: [16, 10, 8], M12: [18, 12, 10], M16: [24, 16, 14] };
const screwCache = new Map();

export function screwHead(size, look = 'black-oxide') {
  const key = size + look;
  if (screwCache.has(key)) return screwCache.get(key);
  const [d, h, af] = SCREWS[size] ?? SCREWS.M4, r = d / 2, c = d * 0.055, n = d > 9 ? 44 : 36, hex = af / Math.sqrt(3), deep = h * 0.45, opt = { ...raw(look), bevel: false };
  const top = new Shape().absarc(0, 0, r - c, 0, Math.PI * 2), hole = new Path(), corners = Array.from({ length: 6 }, (_, k) => [hex * Math.cos((k * Math.PI) / 3), hex * Math.sin((k * Math.PI) / 3)]);
  corners.forEach(([x, y], k) => (k ? hole.lineTo(x, y) : hole.moveTo(x, y)));
  hole.closePath(); top.holes.push(hole);
  const walls = [];
  for (let k = 0; k < 6; k++) {
    const [ax, ay] = corners[k], [bx, by] = corners[(k + 1) % 6];
    walls.push(ax, ay, h, bx, by, h, bx, by, deep, ax, ay, h, bx, by, deep, ax, ay, deep, 0, 0, deep, ax, ay, deep, bx, by, deep);
  }
  const socket = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(walls, 3));
  const list = [skinOf(lathe([[r, -0.2], [r, h - c], [r - c * 0.3, h - c * 0.3], [r - c, h]], n), opt), skinOf(new ShapeGeometry(top, n).translate(0, 0, h), opt), skinOf(socket, opt)];
  screwCache.set(key, list);
  return list;
}

// A nut on the far side with the end of the thread sticking out of it. Stands with its outer face at the origin, thread along +Z
export function nutEnd(size, look = 'black-oxide') {
  const key = 'nut' + size + look; if (screwCache.has(key)) return screwCache.get(key);
  const d = Number(/[\d.]+/.exec(size)?.[0]) || 5, r = (d * 1.68) / Math.sqrt(3), h = d * 0.85, opt = { ...raw(look), bevel: false };
  const list = [skinOf(cylinder(r, r, h, 6).translate(0, 0, -h), { ...raw(look) }), skinOf(cylinder(d * 0.47, d * 0.42, Math.max(1, d * 0.3), 16), opt)];
  screwCache.set(key, list); return list;
}

const Z = new Vector3(0, 0, 1);
// Where +Z of a standard part goes: `at` in mm, pointing along dir. `across` (optional) is where its +X should point.
export function placing(at, dir, across = null) {
  const z = new Vector3().fromArray(dir).normalize(), q = new Quaternion();
  if (across) {
    const x = new Vector3().fromArray(across), y = new Vector3().crossVectors(z, x).normalize();
    x.crossVectors(y, z);
    return new Matrix4().makeBasis(x, y, z).scale(new Vector3(1, 1, 1)).setPosition(at[0] / 1000, at[1] / 1000, at[2] / 1000);
  }
  q.setFromUnitVectors(Z, z);
  return new Matrix4().makeRotationFromQuaternion(q).setPosition(at[0] / 1000, at[1] / 1000, at[2] / 1000);
}

// ---------------------------------------------------------------------------------------------------------------
// How a wire ends

const SHRINK = { signal: '#141416', power: null, phase: '#141416' };

// On a flat pad the solder runs out into a cone with a ring of flux round it. On a pin or a tab there is nothing to run out on: it is a drop round both.
function solderJoint(r, colour, strain, gap, flat) {
  const pad = Math.min(r * 1.7, gap * 0.52), out = [];
  if (flat) out.push(skinOf(lathe([[0, 0.02], [pad * 1.32, 0.02], [pad * 1.26, 0.16], [pad * 1.02, 0.22]], 16), raw('flux')));
  out.push(skinOf(lathe(flat ? [[pad, 0], [pad * 0.96, 0.5], [pad * 0.74, 1.2], [r * 0.92, 2.3], [r * 0.8, 3.6], [r * 0.74, 5.2]]
    : [[0, -r - 0.9], [r * 0.6, -r - 0.6], [r * 0.95, -r * 0.5], [r * 1.12, 0.4], [r * 1.02, 1.7], [r * 0.86, 3.4], [r * 0.74, 5.2]], 14), raw('solder')));
  out.push(skinOf(cylinder(r * 0.72, r * 0.72, 5, 10, true).translate(0, 0, 3), raw('copper')));
  if (strain) out.push(shrink(r, 2.2, 10.6, colour ?? '#141416'));      // ends before the wire may bend (reach)
  return out;
}
const shrink = (r, from, length, colour) => skinOf(lathe([[r * 1.02, from], [r * 1.22 + 0.25, from + 0.4], [r * 1.24 + 0.25, from + length * 0.5], [r * 1.2 + 0.22, from + length - 1], [r * 1.03, from + length]], 14), painted('shrink', colour));

// The yellow plugs: two halves pushed together, one corner of each cut away so that they only fit one way round.
function yellowPlug(w, t, length, pin) {
  const half = (grow, from, to) => {
    const x = w / 2 + grow, y = t / 2 + grow, c = t * 0.34, s = new Shape([new Vector2(-x, -y), new Vector2(x - c, -y), new Vector2(x, -y + c), new Vector2(x, y - c), new Vector2(x - c, y), new Vector2(-x, y)]);
    return skinOf(new ExtrudeGeometry(s, { depth: to - from, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, from), painted('nylon', '#e9b400'));
  };
  const out = [half(0, 0, length * 0.46), half(0.7, length * 0.4, length * 0.86), half(0, length * 0.86, length)];
  for (const k of [-1, 1]) {
    const x = k * w * 0.235;
    out.push(skinOf(cylinder(pin, pin, length * 0.2, 16).translate(x, 0, length * 0.94), raw('gold')));
    for (const y of [-1, 1]) out.push(skinOf(new BoxGeometry(w * 0.3, 0.5, 0.7).translate(x, y * (t / 2 + 0.75), length * 0.62), painted('nylon', '#c99a00')));
  }
  return out;
}

function servoPlug(n) {
  const w = 2.54 * n, out = [skinOf(new BoxGeometry(w, 2.6, 13.5).translate(0, 0, 6.75), painted('abs', '#111112'))];
  for (let k = 0; k < n; k++) {
    const x = (k - (n - 1) / 2) * 2.54;
    out.push(skinOf(new BoxGeometry(1.1, 0.3, 4.6).translate(x, 1.32, 7.4), raw('gold')));
    out.push(skinOf(new BoxGeometry(0.3, 0.5, 10).translate(x + 1.27, 1.32, 6.5), painted('abs', '#1c1c1e')));
  }
  return out;
}

function jstPlug(n) {
  const w = 2.5 * n + 2.4, out = [skinOf(new BoxGeometry(w, 5.6, 7).translate(0, 0, 3.5), painted('nylon', '#e9e5d8')), skinOf(new BoxGeometry(w * 0.45, 1, 5).translate(0, 3.2, 4), painted('nylon', '#dcd8ca'))];
  for (let k = 0; k < n; k++) out.push(skinOf(new BoxGeometry(1, 0.3, 2).translate((k - (n - 1) / 2) * 2.5, 2.72, 5.6), raw('zinc')));
  return out;
}

function ring(r, hole) {
  const eye = new Shape().absarc(0, 0, hole * 1.75, 0, Math.PI * 2);
  eye.holes.push(new Path().absarc(0, 0, hole, 0, Math.PI * 2));
  return skinOf(new ExtrudeGeometry(eye, { depth: 0.9, bevelEnabled: false, curveSegments: 14 }).rotateX(Math.PI / 2).translate(0, 0.45, 0), raw('zinc'));
}

// { skins, gap (mm between the conductors at the end), reach (mm from the pad to where plain wire starts), solid: is it a body that hangs on when the wire comes out }
// flat: is there a flat face round the joint that solder can run out on
export const rowGap = (od) => Math.max(od * 1.3, 3.4);      // between soldered conductors
export function wireEnd({ type, strain, od, conductors, colours, kind, flat = true }) {
  const r = od / 2, across = (gap, make) => {
    const out = [];
    for (let k = 0; k < conductors; k++) out.push(...make(colours[k % colours.length], k).map((s) => moved(s, M(((k - (conductors - 1) / 2) * gap) / 1000))));
    return out;
  };
  const plugs = { xt30: [10.2, 5.2, 17, 1.35], xt60: [16, 8.1, 25, 2.4], xt90: [21, 10.6, 31, 3], xt150: [25, 13, 38, 3.8] };
  if (plugs[type]) {
    const [w, t, length, pin] = plugs[type], gap = w * 0.47;
    const covers = across(gap, (colour) => [moved(shrink(Math.max(r, pin * 0.96), 0, length * 0.5, colour), M(0, 0, (length * 0.985) / 1000))]);
    return { skins: [...yellowPlug(w, t, length, pin), ...covers], gap, reach: length + length * 0.3, solid: true };
  }
  if (type?.startsWith('bullet')) {
    const d = { bullet35: 3.5, bullet4: 4, bullet55: 5.5 }[type] ?? 4, gap = Math.max(od * 1.5, d * 1.75);
    return { gap, reach: 22, solid: true, skins: across(gap, (colour) => [
      skinOf(lathe([[d * 0.62, 0], [d * 0.62, 5.5], [d * 0.5, 5.8], [d * 0.5, 9], [d * 0.66, 9.2], [d * 0.66, 13]], 18), raw('gold')),
      skinOf(cylinder(d * 0.74, d * 0.7, 6.5, 18), painted('shrink', '#1a1a1c')), moved(shrink(Math.max(r, d * 0.6), 0, 12, SHRINK[kind] ?? colour), M(0, 0, 0.0095)),
    ]) };
  }
  if (type === 'servo') return { skins: servoPlug(Math.max(2, conductors)), gap: 2.54, reach: 13, solid: true };
  if (type === 'jst') return { skins: jstPlug(Math.max(2, conductors)), gap: 2.5, reach: 7, solid: true };
  if (type === 'crimp' || type === 'screw') {
    const hole = Math.max(2.1, r * 0.95), gap = Math.max(od * 1.6, hole * 3.9);
    return { gap, reach: 13, solid: true, skins: across(gap, (colour) => {
      const barrel = skinOf(cylinder(r * 1.12, r * 1.12, 7, 14).translate(0, 0, hole * 1.5), raw('zinc'));
      const screw = type === 'screw' ? screwHead(hole > 2.6 ? 'M5' : 'M4', 'zinc').map((s) => moved(s, new Matrix4().makeRotationX(-Math.PI / 2))) : [];
      return [ring(r, hole), barrel, ...screw, moved(shrink(r, 0, 8, colour), M(0, 0, (hole * 1.5 + 4) / 1000))];
    }) };
  }
  if (kind === 'hose') return { gap: od, reach: 9, solid: true, skins: [skinOf(cylinder(od * 0.95, od * 0.95, 4, 6), raw('brass')), skinOf(lathe([[od * 0.85, 4], [od * 0.85, 6.5], [od * 0.72, 7.4], [od * 0.72, 9]], 20), painted('nylon', '#1f4fa8'))] };
  const gap = rowGap(od);
  return { gap, reach: strain ? 14 : 5, solid: false, skins: across(gap, (colour) => solderJoint(r, SHRINK[kind] ?? colour, strain, gap, flat)) };
}

export function zipTie(radius, colour = '#17171a', wide = radius, n = 40) {     // `wide`: half the bundle's width when it is flatter than round. n: corners of the ring
  const opt = painted('nylon', colour), r = radius + 0.35, w = Math.max(r, wide + 0.35), half = 1.25, thick = 0.75, ring = (k) => { const a = (k / n) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; }, tri = [];
  const at = (k, out, z) => { const [c, s] = ring(k); return [c * (w + out), s * (r + out), z]; }, quad = (a, b, c, d) => tri.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let k = 0; k < n; k++) {
    quad(at(k, thick, -half), at(k + 1, thick, -half), at(k + 1, thick, half), at(k, thick, half)); quad(at(k + 1, 0, -half), at(k, 0, -half), at(k, 0, half), at(k + 1, 0, half));
    quad(at(k, 0, half), at(k, thick, half), at(k + 1, thick, half), at(k + 1, 0, half)); quad(at(k, thick, -half), at(k, 0, -half), at(k + 1, 0, -half), at(k + 1, thick, -half));
  }
  const band = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(tri, 3)), head = new BoxGeometry(4.4, 3.2, 4.4).translate(0, r + 1.5, 0), tail = new BoxGeometry(3.4, 0.8, 2.2).translate(-3.8, r + 1.35, 0);
  return [skinOf(band, { ...opt, bevel: false }), skinOf(head, opt), skinOf(tail, opt)];
}

// Two links of roller chain (one outer, one inner), running along +X, `pitch` mm between the pins, axis of the rollers along Z.
export function chainLinks(pitch, width) {
  const out = [], h = pitch * 0.86, plateOf = (z, t, look) => {
    const s = new Shape(), r = h / 2, waist = h * 0.36;
    s.absarc(0, 0, r, Math.PI * 0.32, Math.PI * 1.68, false);
    s.quadraticCurveTo(pitch / 2, -waist * 0.7, pitch - r * Math.cos(Math.PI * 0.32), -r * Math.sin(Math.PI * 0.32));
    s.absarc(pitch, 0, r, Math.PI * 1.32, Math.PI * 0.68, false);
    s.quadraticCurveTo(pitch / 2, waist * 0.7, r * Math.cos(Math.PI * 0.32), r * Math.sin(Math.PI * 0.32));
    return skinOf(new ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, z - t / 2), raw(look));
  };
  const inner = width * 0.5, t = Math.max(0.7, pitch * 0.12);
  for (const z of [-1, 1]) {
    out.push(plateOf(z * (inner / 2 + t * 0.6), t, 'steel-stainless'));
    out.push(moved(plateOf(z * (inner / 2 + t * 1.75), t, 'black-oxide'), M(pitch / 1000)));
  }
  for (const x of [0, pitch]) {
    out.push(skinOf(cylinder(pitch * 0.26, pitch * 0.26, inner, 12).translate(x, 0, -inner / 2), raw('steel-ground')));
    out.push(skinOf(cylinder(pitch * 0.13, pitch * 0.13, inner + t * 6, 10).translate(x, 0, -inner / 2 - t * 3), raw('zinc')));
  }
  return out;
}
export { moved, skinOf, raw, painted, cylinder, lathe };
