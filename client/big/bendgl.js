// The same sums as bend.js, for the graphics card. Whoever changes one of the two changes the other: test/bigpage.mjs compares them.
//
//   sizeOf(grid, dents)          how many texels the numbers of one part take
//   write(table, data, at)       table from tableOf() → floats, four a texel, from texel `at` on
//   BEND                         GLSL: vec4 bent(vec3 p, float side) → place in mm, and how far the skin is stretched there
//                                brings along: uniform highp sampler2D uBig; uniform float uBigAt;
//   TEAR                         GLSL: float bigTorn(vec3 p) → distance to the nearest tear (mm, either side), for whoever cuts there
import { SHARP } from './bend.js';

export const WIDE = 256;                                    // texels in a row
export const MOST_DENTS = 12, MOST_LINES = 16;

export function sizeOf(grid, dents = MOST_DENTS) {
  const na = grid ? grid.at.length - 1 : 1, nb = grid ? grid.bt.length - 1 : 1;
  return 5 + (na - 1) + (nb - 1) + (na + 1) * (nb + 1) + 2 * na * nb + 3 * (na - 1) * nb + 3 * na * (nb - 1) + 3 * Math.min(dents, MOST_DENTS);
}

export function write(t, data, from) {
  let k = 4 * from;
  const put = (a, b, c, d) => { data[k++] = a; data[k++] = b; data[k++] = c; data[k++] = d; };
  const { axes, na, nb, at, bt } = t, dents = t.dents.slice(-MOST_DENTS);
  put(...axes[0], t.kind); put(...axes[1], t.wall); put(at[0], at[na], bt[0], bt[nb]); put(na, nb, dents.length, t.ragged ? 1 : 0); put(...axes[2], 0);
  for (const l of t.lineA) put(l.edge, l.h, l.even, l.lean);
  for (const l of t.lineB) put(l.edge, l.h, l.even, l.lean);
  for (const n of t.nodes) put(n[0], n[1], 0, 0);
  for (const c of t.cells) { put(...c.q); put(...c.p, 0); }
  for (const s of [...t.seamA, ...t.seamB]) { put(s.high, s.folds, -s.bentU, s.bentV); put(s.torn, s.crease, s.cu, s.cv); put(s.w1, s.w2, 0, 0); }
  for (const d of dents) { put(...d.at, d.a); put(...d.n, d.deep); put(d.R, d.spin, d.t, 0); }
  return k / 4 - from;
}

const HALF_PI = '1.5707963267949', PI = '3.1415926535898';

