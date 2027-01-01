// THE FINISHED MACHINE has its moment. When an agent has handed it in and the last sticker is on, its owner steps aside and the camera goes once
// round it, slowly, with everything on it. Then it stands still and belongs to whoever watches. That happens once for every time a robot is handed
// in, on the page of that bench, and not to somebody who holds the camera already or has movement set to little. Whoever is somewhere else is told
// in one line. In the yard it is the same, round a machine as large as a car.
//   finished(app)           once, when the page begins
//   app.admire(agent)       the same turn again, at any time, also from another page
import { Box3, Matrix4, Vector3 } from 'three';
import { on, state } from './state.js';
import { isReady } from './readiness.js';

const LONG = 13, SLOW = 34, LEAD = 1.8, RAMP = 0.2;                       // seconds for one turn, the first of them to get to its path; and how much of it goes by before it is at full speed
const HOUSE = { el: 0.42, over: 0.92, lamp: 2.17, wide: 1.1, fill: 0.97 }, YARD = { el: 0.36, fill: 0.84, room: 3.75, lens: [40, 66], widest: 80 };       // room: m on the side of the other bay, where the containers stand. over: so high, to look over the lamp of the bench, which stands at that angle
const HOME = -0.35, TAU = Math.PI * 2, ASIDE = 12000, PATIENT = 4000;          // where the turn ends: a little from the left, as the page shows it. ASIDE: ms its owner stays away from it afterwards. PATIENT: ms until somebody elsewhere hears of it, although hands are still at it
const V = Vector3, smooth = (k) => k * k * (3 - 2 * k), mix = (a, b, k) => a + (b - a) * k, around = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Slowly off, steady, slowly to rest
const eased = (k) => { const v = 1 / (1 - RAMP); return k < RAMP ? (v * k * k) / (2 * RAMP) : k > 1 - RAMP ? 1 - (v * (1 - k) ** 2) / (2 * RAMP) : v * (k - RAMP / 2); };

