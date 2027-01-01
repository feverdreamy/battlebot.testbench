// The hand: dragging turns, two fingers or the wheel go nearer, a press that does not move is a press. And the keys, and the edge of the sheet.
// Over the live room it is the hand of the house (client/house/hands.js): turn, slide, go nearer, fly with W A S D. It moves the one camera of the
// house, and in the yard (hall.js) that of the hall. Where there is only paper, or the rooms are still on their way, the drawing itself is turned here.
import { Hands } from '../../house/hands.js';
import { state } from './state.js';

const STILL = 5;                                                     // pixels: less than that is a press and not a drag
const FLY = /^(Key[WASDQE]|Arrow(Left|Right|Up|Down)|Equal|Minus|NumpadAdd|NumpadSubtract)$/;

export function hand(app, canvas, edge) {
  const { eye, glide } = app, fingers = new Map();
  let moved = 0, spin = 0, pushed = 0, asked = 0, hands = null, aim = null;

  // whose turn it is: true when the camera of the house is the one that is moved
  const live = () => !app.detached && app.room.ready && !!app.turns;

  const turn = (dx, dy) => {
    const t = app.turns;
    if (!t || !app.detached) return;
    eye.stop();
    const n = eye.now, keep = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    app.turned = true;
    if (app.view !== 'round' && app.view !== 'below') { app.view = 'round'; app.onView?.(); }
    n.az -= dx * 0.3;
    n.el = app.view === 'below' ? keep(n.el + dy * 0.25, -89, -5) : keep(n.el + dy * 0.25, ...(t.el ?? [4, 86]));
    app.wake();
  };
  const zoom = (k, x, y) => {
    const t = app.turns?.zoom;
    if (!t || !app.detached) return;
    const n = eye.now;
    eye.stop();
    app.base ??= n.f;
    const f = Math.max(app.base * t[0], Math.min(app.base * t[1], n.f * k)), s = f / n.f;
    // what is under the pointer stays there
    n.sx = x + (n.sx - x) * s;
    n.sy = y + (n.sy - y) * s;
    n.f = f;
    app.turned = true;
    app.wake();
  };

  // ---- the hand on the drawing. It is asked first, and what it takes the other one does not hear of
  const first = { capture: true }, mine = (e) => { if (live() && !fingers.has(e.pointerId)) return false; e.stopImmediatePropagation(); return true; };
  canvas.addEventListener('pointerdown', (e) => {
    app.hint(null);
    if (!mine(e)) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* it has gone already */ }
    if (!fingers.size) moved = 0;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    spin = 0;
  }, first);
  canvas.addEventListener('pointermove', (e) => {
    if (!mine(e)) return;
    const was = fingers.get(e.pointerId);
    if (!was) return point(e.clientX, e.clientY, false);
    const dx = e.clientX - was[0], dy = e.clientY - was[1];
    moved += Math.hypot(dx, dy);
    if (fingers.size === 2) {
      const other = [...fingers].find(([id]) => id !== e.pointerId)[1], far = (p) => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1]));
      zoom(far([e.clientX, e.clientY]) / far(was), (e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2);
    } else if (moved > STILL) {
      if (app.turns && app.detached) canvas.classList.add('holds');
      turn(dx, dy);
      const now = performance.now();
      spin = Math.max(-200, Math.min(200, (spin + (dx * 300) / Math.max(8, now - pushed)) / 2));
      pushed = now;
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
  }, first);
  for (const kind of ['pointerup', 'pointercancel']) canvas.addEventListener(kind, (e) => {
    canvas.classList.remove('holds');
    if (!mine(e) || !fingers.delete(e.pointerId)) return;
    if (glide.calm || performance.now() - pushed > 80) spin = 0;
    if (!fingers.size && moved <= STILL && kind === 'pointerup') point(e.clientX, e.clientY, true);
  }, first);
  canvas.addEventListener('pointerleave', () => { if (!fingers.size) leave(); });
  canvas.addEventListener('wheel', (e) => { if (!mine(e)) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0011), e.clientX, e.clientY); }, { capture: true, passive: false });

  const leave = () => { app.hint(null); canvas.classList.remove('over'); if (app.over) { app.over = null; app.onPart?.(null, false); app.onLive?.(null, false); } };
  // What is under the pointer: a part of the robot this screen is about, in metal or in lines, or something in the room
  function point(x, y, pressed) {
    if (!pressed && performance.now() - asked < 45) return;
    asked = performance.now();
    const id = app.subject, f = app.figs[id];
    if (app.onPart && f?.alpha > 0.5 && app.ready) {
      const part = app.paper.pick(f, x, y);
      app.wake();
      canvas.classList.toggle('over', !!part);
      if (part !== app.over || pressed) { app.over = part; if (part || !pressed) app.onPart(part, pressed); }
      app.hint(part && !pressed ? app.label?.(part) : null, x, y);
      if (part || !app.onLive) return;
    }
    if (!app.onLive || app.room.moving || app.detached) return;
    const hit = app.room.at(x, y), key = hit?.kind ? `${hit.kind}/${hit.seat ?? ''}` : null;
    if (pressed) { if (hit?.kind) app.onLive(hit, true); return; }
    if (key !== app.over) { app.over = key; const on = !!(key && app.onLive(hit, false)); canvas.classList.toggle('over', on); app.hint(on && hit.name ? [hit.name, hit.line] : null, x, y); }
  }

  // ---- the hand of the house, as soon as it is there
  const join = () => {
    const { live: house, eye: camera } = app.room, sharp = house.lens.at, near = () => sharp.distanceTo(house.camera.position), far = () => camera.away(camera.now.at) > 7;
    const pick = (x, y) => (app.room.out ? app.room.out.pick(x, y + app.room.slip.now) : house.things.pick(x, y + app.room.slip.now, house.camera, camera.size));
    // which of the two cameras it is
    const yard = () => app.room.out?.yard.eye, now = () => { const eye = yard(); if (!eye) return camera; eye.onTaken ??= takes; return eye; };
    const either = { camera: camera.camera, get size() { return camera.size; } };
    for (const name of ['hold', 'turn', 'slide', 'zoom', 'fly']) either[name] = (...how) => { now()[name](...how); app.wake(); };
    hands = new Hands(canvas, either, {
      pick, near: () => yard()?.near ?? near(),
      pivot: (hit) => { const eye = yard(); return eye ? (hit?.point && hit.point.distanceTo(eye.eye) < 14 ? hit.point : eye.middle) : hit?.point && !far() ? sharp : hit?.point ?? null; },
      onPoint: (x, y) => (x == null ? leave() : point(x, y, false)), onClick: (x, y) => point(x, y, true),
    });
    const nearer = camera.zoom.bind(camera);
    camera.zoom = (factor, at) => { nearer(factor, at); aim = factor < 1 ? at.clone() : null; };       // what one goes towards becomes sharp
    const takes = (how) => {
      const eye = yard(), view = eye ? (eye.whom ? app.view : 'free') : 'round';           // round somebody and towards them one goes on going along with them
      app.room.letGo();
      if (how !== 'zoom') aim = null;
      app.turned = true;
      if (app.view !== view) { app.view = view; app.onView?.(); }
      app.taken?.();
      app.wake();
    };
    camera.onTaken = takes;
  };

  // ---- the edge of the sheet
  const along = (e) => (app.L.narrow ? e.clientY : e.clientX), all = () => (app.L.narrow ? app.L.room : app.W);
  let from = null;
  edge.addEventListener('pointerdown', (e) => { edge.setPointerCapture(e.pointerId); from = { at: along(e), off: app.P[app.L.narrow ? 'top' : 'left'] - along(e), far: 0 }; app.holding = true; });
  edge.addEventListener('pointermove', (e) => {
    if (!from) return;
    from.far = Math.max(from.far, Math.abs(along(e) - from.at));
    if (from.far > STILL) app.pull(along(e) + from.off);
  });
  edge.addEventListener('pointerup', () => {
    if (!from) return;
    const at = app.P[app.L.narrow ? 'top' : 'left'], end = all();
    // a press opens it or puts it away; let go near an end it goes there by itself
    if (from.far <= STILL) { if (at > end - 60) { app.pulled = null; app.relay(620); } else app.pull(end + 12, 620); }
    else if (at > end * 0.94) app.pull(end + 12, 220);
    else if (at < end * 0.05) app.pull(-8, 220);
    from = null;
    app.holding = false;
  });
  edge.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -0.08, ArrowRight: 0.08, ArrowUp: -0.08, ArrowDown: 0.08, Home: -1, End: 1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    app.pull(app.P[app.L.narrow ? 'top' : 'left'] + d * all(), 240);
  });

  // ---- keys. Their numbers are shown only while a key is held that could go with them (Shift)
  // 0 the whole house, 1 to 4 a bench, 9 the store, C the close shot, M the sound, Escape one step out
  addEventListener('keydown', (e) => {
    const typing = e.target.matches?.('input, textarea, select');
    if (e.key === 'Shift' && !typing) document.body.classList.add('keys');
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { if (typing) return e.target.blur(); return app.up(); }
    if (typing) return;
    if (app.onKey?.(e)) return e.stopImmediatePropagation();
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1], who = digit && state.agents.find((a) => a.bench === Number(digit) - 1);
    if (digit === '0') return app.go({ at: 'home' });
    if (digit === '9') return app.go({ at: 'store' });
    if (who) return app.go({ at: 'bench', id: who.id });
    if (e.code === 'KeyC') return app.stay();
    if (e.code === 'KeyM') return app.mute();
    if (!FLY.test(e.code) || live()) return;
    e.stopImmediatePropagation();
    const by = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (by && app.turns && !e.target.closest?.('[role=slider], [role=tablist], [role=radiogroup], .rows, .groups, .words')) { e.preventDefault(); turn(...by); }
    if (e.key === '+' || e.key === '=') zoom(1.15, eye.now.sx, eye.now.sy);
    if (e.key === '-') zoom(1 / 1.15, eye.now.sx, eye.now.sy);
  });
  addEventListener('keyup', (e) => { if (e.key === 'Shift') document.body.classList.remove('keys'); });

  return {
    join,
    coast(dt) {
      if (hands && live()) {
        const busy = hands.tick(dt);
        if (app.room.out) return busy || app.room.out.yard.eye.moves;
        if (aim) { app.room.live.lens.at.lerp(aim, 1 - Math.exp(-dt * 5)); if (app.room.live.lens.at.distanceTo(aim) < 1e-3) aim = null; }
        return busy || !!aim;
      }
      if (Math.abs(spin) < 2 || fingers.size) return false;
      turn(spin * dt * 3, 0);
      spin *= Math.exp(-dt * 6);
      return true;
    },
  };
}
