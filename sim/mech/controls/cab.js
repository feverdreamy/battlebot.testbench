// Who sits in a large machine pulls levers. Which lever stands for which order, and where they are at this moment, for the tape: 30 times a second,
// from the same orders that open the valves. Nothing is made up here; a lever that nobody pulls stands in the middle.
//
//   cabOf(robot, body)  →  null without a seat, else { side: { L, R }, levers: { l: { y, x, twist, roll, trigger }, r }, pedals: { l: { tip, press }, r }, throttle }
//                          each a list of { id (what is turned), sign, says }
//   leversAt(cab, now)  →  { l: [y, x, twist, roll, trigger], r: […], p: [left, tip, right, tip], th }          now(id) → -1..1, as opened at this moment

const clamp = (x, a = -1, b = 1) => Math.max(a, Math.min(b, x));

export function cabOf(robot, body) {
  const given = robot.cab ?? robot.design?.cab, seat = given?.seat;
  if (!seat) return null;
  const hands = Object.values(body.limbs).filter((l) => l.kind === 'hand'), feet = Object.values(body.limbs).filter((l) => l.kind === 'foot'), { joints } = body;
  // the arm of a lever is the one on that side; one arm alone is on the right lever, and what is left over sits on the lever of its side
  const sideOf = (l) => (l.name.endsWith('L') ? 'l' : l.name.endsWith('R') ? 'r' : l.root[1] > 0.02 ? 'l' : 'r');
  const stick = () => ({ y: [], x: [], twist: [], roll: [], trigger: [] }), levers = { l: stick(), r: stick() }, pedals = { l: { tip: [], press: [] }, r: { tip: [], press: [] } };
  const put = (list, js, says) => { for (const j of js) if (j.drive) list.push({ id: j.id, drive: j.drive, sign: j.way ?? 1, says }); };
  for (const h of hands) {
    const L = levers[sideOf(h)], tag = h.name.replace(/^hand/, ''), of = (w, kind) => (joints[w + tag] ?? []).filter((j) => !kind || (kind === 'bend' ? j.kind === 'bend' : j.kind !== 'bend'));
    put(L.y, of('shoulder', 'bend'), `shoulder of ${h.name}`); put(L.x, of('elbow', 'bend'), `elbow of ${h.name}`);
    put(L.twist, of('wrist'), `wrist of ${h.name}`); put(L.roll, [...of('shoulder', 'other'), ...of('elbow', 'other')], `${h.name} outwards`);
    put(L.trigger, joints[`grip${tag}`] ?? [], `closes ${h.name}`);
    if (h.end.turns) L.trigger.push({ id: h.end.turns, drive: h.end.turns, sign: 1, says: h.end.turns });
  }
  // the waist is on the left lever, turned; when the left arm needs that itself, both do it
  put(levers.l.roll, joints.waist ?? [], 'waist');
  for (const m of Object.values(body.motors)) if (m.does === 'turns' && !m.on) levers.r.trigger.push({ id: m.id, drive: m.id, sign: 1, says: m.id });
  if (['tracks', 'wheels'].includes(body.ground.on)) for (const id of body.ground.ids) { const l = robot.links.find((x) => x.id === id); pedals[l.at[1] >= 0 ? 'l' : 'r'].tip.push({ id, drive: id, sign: Math.sign(l.axis[1]) || 1, says: `${body.ground.on === 'tracks' ? 'track' : 'wheel'} ${id}` }); }
  for (const f of feet) { const P = pedals[f.name.endsWith('L') ? 'l' : f.name.endsWith('R') ? 'r' : f.root[1] > 0 ? 'l' : 'r'], tag = f.name.replace(/^foot/, ''); put(P.press, joints[`knee${tag}`] ?? [], `knee of ${f.name}`); put(P.tip, joints[`ankle${tag}`] ?? [], `ankle of ${f.name}`); }
  return { seat, look: given.look ?? [1, 0, 0], levers, pedals, throttle: Object.values(body.motors).filter((m) => m.does === 'engine').map((m) => m.id) };
}

const round = (x) => Math.round(x * 100) / 100;
/** The mean of what one lever moves, as opened now: several joints on one lever count by how far each is open. */
export function leversAt(cab, now, throttle = 0) {
  const one = (list) => { let s = 0; for (const e of list) { const v = clamp(now(e.id) ?? 0) * e.sign; if (Math.abs(v) > Math.abs(s)) s = v; } return round(s); };
  const lever = (L) => [one(L.y), one(L.x), one(L.twist), one(L.roll), one(L.trigger)];
  return { l: lever(cab.levers.l), r: lever(cab.levers.r), p: [one(cab.pedals.l.press.length ? cab.pedals.l.press : cab.pedals.l.tip), one(cab.pedals.l.press.length ? cab.pedals.l.tip : []), one(cab.pedals.r.press.length ? cab.pedals.r.press : cab.pedals.r.tip), one(cab.pedals.r.press.length ? cab.pedals.r.tip : [])], th: round(clamp(throttle, 0, 1)) };
}
