// What is a leg, what is a hand? Read off the design: whatever ends on the floor when the machine is set down is a leg, whatever else
// ends a chain of at least two driven joints is a hand. Any number of both. A design may give names and points of its own (design.mech).

import { lowest } from './ground.js';                                                          // ground:
import { add, sub, mul, dot, cross, length, normalize, matVec, matMul, matTVec } from '../world.js';

export const REST = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const about = ([x, y, z], a) => {
  const s = Math.sin(a), c = Math.cos(a), t = 1 - c;
  return [c + x * x * t, x * y * t - z * s, x * z * t + y * s, y * x * t + z * s, c + y * y * t, y * z * t - x * s, z * x * t - y * s, z * y * t + x * s, c + z * z * t];
};

/** Where every piece is for joint angles q, seen from the trunk. Pieces are drawn in the robot's frame, so a point of the drawing is R p + d. */
export function pose(model, q) {
  const out = [{ R: REST, d: [0, 0, 0] }];
  for (let i = 1; i < model.links.length; i++) {
    const { at, axis, parent } = model.links[i], P = out[parent], R = matMul(P.R, about(axis, q[i - 1]));
    out.push({ R, d: sub(add(matVec(P.R, at), P.d), matVec(R, at)) });
  }
  return out;
}
export const place = ({ R, d }, p) => add(matVec(R, p), d);

export function anatomy(model) {
  const { machine, links } = model, names = machine.robot.design?.mech ?? {};
  const kids = links.map(() => 0);
  for (const l of links) if (l.parent >= 0) kids[l.parent]++;
  const ends = [];
  links.forEach((l, i) => {
    if (kids[i] || i === 0) return;
    const chain = [...model.paths[i]].reverse(), points = pointsOf(l.link), wheel = l.body.spins.find((s) => s.link.def.wheel);
    const low = wheel ? wheel.at[2] - wheel.link.def.radius : Math.min(...points.map((p) => p[2]));
    ends.push({ piece: i, chain, points, low, wheel });
  });
  // ground: where wheels or tracks carry the trunk they say where the floor is, and an arm that hangs a finger's breadth over it is no foot
  const rolls = links[0].body.spins.some((s) => s.link.def.wheel) || machine.robot.drives?.some((d) => d.type === 'track');
  const ground = Math.min(...ends.map((e) => e.low), ...pointsOf(links[0].link).map((p) => p[2]), rolls ? lowest(model) : Infinity);
  const legs = [], hands = [];
  // ground: a body that lies on its belly and has nothing that rolls pulls itself along: what reaches the floor beside it are hands
  const lies = Math.min(...pointsOf(links[0].link).map((p) => p[2])) < ground + 0.02 && !links.some((l) => l.body.spins.some((s) => s.link.def.wheel));     // ground:
  for (const e of ends) {
    if (e.low < ground + (rolls && !e.wheel ? 0.006 : 0.02) && !lies) legs.push(legOf(model, e, ground));
    else if (e.chain.length >= 2) hands.push(handOf(model, e, names));
  }
  name(legs, 'foot', names.feet, links);
  name(hands, 'hand', names.hands, links);
  legs.sort((a, b) => (Math.abs(a.home[0] - b.home[0]) > 0.03 ? b.home[0] - a.home[0] : b.home[1] - a.home[1]));
  return { legs, hands, ground };
}

export function pointsOf(link) {
  const out = [];
  for (const item of link.items) if (item.body === link.body && !item.off) for (const h of item.hulls) for (let i = 0; i < h.points.length; i += 3) out.push([h.points[i], h.points[i + 1], h.points[i + 2]]);
  return out.length ? out : [link.at];
}