const FIRST = /* glsl */`
uniform highp sampler2D uBig;
uniform float uBigAt;
vec4 big(int k) { k += int(uBigAt); return texelFetch(uBig, ivec2(k % ${WIDE}, k / ${WIDE}), 0); }
float bigRidge(float x) { return asin(${SHARP} * sin(${PI} * x)) / ${Math.asin(SHARP).toFixed(10)}; }
float bigTri(float x) { return abs(2.0 * fract(x) - 1.0) * 2.0 - 1.0; }
float bigJag(float s) { return 3.2 * bigTri(s / 23.0) + 1.7 * bigTri(s / 9.1 + 0.3) + 0.7 * bigTri(s / 4.3 + 0.7); }
vec3 bigTurn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float bigStar(vec3 r, vec3 n, float spin) {
  vec3 e = normalize(abs(n.z) < 0.8 ? vec3(-n.y, n.x, 0.0) : vec3(0.0, -n.z, n.y)), f = cross(n, e);
  float a = atan(dot(r, f), dot(r, e));
  return cos(3.0 * a + 6.2832 * spin) * 0.6 + cos(5.0 * a + 9.1 * spin) * 0.4;
}
vec2 bigOff(vec4 h2, int oN, int na, int nb, float a, float b) {
  float sa = clamp((a - h2.x) / (h2.y - h2.x), 0.0, 1.0) * float(na), sb = clamp((b - h2.z) / (h2.w - h2.z), 0.0, 1.0) * float(nb);
  int i = min(na - 1, int(sa)), j = min(nb - 1, int(sb)); float u = sa - float(i), v = sb - float(j);
  return mix(mix(big(oN + i * (nb + 1) + j).xy, big(oN + (i + 1) * (nb + 1) + j).xy, u), mix(big(oN + i * (nb + 1) + j + 1).xy, big(oN + (i + 1) * (nb + 1) + j + 1).xy, u), v);
}
// x: which cell, y: how far over to the next, zw: middle of the line and half its width
vec4 bigAmong(int first, int count, float x) {
  int k = 0; vec4 l = count < 1 ? vec4(1e9, 1.0, 0.0, 0.0) : big(first);
  for (int i = 1; i < ${MOST_LINES}; i++) { if (i >= count) break; vec4 m = big(first + i); if (x > m.x - m.y) { k = i; l = m; } else break; }
  float s = clamp((x - l.x + l.y) / (2.0 * l.y), 0.0, 1.0), soft = s * s * (3.0 - 2.0 * s);
  return vec4(float(k), soft + (s - soft) * l.z, l.x, l.y);
}
`;
export const BEND = /* glsl */`${FIRST}
float bigBacks(vec4 s, float in01, float h, float wall) {
  if (s.x <= 0.0) return 0.0;
  float H = 2.0 * h / s.y, f = abs(fract(in01 * s.y) - 0.5) * H, w = f / (wall + 1.5);
  return min(0.25, 1.6 * s.x / H * s.x / H) * exp(-w * w);
}
// folds are highest in the middle of a cell and fade into the next
vec2 bigFading(float x, float lo, float hi, int n) {
  if (n < 2) return vec2(0.0);
  float s = clamp((x - lo) / (hi - lo) * float(n) - 0.5, 0.0, float(n - 1)), k = min(float(n - 2), floor(s)), u = s - k;
  return vec2(k, u * u * (3.0 - 2.0 * u));
}
// side: which bank of a tear this belongs to (-1, 1), 0 = see for yourself
vec4 bent(vec3 p, float side) {
  vec4 h0 = big(0), h1 = big(1), h2 = big(2), h3 = big(3), h4 = big(4);
  int kind = int(h0.w + 0.5), na = int(h3.x + 0.5), nb = int(h3.y + 0.5), dents = int(h3.z + 0.5);
  float wall = h1.w, tear = h3.w, strain = 0.0;
  int oA = 5, oB = oA + na - 1, oN = oB + nb - 1, oC = oN + (na + 1) * (nb + 1), oSA = oC + 2 * na * nb, oSB = oSA + 3 * (na - 1) * nb, oD = oSB + 3 * na * (nb - 1);
  vec3 q = p;
  for (int i = 0; i < ${MOST_DENTS}; i++) {
    if (i >= dents) break;
    vec4 d0 = big(oD + 3 * i), d1 = big(oD + 3 * i + 1), d2 = big(oD + 3 * i + 2);
    vec3 e = p - d0.xyz; float along = dot(e, d1.xyz);
    vec3 r3 = e - along * d1.xyz; float r = length(r3), same = clamp(2.0 - abs(along) / (2.5 * d2.z + 0.3 * r), 0.0, 1.0);
    if (same <= 0.0) continue;
    float R = d2.x * (1.0 + 0.11 * bigStar(r3, d1.xyz, d2.y));
    float k = same * max(0.0, log(R / sqrt(r * r + d0.w * d0.w)) / log(R / d0.w));
    q += d1.xyz * d1.w * k;
    if (r < R) { float a = d1.w * r / ((r * r + d0.w * d0.w) * log(R / d0.w)), b = r / (0.7 * d0.w); strain += min(0.14, 0.4 * a * a + 0.5 * wall * abs(d1.w) / (d0.w * d0.w) * exp(-b * b)); }
  }
  vec3 at = vec3(0.0);
  if (kind == 0) at = bigTurn(big(oC), q) + big(oC + 1).xyz;
  else {

  float a = dot(p, h0.xyz), b = dot(p, h1.xyz), c = dot(p, h4.xyz);
  if (kind == 1) { vec2 off = bigOff(h2, oN, na, nb, a, b); a += off.x; b += off.y; }
  vec4 A = bigAmong(oA, na - 1, a), B = bigAmong(oB, nb - 1, b);
  int i = int(A.x + 0.5), j = int(B.x + 0.5), i1 = min(na - 1, i + 1), j1 = min(nb - 1, j + 1);
  float fa = A.y, fb = B.y, f0 = fa, f1 = fa, g0 = fb, g1 = fb, up = 0.0;

  if (na > 1) {
    int k0 = oSA + 3 * (i * nb + j), k1 = oSA + 3 * (i * nb + j1);
    float s = a - A.z, h = A.w; vec4 s0 = big(k0), t0 = big(k0 + 1), t1 = big(k1 + 1);
    float rag = s + tear * bigJag(b + c), over = side != 0.0 ? step(0.0, side) : step(1e-7, rag);
    if (t0.x > 0.5) f0 = over;
    if (t1.x > 0.5) f1 = over;
    if (abs(s) < 1.6 * h + 40.0) {
      float in01 = (s + h) / (2.0 * h);
      if (kind == 1) {
        if (in01 > 0.0 && in01 < 1.0) {
          vec2 F = bigFading(b, h2.z, h2.w, nb); int m0 = oSA + 3 * (i * nb + int(F.x + 0.5)), m1 = m0 + (nb > 1 ? 3 : 0); vec4 u0 = big(m0), u1 = big(m1);
          float lean = big(oA + i).w, on01 = in01 * (1.0 + lean * (1.0 - in01));
          up += mix(u0.x * bigRidge(on01 * u0.y), u1.x * bigRidge(on01 * u1.y), F.y) / (1.0 + lean * (1.0 - 2.0 * in01));
          float e = (in01 - 0.5) * 3.2; e = exp(-e * e);
          strain += mix(big(m0 + 1).y, big(m1 + 1).y, F.y) * e + mix(bigBacks(u0, on01, h, wall), bigBacks(u1, on01, h, wall), F.y);
        }
      } else {
        vec4 t2 = big(k0 + 2); vec3 U = h1.xyz, V = cross(h0.xyz, h1.xyz);
        float y = dot(p, U) - t0.z, z = dot(p, V) - t0.w; bool onU = abs(y) / t2.x > abs(z) / t2.y;
        vec3 way = onU ? U : V; float along = clamp((onU ? z / t2.y : y / t2.x) / max(max(abs(y) / t2.x, abs(z) / t2.y), 1e-6), -1.0, 1.0), sgn = 1.0 - 2.0 * step(onU ? y : z, -1e-9), flat01 = cos(${HALF_PI} * along), off = 0.0;
        if (kind == 2) {
          if (s0.x > 0.0 && in01 > 0.0 && in01 < 1.0) { off += (2.0 * float(onU) - 1.0) * s0.x * bigRidge(in01 * s0.y) * sqrt(max(flat01, 0.0)); strain += bigBacks(s0, in01, h, wall) * (0.35 + 0.65 * flat01); }
          float angle = onU ? s0.w : s0.z, reach = 0.62 * (t2.x + t2.y), deep = onU ? t2.x : t2.y, far = abs(s) / reach;
          if (far < 1.0) {
            float cave = min(0.85 * deep, 1.1 * deep * abs(angle)), ramp = (1.0 - far * far) * (1.0 - far * far);
            if (angle * sgn > 0.0) { off -= cave * ramp * flat01; float w = s / (2.0 * wall + 4.0); strain += min(0.2, abs(angle) * 0.16) * exp(-w * w) * flat01; }
            float other = onU ? s0.z : s0.w, wide = onU ? t2.y : t2.x, near = clamp(0.5 + 0.5 * along * (other > 0.0 ? 1.0 : -1.0), 0.0, 1.0);
            off += min(0.32 * wide, 0.42 * wide * abs(other)) * ramp * flat01 * near;
          }
        }
        if (in01 > 0.0 && in01 < 1.0) { float e = (in01 - 0.5) * 3.0; strain += t0.y * exp(-e * e); }
        q += way * sgn * off;
      }
    }
  }
  if (nb > 1) {
    int k0 = oSB + 3 * (i * (nb - 1) + j), k1 = oSB + 3 * (i1 * (nb - 1) + j);
    float s = b - B.z, h = B.w, in01 = (s + h) / (2.0 * h); vec4 t0 = big(k0 + 1), t1 = big(k1 + 1);
    float rag = s + tear * bigJag(a + c), over = side != 0.0 ? step(0.0, side) : step(1e-7, rag);
    if (t0.x > 0.5) g0 = over;
    if (t1.x > 0.5) g1 = over;
    if (in01 > 0.0 && in01 < 1.0) {
      vec2 F = bigFading(a, h2.x, h2.y, na); int m0 = oSB + 3 * (int(F.x + 0.5) * (nb - 1) + j), m1 = m0 + (na > 1 ? 3 * (nb - 1) : 0); vec4 u0 = big(m0), u1 = big(m1);
      float lean = big(oB + j).w, on01 = in01 * (1.0 + lean * (1.0 - in01));
      up += mix(u0.x * bigRidge(on01 * u0.y), u1.x * bigRidge(on01 * u1.y), F.y) / (1.0 + lean * (1.0 - 2.0 * in01));
      float e = (in01 - 0.5) * 3.2; e = exp(-e * e);
      strain += mix(big(m0 + 1).y, big(m1 + 1).y, F.y) * e + mix(bigBacks(u0, on01, h, wall), bigBacks(u1, on01, h, wall), F.y);
    }
  }
  q += h4.xyz * up;

  vec4 w = vec4((1.0 - f0) * (1.0 - g0), f0 * (1.0 - g1), (1.0 - f1) * g0, f1 * g1);
  w /= max(w.x + w.y + w.z + w.w, 1e-9);
  int c0 = oC + 2 * (i * nb + j), c1 = oC + 2 * (i1 * nb + j), c2 = oC + 2 * (i * nb + j1), c3 = oC + 2 * (i1 * nb + j1);
  if (w.x > 1e-6) at += w.x * (bigTurn(big(c0), q) + big(c0 + 1).xyz);
  if (w.y > 1e-6) at += w.y * (bigTurn(big(c1), q) + big(c1 + 1).xyz);
  if (w.z > 1e-6) at += w.z * (bigTurn(big(c2), q) + big(c2 + 1).xyz);
  if (w.w > 1e-6) at += w.w * (bigTurn(big(c3), q) + big(c3 + 1).xyz);
  }
  return vec4(at, strain);
}
`;
export const TEAR = /* glsl */`${FIRST}
float bigTorn(vec3 p) {
  vec4 h0 = big(0), h1 = big(1), h2 = big(2), h3 = big(3), h4 = big(4); int kind = int(h0.w + 0.5), na = int(h3.x + 0.5), nb = int(h3.y + 0.5); float tear = h3.w, best = 1e3;
  int oA = 5, oB = oA + na - 1, oN = oB + nb - 1, oSA = oN + (na + 1) * (nb + 1) + 2 * na * nb, oSB = oSA + 3 * (na - 1) * nb;
  float a = dot(p, h0.xyz), b = dot(p, h1.xyz), c = dot(p, h4.xyz);
  if (kind == 1) { vec2 off = bigOff(h2, oN, na, nb, a, b); a += off.x; b += off.y; }
  vec4 A = bigAmong(oA, na - 1, a), B = bigAmong(oB, nb - 1, b); int i = int(A.x + 0.5), j = int(B.x + 0.5);
  if (na > 1 && big(oSA + 3 * (i * nb + (B.y < 0.5 ? j : min(nb - 1, j + 1))) + 1).x > 0.5) best = a - A.z + tear * bigJag(b + c);
  if (nb > 1 && big(oSB + 3 * ((A.y < 0.5 ? i : min(na - 1, i + 1)) * (nb - 1) + j) + 1).x > 0.5) { float rag = b - B.z + tear * bigJag(a + c); if (abs(rag) < abs(best)) best = rag; }
  return best;
}
`;
