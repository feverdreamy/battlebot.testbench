// A program is run once on paper before it counts, as in Testbench: a body that breaks off because of a typing mistake is no
// fight. There it was a second world. Here a world costs as much as the fight itself, so the two machines are figures on a floor
// that go at once where they are told. The other one comes nearer, goes down for a while and gets up, and so does its own: that
// way nearly every branch of a program is walked through. It finds the mistakes of the language and says nothing about the fight,
// and only the agent hears that there was one.
import { Brain } from './brain.js';

const DT = 1 / 60, { cos, sin, atan2, hypot, max, min, sign, abs, PI } = Math;
const wrap = (d) => ((d + 180) % 360 + 360) % 360 - 180;

/** seats: both. side: whose program. code, at, seconds (s of the fight) → null or the mistake */
export function paper({ seats, side, code, at, seconds }) {
  const seat = seats[side], { ground } = seat.whole, brain = new Brain(seat.language), start = structuredClone(seat.world());
  const me = start.me, foe = start.others[0] ?? structuredClone(me), top = max(0.05, ground.top || 0.3), spin = max(20, ground.spin || 60), gap = 0.45 * ((seat.whole.size[0] || 0.4) + (seat.foe.whole.size[0] || 0.4)) + 0.1;
  const world = (t) => ({ ...start, t, me, others: [foe], left: max(0, at + seconds - t) });
  const shift = (who, dx, dy, turn) => {
    const c = cos(turn * PI / 180), s = sin(turn * PI / 180), { x, y } = who;
    for (const n in who.p) { const p = who.p[n], px = p[0] - x, py = p[1] - y; p[0] = x + c * px - s * py + dx; p[1] = y + s * px + c * py + dy; p[3] = dx / DT; p[4] = dy / DT; }
    who.x += dx; who.y += dy; who.facing = wrap(who.facing + turn);
  };
  let go = null, drive = null;
  try {
    for (let n = 0, wrong = brain.run(code, world(at)); n < seconds / DT; n++) {
      if (wrong || brain.error) return wrong ?? brain.error;
      const t = at + n * DT, part = n * DT / seconds, { q, live } = brain.tick(world(t));
      for (const o of q) {
        if (o.op === 'walk') { go = { ...o }; drive = null; me.walkId = o.id; me.walkT0 = t; }
        if (o.op === 'drive') { drive = [].concat(o.v ?? 0); go = null; }
        if (o.op === 'stop') { go = drive = null; }
      }
      if (go && live.walk?.[0] === go.id) go.to = live.walk.slice(1);
      if (go && live.face?.[0] === go.id) go.face = live.face[1];
      if (go && Array.isArray(go.to)) {
        const dx = go.to[0] - me.x, dy = go.to[1] - me.y, far = hypot(dx, dy), step = min(far, min(top, Number(go.speed) || top) * DT), there = far <= (go.near ?? 0.05) + 0.03;
        const off = wrap((Number.isFinite(go.face) ? go.face : there ? me.facing : atan2(dy, dx) * 180 / PI) - me.facing), turn = sign(off) * min(abs(off), spin * DT);
        shift(me, there ? 0 : dx / far * step, there ? 0 : dy / far * step, turn);
        me.moving = !there;
        if (there && abs(off) < 4) { me.walkDone = go.id; if (!go.hold && !go.live) go = null; }
      } else if (drive) { const h = me.facing * PI / 180, [f = 0, l = 0, w = 0] = drive.map((x) => Number(x) || 0); shift(me, (cos(h) * f - sin(h) * l) * DT, (sin(h) * f + cos(h) * l) * DT, w * DT); }
      const dx = me.x - foe.x, dy = me.y - foe.y, far = hypot(dx, dy) || 1, come = far > gap ? min(0.5 * top, (far - gap) / 2) * DT : 0;
      shift(foe, dx / far * come, dy / far * come, 0);
      foe.down = part > 0.6 && part < 0.72; me.down = part > 0.8 && part < 0.88;
      foe.stance = foe.down ? 'down' : 'standing';
      if (!brain.busy && !brain.reflexes && n > 30) return brain.error;
    }
    return brain.error;
  } finally { brain.dispose(); }
}
