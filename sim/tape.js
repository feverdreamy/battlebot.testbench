// Writes a fight down: poses 60 times a second, rotor angles, gauges, and everything that happened.
// The format is section 7 of SPEC.md. One object per line; whoever gets them decides where they go.
//
// A rotor without a body of its own is drawn at the pose of the body that carries it, turned about
// its axis by its angle in `spins`. That stays true when it falls off together with a plate. When the
// rotor itself comes loose it becomes a body (d<n>) whose pose already contains the turn, so from
// then on its angle reads 0, and the next chunk no longer lists it.
// One that carries something on a hinge, such as the beaters on its arms, has a body from the start. It is listed all the
// same: at 60 poses a second nobody can tell from the poses whether it turned once, twice or not at all in between.

export const FPS = 60;
const CHUNK = 30;                 // frames in a chunk: half a second
const GAUGE_EVERY = 6;            // frames between gauge readings: 10 a second

/** How far a link with a body of its own has turned about its axis, seen from what carries it. */
function turnOf({ axis, body: { quat: b }, parentBody: { quat: p } }) {
  const along = b[3] * p[3] + b[0] * p[0] + b[1] * p[1] + b[2] * p[2];
  const of = (i, j, k) => p[3] * b[i] - b[3] * p[i] - p[j] * b[k] + p[k] * b[j];
  return 2 * Math.atan2(of(0, 1, 2) * axis[0] + of(1, 2, 0) * axis[1] + of(2, 0, 1) * axis[2], along);
}

const base64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');

export class Tape {
  /** also(): fields for the next chunk that others keep, such as what the drivers think and the cameras see. */
  constructor({ emit, id, box, seconds, robots, sides, classKey, limits = null, also = () => ({}) }) {
    this.emit = emit;
    this.also = also;
    this.bodies = new Map();      // name -> { from: first frame in this chunk, poses: [] }
    this.spins = new Map();
    this.gauges = [];
    this.events = [];
    this.frame = 0;
    this.start = 0;               // first frame of the chunk being filled
    emit({
      k: 'head', v: 1, id, fps: FPS, seconds, ...(limits?.kind && { kind: limits.kind }),          // 'bot' | 'mech': the hall looks different
      arena: { box: box.size, lid: box.lid, class: classKey, ...(limits && { place: limits.arena.place, name: limits.name, mass: limits.mass }) },
      robots, sides,
    });
  }

  event(e) { this.events.push(e); }

  /** Called 60 times a second. gauges() is asked for only when they are due. */
  record(machines, gauges) {
    const row = this.frame - this.start;
    for (const machine of machines) {
      for (const body of machine.bodies) this.track(this.bodies, body.name, row, [...body.pos, ...body.quat]);
      for (const link of machine.links) this.trackSpin(machine, link, row);
    }
    if (this.frame % GAUGE_EVERY === 0) this.gauges.push(gauges());
    this.frame++;
    if (this.frame - this.start >= CHUNK) this.flush();
  }

  trackSpin(machine, link, row) {
    const name = `${machine.side}:${link.id}`;
    if (link.spin) this.track(this.spins, name, row, [link.spin.angle, link.spin.rate]);
    else if (link.def.type === 'spin' && link.joint && !link.loose && !link.virtual) this.track(this.spins, name, row, [turnOf(link), machine.w[link.index]]);
    else if (this.spins.has(name) && (link.finalSpin !== undefined || link.loose)) this.track(this.spins, name, row, [0, 0]);
  }

  // Something that appears in the middle of a chunk is written as if it had been there from the
  // start of it, so that every body has a pose in every frame.
  track(map, name, row, values) {
    let list = map.get(name);
    if (!list) map.set(name, list = []);
    while (list.length < row) list.push(values);
    list.push(values);
  }

  flush() {
    const n = this.frame - this.start;
    if (!n) return;
    const poses = pack(this.bodies, n, 7);
    const spins = pack(this.spins, n, 2);
    this.emit({
      k: 'chunk', t0: round(this.start / FPS), n,
      bodies: poses.names, pose: base64(poses.data),
      spins: spins.names, spin: base64(spins.data),
      gauges: this.gauges, events: this.events, ...this.also(),
    });
    this.start = this.frame;
    this.bodies = new Map();
    this.spins = new Map();
    this.gauges = [];
    this.events = [];
  }

  end(t, result) {
    this.flush();
    if (this.events.length) {
      // Things that happened after the last frame belong to the tape as well.
      this.emit({ k: 'chunk', t0: round(this.start / FPS), n: 0, bodies: [], pose: '', spins: [], spin: '', gauges: [], events: this.events });
      this.events = [];
    }
    this.emit({ k: 'end', t: round(t), result });
  }
}

// n frames × names × width numbers, frame by frame.
function pack(map, n, width) {
  const names = [...map.keys()];
  const data = new Float32Array(n * names.length * width);
  names.forEach((name, i) => {
    const list = map.get(name);
    for (let f = 0; f < n; f++) {
      const values = list[Math.min(f, list.length - 1)];
      for (let k = 0; k < width; k++) data[(f * names.length + i) * width + k] = values[k];
    }
  });
  return { names, data };
}

const round = (x) => Number(x.toFixed(4));

/** A plain drawing of a robot, for machines that were put together by hand (tests, props). */
export function plainModel(robot, packMesh) {
  const none = { v: '', i: '' };
  return {
    name: robot.name, class: robot.class, paint: robot.design?.paint ?? { base: '#777777', accent: '#dddddd', trim: '#222222' },
    mass: robot.mass, price: robot.price ?? 0, size: robot.size ?? [0, 0, 0], com: robot.com ?? [0, 0, 0],
    min: robot.min ?? [0, 0, 0], max: robot.max ?? [0, 0, 0],
    links: robot.links.map((l) => ({
      id: l.id, parent: l.parent, type: l.type, at: (l.at ?? [0, 0, 0]).map((x) => x * 1000), axis: l.axis,
      limits: l.limits, wheel: !!l.wheel,
    })),
    items: robot.items.map((i) => ({
      id: i.id, name: i.name ?? i.id, kind: i.kind, use: i.use ?? i.id, link: i.link, material: i.material,
      look: robot.materials?.[i.material]?.look ?? 'aluminium', colour: i.colour ?? null, finish: 'raw',
      mass: i.mass, sticker: false, on: null, plan: [], mesh: i.mesh ? packMesh(i.mesh) : none,
    })),
    bolts: [], wires: [], loops: [], welds: [],
  };
}
