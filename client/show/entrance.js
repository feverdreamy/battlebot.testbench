// How they come in, and the drawing on the floor. EVENT.
//
//   scribeStart(stage, match)     before the first picture: every machine's own plan, 1:1, on the square it will stand on, title block beside it
//   const way = new Entrance(stage, match, { seconds, short, people, light })
//   way.begin()                   everything above the lid or outside the gate, nothing to be seen
//   way.at(t)                     t s after the beginning: puts lifts, gate, machines and people where they are then (stage.carry, stage.place.way), turns the
//                                 lamps, and returns the view: { name, side, k }, a name of show/camera.js
//   way.stand()                   both stand on their drawings (skip, a round without an entrance)
//   way.leave(t)                  t s after it went dark: the lifts go up with the builders, the gate comes down
//   way.end()                     machines back on the tape, hatches or gate locked, builders outside the glass
//
// Box: 0 the carried lamp over both drawings · 2.2 drawing A · 3.9 drawing B · 5.6 lift A goes past, 7.1 lift B lands (both sink together at 1 m/s, the
// builder stands behind the machine) · 8.8 both roll onto their drawing · 10 done. The lifts go up in the dark and lock 0.2 s before the bell: that is what
// the bell waits for. At second 0 of the tape nobody and nothing of this is in the box any more.
// Yard: the first one comes in through the gate when it has wheels or tracks, the second one stands on its drawing when the light comes on. A mech walks in only
// when there is a recorded walk of that very mech (stage.walk). Otherwise it stands there when its lamp comes on, and whoever drives it climbs up to the cab,
// sits down and buckles up (show/cab.js): first A, then B, each for as long as the lens is there, from the place from which one sees it best. The steps are gone with
// the next cut. Whoever drives a large one without a seat does it from beside the yard, and is seen there.
//
// Nothing here moves a machine the way it could not move. On the lift it stands still. It rolls the last half metre on its own wheels, turned as far as the way
// is long. What has no wheels is not rolled: a cut hides the step from the lift to the square.
import { Vector3 } from 'three';
import { FACE } from '../box/type.js';
import { LOOKS } from './light.js';
import { kilos, recordOf } from './words.js';

export const outlineOf = (model) => (model.items ?? []).filter((i) => i.plan?.length > 2);      // [{ id, plan: [[x, y] mm], mass }], in the frame of the machine at rest
export const rolls = (fighter) => fighter.spins.some((s) => (s.wheel || s.track) && s.radius > 0);      // wheels or tracks

const START = 2.17, HATCH = 2.70;                 // m from the middle of the box: square and hatch
const SQUARE = 0.31;                              // the same place as a part of the size of any box: its lines are there (box/room.js)
const SPEED = 1.05, BRAKE = 0.25, PLATE = 0.02;   // of a lift: m/s, the last m in which it brakes, thickness of its plate
const RISE = 0.85;                                // m/s, empty but for the builder
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };

// [from second, view, side, look]. The sinking starts so that the lift touches down at `land`
const COURSES = {
  'bot small': { shots: [[0, 'sheet', null, 'sheet'], [2.2, 'drawing', 0, 'one'], [3.9, 'drawing', 1, 'two'], [5.6, 'passing', 0], [7.1, 'landing', 1], [8.8, 'rolling', 0]], land: 8.5, roll: 8.9 },
  'mech small': { shots: [[0, 'sheet', null, 'sheet'], [2.2, 'passing', 0, 'two'], [3.7, 'landing', 1], [5.3, 'rolling', 0], [6.4, 'speak', 1]], land: 5.0, roll: 5.4 },
  'bot large': { shots: [[0, 'sheet', null, 'sheet'], [2.2, 'gate', 0, 'one'], [4.4, 'feet', 1, 'two'], [6.5, 'rolling', 0], [8.2, 'count', 1]], drive: [2.4, null] },      // null: it stands there already. The yard has one gate, and that is behind the first one
  'mech large': { shots: [[0, 'sheet', null, 'sheet'], [2.2, 'gate', 0, 'one'], [3.6, 'boards', 0], [6.5, 'boards', 1, 'two']], drive: [2.4, null], board: 2.3 },
  short: { shots: [[0, 'drawing', 0, 'one'], [1.2, 'drawing', 1, 'two']] },
};
const RUN = 4.2, DRIVE = 3.6;                     // yard: m that a machine drives in, and s that it takes
const BELTED = 0.35;                              // s a pilot sits there buckled up before the cut
const GATE = 1.6;                                 // s in which the gate of the yard opens or closes

