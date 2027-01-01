// Mouse, wheel, touch and keys for the camera. The same in the hall, at a bench and in the box.
//
//   new Hands(canvas, eye, { pick(x, y) → { point, thing } | null, pivot(hit) → Vector3 | null, near() → metres,
//                            onPoint(x, y), onClick(x, y, { finger }), onKey(name) })
//
// pick() is asked once when a finger or a button goes down and once at the start of a run of the wheel, never for every move.
import { Plane, Raycaster, Vector2, Vector3 } from 'three';

const STILL = { mouse: 5, pen: 8, touch: 12 };        // pixels a click may wander
const LONG = 450;                                     // ms: a finger that rests shows the label
const RUN = 250;                                      // ms between two notches of one run of the wheel
const MOVES = { KeyW: [0, 1, 0], KeyS: [0, -1, 0], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1] };
const TURNS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

export class Hands {
  constructor(canvas, eye, asks) {
    Object.assign(this, { canvas, eye, asks, held: new Map(), down: new Set(), drag: null, spot: null });
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    canvas.addEventListener('pointerdown', (e) => this.press(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => this.release(e));
    canvas.addEventListener('pointerleave', () => asks.onPoint?.(null));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    addEventListener('keydown', (e) => { this.shift = e.shiftKey; this.key(e); });
    addEventListener('keyup', (e) => { this.shift = e.shiftKey; this.down.delete(e.code); });
    addEventListener('blur', () => this.down.clear());
  }

  // What is under a pixel: { point, thing }. Where there is nothing, a point as far away as what is looked at
  grab(x, y) {
    const hit = this.asks.pick(x, y);
    if (hit) return hit;
    const { camera, size: { width, height } } = this.eye, ray = (this.caster ??= new Raycaster());
    ray.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
    const ahead = camera.getWorldDirection(new Vector3()), far = Math.min(Math.max(this.asks.near(), 0.3), 6);
    const point = ray.ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(ahead, camera.position.clone().addScaledVector(ahead, far)), new Vector3());
    return { point, thing: null };
  }

  pivot() { const hit = this.middle; return this.asks.pivot(hit) ?? hit.point; }

  get middle() { return this.grab(this.eye.size.width / 2, this.eye.size.height / 2); }

  press(e) {
    if (this.held.size > 1) return;
    this.eye.hold();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* it has gone already */ }
    const here = { x: e.clientX, y: e.clientY, from: [e.clientX, e.clientY], at: performance.now(), kind: e.pointerType || 'mouse' };
    this.held.set(e.pointerId, here);
    if (this.held.size === 2) return this.startPinch();
    this.drag = { how: e.button > 0 || e.shiftKey ? 'slide' : 'turn', hit: this.grab(e.clientX, e.clientY), moved: false, plain: e.button === 0 };
    if (here.kind === 'touch') this.resting = setTimeout(() => { if (this.drag && !this.drag.moved) { this.drag.plain = false; this.asks.onPoint?.(here.x, here.y, { finger: true }); } }, LONG);
  }

  move(e) {
    const here = this.held.get(e.pointerId);
    if (!here) return this.asks.onPoint?.(e.clientX, e.clientY, {});
    let was = { x: here.x, y: here.y };
    const to = { x: e.clientX, y: e.clientY };
    if (this.held.size === 2) {
      Object.assign(here, to);
      return this.pinch();
    }
    if (!this.drag) return;
    const [x, y] = here.from, far = Math.hypot(to.x - x, to.y - y), still = STILL[here.kind];
    if (!this.drag.moved && far < still) return;
    if (!this.drag.moved) {                       // the first few pixels do not count, so nothing jumps; the rest of a quick move does
      this.drag.moved = true;
      clearTimeout(this.resting);
      this.asks.onPoint?.(null);
      was = { x: x + ((to.x - x) * still) / far, y: y + ((to.y - y) * still) / far };
    }
    if (this.drag.how === 'slide') this.eye.slide(this.drag.hit.point, was, to);
    else this.eye.turn(to.x - was.x, to.y - was.y, this.drag.pivot ??= this.asks.pivot(this.drag.hit) ?? this.drag.hit.point);
    Object.assign(here, to);
  }

  startPinch() {
    clearTimeout(this.resting);
    const [a, b] = [...this.held.values()];
    this.drag = null;
    this.two = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) };
    this.two.point = this.grab(this.two.x, this.two.y).point;
  }

  // Two fingers slide and zoom at once: the point between them stays between them
  pinch() {
    const [a, b] = [...this.held.values()], { two } = this;
    const now = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 20) };
    this.eye.slide(two.point, two, now);
    this.eye.zoom(two.wide / now.wide, two.point);
    Object.assign(two, now);
  }

  release(e) {
    const here = this.held.get(e.pointerId);
    if (!here) return;                            // it was pressed somewhere else: not ours
    clearTimeout(this.resting);
    this.held.delete(e.pointerId);
    const { drag } = this;
    this.drag = null;
    if (drag?.plain && !drag.moved && e.type === 'pointerup') this.asks.onClick(e.clientX, e.clientY, { finger: here.kind === 'touch' });
  }

  wheel(e) {
    e.preventDefault();
    const now = performance.now(), { spot } = this;
    const lines = e.deltaMode === 1 ? 33 : 1, by = Math.max(-240, Math.min(240, e.deltaY * lines));
    if (!spot || now - spot.at > RUN || Math.hypot(spot.x - e.clientX, spot.y - e.clientY) > 8) {
      this.eye.hold();
      this.spot = { x: e.clientX, y: e.clientY, point: this.grab(e.clientX, e.clientY).point };
    }
    this.spot.at = now;
    this.asks.onPoint?.(null);
    this.eye.zoom(Math.exp(by * 0.0014 * (e.ctrlKey ? 6 : 1)), this.spot.point);        // a pinch on a touchpad comes as a wheel with ctrl
  }

  key(e) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (MOVES[e.code] || TURNS[e.code]) {
      if (TURNS[e.code] && e.target !== document.body && e.target !== this.canvas) return;      // a list or a slider wants them itself
      this.down.add(e.code);
      e.preventDefault();
      return;
    }
    if (e.key === '+' || e.key === '=' || e.key === '-') return void this.eye.zoom(e.key === '-' ? 1.17 : 0.855, this.pivot());
    if (!e.repeat) this.asks.onKey?.(e.key === 'Escape' || e.key === 'Home' ? e.key : e.key.toLowerCase(), e);
  }

  // Keys that are held down
  tick(dt) {
    if (!this.down.size) return false;
    const go = { x: 0, y: 0, z: 0 }, turn = [0, 0];
    for (const code of this.down) {
      const m = MOVES[code], t = TURNS[code];
      if (m) { go.x += m[0]; go.y += m[1]; go.z += m[2]; }
      if (t) { turn[0] += t[0]; turn[1] += t[1]; }
    }
    if (go.x || go.y || go.z) this.eye.fly(go, dt, this.asks.near(), this.shift);
    if (turn[0] || turn[1]) this.eye.turn(-turn[0] * 300 * dt, turn[1] * 260 * dt, this.pivot());
    return true;
  }
}
