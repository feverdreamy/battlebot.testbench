// The ways up the judge has found, as plain numbers that a mech can carry with it (robot.ways). ways.js leads the joints along them.
//
//   robot.ways: [{ from, share, row: [{ up: [x, y, z], q: { joint: rad } }, …] }]      up: how far each axis of the trunk looks up. The first pose is how it lies.

const { abs, sign } = Math;
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** judge: a Judge that has been asked for up(). Rows for every side from which it found a way, and for the other side of a body that is the same on both. */
export function waysUp(judge) {
  const { body } = judge, driven = body.bend.filter((k) => body.actOf.has(k)), id = (k) => body.links[k].id, out = [];
  const pose = (x) => ({ up: [r4(x.c.R[6]), r4(x.c.R[7]), r4(x.c.R[8])], q: Object.fromEntries(driven.map((k) => [id(k), r4(x.c.q[k])])) });
  for (const u of judge.ups ?? []) {
    if (!u.done || !u.end) continue;
    const row = [];
    for (let x = u.end; x; x = x.before) row.unshift(pose(x));
    if (row.length > 1) out.push({ from: u.s.name, share: r4(u.share), row });
  }
  const twin = mirror(body, driven);
  if (twin) for (const w of [...out]) out.push({ from: `${w.from}, mirrored`, share: w.share, row: w.row.map((p) => ({ up: [p.up[0], -p.up[1], p.up[2]], q: Object.fromEntries(driven.map((k) => { const [j, s] = twin.get(k); return [id(k), r4(s * p.q[id(j)])]; })) })) });
  return out.length ? out : null;
}

/** joint → [the one on the other side, and which way round it turns there], or null for a body that is not the same on both sides. */
function mirror(body, driven) {
  const out = new Map(), tol = 0.012 * body.size;
  if (abs(body.com[0][1]) > 0.02 * body.size) return null;
  for (const k of driven) {
    const p = body.at[k], a = body.axis[k], m = [-a[0], a[1], -a[2]];                  // a turn seen in the mirror
    const j = driven.find((x) => { const q = body.at[x], b = body.axis[x], c = m[0] * b[0] + m[1] * b[1] + m[2] * b[2]; return abs(p[0] - q[0]) < tol && abs(p[1] + q[1]) < tol && abs(p[2] - q[2]) < tol && abs(c) > 0.98 && abs(body.mass[k] - body.mass[x]) < 0.05 * body.mass[k] + 0.01; });
    if (j === undefined) return null;
    const b = body.axis[j], s = body.type[k] === 'slide' ? sign(a[0] * b[0] - a[1] * b[1] + a[2] * b[2]) : sign(m[0] * b[0] + m[1] * b[1] + m[2] * b[2]);
    out.set(k, [j, s || 1]);
  }
  return out;
}
