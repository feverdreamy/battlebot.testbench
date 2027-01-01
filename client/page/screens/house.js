// The house with its front off, on the sheet: a room that has somebody is real, a room that is free is still a drawing.
//   const house = new House(app, { rows, rooms: ['live' | 'lit' | 'drawn', …], press(place), over(place | null) })
//   house.node            goes into app.fill()       house.lay({ left, top, width })     px
//   house.settle()        once, when it is laid: the camera goes there
//   house.at(x, y, z)     where a point of the house (metres) will stand on the sheet, px
//   house.box(k)          the room k: { left, top, right, bottom }                       house.set(k, how)
//   house.draw(ink, k)    the rooms that are not there: free ones, and all of them until the live house has come
// What is real is the live house itself (system/room.js), seen through a window cut into the paper (paper.holes). 'lit': free, but somebody is
// to come into it; its lines are stronger. A room is only cut out of the paper when the house has it.
import { Vector3 } from 'three';
import { homeBox, keysOf, linesOf, piecesOf, seatOf, shiftOf, W as PLAN } from '../system/building.js';
import { cornersOf } from '../system/eye.js';
import { h } from '../system/pieces.js';

export const NAMES = ['down on the left', 'down on the right', 'up on the left', 'up on the right'];
const SHAFT = 3.0, P = new Vector3();

export class House {
  constructor(app, { rows = 1, rooms = [], press = null, over = null } = {}) {
    Object.assign(this, { app, left: 0, top: 0, width: 100, over_: null, press, over });
    this.node = h('div', { className: 'house' });
    this.storeys(rows, rooms);
  }
  // A new floor keeps the doors that were already there, including the one under the pointer.
  storeys(rows, rooms) {
    const { app, press, over } = this;
    this.rows = rows;
    const all = { left: 0, top: 0, right: app.W, bottom: app.L.room }, b = this.bounds(app.room.homeShot(rows, all));
    this.ratio = (b[3] - b[1]) / (b[2] - b[0]);
    this.rooms = Array.from({ length: rows * 2 }, (_, k) => rooms[k] ?? 'drawn');
    this.lines = new Map(keysOf(rows).map((key) => [key, linesOf(key, rows).map(({ w, at }) => ({ w, at: at.map((p) => new Vector3(...p)) }))]));
    for (const b of [...this.node.children]) if (Number(b.dataset.key) >= this.rooms.length) b.remove();
    if (press) for (const [key, name] of [...this.rooms.map((_, k) => [k, `The room ${NAMES[k]}`]), ['store', 'The store']]) {
      if (this.node.querySelector(`[data-key="${key}"]`)) continue;
      const point = (on) => () => this.point(on ? key : null, over);
      this.node.append(h('button', { type: 'button', className: 'door', 'aria-label': name, 'data-key': key, onclick: () => press(key), onpointerenter: point(true), onpointerleave: point(false), onfocus: point(true), onblur: point(false) }));
    }
  }
  bounds(shot) { const see = this.app.eye.seer(shot), at = cornersOf(homeBox(this.rows)).map(see); return [Math.min(...at.map((p) => p[0])), Math.min(...at.map((p) => p[1])), Math.max(...at.map((p) => p[0])), Math.max(...at.map((p) => p[1]))]; }

  // ---- where things are
  lay({ left, top, width }) {
    this.free = { left, top, right: left + width, bottom: top + width * this.ratio };
    this.shot = this.app.room.homeShot(this.rows, this.free);
    this.see = this.app.eye.seer(this.shot);
    const b = this.bounds(this.shot);
    Object.assign(this, { left: b[0], top: b[1], width: b[2] - b[0], height: b[3] - b[1] });
    for (const d of this.node.querySelectorAll('.door')) { const r = this.box(d.dataset.key === 'store' ? 'store' : Number(d.dataset.key)); d.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.right - r.left}px;height:${r.bottom - r.top}px`; }
    return this;
  }
  at(x, y, z) { return this.see(P.set(x, y, z)); }
  box(key) {
    let points;
    if (key === 'store') points = ['store0', 'store1'].flatMap((k) => piecesOf(k, this.rows).flat());
    else { const { x, z } = shiftOf(key); points = [[x + PLAN.x0, PLAN.y0, z], [x + SHAFT, PLAN.y0, z], [x + SHAFT, PLAN.y0, z + PLAN.h], [x + PLAN.x0, PLAN.y0, z + PLAN.h]]; }
    const at = points.map((p) => this.at(...p)), x = at.map((p) => p[0]), y = at.map((p) => p[1]);
    return { left: Math.min(...x), top: Math.min(...y), right: Math.max(...x), bottom: Math.max(...y) };
  }
  // the wooden front of this storey's floor, from wall to wall
  floor(row) { const z = row * PLAN.step[1], a = this.at(PLAN.x0 - PLAN.t, PLAN.y0, z), b = this.at(PLAN.x0 + PLAN.step[0] * 2, PLAN.y0, z - PLAN.slab); return { left: a[0], top: a[1], right: b[0], bottom: b[1] }; }
  // the right wall of the room k, at the floor
  wall(k) { return this.at(PLAN.x1 + (k % 2) * PLAN.step[0], PLAN.y0, 0)[0]; }

  settle({ ms = 1100 } = {}) {
    const { app } = this;
    app.house = this;
    app.show('home', { rows: this.rows, free: this.free, ms: app.was ? ms : 0 });
    app.draw = (ink, k) => this.draw(ink, k);
    return this;
  }

  // ---- what is seen of it
  // whether the live house has this room, or this half of the store
  there(key) {
    const { live } = this.app.room, h_ = live?.house;
    if (!h_ || this.app.detached) return false;
    if (typeof key === 'string') return !!h_.store && Number(key.at(-1)) < h_.cols && h_.rows === this.rows && this.rooms.some((how, k) => how === 'live' && k % 2 === Number(key.at(-1)));
    const { col, row } = seatOf(key);
    return this.rooms[key] === 'live' && col < h_.cols && row < h_.rows;
  }
  holes() {
    const see = this.app.eye.seer(), out = [];
    for (const key of keysOf(this.rows)) if (this.there(key)) for (const p of piecesOf(key, this.rows)) {
      const at = p.map((q) => see(P.set(...q)));
      if (at.every((q) => q[2] > 0.05)) out.push(at.map(([x, y]) => [x, y]));
    }
    return out;
  }
  draw(ink, k) {
    const see = this.app.eye.seer(), keys = keysOf(this.rows);
    ink.onPaper(this.app.paper?.sheet ?? { left: 0, top: 0, right: this.app.W, foot: this.app.L.room, floor: this.app.L.room }, () => {
      keys.forEach((key, n) => {
        if (this.there(key)) return;
        const lit = this.rooms[key] === 'lit', on = this.over_ === key || (this.over_ === 'store' && typeof key === 'string'), show = Math.max(0, Math.min(1, k * 1.6 - n * 0.1));
        for (const { w, at } of this.lines.get(key)) {
          ink.colour((on ? 1 : lit ? 0.95 : 0.6) * (w > 1.2 ? 1 : 0.72));
          ink.path(at.map((p) => see(p)), { w: lit || on ? w * 1.15 : w, k: show });
        }
      });
    });
  }
  set(key, how) { this.rooms[key] = how; this.app.wake(); }
  point(key, tell) {
    this.over_ = key;
    for (const b of this.node.querySelectorAll('.door')) b.classList.toggle('on', b.dataset.key === String(key));
    this.app.wake();
    tell?.(key);
  }
}
