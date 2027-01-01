// The desk of whoever does the lights. EVENT. It turns what is there (stage.place) up and down and adds no lamp of its own.
//
//   const desk = new Light(stage)
//   desk.to(LOOKS.sheet, seconds)      goes there; what a look leaves out stays as it is
//   desk.follow(side | null)           the spot of that machine goes with it (count, winner)
//   desk.aim(side, [x, y, z] | null)   the spot of that machine looks there (the drawing before the machine has come, a lift on its way)
//   desk.carry(level, from, to)        the one lamp that is carried about: along the floor it makes scribed lines bright, from the side it makes a face
//   desk.beside(view)                  … or next to the lens, for a picture of one of them. desk.carry(0) takes it away
//   desk.behind()                     … or low behind the machine that is nearest to the lens: a shape before a mirror in the steel
//   desk.pilot(at | null, eye)         small mechs: whoever drives one, in the picture with it, has a light of their own: no lamp of the box reaches them
//   desk.film(eye, cut, real)          a fight of large machines, after the camera has its place: key and back light round the two (LOOKS.fight)
//   desk.step(real)
//
// lamps: [over A, over B, between them], 0 … 1. They are the countdown: three = A stands in light, pair = B too, between = the floor between them, bell = everything
// and the hall. No figures are shown for it. spots: one over each machine. hall: the people outside. A group of lamps that goes on is a contactor.
// Learnt in the sketch: a spot must hang beside the hatch, not over it, or the lift stands in its light. Lamps mirror in the floor as white bars when one looks
// straight down: for `wreck` they are down to a third.

const LOW = 0.34;          // of a group of lamps that has just come on. The rest comes with the bell: one step for everybody
export const LOOKS = {
  black:   { lamps: [0, 0, 0], spots: [0, 0], hall: 0.3 },
  sheet:   { lamps: [0, 0, 0], spots: [0, 0], hall: 0.55 },     // and the carried lamp goes along the front of the drawings, from A to B
  one:     { spots: [0.8, 0] },
  two:     { spots: [0.8, 0.8] },
  dark:    { lamps: [0, 0, 0], spots: [0, 0], hall: 0.16 },     // the carried lamp from behind, very low, so that two shapes are left
  three:   { lamps: [LOW, 0, 0], spots: [1, 0] },
  pair:    { lamps: [LOW, LOW, 0], spots: [1, 1] },
  between: { lamps: [LOW, LOW, LOW], spots: [1, 1] },
  full:    { lamps: [1, 1, 1], spots: [0, 0], hall: 1 },
  // a fight in the yard: the rows of lamps are down to three quarters, so that the two that go with the machines draw them out of the evening. The hall is seen, faint and warm
  fight:   { lamps: [0.72, 0.72, 0.72], spots: [0, 0], hall: 2.3 },
  bout:    { lamps: [0.84, 0.84, 0.84], spots: [0, 0], hall: 1.25 },      // and the same in the box
  count:   { lamps: [0.42, 0.42, 0.42], hall: 0.4 },            // with follow(side). It gets up: `full` at once
  winner:  { lamps: [0.42, 0.42, 0.42], hall: 0.45 },
  wreck:   { lamps: [0.34, 0.34, 0.2], hall: 0.5 },
};

const CLOSE = new Set(['speak', 'face', 'winner']);              // pictures of one of them
const GROUPS = ['lamps', 'spots'], near = (a, b) => Math.abs(a - b) < 1e-4;

export class Light {
  constructor(stage) {
    this.stage = stage;
    this.now = { lamps: [1, 1, 1], spots: [0, 0], hall: 1 };
    this.sent = { lamps: [], spots: [], hall: null };
    this.from = this.goal = null;
    this.targets = [null, null];
    this.followed = null;
    this.carried = { level: 0, from: [0, 3, 1], to: [0, 0, 0] };
  }

  to(look, seconds = 0.07) {
    this.films = look === LOOKS.full && this.stage.kind === 'mech'; if (this.films) look = this.stage.place.size > 10 ? LOOKS.fight : LOOKS.bout;
    const { now } = this, goal = { lamps: [...(look.lamps ?? this.goal?.lamps ?? now.lamps)], spots: [...(look.spots ?? this.goal?.spots ?? now.spots)], hall: look.hall ?? this.goal?.hall ?? now.hall };
    const on = GROUPS.some((g) => goal[g].some((level, k) => level > now[g][k] + 0.15));
    if (on && seconds > 0 && seconds < 0.5) this.stage.sound.play('contactor');
    Object.assign(this, { from: { lamps: [...now.lamps], spots: [...now.spots], hall: now.hall }, goal, clock: 0, seconds });
    if (!seconds) this.step(0);
  }

  // One spot more for the one that everybody looks at. Whoever it leaves goes dark again with it
  follow(side, level = 1) {
    this.followed = side;
    if (side === null) return;
    this.films = false;
    this.targets[side] = null;
    const spots = [0, 0];
    spots[side] = level;
    this.to({ spots }, 0.35);
  }

  aim(side, at) { this.targets[side] = at; }
  carry(level, from = this.carried.from, to = this.carried.to) { this.carried = { level, from, to }; this.moved = true; }