function legOf(model, { piece, chain, points, low, wheel }, ground) {
  const { links } = model;
  let corners;
  if (wheel) {
    const c = [...wheel.at], w = 0.3 * (wheel.link.def.sweep?.slabs?.[0] ? Math.abs(wheel.link.def.sweep.slabs[0].to - wheel.link.def.sweep.slabs[0].from) : 0.03);
    corners = [-1, 1].map((s) => add([c[0], c[1], low], mul(wheel.axis, s * w)));
  } else corners = cornersOf(points.filter((p) => p[2] < low + 0.004));
  const home = mul(corners.reduce(add, [0, 0, 0]), 1 / corners.length);
  // What stretches and folds a leg are the joints that turn across it, here called its bends: hip, knee, ankle, or without an ankle hip and knee
  const across = [1, 0].map((a) => chain.filter((i) => Math.abs(links[i].axis[a]) > 0.7)), side = across[0].length >= 2 || across[0].length >= across[1].length ? 1 : 0;
  const bends = across[1 - side].map((i) => links[i].at.map((x, a) => (a === side ? home[a] : x)));          // seen from the side: how far out a drive sits is no length
  const bones = bends.length >= 3 ? bends : bends.length ? [...bends, home] : [links[chain[0]].at, home], hip = bones[0], ankle = bones.at(-1);
  let reach = 0;
  for (let i = 1; i < bones.length; i++) reach += length(sub(bones[i], bones[i - 1]));
  // a ball, a peg: whatever of it is lowest at the moment is what stands
  const flat = corners.length >= 3 && Math.min(Math.max(...corners.map((c) => c[0])) - Math.min(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1])) - Math.min(...corners.map((c) => c[1]))) > 0.12 * Math.max(reach, 0.02);
  const tip = wheel || flat ? null : points.filter((p) => p[2] < low + 0.05);
  if (tip) { const mid = mul(corners.reduce(add, [0, 0, 0]), 1 / corners.length); corners = [[mid[0], mid[1], low]]; }
  return { piece, chain, corners, home, hip, ankle, reach: Math.max(reach, 0.02), wheel, tip, core: tip && mul(tip.reduce(add, [0, 0, 0]), 1 / tip.length), sole: ground - low };
}


/** At most four corners that span nearly all the others do. */
function cornersOf(points) {
  if (points.length <= 2) return points;
  let best = null;
  for (let turn = 0; turn < 6; turn++) {
    const a = Math.PI / 4 + (turn * Math.PI) / 12, picks = [0, 1, 2, 3].map((k) => { const d = [Math.cos(a + (k * Math.PI) / 2), Math.sin(a + (k * Math.PI) / 2)]; return points.reduce((m, p) => (p[0] * d[0] + p[1] * d[1] > m[0] * d[0] + m[1] * d[1] + 1e-6 ? p : m), points[0]); });
    const area = Math.abs((picks[2][0] - picks[0][0]) * (picks[3][1] - picks[1][1]) - (picks[2][1] - picks[0][1]) * (picks[3][0] - picks[1][0]));
    if (!best || area > best.area * 1.02) best = { area, picks };
  }
  return [...new Set(best.picks)];
}

function handOf(model, { piece, chain, points }, names) {
  const { links } = model, last = links[piece], own = Object.values(names.hands ?? {}).find((h) => (h?.link ?? h) === last.link.id);
  const far = points.reduce((m, p) => (length(sub(p, last.at)) > length(sub(m, last.at)) ? p : m), points[0]);
  const dir = normalize(sub(far, last.at)), top = Math.max(...points.map((p) => dot(sub(p, last.at), dir))), end = points.filter((p) => dot(sub(p, last.at), dir) > top - 0.012);
  const at = own?.at ? mul(own.at, 0.001) : mul(end.reduce(add, [0, 0, 0]), 1 / end.length);
  const shoulder = links[chain[0]].at, js = chain.map((i) => links[i].at);
  let reach = 0;
  for (let i = 1; i <= js.length; i++) reach += length(sub(js[i] ?? at, js[i - 1]));
  return { piece, chain, at, shoulder, reach, home: at };
}