export function finished(app) {
  const due = new Map(), before = new Map();                  // agent → { since, asked } whose machine nobody has been shown yet; and what they were a moment ago
  let turn = null, free = () => {};                           // free(): their owner may go to it again

  // ---- who has handed in

  const look = () => {
    for (const a of state.agents) {
      const was = before.get(a.id);
      before.set(a.id, a.status);
      if (a.status === was) continue;
      if (!isReady(a)) due.delete(a.id);
      else if (was && was !== 'fighting') due.set(a.id, { since: performance.now(), told: false });
    }
  };
  const workOf = (id) => (!app.room?.ready ? null : app.room.out ? app.room.out.bay(id) : app.room.live.resident(id)?.bench ?? null);
  const here = (id) => app.route?.at === 'bench' && app.route.id === id && app.route.tab === 'now';

  const tend = () => {
    for (const [id, it] of due) {
      const a = app.agent(id), work = workOf(id), done = Boolean(work?.finished);
      if (!a) { due.delete(id); continue; }
      if (!here(id)) {
        if (it.asked) { due.delete(id); continue; }
        if (!it.told && (done || performance.now() - it.since > PATIENT)) { it.told = true; app.tell(`${a.robot?.name ?? 'The robot'} is finished.`, { go: ['Take a look', () => app.admire(id)], ms: 9000 }); }
        continue;
      }
      it.told = true;
      if (app.turned === true || (!it.asked && app.glide.calm)) { due.delete(id); continue; }
      // the last things are still being put on: the camera goes near for that, beside the sheet, and whoever has asked for it stays with them altogether
      if (!done && !it.asked && !it.near && !app.room.out && !app.turned && !app.staying && !app.detached && !app.away && !app.room.moving && work?.doing().dresses) { it.near = true; app.turned = 'shown'; app.room.watch(id); hush(); }
      // round a large machine it goes slowly while its owner is at it, for as long as that takes
      if (!done && app.room.out && !it.near && (it.asked || !app.turned) && !app.staying && !app.detached && !app.away && !app.room.moving && work?.doing().dresses) it.near = begin(id, work, it, SLOW);
      if (!done) { if (it.asked && !app.room.out && !it.stays && work && !app.detached && !app.room.moving) { it.stays = true; if (app.staying !== id) app.stay(id); } continue; }
      if (app.detached || app.away || document.hidden || app.room.asleep || performance.now() - (app.placed?.since ?? 0) < 700 || (app.room.moving && !app.staying)) continue;
      if (begin(id, work, it)) due.delete(id);                      // right after the page opens a large machine may not be in the picture yet
    }
  };

  app.admire = (id) => {
    if (!app.agent(id)) return;
    end();
    if (!here(id)) app.go({ at: 'bench', id });
    app.turned = false;
    due.set(id, { since: performance.now(), told: true, asked: true });
    tend();
  };

  // While the camera goes near beside the sheet, the lines of what the sheet covers of the machine would run through its words
  const hush = () => {
    const id = app.room?.ready && !app.staying && !app.room.out && app.room.watching;
    for (const [key, f] of Object.entries(app.figs)) if (Boolean(f.hushed) !== (Boolean(id) && key === `bench/${id}`)) { f.hushed = !f.hushed; app.wake(); }
  };

  // ---- the turn

  // asked: somebody wants to see it. slow: they are still putting things on, and stay at it. → has it begun?
  function begin(id, work, { asked }, slow = 0) {
    const { out } = app.room;
    if (asked && out && app.L.narrow && app.pulled === null) app.pull(app.L.room + 12, 620);         // a machine as large as a car needs all of a tall window
    const path = out ? yard(out, work) : house(id, work);
    if (!path) return false;
    if (app.staying) app.unstay(false);
    path.aim?.();
    free();
    if (!slow) work.show?.(true);
    app.turned = 'shown';                                       // nobody but a hand moves the camera from now on (app.js, makeRoom)
    const from = path.now(), rest = around(HOME - from.az), over = rest < 0 ? rest - TAU : rest + TAU;      // all the way round, and on to where it ends
    turn = { path, work, from, over, long: ((slow || LONG) * Math.abs(over)) / TAU, t: 0, last: performance.now(), route: app.route, placed: app.placed, out };
    if (app.glide.calm) { path.put(HOME, null, 1); end(); return true; }
    const mine = turn, go = (now) => { if (turn === mine && step(now)) requestAnimationFrame(go); };
    requestAnimationFrame(go);
    return true;
  }

  function end() {
    if (!turn) return;
    const { work, route } = turn, back = setInterval(() => { if (app.route === route && performance.now() < until) return; free(); }, 500), until = performance.now() + ASIDE;
    free = () => { clearInterval(back); work.show?.(false); free = () => {}; };
    turn = null;
    app.wake(8);
  }

  // → does it go on?
  function step(now) {
    const it = turn, dt = Math.min(0.06, Math.max(0, (now - it.last) / 1000));
    it.last = now;
    if (app.turned === true || app.route !== it.route || app.placed !== it.placed || app.staying || app.detached || app.room.out !== it.out || !isReady(app.agent(app.route.id))) return end();
    it.t += dt;
    it.path.put(it.from.az + it.over * eased(Math.min(1, it.t / it.long)), it.from, smooth(Math.min(1, it.t / LEAD)));
    app.wake();
    if (it.t >= it.long) return end();
    return true;
  }

  // What there is of a machine, as some thousand points: boxes round turned parts are much larger than what one sees. → { mid, points }
  const shapeOf = (root) => {
    const box = new Box3(), points = [], p = new V();
    root.updateWorldMatrix(true, true);
    root.traverseVisible((o) => {
      const at = o.isMesh && o.geometry.attributes.position, n = o.isInstancedMesh ? o.count : 1;
      if (!at) return;
      const step = Math.max(1, Math.ceil((at.count * n) / 160));
      for (let i = 0; i < at.count * n; i += step) {
        p.fromBufferAttribute(at, i % at.count);
        if (o.isInstancedMesh) { o.getMatrixAt(Math.floor(i / at.count), slot); p.applyMatrix4(slot); }
        p.applyMatrix4(o.matrixWorld);
        if (Number.isFinite(p.x + p.y + p.z)) { points.push(p.clone()); box.expandByPoint(p); }
      }
    });
    return points.length ? { mid: box.getCenter(new V()), points } : null;
  };
  const slot = new Matrix4();
  // How far from its middle one has to be to have all of it in the free part of the window, wherever one stands on the way round.
  // free: { x: [from, to], y: [from, to] } as tangents
  const farFor = ({ mid, points }, el, free) => {
    const d = new V(), xm = (free.x[0] + free.x[1]) / 2, ym = (free.y[0] + free.y[1]) / 2, wide = (free.x[1] - free.x[0]) / 2, high = (free.y[1] - free.y[0]) / 2;
    let far = 0;
    for (let k = 0; k < 24; k++) {
      const { back, right, up } = axes((k / 24) * TAU, el);
      for (const p of points) {
        d.copy(p).sub(mid);
        const s = d.dot(right), u = d.dot(up), z = d.dot(back);
        far = Math.max(far, (s + free.x[1] * z) / wide, (-s - free.x[0] * z) / wide, (u + free.y[1] * z) / high, (-u - free.y[0] * z) / high);
      }
    }
    return { far: far * 1.03, xm, ym };
  };
  const axes = (az, el) => { const back = new V(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)), right = new V(Math.cos(az), Math.sin(az), 0); return { back, right, up: new V().crossVectors(back, right) }; };
  // The free part of the window, a little smaller, as tangents of a lens so high (rad)
  const tangents = (r, { width, height }, fill, fov) => {
    const t = (2 * Math.tan(fov / 2)) / height, part = (a, b, m) => { const mid = (a + b) / 2 - m, half = ((b - a) / 2) * fill; return [mid - half, mid + half]; }, [t0, t1] = part(r.top, r.bottom, height / 2);
    return { x: part(r.left, r.right, width / 2).map((v) => v * t), y: [-t1 * t, -t0 * t] };
  };

  function house(id, bench) {
    const { room } = app, { eye, live } = room, r = live.resident(id), [dx, dz] = r.room.shift, shape = shapeOf(bench.robot());
    if (!shape) return null;
    const { mid } = shape, free = app.free('live'), { el, over, lamp, wide, fill } = HOUSE, rise = (az) => { const d = Math.abs(around(az - lamp)) / wide; return d < 1 ? Math.cos((d * Math.PI) / 2) ** 2 : 0; };
    for (const p of [mid, ...shape.points]) p.add(new V(dx, 0, dz));
    let far = 1.2, high = 1.2, at = null;
    const lens = () => (eye.lens(at ?? eye.now.at) * Math.PI) / 180, view = () => tangents(room.slipped(free), eye.size, fill, lens());
    for (let n = 0; n < 4; n++) { at = mid.clone().addScaledVector(axes(HOME, el).back, far); ({ far } = farFor(shape, el, view())); }
    high = farFor(shape, over, view()).far;
    return {
      now: () => ({ at: eye.now.at.clone(), az: eye.now.az, el: eye.now.el }),
      aim: () => room.aim(r.room.place, mid, free, 900),
      put(az, from, k) {
        const up1 = rise(az), way = mix(el, over, up1), dist = mix(far, high, up1), e = from ? mix(from.el, way, k) : way, { back, right, up } = axes(az, e), f = view(), xm = (f.x[0] + f.x[1]) / 2, ym = (f.y[0] + f.y[1]) / 2;
        at = mid.clone().addScaledVector(back, dist).addScaledVector(right, -xm * dist).addScaledVector(up, -ym * dist);
        const p = from ? from.at.clone().lerp(at, k) : at;
        eye.goBackTo([...p.toArray(), az, e], { cut: true });
      },
    };
  }

  function yard(hall, bay) {
    const { eye } = hall.yard, size = app.room.eye.size, shape = shapeOf(bay.stands.root), free = app.room.slipped(app.free('live')), { el, fill, lens: [least, most], widest } = YARD, RAD = Math.PI / 180;
    if (!shape) return null;
    // there are containers beside it and the house in front of it: a large machine is looked at through a wider lens
    const room = YARD.room / Math.cos(el);
    let fov = least, all = farFor(shape, el, tangents(free, size, fill, fov * RAD));
    while (all.far > room && fov < most) all = farFor(shape, el, tangents(free, size, fill, ++fov * RAD));
    const { mid } = shape, { far, xm, ym } = all, tight = far > room, wide = Math.tan((fov * RAD) / 2);
    // In a small picture that is not enough: where the containers are the camera goes nearer then, through a still wider lens (not higher: the large hands hang there)
    const way = (az) => {
      const side = tight ? Math.max(0, -bay.out * Math.sin(az)) : 0, dist = (far ** -6 + ((side * Math.cos(el)) / YARD.room) ** 6) ** (-1 / 6), lens = Math.min(widest * RAD, 2 * Math.atan((wide * far) / dist));
      return { dist, lens: lens / RAD, k: (dist * Math.tan(lens / 2)) / wide };
    };
    return {
      now: () => { const back = eye.eye.clone().sub(eye.at).normalize(); return { eye: eye.eye.clone(), at: eye.at.clone(), fov: eye.fov, az: Math.atan2(back.x, -back.y) }; },
      put(az, from, k) {
        const { dist, lens, k: off } = way(az), { back, right, up } = axes(az, el), at = mid.clone().addScaledVector(right, -xm * off).addScaledVector(up, -ym * off), p = at.clone().addScaledVector(back, dist);
        eye.go({ eye: (from ? from.eye.clone().lerp(p, k) : p).toArray(), at: (from ? from.at.clone().lerp(at, k) : at).toArray(), fov: from ? mix(from.fov, lens, k) : lens }, { cut: true });
      },
    };
  }

  on(() => { look(); tend(); });
  setInterval(() => { if (due.size) tend(); hush(); }, 250);
}
