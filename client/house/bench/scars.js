// A stopped picture of the very last shape, in mm in the machine's frame. Reuse the arena's cutter and bending law.
// No copy of the simulator or its materials is left in the workshop.
import { Matrix4, Vector3 } from 'three';
import { place, tableOf } from '../../../core/bend.js';
import { MOST_DENTS } from '../../big/bendgl.js';
import { refine } from '../../big/refine.js';
import { Witness } from '../../fight/witness.js';
import { HITS } from '../../look/surface.js';

// Only a live tape has poses. Take marks while it is still open, and keep their places on the metal, not in the arena.
export function marksFrom(tape, side, rows) {
  const witness = new Witness(tape, side, tape.head.robots[side]), inverse = new Matrix4();
  const parts = new Map(rows.filter((r) => r.kind === 'item').map((r) => [r.id, r]));
  for (const e of tape.events) {
    if (e.e === 'off' && e.side === side) witness.left(e.items ?? [], e.body, e.t);
    if (e.e !== 'hit' || !e.at || !e.dir) continue;
    const id = e.on === side ? e.item : e.by === side ? e.with : null, row = parts.get(id);
    if (!row || !witness.matrix(id, e.t, inverse)) continue;
    inverse.invert();
    const p = new Vector3(...e.at).applyMatrix4(inverse), n = new Vector3(...e.dir).transformDirection(inverse);
    (row.marks ??= []).push({ p, n, J: e.J });
    if (row.marks.length > HITS) row.marks.shift();
  }
}

function table(form) {
  const { grid, dents, torn } = form, n = grid?.grid?.length ?? 1;
  let { cells } = form;
  if (!cells || cells.length !== 7 * n) {
    cells = new Float32Array(7 * n);
    for (let k = 0; k < n; k++) cells[7 * k + 3] = 1;
  }
  return tableOf(grid, cells, dents.slice(-MOST_DENTS), torn, true);
}

export function* bentSkin(whole, form) {
  const bend = table(form), skin = yield* refine(whole, bend);
  const { position, normal } = skin.attributes, p = [0, 0, 0], a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let k = 0; k < position.count; k += 3) {
    if (k % 1200 === 0) yield;
    for (let i = k; i < k + 3; i++) {
      p[0] = position.getX(i) * 1000;
      p[1] = position.getY(i) * 1000;
      p[2] = position.getZ(i) * 1000;
      place(bend, p, p);
      position.setXYZ(i, p[0] / 1000, p[1] / 1000, p[2] / 1000);
    }
    // The fourth component of the packed normal carries finish data. Preserve it.
    a.fromBufferAttribute(position, k);
    b.fromBufferAttribute(position, k + 1).sub(a);
    c.fromBufferAttribute(position, k + 2).sub(a);
    b.cross(c).normalize();
    for (let i = k; i < k + 3; i++) normal.setXYZ(i, b.x, b.y, b.z);
  }
  skin.computeBoundingBox();
  skin.computeBoundingSphere();
  return skin;
}

// A whole wreck shares one time allowance. A little work on each part, in turn.
const queue = [];
let timer = null;
function shape() {
  timer = null;
  const until = performance.now() + 3;
  while (queue.length && performance.now() < until) {
    const step = queue.shift();
    if (step()) queue.push(step);
  }
  if (queue.length) timer = setTimeout(shape, 12);
}

export function scars(built, id, row) {
  if (row.mesh?.v && row.mesh.i) {
    built.updateMesh(id, row.mesh);
    const item = built.byId.get(id);
    if (item) item.hot = item.u.uHot.value = 0;
  }
  if (row.burnt) built.burn(id, row.burnt);
  for (const { p, n, J } of row.marks ?? []) built.mark(id, p, n, J);
  const item = built.byId.get(id), node = item?.node;
  if (!row.form || !node?.geometry?.attributes.position.count) return;
  const whole = node.geometry, job = bentSkin(whole, row.form);
  // One time slice, then back to the hands. If the part is put away while it bends the unused work goes with it.
  let gone = false;
  const stop = () => { gone = true; };
  whole.addEventListener('dispose', stop);
  queue.push(() => {
    if (gone || node.geometry !== whole) return false;
    const next = job.next();
    if (!next.done) return true;
    node.geometry = next.value;
    whole.removeEventListener('dispose', stop);
    whole.dispose();
    return false;
  });
  timer ??= setTimeout(shape, 0);
}