  // The carried lamp an arm's length from the lens, on the side towards the middle of the box: whoever has the picture has light where one sees them. The lens is
  // where the last picture was taken from, so after a cut the lamp is one picture late
  beside({ name, side }) {
    const { stage } = this, s = stage.place.size / 7, x = side ? 1 : -1, eye = stage.camera?.position, m = stage.fighters[side ?? 0]?.at;
    const pilot = name === 'speak' && stage.kind === 'mech' ? stage.people?.[side] : null;
    if (eye && pilot?.place === 'edge') { this.onto(pilot.eye(), eye); return; }
    if (!eye || !m || !CLOSE.has(name)) { this.carry(0.07 * s * s, [x * 0.6 * s, -1.7 * s, 0.9 * s], [x * 2.4 * s, 0.05 * s, 0.2 * s]); return; }
    const ahead = [m.x - eye.x, m.y - eye.y], far = Math.hypot(...ahead) || 1, turn = ahead[1] * x > 0 ? -1 : 1, out = (0.7 * s * turn) / far;
    this.carry(0.036 * s * s * (1 + 2 * this.black(side ?? 0)), [eye.x - ahead[1] * out, eye.y + ahead[0] * out, Math.max(eye.z, 0.3 * s) + 0.7 * s], [m.x, m.y, 0.15 * s]);
  }

  // 0 for a machine whose paint gives light back, 1 for one in black: before the dark wall nothing would be seen of that but a hole
  black(side) {
    const base = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(this.stage.tape?.head?.robots?.[side]?.paint?.base ?? '');
    if (!base) return 0;
    const [r, g, b] = base.slice(1).map((x) => parseInt(x, 16) / 255);
    return Math.max(0, Math.min(1, (0.32 - 0.3 * r - 0.59 * g - 0.11 * b) / 0.2));
  }

  // Whoever speaks for a mech stands beside the box, where no lamp of the box reaches. From the side and on their side of the pane: from within it would stand
  // in the glass as a white dot
  onto(at, eye) {
    this.carry(0.05, [at.x - Math.sign(at.x) * 0.6, at.y + (eye.y < at.y ? -1.2 : 1.2), at.z + 0.7], [at.x, at.y, at.z - 0.05]);
  }

  behind() {
    const { stage } = this, s = stage.place.size / 7, eye = stage.camera?.position, wall = stage.place.size / 2 - 0.3 * s, within = (v) => Math.max(-wall, Math.min(wall, v));
    const near = eye && [...stage.fighters].sort((a, b) => a.at.distanceTo(eye) - b.at.distanceTo(eye))[0]?.at;
    if (!near) return;
    const x = near.x - eye.x, y = near.y - eye.y, far = Math.hypot(x, y) || 1, on = (3.2 * s) / far;
    this.carry(0.055 * s * s, [within(near.x + x * on), within(near.y + y * on), 0.4 * s], [near.x, near.y, 0.1 * s]);
  }

  pilot(at, eye) {
    if (!at) { if (this.shone) { this.shone = false; this.stage.place.carried(0, this.carried.from, this.carried.to); } return; }
    this.shone = true; const way = Math.sign(at[0]) || 1; this.stage.place.carried(0.075, [at[0] - way * 0.55, at[1] + (eye.y < at[1] ? -1.1 : 1.1), at[2] + 0.75], [at[0], at[1], at[2] - 0.05]);
  }

  // The pair is followed calmly: a lamp on a yoke, not on a string
  film(eye, cut, real, hand) {
    const { place, fighters } = this.stage; if (!this.films || !eye || !fighters?.[1]?.at) { if (this.level) { this.level = 0; this.pair = null; place.film?.(0); this.sent.spots = []; } return; }
    const goal = [0, 1, 2].map((c) => (fighters[0].at.getComponent(c) + fighters[1].at.getComponent(c)) / 2); goal[2] = Math.max(place.size > 10 ? 1.1 : 0.45, goal[2]); const k = 1 - Math.exp(-Math.max(real, 0.001) * 3); this.pair = this.pair && !cut ? this.pair.map((x, c) => x + (goal[c] - x) * k) : goal;
    this.level = Math.min(1, (this.level ?? 0) + real * 12); place.film?.(this.level, this.pair, eye, cut, hand);
  }

  step(real) {
    if (this.goal) {
      const k = this.seconds ? Math.min(1, (this.clock += real) / this.seconds) : 1, { from, goal, now } = this, mix = (a, b) => a + (b - a) * k;
      for (const g of GROUPS) goal[g].forEach((level, n) => { now[g][n] = mix(from[g][n], level); });
      now.hall = mix(from.hall, goal.hall);
      if (k >= 1) this.goal = null;
    }
    this.send();
  }

  // Only what has changed goes to the place
  send() {
    const { place, fighters } = this.stage, { now, sent } = this;
    now.lamps.forEach((level, k) => { if (!near(level, sent.lamps[k] ?? -1)) place.lamps(k, (sent.lamps[k] = level)); });
    if (!this.level) now.spots.forEach((level, k) => {
      const at = this.targets[k] ?? fighters?.[k]?.at ?? null;                     // when a fight breaks off, the fighters are gone before the light
      if (level > 0 || !near(level, sent.spots[k] ?? -1)) place.spot(k, (sent.spots[k] = level), at);
    });
    if (!near(now.hall, sent.hall ?? -1)) place.hall((sent.hall = now.hall));
    if (this.moved) { this.moved = false; place.carried(this.carried.level, this.carried.from, this.carried.to); }
  }
}