function name(list, word, own, links) {
  const taken = new Set();
  for (const [n, h] of Object.entries(own ?? {})) { const hit = list.find((x) => links[x.piece].link.id === (h?.link ?? h)); if (hit) { hit.name = n; taken.add(n); } }
  const rest = list.filter((x) => !x.name).sort((a, b) => b.home[0] - a.home[0] || b.home[2] - a.home[2]);
  for (const side of ['L', 'R']) {
    if (taken.has(word + side)) continue;
    const hit = rest.find((x) => (side === 'L' ? x.home[1] > 0.01 : x.home[1] < -0.01));
    if (hit) { hit.name = word + side; rest.splice(rest.indexOf(hit), 1); }
  }
  rest.forEach((x) => { let k = 3; while (taken.has(word + k)) k++; x.name = word + k; taken.add(x.name); });
}

/** Joint angles that bring points of the drawing where they should be, seen from the trunk. goals: [{ piece, p, to, flat? }]. Damped least squares. */
export function reachFor(model, q0, goals, how = {}) {
  const first = reachOnce(model, q0, goals, how), { limits } = how;
  if (first.miss < 0.01 || !limits || how.tries) return first;                  // tries: somebody follows a movement from where it is
  // A leg drawn straight has no side to bend to: the first try may push its knee against the stop it has just behind it. Once more, bent a little to where it has room
  const bent = Float64Array.from(q0, (x, i) => { const [lo, hi] = limits[i], mid = Math.max(-1, Math.min(1, (lo + hi) / 2)); return x + 0.35 * (mid - x); }), again = reachOnce(model, bent, goals, how);
  return again.miss < first.miss ? again : first;
}

function reachOnce(model, q0, goals, { tries = 60, limits, keep = 1e-3 } = {}) {
  const q = Float64Array.from(q0), n = q.length;
  let miss = 0;
  for (let k = 0; k < tries; k++) {
    const P = pose(model, q), JTJ = new Float64Array(n * n), JTe = new Float64Array(n);
    miss = 0;
    const row = (J, e, w) => { for (let i = 0; i < n; i++) if (J[i]) { JTe[i] += w * J[i] * e; for (let j = 0; j < n; j++) JTJ[i * n + j] += w * J[i] * J[j]; } };
    for (const g of goals) {
      const at = place(P[g.piece], g.p), e = sub(g.to, at), up = matVec(P[g.piece].R, [0, 0, 1]), tilt = g.flat ? cross(up, [0, 0, 1]) : [0, 0, 0], yaw = g.flat ? -Math.atan2(P[g.piece].R[3], P[g.piece].R[0]) : 0;
      miss = Math.max(miss, length(e));
      for (let a = 0; a < 3; a++) {
        const J = new Float64Array(n), T = new Float64Array(n);
        for (const i of model.paths[g.piece]) { const p = P[model.links[i].parent], ax = matVec(p.R, model.links[i].axis), o = place(p, model.links[i].at); J[i - 1] = cross(ax, sub(at, o))[a]; T[i - 1] = ax[a]; }
        row(J, e[a], 1);
        if (g.flat) row(T, a === 2 ? yaw : tilt[a], 0.05);
      }
    }
    if (miss < 1e-4 && k > 4) break;
    for (let i = 0; i < n; i++) { JTJ[i * n + i] += keep * 0.1 + 1e-6; JTe[i] += keep * 0.1 * (q0[i] - q[i]); }
    solve(JTJ, JTe, n);
    for (let i = 0; i < n; i++) { q[i] += Math.max(-0.3, Math.min(0.3, JTe[i])); if (limits) q[i] = Math.max(limits[i][0], Math.min(limits[i][1], q[i])); }
  }
  return { q, miss };
}

function solve(A, b, n) {
  for (let j = 0; j < n; j++) {
    let d = A[j * n + j];
    for (let k = 0; k < j; k++) d -= A[j * n + k] ** 2;
    d = Math.sqrt(Math.max(d, 1e-12));
    A[j * n + j] = d;
    for (let i = j + 1; i < n; i++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; A[i * n + j] = s / d; }
  }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; }
}
export { matTVec };
