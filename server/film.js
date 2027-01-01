// Films what happens in a test on the bench, so that the person can watch it. sim/bench.js builds a bout for every
// experiment and throws it away again; as long as a test runs, each of them gets a tape like the one of a fight.
//
// A film is one or more tapes (SPEC.md section 7), one after the other: flip has three of them, one for every way the
// machine is put down. What a head has more than that of a fight:
//   scene   its number, from 0
//   same    true: the machines are those of the scene before, so they are not written down again
//   props   models of the things standing in the box, side 2 and up in the names of the bodies
// and its gauges also tell how fast every link turns: rpm { link: number }, which bodies of their own do not show.

import { plainModel } from '../sim/tape.js';

const turning = (machine) => Object.fromEntries(machine.links.filter((l) => l.type === 'spin').map((l) => [l.id, Math.round((machine.w[l.index] * 30) / Math.PI)]));

// Runs `test` with the camera on. emit(line) gets the film line by line, as text.
export async function filmed(sim, core, emit, test) {
  const { Bout, Tape, geometry } = sim, { step, free } = Bout.prototype;
  const drawn = new Map();       // design (or the thing itself, when it was made by hand) → its model
  let scenes = 0, before = null;

  class Film extends Tape {
    record(machines, gauges) { super.record(machines, () => gauges().map((g, i) => ({ ...g, rpm: turning(machines[i]) }))); }
  }

  const known = (robot) => robot.design ?? robot;                 // a bout works on a copy of the robot, but not of its design
  const modelOf = (robot) => {
    if (!drawn.has(known(robot))) drawn.set(known(robot), robot.design ? core.model(robot) : plainModel(robot, geometry.packMesh));
    return drawn.get(known(robot));
  };

  // The camera starts with the first step, when everybody has been put in place
  const start = (bout) => {
    const robots = bout.machines.map((m) => m.robot), same = !!before && robots.length === before.length && robots.every((r, i) => known(r) === known(before[i]));
    const more = { scene: scenes++, ...(same ? { same } : {}), ...(bout.props.length ? { props: bout.props.map((p) => modelOf(p.robot)) } : {}) };
    before = robots;
    bout.tape = new Film({
      emit: (line) => emit(JSON.stringify(line.k === 'head' ? { ...line, ...more } : line)), id: 'test', box: bout.box, seconds: bout.seconds, classKey: bout.classKey,
      robots: same ? [] : robots.map(modelOf), sides: robots.map((r) => ({ robot: r.name, by: '', model: '', colour: r.design?.paint?.base ?? null })),
    });
    bout.tape.record(bout.all, () => bout.gauges);
  };

  Bout.prototype.step = function filmedStep() {
    if (!this.count && !this.tape) start(this);
    return step.call(this);
  };
  Bout.prototype.free = function filmedFree() {
    // A sparring match ends like a fight, with a verdict; an experiment just stops
    if (this.tape && this.count) this.tape.end(this.time, this.machines.length > 1 && this.judge.referee !== false ? this.judge.result() : null);
    return free.call(this);
  };
  try {
    return await test();
  } finally {
    Object.assign(Bout.prototype, { step, free });
  }
}