export class Entrance {
  constructor(stage, match, { seconds, short = false, people = [], light }) {
    Object.assign(this, { stage, match, seconds, short, people, light });
    this.course = COURSES[short ? 'short' : `${match.kind} ${match.size}`];
    this.small = match.size !== 'large';
    this.shot = -1;
    this.told = new Set();
  }

  begin() {
    this.shot = -1;
    this.told.clear();
    this.away = this.short;
    this.lifts(this.short ? null : this.stage.place.lid + 0.5, 0);
    for (const side of [0, 1]) this.stage.carry(side, this.short ? { ahead: 0 } : { seen: false });
    for (const p of this.people) p.show(true);
    for (const p of this.people) if (this.short || p.place === 'edge') p.edge(); else if (p.place === 'square') p.along(p.behind = RUN); else p.ride(this.stage.place.lid + 0.5);
  }

  // Something that happens once, when its second has come
  once(name, when, fn) { if (when && !this.told.has(name)) { this.told.add(name); fn(); } }

  at(t) {
    const { shots, land } = this.course, n = shots.findLastIndex(([from]) => t >= from), [from, name, side] = shots[n], until = shots[n + 1]?.[0] ?? this.seconds;
    for (; this.shot < n; this.shot++) if (shots[this.shot + 1][3]) this.light.to(LOOKS[shots[this.shot + 1][3]], this.shot < 0 ? 0.6 : 0.09);
    if (land) this.sink(t); else if (this.course.drive) this.drive(t);
    if (this.course.board) this.board(t);
    this.lamp(t, name, side);
    const k = clamp((t - from) / (until - from)); if (name !== 'boards') return { name, side, k };
    const p = this.people.find((one) => one.side === side); if (!p?.pilot?.boards) return { name: p?.place === 'edge' && p.worker ? 'works' : 'feet', side, k };
    return { name, side, k, at: this.outlook(side) };
  }

  // ---- the box: hatch, lift, the last half metre

  sink(t) {
    const { land, roll } = this.course, { place, sound } = this.stage, left = land - t, brake = (2 * BRAKE) / SPEED, begins = land - (place.lid + 0.1 - BRAKE) / SPEED - brake;
    this.once('door', t >= begins - 0.9, () => sound.play('arena_door'));
    this.once('hoist', t >= begins, () => sound.play('hoist', { seconds: land - begins }));
    this.once('lock', left <= 0, () => { sound.play('hoist_lock'); place.cheer(0.4); });
    const z = left <= 0 ? 0 : left < brake ? BRAKE * (left / brake) ** 2 : BRAKE + SPEED * (left - brake), k = ease((t - roll) / 1.0);
    this.lifts(Math.min(z, place.lid + 0.5), clamp((t - begins + 0.9) / 0.6));
    for (const p of this.people) if (p.place === 'lift') p.ride(this.up);
    [0, 1].forEach((side) => this.put(side, k));
  }

  // k: how far it has come from the middle of the lift to its square
  put(side, k) {
    const fighter = this.stage.fighters[side], way = HATCH - START, there = rolls(fighter) ? k : k > 0 ? 1 : 0;
    this.stage.carry(side, { ahead: -way * (1 - there), rolled: way * there, up: Math.max(this.up + PLATE * (1 - ease((there - 0.5) / 0.35)), 0), seen: this.up < this.stage.place.lid + 0.4 });
  }

