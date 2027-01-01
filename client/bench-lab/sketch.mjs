// A picture of the bench without a browser: plain shapes, no light, no shadows, no lens. What lies in front of what is right, and that is
// what it is for: whoever changes how hands move can look at hundreds of moments while the two places for real pictures are taken.
// Hands are balls (their joints): the owner's right one yellow, the left one orange, the gloves that help light blue and violet.
//   const sketch = new Sketch(640, 360); sketch.draw(bench, crew, camera) → a tile; Sketch.sheet(tiles, columns) → a PNG in a Buffer
import zlib from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { MAT, TOP } from '../house/bench/floor.js';

const HANDS = { you: { R: [250, 214, 60], L: [250, 150, 50] }, gloves: { R: [110, 200, 250], L: [180, 140, 250] } };
const SUN = new Vector3(-0.45, -0.55, 0.75).normalize(), m = new Matrix4(), w = new Matrix4(), v = new Vector3(), c = new Vector3(), n = new Vector3();
const BOXES = [[[0.02, 0.37, TOP], [0.56, 0.49, TOP + 0.10], [214, 178, 90]], [[-0.82, 0.33, TOP], [-0.50, 0.50, TOP + 0.09], [40, 110, 70]]];

export class Sketch {
  constructor(width = 640, height = 360) {
    Object.assign(this, { width, height, far: new Float32Array(width * height), rgb: new Uint8Array(width * height * 3) });
  }

