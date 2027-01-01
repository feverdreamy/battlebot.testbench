// The store with every kind of part in it, three to thirty of each, and what it costs to draw. For parts-lab.js:
//   parts.html?store[&size=2560x1440][&at=door|shelf|hand: only from there][&say]       the size is that of the picture, whatever the window has
import { BoxGeometry, InstancedMesh, Matrix4, MeshPhysicalMaterial, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { Many } from './parts/many.js';

const DEEP = 0.4, LEVELS = [0.18, 0.52, 0.86, 1.2, 1.54], AISLE = 0.75, GAP = 0.004, MOST = 0.27, UP = new Quaternion(),
  STANDS = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2), ACROSS = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);

/** How a part lies on a board: { turn, w, d, h, mid } in metres */
function lying(entry) {
  const [lo, hi] = entry.box, size = hi.map((x, c) => (x - lo[c]) / 1000), mid = new Vector3(...hi.map((x, c) => (x + lo[c]) / 2000)),
    stand = size[1] < Math.max(size[0], size[2]) * 1.6 && !!entry.axis, turn = (stand ? STANDS : UP).clone();
  let [w, d, h] = stand ? [size[0], size[2], size[1]] : size;
  if (d > DEEP - 0.03 || (d > w && d > 0.12)) { turn.premultiply(ACROSS); [w, d] = [d, w]; }
  return { turn, w, d, h, mid: mid.applyQuaternion(turn) };
}
const howMany = (l) => Math.max(3, Math.min(30, Math.round(30 * (0.03 / Math.max(l.w, l.d, l.h)) ** 0.9)));

/** → { many, boards, count, length }: racks on both sides of an aisle along x */
export function fill(entries, present) {
  const many = new Many({ present, pieces: 8192, corners: 4_000_000 }), kinds = [...entries].sort((a, b) => a.kind.localeCompare(b.kind) || a.size[0] - b.size[0]),
    cells = kinds.map((entry) => {
      const l = lying(entry), n = howMany(l), rows = Math.max(1, Math.floor((DEEP - 0.03) / (l.d + GAP))), layers = Math.max(1, Math.min(4, Math.floor(MOST / (l.h + 0.001)))),
        cols = Math.max(1, Math.ceil(n / rows / layers)); return { entry, ...l, n, rows, layers, cols, wide: Math.max(0.05, cols * (l.w + GAP)) + 0.03 };
    }), total = cells.reduce((s, c) => s + c.wide, 0), length = total / (LEVELS.length * 2) + 0.4, m = new Matrix4(), one = new Vector3(1, 1, 1), at = new Vector3();
  let side = 0, level = 0, x = 0, count = 0;
  for (const c of cells) {
    if (x + c.wide > length) { x = 0; if (++level === LEVELS.length) { level = 0; side++; } }
    const back = side % 2 ? -1 : 1, y0 = back * AISLE;       // the front edge of the board
    for (let k = 0; k < c.n; k++) {
      const col = k % c.cols, row = Math.floor(k / c.cols) % c.rows, up = Math.floor(k / c.cols / c.rows);
      at.set(x + 0.015 + (col + 0.5) * (c.w + GAP), y0 + back * (0.015 + (row + 0.5) * (c.d + GAP)), LEVELS[level] + (up + 0.5) * (c.h + 0.0008)).sub(c.mid);
      if (many.add(c.entry, m.compose(at, c.turn, one)) >= 0) count++;
    }
    x += c.wide;
  }
  const boards = new InstancedMesh(new BoxGeometry(length, DEEP + 0.02, 0.018), new MeshPhysicalMaterial({ color: '#a98457', roughness: 0.7 }), LEVELS.length * 2);
  for (let k = 0; k < LEVELS.length * 2; k++) boards.setMatrixAt(k, m.makeTranslation(length / 2, (k % 2 ? -1 : 1) * (AISLE + DEEP / 2), LEVELS[Math.floor(k / 2)] - 0.0095));
  boards.castShadow = boards.receiveShadow = true; return { many, boards, count, length };
}

export async function show({ ask, renderer, scene, entries, present, light, table, say, aim }) {
  const [W, H] = (ask.get('size') ?? '2560x1440').split('x').map(Number), t0 = performance.now(), store = fill(entries, present), built = performance.now() - t0, { many, boards, count, length } = store;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.domElement.style.cssText = 'width:100%;height:auto'; renderer.info.autoReset = false;
  scene.add(table(60), many.mesh, boards); aim(light, 2.6);
  const cam = new PerspectiveCamera(46, W / H, 0.02, 30), gl = renderer.getContext(), px = new Uint8Array(4), out = [], mid = length * 0.42; cam.up.set(0, 0, 1);
  const places = { door: [[-1.3, 0, 1.45], [length * 0.6, 0.12, 0.9]], shelf: [[mid, -0.45, 1.25], [mid + 0.25, AISLE + 0.1, 0.98]], hand: [[mid, AISLE - 0.26, 1.42], [mid + 0.06, AISLE + 0.08, 1.21]] };
  const look = (name) => { const [from, to] = places[name]; cam.position.set(...from); cam.lookAt(...to); cam.updateMatrixWorld(true); }, wait = () => new Promise((r) => setTimeout(r, 0));
  const last = ask.get('at');
  for (const name of last ? [last] : Object.keys(places)) {
    look(name); let made = 0; for (let k = 0; k < 260; k++) { const was = many.shapes.size + many.near.length; many.update(cam); if (many.shapes.size + many.near.length !== was) made = k; if (k - made > 6) break; await wait(); }
    for (const shadow of [true, false]) {
      renderer.shadowMap.autoUpdate = shadow; const cpu = [], whole = [], walk = [];
      for (let k = 0; k < 24; k++) {
        const a = performance.now(); many.update(cam); const b = performance.now(); renderer.info.reset(); renderer.render(scene, cam); const c = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const d = performance.now();
        if (k > 5) { walk.push(b - a); cpu.push(c - b); whole.push(d - a); } if (k % 6 === 0) await wait();
      }
      const middle = (l) => +l.sort((p, q) => p - q)[l.length >> 1].toFixed(1), levels = {}; many.pieces.forEach((p) => p && (levels[p.level] = (levels[p.level] ?? 0) + 1));
      out.push({ from: name, shadow, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, 'choosing ms': middle(walk), 'handing over ms': middle(cpu), 'whole picture ms': middle(whole), best: +whole[0].toFixed(1), levels });
    }
  }
  const memory = many.mesh.geometry, bytes = Object.values(memory.attributes).reduce((s, a) => s + a.array.byteLength, memory.index.array.byteLength);
  window.answer = { pieces: count, kinds: entries.length, size: [W, H], 'filled in ms': Math.round(built), 'MB of corners': Math.round(bytes / 1e6), corners: many.room.usedCorners, places: out }; console.log(JSON.stringify(window.answer));
  say.textContent = `${entries.length} kinds, ${count} pieces, ${JSON.stringify(out)}`.slice(0, 700); if (!ask.has('say')) say.style.display = 'none'; document.title = 'ready';
}