  lifts(up, open) {
    this.up = up;
    if (!this.small) return;
    for (const side of [0, 1]) this.stage.place.way(side, up === null ? 0 : open, up ?? this.stage.place.lid + 0.5);
  }

  // ---- the yard: one gate. Whoever has wheels or tracks drives in, a mech only as it was recorded

  drive(t) {
    const { place, sound } = this.stage;
    this.once('gate', t >= 2.0, () => sound.play('arena_door'));
    place.way(0, ease((t - 2.0) / GATE), 0);
    this.course.drive.forEach((begins, side) => {
      const walk = this.stage.walk(side), fighter = this.stage.fighters[side];
      if (!walk && begins !== null && this.match.kind === 'bot' && rolls(fighter)) { this.rollsIn(side, ease((t - begins) / DRIVE), t); return; }
      this.stage.carry(side, walk && begins !== null ? { walk: clamp(t - begins, 0, walk.length ?? 0), seen: t >= 2.0 } : { ahead: 0, seen: t >= 2.0 });
      this.beside(side, 0);
    });
  }

  // Each climbs in while it is looked at: up the steps, over the side, into the seat, and the belt is shut a moment before the cut. Until then it waits at the foot of the steps
  board(t) {
    const { shots, board } = this.course, next = this.people.find((p) => p.pilot?.boards && !(this.outlooks?.[p.side] && !this.outlooks[p.side].look)); if (next) this.outlook(next.side, 5);
    for (const { place, pilot, side } of this.people) {
      if (place !== 'cab' || !pilot?.boards || t < board) continue;
      const i = shots.findIndex(([, name, who]) => name === 'boards' && who === side), until = shots[i + 1]?.[0] ?? this.seconds;
      if (!this.told.has(pilot)) { this.told.add(pilot); pilot.boards(0); }
      if (t >= until) { if (pilot.stairs || pilot.way) pilot.seated(); } else { if (pilot.way) pilot.boarding(pilot.way.long - (until - BELTED - t)); if (t >= shots[i][0]) pilot.cab.clear(); }
    }
  }

  // Where the lens stands for that: looked for once, some milliseconds a picture while the drawings and the gate are shown, and the rest at the cut. null: not yet
  outlook(side, ms = Infinity) {
    const lim = this.stage.place.size / 2 - 0.5, s = (this.outlooks ??= [])[side] ??= { look: this.stage.fighters[side].cab.outside((p) => Math.abs(p.x) < lim && Math.abs(p.y) < lim), at: null };
    for (const end = performance.now() + ms; s.look;) { const { done, value } = s.look.next(); if (done) { s.look = null; s.at = value?.at.toArray() ?? null; } else if (performance.now() > end) break; }
    return s.at;
  }

  rollsIn(side, k, t) {
    this.stage.carry(side, { ahead: -RUN * (1 - k), rolled: RUN * k, seen: t >= 2.0 });
    this.beside(side, RUN * (1 - k));
  }

  // The builder comes along, until both stand still
  beside(side, behind) {
    const p = this.people.find((one) => one.side === side && one.place === 'square');
    if (!p || p.behind === behind) return;
    p.behind = behind;
    p.along(behind);
  }

  // ---- the lamp that is carried about

