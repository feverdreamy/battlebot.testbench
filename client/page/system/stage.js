// What the pen says about a robot: its measures, the number at what is wrong, the cloud round it, and what turns.
// All of it works on a figure of the drawing (app.figs[name]) and is called from app.draw = (ink, k) => …
import { Vector3 } from 'three';
import { write } from './letters.js';
import { alike, itemOf } from './words.js';

const mid = (b) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
export const boundsOf = (app, name, ids = null) => app.paper.boundsOf(app.figs[name], ids);

// The size of a box (mm), written along those of its edges that face us. Turn it and the measures go round to the side that can be seen
export function sizes(app, ink, name, box, k, { off = 42, size = 17, alpha = 1 } = {}) {
  const f = app.figs[name], see = app.paper.seer(f), { min, max } = box, eye = see.back, c = see(min.clone().add(max).multiplyScalar(0.5).toArray());
  const below = eye.z >= 0 ? min.z : max.z, edges = [];
  for (const [axis, other] of [[0, 1], [1, 0]]) {
    const near = eye.getComponent(other) >= 0 ? max.getComponent(other) : min.getComponent(other), a = [0, 0, below], b = [0, 0, below];
    a[axis] = min.getComponent(axis);
    b[axis] = max.getComponent(axis);
    a[other] = b[other] = near;
    edges.push([a, b, Math.max(0, Math.min(1, (Math.abs(eye.getComponent(other)) - (Math.abs(eye.z) > 0.8 ? -1 : 0.04)) * 5)), max.getComponent(axis) - min.getComponent(axis)]);
  }
  const sx = eye.x >= 0 ? 1 : -1, sy = eye.y >= 0 ? 1 : -1;
  const tries = [[sx, -sy], [-sx, sy]].map(([x, y]) => { const p = [x > 0 ? max.x : min.x, y > 0 ? max.y : min.y]; return [[...p, min.z], [...p, max.z]]; });
  tries.sort((a, b) => see(b[0])[0] - see(a[0])[0]);
  if (Math.abs(eye.z) < 0.93) edges.push([...tries[0], 1, max.z - min.z]);
  const seen = f.live ? Math.max(0, app.P.left) : null;
  for (const [a, b, there, mm] of edges) {
    if (there <= 0.3 || mm < 1) continue;
    const p = see(a), q = see(b);
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 70 * ink.u) continue;           // seen from the end a measure says nothing
    const n = [q[1] - p[1], p[0] - q[0]], m = [(p[0] + q[0]) / 2 - c[0], (p[1] + q[1]) / 2 - c[1]], side = n[0] * m[0] + n[1] * m[1] >= 0 ? 1 : -1;
    ink.g.save();
    ink.g.globalAlpha = there * alpha;
    ink.dim(p, q, [n[0] * side, n[1] * side], String(mm < 20 ? Math.round(mm * 10) / 10 : Math.round(mm)), { k, off, size, seen });
    ink.g.restore();
  }
}