  draw(bench, crew, camera) {
    const { width, height, far, rgb } = this;
    far.fill(Infinity);
    for (let i = 0; i < width * height; i++) { rgb[i * 3] = 70; rgb[i * 3 + 1] = 84; rgb[i * 3 + 2] = 80; }
    camera.updateMatrixWorld();
    this.eye = camera.position;
    this.view = m.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse).clone();
    this.box([-0.97, -0.53, TOP - 0.03], [0.97, 0.53, TOP], [196, 160, 108]);
    this.box([-0.55, -0.42, TOP], [0.62, 0.30, MAT - 0.002], [150, 205, 180]);
    for (const [lo, hi, colour] of BOXES) this.box(lo, hi, colour);
    const robot = bench.standing.root;
    bench.group.updateMatrixWorld(true);
    let k = 0;
    for (const top of [bench.group, crew.group, crew.still].filter(Boolean)) {
      top.updateMatrixWorld(true);
      top.traverseVisible((o) => {
        if (!o.isMesh || !o.geometry?.attributes.position || o.isSprite || o.material?.uniforms?.uN || o.geometry.attributes.position.count < 4) return;
        if (o.parent?.name?.startsWith?.('shadow')) return;
        let on = null;
        for (let p = o; p; p = p.parent) if (p === robot) { on = true; break; }
        k++;
        const tone = on ? [[232, 120, 50], [120, 124, 130], [90, 96, 110], [200, 200, 205], [240, 150, 70]][k % 5] : top === bench.group ? [70, 120, 150] : [205, 50, 45];
        if (o.isInstancedMesh) for (let i = 0; i < Math.min(o.count, 200); i++) { o.getMatrixAt(i, w); this.mesh(o.geometry, w.premultiply(o.matrixWorld), [60, 60, 66]); } else this.mesh(o.geometry, o.matrixWorld, tone);
      });
    }
    for (const worker of crew.workers) {
      const f = worker.figure;
      if (!worker.helps) {
        this.ball(f.pos, f.radius, [40, 130, 80]);
        for (const s of [-1, 1]) this.ball(v.copy(f.pos).addScaledVector(f.forward, 0.115).addScaledVector(f.up, 0.045).addScaledVector(f.right, s * 0.055).clone(), 0.022, [250, 250, 240]);
      }
      for (const lane of worker.lanes) for (const side of ['R', 'L']) {
        const hand = lane.pair[side], s = hand.u.uS.value;
        if (!hand.mesh.visible) continue;
        for (let i = 0; i < hand.nodes.length / 4; i++) this.ball(v.fromArray(hand.nodes, i * 4).multiplyScalar(s).applyQuaternion(hand.q).add(hand.p).clone(), hand.nodes[i * 4 + 3] * s, HANDS[worker.helps ? 'gloves' : 'you'][side]);
      }
    }
    return Uint8Array.from(rgb);
  }

  box(lo, hi, colour) {
    const p = [];
    for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) p.push(x, y, z);
    this.triangles(p, [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 1, 5, 7, 1, 7, 3, 0, 2, 6, 0, 6, 4], colour);
  }

  mesh(geometry, matrix, colour) {
    const { position } = geometry.attributes, p = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(p, i * 3);
    this.triangles(p, geometry.index?.array ?? null, colour);
  }

  triangles(p, index, colour) {
    const e = this.view.elements, { width, height, far, rgb } = this, count = p.length / 3, s = new Float32Array(p.length);
    for (let i = 0; i < count; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], q = e[3] * x + e[7] * y + e[11] * z + e[15];
      s[i * 3] = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / q + 1) * width / 2; s[i * 3 + 1] = (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / q) * height / 2; s[i * 3 + 2] = q;
    }
    const many = index ? index.length : count;
    for (let t = 0; t + 2 < many; t += 3) {
      const a = (index ? index[t] : t) * 3, b = (index ? index[t + 1] : t + 1) * 3, d = (index ? index[t + 2] : t + 2) * 3;
      if (s[a + 2] < 0.03 || s[b + 2] < 0.03 || s[d + 2] < 0.03) continue;
      const ax = s[a], ay = s[a + 1], bx = s[b] - ax, by = s[b + 1] - ay, dx = s[d] - ax, dy = s[d + 1] - ay, area = bx * dy - by * dx;
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, s[b], s[d]) - 0.5)), x1 = Math.min(width - 1, Math.floor(Math.max(ax, s[b], s[d]) - 0.5));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, s[b + 1], s[d + 1]) - 0.5)), y1 = Math.min(height - 1, Math.floor(Math.max(ay, s[b + 1], s[d + 1]) - 0.5));
      if (x0 > x1 || y0 > y1) continue;
      n.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).cross(c.set(p[d] - p[a], p[d + 1] - p[a + 1], p[d + 2] - p[a + 2])).normalize();
      if (n.dot(c.copy(this.eye).sub(v.set(p[a], p[a + 1], p[a + 2]))) < 0) n.negate();
      const light = 0.62 + 0.42 * Math.max(-0.4, n.dot(SUN));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, k = (px * dy - py * dx) / area, l = (bx * py - by * px) / area;
        if (k < 0 || l < 0 || k + l > 1) continue;
        const z = 1 / ((1 - k - l) / s[a + 2] + k / s[b + 2] + l / s[d + 2]), i = y * width + x;
        if (z >= far[i]) continue;
        far[i] = z;
        rgb[i * 3] = Math.min(255, colour[0] * light); rgb[i * 3 + 1] = Math.min(255, colour[1] * light); rgb[i * 3 + 2] = Math.min(255, colour[2] * light);
      }
    }
  }

  ball(p, r, colour) {
    const e = this.view.elements, { width, height, far, rgb } = this, q = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15];
    if (q < 0.05) return;
    const x = ((e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) / q + 1) * width / 2, y = (1 - (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) / q) * height / 2, wide = (r / q) * Math.hypot(e[1], e[5], e[9]) * height / 2;
    for (let j = Math.max(0, Math.ceil(y - wide)); j <= Math.min(height - 1, y + wide); j++) for (let i = Math.max(0, Math.ceil(x - wide)); i <= Math.min(width - 1, x + wide); i++) {
      const a = (i - x) / wide, b = (j - y) / wide, d = a * a + b * b;
      if (d > 1) continue;
      const up = Math.sqrt(1 - d), z = q - up * r, k = j * width + i;
      if (z >= far[k]) continue;
      far[k] = z;
      const light = 0.55 + 0.5 * Math.max(-0.2, up * 0.6 - a * 0.35 - b * 0.7);
      for (let u = 0; u < 3; u++) rgb[k * 3 + u] = Math.min(255, colour[u] * light);
    }
  }

  // Tiles side by side in one PNG
  sheet(tiles, columns = 4) {
    const { width, height } = this, rows = Math.ceil(tiles.length / columns), W = width * columns, raw = Buffer.alloc((W * 3 + 1) * height * rows);
    tiles.forEach((tile, k) => {
      const ox = (k % columns) * width * 3 + 1, oy = Math.floor(k / columns) * height;
      for (let y = 0; y < height; y++) Buffer.from(tile.buffer, y * width * 3, width * 3).copy(raw, (oy + y) * (W * 3 + 1) + ox);
    });
    const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out; };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(W, 0); head.writeUInt32BE(height * rows, 4); head[8] = 8; head[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
  }
}