  lamp(t, name, side) {
    const s = this.stage.place.size / 7, far = s * s, x = side ? 1 : -1, at = (...p) => p.map((v) => v * s);
    if (name === 'sheet') {
      const gone = this.course.shots[1][0], along = -2.7 + 5.4 * ease((t - 0.25) / 2.0), level = ease((t - 0.15) / 0.45) * (1 - ease((t - gone + 0.1) / 0.3));
      this.light.carry(0.42 * level * far, at(along, 3.3, 0.6), at(along * 0.9, -1.4, 0));
    } else if (name === 'passing' || name === 'landing') this.light.carry(0.11 * far, at(x * 0.9, -2.9, 2.2), [x * 2.6 * s, 0, (this.up ?? 0) + 0.1]);
    else if (name === 'gate' || name === 'feet') this.light.carry(0.10 * far, at(x * 1.0, 2.6, 0.9), at(x * 2.3, 0, 0.35));
    else if (name === 'count') this.light.carry(0.08 * far, at(x * 3.2, -1.5, 1.1), at(x * 2.2, 0, 0.3));       // seen from behind it: a little light there too
    else if (name === 'boards' && this.outlooks?.[side]?.at) {    // it goes with whoever climbs, beside the lens and from before
      const p = this.people.find((one) => one.side === side), [ex, ey] = this.outlooks[side].at, { ahead, group } = this.stage.fighters[side].cab, { x: px, y: py, z: pz } = p.at, d = Math.hypot(ex - px, ey - py) || 1, c = (ex - px) / d, q = (ey - py) / d;
      const front = ahead.clone().transformDirection(group.matrixWorld), turn = -q * front.x + c * front.y > 0 ? 0.8 : -0.8; this.light.carry(0.06, [px + c * 1.1 - q * turn, py + q * 1.1 + c * turn, pz + 0.7], [px, py, pz]);
    } else if (name === 'cabin') {                             // the little lamp under the roof of the cab. From outside it would only make the glass white
      const { cab } = this.stage.fighters[side]; if (!cab?.lamp) { this.light.carry(0); return; }
      const { from, to } = cab.lamp(); this.light.carry(0.0035, from, to);
    } else this.light.carry(0, undefined, undefined);
  }

  // ---- on the squares, and away again

  stand() {
    this.told.add('hoist').add('door').add('lock').add('gate');
    if (!this.short && this.small) this.lifts(0, 1);
    for (const side of [0, 1]) this.stage.carry(side, { ahead: 0 });
    for (const p of this.people) if (this.short || !['lift', 'square'].includes(p.place)) p.edge(); else if (p.place === 'lift') p.ride(0); else p.along(0);
    for (const { place, pilot } of this.people) if (place === 'cab') pilot?.seated?.();
    this.light.to(LOOKS.two, 0.09);
  }

  leave(t) {
    const { place, sound } = this.stage;
    this.once('up', true, () => { for (const side of [0, 1]) this.stage.carry(side, { ahead: 0 }); sound.play(this.small && !this.short ? 'hoist' : 'arena_door', { seconds: this.small ? 3.6 : GATE }); });
    // from behind, low, so that two shapes are left in the dark, and between them its mirror in the steel. Gone with the first lamp
    if (this.light.now.lamps[0] > 0.1) this.light.carry(0); else this.light.behind();
    if (!this.small) {
      this.once('out', true, () => { for (const p of this.people) p.edge(); });
      place.way(0, 1 - ease(t / GATE), 0);                   // it comes down close before the lens: while it is dark, never in the first lamp
      return;
    }
    if (this.short) return;
    this.lifts(Math.min(place.lid + 0.12, Math.max(0, t - 0.1) * RISE), 1);
    for (const p of this.people) if (p.place === 'lift') p.ride(this.up);
  }

  end() {
    const { place, sound } = this.stage;
    this.light.carry(0);
    this.light.aim(0, null);
    this.light.aim(1, null);
    this.lifts(null, 0);
    if (!this.small) place.way(0, 0, 0);
    if (!this.away || this.short) sound.play('arena_lock');
    this.away = true;
    for (const side of [0, 1]) this.stage.carry(side, null);
    for (const p of this.people) p.edge();
  }
}

// ---- the drawing on the floor

// Where the frame of the machine at rest lies on the floor
function placeOf(fighter) {
  const { at, quat, model } = fighter, com = model.com ?? [0, 0, 0], nose = new Vector3(1, 0, 0).applyQuaternion(quat), yaw = Math.atan2(nose.y, nose.x), cos = Math.cos(yaw), sin = Math.sin(yaw);
  const x = at.x - (com[0] * cos - com[1] * sin) / 1000, y = at.y - (com[0] * sin + com[1] * cos) / 1000;
  return (px, py) => [x + (px * cos - py * sin) / 1000, y + (px * sin + py * cos) / 1000];
}

