// Small vector / quaternion kit. Quaternions are [w, x, y, z]. World is Z-up, x forward, y left.
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
export const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a, fallback = [0, 0, 1]) => { const l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fallback.slice(); };
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const reject = (a, n) => mad(a, n, -dot(a, n)); // part of a perpendicular to unit n
export const clampLen = (a, m) => { const l = len(a); return l > m ? mul(a, m / l) : a; };

export const qid = () => [1, 0, 0, 0];
export const qmul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
export const qinv = (q) => [q[0], -q[1], -q[2], -q[3]];
export const qnorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
export const qrot = (q, v) => {
  const [w, x, y, z] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
export const qrotInv = (q, v) => qrot(qinv(q), v);
export const qaxis = (axis, ang) => { const s = Math.sin(ang / 2); return [Math.cos(ang / 2), axis[0] * s, axis[1] * s, axis[2] * s]; };
export const qx = (a) => [Math.cos(a / 2), Math.sin(a / 2), 0, 0];
export const qy = (a) => [Math.cos(a / 2), 0, Math.sin(a / 2), 0];
export const qz = (a) => [Math.cos(a / 2), 0, 0, Math.sin(a / 2)];
export const qlog = (q) => { // rotation vector
  let [w, x, y, z] = q; if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const s = Math.hypot(x, y, z); if (s < 1e-9) return [2 * x, 2 * y, 2 * z];
  const k = 2 * Math.atan2(s, w) / s; return [x * k, y * k, z * k];
};
export const qexp = (r) => { const a = len(r); return a < 1e-9 ? [1, r[0] / 2, r[1] / 2, r[2] / 2] : qaxis([r[0] / a, r[1] / a, r[2] / a], a); };
export const qslerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
  if (d > 0.9995) return qnorm([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]);
  const th = Math.acos(d), s = Math.sin(th), p = Math.sin((1 - t) * th) / s, q = Math.sin(t * th) / s;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q];
};
// quaternion from orthonormal column axes
export const qbasis = (x, y, z) => {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22; let w, a, b, c, s;
  if (tr > 0) { s = Math.sqrt(tr + 1) * 2; w = s / 4; a = (m21 - m12) / s; b = (m02 - m20) / s; c = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; a = s / 4; b = (m01 + m10) / s; c = (m02 + m20) / s; }
  else if (m11 > m22) { s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; a = (m01 + m10) / s; b = s / 4; c = (m12 + m21) / s; }
  else { s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; a = (m02 + m20) / s; b = (m12 + m21) / s; c = s / 4; }
  return qnorm([w, a, b, c]);
};
export const yawOf = (q) => { const f = qrot(q, [1, 0, 0]); return Math.atan2(f[1], f[0]); };
// Split q into swing * twist around unit axis
export const swingTwist = (q, axis) => {
  const p = q[1] * axis[0] + q[2] * axis[1] + q[3] * axis[2];
  let t = [q[0], axis[0] * p, axis[1] * p, axis[2] * p];
  const l = Math.hypot(...t); t = l < 1e-9 ? qid() : t.map((v) => v / l);
  return { swing: qmul(q, qinv(t)), twist: t, angle: 2 * Math.atan2(t[1] * axis[0] + t[2] * axis[1] + t[3] * axis[2], t[0]) };
};

// Smooth 1-D noise, deterministic by seed
export function noise1(seed) {
  const h = (n) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  return (t) => { const i = Math.floor(t), f = t - i, u = f * f * f * (f * (f * 6 - 15) + 10); return lerp(h(i), h(i + 1), u); };
}
