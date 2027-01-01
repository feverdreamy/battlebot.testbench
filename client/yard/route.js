// The way of a finished machine from its bay to its square in the box: straight pieces and quarter circles, as a car drives. It stands in the
// bay with its front towards its owner, so it leaves backwards, turns into the lane, and goes on forwards.
import { BAYS, BOX, LANE } from './plan.js';

const R = 2.6, R1 = 4, R2 = 3;

export class Route {
  // k: which bay
  constructor(k) {
    const { machine: [x, y], out } = BAYS[k], [bx, by] = BOX.at, home = bx + out * 7.4, q = out;
    this.parts = []; this.long = 0; this.pen = { x, y, turn: -Math.PI / 2 };
    this.straight(LANE - R - y, true); this.bend(q, R, true);
    this.straight(Math.abs(this.pen.x - (bx + q * R)), false); this.bend(q, R, false);
    // through the gate, out to the side and round, so that it arrives with its front to the middle
    const side = Math.abs(home - bx) + R2;
    this.ahead = { from: this.long, y: this.pen.y };          // from here on straight to the gate
    this.straight(by - R1 - 2 * R2 - this.pen.y, false); this.bend(q, R1, false);
    this.straight(side - R1 - R2, false); this.bend(-q, R2, false); this.bend(-q, R2, false);
  }

  // metres forwards, or backwards while the front looks the other way
  straight(long, back) {
    const { x, y, turn } = this.pen, d = back ? -1 : 1, dx = Math.cos(turn) * d, dy = Math.sin(turn) * d;
    this.push(long, back, (s) => ({ x: x + dx * s, y: y + dy * s, turn }));
  }

  // A quarter circle. q: 1 the front ends up turned to the right (clockwise), -1 to the left; backwards the wheels are the other way round
  bend(q, r, back) {
    const { x, y, turn } = this.pen, d = back ? -1 : 1, side = back ? q : -q, spin = side * d;
    const cx = x - Math.sin(turn) * r * side, cy = y + Math.cos(turn) * r * side;
    this.push((Math.PI / 2) * r, back, (s) => { const a = turn + (spin * s) / r; return { x: cx + Math.sin(a) * r * side, y: cy - Math.cos(a) * r * side, turn: a }; });
  }

  push(long, back, at) { this.parts.push({ from: this.long, long, back, at }); this.long += long; this.pen = at(long); }

  // how far along it is when it comes past y on its way to the gate
  upTo(y) { return this.ahead.from + y - this.ahead.y; }

  // starts and stops gently
  eased(s, long = this.long) { const a = 2.5; if (s <= 0) return 0; if (s < a) return (s * s) / (2 * a); if (s < long) return s - a / 2; const over = s - long; return over >= a ? long : long - ((a - over) ** 2) / (2 * a); }

  at(s) {
    const p = this.parts.find((o) => s < o.from + o.long) ?? this.parts.at(-1);
    return { ...p.at(Math.min(p.long, Math.max(0, s - p.from))), back: p.back };
  }
}