// The board, 1:1 on the floor. Box: scribed into the blue. Yard: painted in white, so everything is larger there and the lines are as wide as a brush
const HAND = {
  small: { pen: [0.0045, 0.0026], name: 0.115, weight: 0.066, small: 0.05, gap: 0.075, wide: 1.0, half: 0.32 },
  large: { pen: [0.030, 0.018], name: 0.52, weight: 0.32, small: 0.25, gap: 0.36, wide: 4.6, half: 1.4 },
};

export function scribeStart(stage, match) {
  stage.fighters.forEach((fighter, side) => {
    const items = outlineOf(fighter.model), hand = HAND[match.size === 'large' ? 'large' : 'small'], put = placeOf(fighter), all = items.flatMap((i) => i.plan.map(([x, y]) => put(x, y)));
    if (!all.length) return;
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const mid = (side ? 1 : -1) * SQUARE * stage.place.size, left = mid - hand.wide / 2, title = Math.min(fighter.at.y - hand.half, y0 - hand.gap * 0.5) - hand.name * 0.8;
    stage.place.scribe((g, X, Y, k) => {
      plan(g, X, Y, k, { items, put, hand, changed: new Set(match.sides[side].changed ?? []) });
      axis(g, X, Y, k, { y: fighter.at.y, x0: x0 - hand.gap, x1: x1 + hand.gap, hand });
      titleBlock(g, X, Y, k, { ...match.sides[side], left, title, hand });
    }, { x0: Math.min(x0 - hand.gap, left) - 0.05, x1: Math.max(x1 + hand.gap, left + hand.wide) + 0.05, y0: title - hand.gap * 1.6, y1: y1 + 0.05 });
  });
}

const wide = (m, k) => Math.max(1.2, m * k);

function plan(g, X, Y, k, { items, put, hand, changed }) {
  const trace = (points) => { g.beginPath(); points.forEach(([x, y], n) => (n ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.stroke(); };
  g.lineCap = g.lineJoin = 'round';
  for (const item of items) {
    const points = item.plan.map(([x, y]) => put(x, y));
    g.lineWidth = wide(hand.pen[item.mass > 0.35 ? 0 : 1], k);
    trace(points);
    if (!changed.has(item.id)) continue;
    // what is new since the last round has a second line round it
    const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length, off = hand.pen[0] * 3;
    trace(points.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / d) * off, y + ((y - cy) / d) * off]; }));
  }
}

function axis(g, X, Y, k, { y, x0, x1, hand }) {
  const u = hand.gap * k;
  g.lineWidth = wide(hand.pen[1], k);
  g.setLineDash([u * 0.8, u * 0.16, u * 0.16, u * 0.16]);
  g.beginPath(); g.moveTo(X(x0), Y(y)); g.lineTo(X(x1), Y(y)); g.stroke();
  g.setLineDash([]);
}

// Name and weight, under it who built it and how it has done. What nobody has said is left out
function titleBlock(g, X, Y, k, { name, by, kg, record, left, title, hand }) {
  const right = left + hand.wide, under = title - hand.gap, write = (text, x, y, high, { weight = 600, align = 'left', most = Infinity } = {}) => {
    let size = high * k;
    g.font = `${weight} ${size}px ${FACE}`;
    const w = g.measureText(text).width;
    if (w > most * k) { size *= Math.max(0.55, (most * k) / w); g.font = `${weight} ${size}px ${FACE}`; }
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillText(text, X(x), Y(y));                           // a fourth argument that is Infinity draws nothing at all
  };
  write(name.toUpperCase(), left, title, hand.name, { weight: 800, most: hand.wide * (kg ? 0.68 : 1) });
  if (kg) write(kilos(kg), right, title, hand.weight, { align: 'right' });
  const told = recordOf(record);
  if (by) write(`built by ${by}`, left, under, hand.small, { most: hand.wide * 0.6 });
  if (told) write(told, by ? right : left, under, hand.small, { align: by ? 'right' : 'left', most: hand.wide * (by ? 0.38 : 1) });
}
