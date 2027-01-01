// Printed labels on the things that have them: cells, controllers, receivers. They say what the item is called in the catalogue and nothing invented.
import { CanvasTexture, Color, Mesh, MeshPhysicalMaterial, PlaneGeometry, Matrix4, SRGBColorSpace } from 'three';

const KINDS = new Set(['battery', 'esc', 'receiver', 'bec', 'pdb', 'servo', 'gearmotor']);
const FONT = '"National Park", "Bahnschrift", "Arial Narrow", Arial, sans-serif';

export function labelFor(item) {
  if (!KINDS.has(item.spec.kind) || item.clear) return null;
  const face = flatFace(item);
  if (!face || face.w < 9 || face.h < 5) return null;
  const canvas = document.createElement('canvas'), k = Math.min(16, 900 / face.w);
  canvas.width = Math.round(face.w * k); canvas.height = Math.round(face.h * k);
  const c = canvas.getContext('2d');
  c.scale(k, k);
  (DRAW[item.spec.kind] ?? drawPlain)(c, face.w, face.h, item.spec);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  const material = new MeshPhysicalMaterial({ map, transparent: true, roughness: 0.42, clearcoat: item.spec.kind === 'battery' ? 0.5 : 0.1, clearcoatRoughness: 0.25, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(face.w / 1000, face.h / 1000), material);
  mesh.applyMatrix4(face.matrix); mesh.receiveShadow = true; mesh.renderOrder = 1;
  return { mesh, dispose() { mesh.geometry.dispose(); map.dispose(); material.dispose(); } };
}

// The biggest flat side that looks up or outwards: its size in mm and where a label on it goes.
function flatFace({ raw: { v, i }, frame }) {
  const axes = [[frame.x, frame.y, frame.z], [frame.y, frame.z, frame.x], [frame.z, frame.x, frame.y]], best = { score: 0 };
  for (const [ax, ay, az] of axes) for (const sign of [1, -1]) {
    let area = 0, deep = -Infinity; const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], dot = (k, a) => (v[k] - frame.origin.x) * a.x + (v[k + 1] - frame.origin.y) * a.y + (v[k + 2] - frame.origin.z) * a.z;
    for (let k = 0; k < v.length; k += 3) deep = Math.max(deep, dot(k, az) * sign);
    for (let t = 0; t < i.length; t += 3) {
      const p = [i[t] * 3, i[t + 1] * 3, i[t + 2] * 3];
      if (p.some((k) => dot(k, az) * sign < deep - 0.05)) continue;
      const q = p.map((k) => [dot(k, ax), dot(k, ay)]);
      area += Math.abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])) / 2;
      for (const [x, y] of q) { lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); }
    }
    const w = hi[0] - lo[0], h = hi[1] - lo[1];
    if (!(area > 0.75 * w * h)) continue;
    const up = az.z * sign, score = area * (up > 0.5 ? 3 : up < -0.5 ? 0.05 : 1);
    if (score > best.score) Object.assign(best, { score, ax, ay, az, sign, deep, w, h, cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2 });
  }
  if (!best.score) return null;
  let { ax, ay, w, h } = best; const n = best.az.clone().multiplyScalar(best.sign);
  const centre = frame.origin.clone().addScaledVector(best.ax, best.cx).addScaledVector(best.ay, best.cy).addScaledVector(n, best.deep + 0.08);
  if (h > w) [ax, ay, w, h] = [ay, ax, h, w];
  let x = ax.clone(); if (x.x + x.y * 0.3 + x.z * 0.1 > 0) x.negate();                 // readable from behind the machine, where people stand
  const y = n.clone().cross(x);
  return { w: w * 0.96, h: h * 0.94, matrix: new Matrix4().makeBasis(x, y, n).setPosition(centre.multiplyScalar(0.001)) };
}