// The number of a line in the list, at the place it is about
export function mark(ink, x, y, n, k = 1) {
  const u = ink.u, r = 13 * u * Math.min(1, k * 1.4);
  if (k <= 0) return;
  ink.g.save();
  ink.g.fillStyle = '#ff6a48';
  ink.g.beginPath();
  ink.g.arc(x, y, r, 0, 7);
  ink.g.fill();
  ink.g.strokeStyle = '#071e31';
  if (k > 0.6) write(ink.g, String(n), x, y + 6.4 * u, { size: 12.8 * u, weight: 2.1 * u, align: 0.5 });
  ink.g.restore();
}
// Something is wrong with these parts. On the paper the red pencil goes round them. Over the live robot the number stands above it, with a thin
// line down to a place of the part one can see. Behind something else the line is dashed; what is not there yet is outlined where it belongs
export function wrong(app, ink, name, ids, n, k = 1, { missing = false } = {}) {
  const f = app.figs[name];
  if (!f || k <= 0) return;
  const b = boundsOf(app, name, ids), u = ink.u, room = f.live && !app.paper.covers;       // room: it stands there, beside the paper
  let [x, y] = mid(b);
  if (b.x1 < b.x0) return;
  if (!room && x > app.P.left && y > app.P.top && y < app.P.foot) {
    ink.cloud(x, y, (b.x1 - b.x0) / 2 + 16 * u, (b.y1 - b.y0) / 2 + 16 * u, { k });
    mark(ink, b.x0 + (b.x1 - b.x0) * 0.14 - 6 * u, b.y0 - 10 * u, n, Math.max(0, k * 2 - 1));
    return;
  }
  const see = app.paper.seer(f), pin = missing ? null : pinOf(app, f, name, ids, b);
  if (missing) [x, y] = outline(ink, see, app.machines[name].boxOf(ids), k, room ? app : null); else if (pin.at) [x, y] = see(pin.at);
  // the numbers stand above the robot in a row and not on it, each over its own part
  const all = boundsOf(app, name), top = Math.min(b.y0, all.y0 + (b.y0 - all.y0) * 0.55, y) - 30 * u;
  ink.g.save();
  if (room) besidePaper(app, ink);
  ink.g.shadowColor = 'rgba(6,9,13,.7)';
  ink.g.shadowBlur = 6 * u;
  ink.colour(1, 1);
  ink.line(x, top, x, y, { w: 1.6, k, dash: pin?.hidden ? [4, 4] : null });
  if (k > 0.7 && !missing) ink.dot(x, y, 3.4);
  ink.g.restore();
  if (!room || !onPaper(app, x, top)) mark(ink, x, top, n, k);
}
// What belongs to the robot in its room is not drawn across the paper that lies over the room
const onPaper = (app, x, y) => { const s = app.paper.sheet; return x > s.left && x < s.right && y > s.top && y < Math.min(s.foot, s.floor); };
function besidePaper(app, { g, w, h }) {
  const s = app.paper.sheet;
  g.beginPath();
  g.rect(0, 0, w, h);
  g.rect(s.left, s.top, s.right - s.left, Math.min(s.foot, s.floor) - s.top);
  g.clip('evenodd');
}
// Where a line to this part can end so that one sees it end there. Looked for a little in each picture, from the middle of the part outwards,
// and kept in the robot's own millimetres while one turns
const TRIES = [[0, 0], [0, -0.5], [0.35, -0.3], [-0.35, -0.3], [0.35, 0.25], [-0.35, 0.25], [0, 0.5], [0, -0.85], [0.7, -0.6], [-0.7, -0.6], [0.7, 0], [-0.7, 0], [0.7, 0.6], [-0.7, 0.6], [0, 0.85], [0.9, -0.88], [-0.9, -0.88], [0.45, -0.88], [-0.45, -0.88]];
function pinOf(app, f, name, ids, b) {
  const pins = (f.pins ??= {}), key = ids.join(), { az, el, f: near } = app.eye.now, from = `${az.toFixed(0)} ${el.toFixed(0)} ${near.toFixed(0)}`, p = (pins[key] ??= { at: null, hidden: false });
  if (p.from !== from) Object.assign(p, { from, n: 0 });
  if (!f.live || !app.ready || app.eye.moving || app.room.moving || p.n >= TRIES.length || p.n < 0) return p;
  for (let k = 0; k < 2 && p.n < TRIES.length; k++) {
    const [dx, dy] = TRIES[p.n++], x = (b.x0 + b.x1) / 2 + (dx * (b.x1 - b.x0)) / 2, y = (b.y0 + b.y1) / 2 + (dy * (b.y1 - b.y0)) / 2;
    if (ids.includes(app.paper.pick(f, x, y))) { Object.assign(p, { at: onIt(app, name, ids, x, y), hidden: false, n: -1 }); break; }
  }
  if (p.n >= TRIES.length) Object.assign(p, { at: null, hidden: true });
  app.wake();
  return p;
}
// The place under this pixel as deep as the middle of the part, in the robot's own millimetres
function onIt(app, name, ids, x, y) {
  const m = app.matrixOf(name), mid = app.machines[name].boxOf(ids).getCenter(new Vector3()).applyMatrix4(m), { from, way } = app.eye.ray(x, y), { back } = app.eye.solve();
  return from.clone().addScaledVector(way, mid.sub(from).dot(back) / way.dot(back)).applyMatrix4(m.clone().invert()).toArray();
}
// The edges of what is not on yet; gives back the middle of its upper side
function outline(ink, see, { min, max }, k, app = null) {
  const at = (x, y, z) => see([x ? max.x : min.x, y ? max.y : min.y, z ? max.z : min.z]), low = max.z - min.z > 14;
  ink.g.save();
  ink.g.shadowColor = 'rgba(6,9,13,.55)';
  ink.g.shadowBlur = 4 * ink.u;
  ink.colour(1, 1);
  if (app) besidePaper(app, ink);
  for (const z of low ? [0, 1] : [1]) ink.path([at(0, 0, z), at(1, 0, z), at(1, 1, z), at(0, 1, z), at(0, 0, z)], { w: 1.5, k, dash: [7, 6] });
  if (low && k > 0.8) for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) ink.path([at(x, y, 0), at(x, y, 1)], { w: 1.2, dash: [7, 6] });
  ink.g.restore();
  return see([(min.x + max.x) / 2, (min.y + max.y) / 2, max.z]);
}

// From a word on the sheet to a thing: two straight pieces and a dot
export function leader(ink, points, k = 1, { w = 1.4, over = false } = {}) {
  ink.g.save();
  if (over) { ink.g.shadowColor = 'rgba(6,9,13,.8)'; ink.g.shadowBlur = 5 * ink.u; }
  ink.colour(1);
  ink.path(points, { w, k });
  if (k > 0.9) ink.dot(...points.at(-1), 3);
  ink.g.restore();
}

// A picked part: 'wm_r' is one, 'wm_r+wm_l' are two of the same kind
export const idsOf = (part) => (part ? part.split('+') : []);
export const kindOf = (app, id, part) => alike(app.machines[id].model, idsOf(part)[0]);
export const itemsOf = (app, id, part) => idsOf(part).map((p) => itemOf(app.machines[id].model, p)).filter(Boolean);
