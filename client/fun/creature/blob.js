// Distances to simple bodies, and how they grow together. A body is (x, y, z) → mm to its skin, below zero inside.
//   ball(c, r)  egg(c, [a, b, c], turn)  limb(a, b, ra, rb)  brick(c, [hx, hy, hz], r)  plate(c, n)  torus(c, axis, R, r)
//   gut([[x, y, z, r], …])
//   join(k, …bodies)     together, with a fillet of about k          cut(k, a, …bodies)     taken away, with a round edge
//   both(k, a, b)        only where both are                         grow(a, by)            thicker, or by(x, y, z) for lumps and folds
//   mirrored(a)          the same on the other side (y → |y|)
const { abs, cos, max, min, sin, sqrt } = Math;
export const ball = ([a, b, c], r) => (x, y, z) => sqrt((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) - r;
/** turn: degrees about y (nods), then about z (looks to the side) */
export function egg([a, b, c], [ra, rb, rc], [nod = 0, look = 0] = []) {
  const n = (nod * Math.PI) / 180, l = (look * Math.PI) / 180, [cn, sn, cl, sl] = [cos(n), sin(n), cos(l), sin(l)];
  return (X, Y, Z) => {
    const p = X - a, q = Y - b, z0 = Z - c, x0 = p * cl + q * sl, y = -p * sl + q * cl, x = x0 * cn - z0 * sn,
      z = x0 * sn + z0 * cn,
      k0 = sqrt((x / ra) ** 2 + (y / rb) ** 2 + (z / rc) ** 2), k1 = sqrt(
        (x / ra ** 2) ** 2 + (y / rb ** 2) ** 2 + (z / rc ** 2) ** 2
      );
    return k1 < 1e-9 ? -min(ra, rb, rc) : (k0 * (k0 - 1)) / k1;
  };
}
export function limb([ax, ay, az], [bx, by, bz], ra, rb = ra) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz || 1;
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az, t = max(0, min(1, (px * dx + py * dy + pz * dz) / l));
    return sqrt((px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2) - (ra + (rb - ra) * t);
  };
}
export const gut = (points) => {
  const parts = points.slice(1).map((b, i) => limb(points[i], b, points[i][3], b[3]));
  return (x, y, z) => { let d = Infinity; for (const p of parts) d = min(d, p(x, y, z)); return d; };
};
export const brick = ([a, b, c], [hx, hy, hz], r = 0) => (x, y, z) => {
  const p = abs(x - a) - hx + r, q = abs(y - b) - hy + r, s = abs(z - c) - hz + r;
  return sqrt(max(p, 0) ** 2 + max(q, 0) ** 2 + max(s, 0) ** 2) + min(max(p, q, s), 0) - r;
};
/** Everything behind a plane through c that looks along n */
export const plate = ([a, b, c], [u, v, w]) => {
  const l = sqrt(u * u + v * v + w * w);
  return (x, y, z) => ((x - a) * u + (y - b) * v + (z - c) * w) / l;
};
export const torus = ([a, b, c], [u, v, w], R, r) => (x, y, z) => {
  const px = x - a, py = y - b, pz = z - c, h = px * u + py * v + pz * w, q = sqrt(max(0, px * px + py * py + pz * pz - h * h)) - R;
  return sqrt(q * q + h * h) - r;
};
const soft = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export const join = (k, ...list) => (x, y, z) => {
  let d = list[0](x, y, z);
  for (let i = 1; i < list.length; i++) d = soft(d, list[i](x, y, z), k);
  return d;
};
export const cut = (k, a, ...list) => (x, y, z) => {
  let d = -a(x, y, z);
  for (const b of list) d = soft(d, b(x, y, z), k);
  return -d;
};
export const both = (k, a, b) => (x, y, z) => -soft(-a(x, y, z), -b(x, y, z), k);
export const grow = (a, by) => (typeof by === 'number' ? (x, y, z) => a(x, y, z) - by : (x, y, z) => a(x, y, z) - by(x, y, z));
export const mirrored = (a) => (x, y, z) => a(x, abs(y), z);
/** The same body somewhere else, larger or smaller */
export const placed = (a, [X, Y, Z], size = 1) => (x, y, z) => a((x - X) / size, (y - Y) / size, (z - Z) / size) * size;