const ink = (hex) => { const c = new Color(hex ?? '#222').convertLinearToSRGB(); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1 > 0.55 ? '#16171b' : '#f4f3ee'; };
function fit(c, text, x, y, width, size, weight = 700, align = 'left') {
  c.font = `${weight} ${size}px ${FONT}`;
  const w = c.measureText(text).width, k = Math.min(1, width / w);
  c.font = `${weight} ${size * k}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(text, x, y);
}

function drawBattery(c, w, h, spec) {
  const colour = spec.colour ?? '#2b2e36', text = spec.name ?? '', cells = /(\d+)\s*S\b/i.exec(text)?.[1], mah = /([\d.,]+)\s*(m?Ah)/i.exec(text), rate = /(\d+)\s*C\b/.exec(text)?.[1];
  c.fillStyle = colour; c.fillRect(0, 0, w, h);
  c.fillStyle = '#f2f0e8'; c.fillRect(0, h * 0.14, w, h * 0.055); c.fillRect(0, h * 0.86, w, h * 0.03);
  c.fillStyle = '#131418'; c.fillRect(w * 0.64, h * 0.195, w * 0.36, h * 0.665);
  c.fillStyle = ink(colour);
  if (mah) fit(c, mah[1], w * 0.05, h * 0.44, w * 0.40, h * 0.42, 800);
  if (mah) fit(c, mah[2], w * 0.47, h * 0.52, w * 0.15, h * 0.16, 600);
  fit(c, mah ? `${cells ? `${cells} cells in series` : text}` : text, w * 0.05, h * 0.74, w * 0.56, h * 0.13, 500);
  c.fillStyle = '#f4f3ee';
  if (cells) { fit(c, `${cells}S`, w * 0.68, h * 0.40, w * 0.28, h * 0.30, 800); fit(c, `${(cells * 3.7).toFixed(1)} V`, w * 0.68, h * 0.66, w * 0.13, h * 0.15, 600); }
  if (rate) fit(c, `${rate}C`, w * 0.96, h * 0.66, w * 0.13, h * 0.15, 600, 'right');
  c.fillStyle = '#f4b400'; c.beginPath(); c.moveTo(w * 0.9, h * 0.27); c.lineTo(w * 0.935, h * 0.46); c.lineTo(w * 0.865, h * 0.46); c.fill();
  c.fillStyle = '#131418'; fit(c, '!', w * 0.9, h * 0.40, w * 0.03, h * 0.13, 800, 'center');
}

function drawPlain(c, w, h, spec) {
  const dark = ink(spec.colour) === '#f4f3ee';
  c.strokeStyle = c.fillStyle = dark ? '#eceae2' : '#1a1b1f';
  c.lineWidth = Math.max(0.25, h * 0.022);
  c.strokeRect(w * 0.05, h * 0.12, w * 0.9, h * 0.76);
  const words = (spec.name ?? spec.id).replace(/(\d) (A|V|C|mm|mAh|Ah|Nm|kg|W|Kv|channel|ch)\b/g, '$1\u00a0$2').split(' '), half = Math.ceil(words.length / 2), two = words.length > 2 && h > w * 0.22;
  if (two) { fit(c, words.slice(0, half).join(' '), w * 0.1, h * 0.36, w * 0.8, h * 0.30, 700); fit(c, words.slice(half).join(' '), w * 0.1, h * 0.66, w * 0.8, h * 0.24, 500); }
  else fit(c, words.join(' '), w * 0.1, h * 0.5, w * 0.8, h * 0.34, 700);
}

function drawReceiver(c, w, h, spec) {
  drawPlain(c, w, h * 0.7, spec);
  const n = Number(/(\d+)\s*ch/i.exec(spec.name ?? '')?.[1] ?? 6);
  c.fillStyle = ink(spec.colour);
  for (let k = 1; k <= n; k++) fit(c, String(k), (w * (k - 0.3)) / n * 0.94, h * 0.84, w / n, h * 0.16, 600, 'center');
}

const DRAW = { battery: drawBattery, receiver: drawReceiver, esc: drawPlain, gearmotor: () => {} };
KINDS.delete('gearmotor');
