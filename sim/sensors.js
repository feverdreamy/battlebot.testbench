// What a robot's own sensors tell its driver program: me.sensors.<id of the item>.
//
// A sensor is a part like any other. It reads something only while it has its 5 V and while its signal lead reaches
// the receiver or a microcontroller that is awake, and it measures from the place where it is mounted, in the
// direction it points, as well as such a part can: with noise, up to its range, and with a sensor's delay.
// One that can't answer says why: { ok: false, why }. Its numbers are missing then, not zero, so that a comparison
// such as me.sensors.eye.mm < 200 is false. A camera stands under the same names and is read in eyes.js.

import { RAPIER, UNIT, toUnits, add, sub, mul, dot, length, clamp, makeRandom, matVec, quatFromAxis, quatToMat } from './world.js';

const FAR = 2000;                  // mm the laser sees
const MAGNET = 10;                 // mm between a Hall sensor and what turns past it
const TOUCHES = 6;                 // mm between a temperature sensor and what it is glued to
const RING = 20;                   // mm from the middle of a current sensor to the cable through it
const MOST_SPIN = 2000;            // deg/s, the usual range of a small gyro
const MOST_G = 16;                 // and of the accelerometer on the same chip
const MOST_AMPS = 200;
const THERMAL_LAG = 4;             // s for the glue and the bead to follow
const G = 9.81;

export class Sensors {
  /** power is what the electrics know: which sensors are wired and awake, wire currents, temperatures. */
  constructor(machine, power, box, seed = 1) {
    Object.assign(this, { machine, power, box });
    // numbers of its own, so that a sensor on board changes nothing for anybody else
    this.random = makeRandom(seed * 7919 + machine.side * 104729 + 17);
    this.all = (power?.sensors ?? []).filter((entry) => !/camera/.test(entry.type)).map((entry) => {
      const def = machine.robot.items[entry.item];
      const item = machine.items.find((i) => i.def === def || i.id === def.id);
      const what = Object.keys(READS).find((k) => entry.type.includes(k)) ?? null;
      return { entry, def, item, id: def.id, what, ...(FINDS[what]?.(this, def) ?? {}) };
    });
  }

  /** What the program finds in me.sensors, dt seconds after the last time. */
  read(dt) {
    const out = {};
    for (const s of this.all) out[s.id] = this.one(s, dt);
    return out;
  }

  one(s, dt) {
    const why = this.power.sensorTrouble?.(s.entry) ?? s.missing ?? null;
    if (why || !s.what) { s.last = null; return { ok: false, why: why ?? 'nothing here can read it' }; }
    return { ok: true, ...READS[s.what](this, s, dt) };
  }

  noise(size) { return (this.random() + this.random() + this.random() - 1.5) * size; }

  /** Where the sensor is and how it has turned with what it sits on. */
  pose({ item, def }) {
    const { body } = item;
    const spin = this.machine.spinOf(item, body);
    const turn = spin ? quatToMat(quatFromAxis(spin.axis, spin.angle)) : null;
    const rest = def.com.map((x) => x / 1000);
    const here = turn ? add(spin.at, matVec(turn, sub(rest, spin.at))) : rest;
    const p = body.toWorld(here);
    return {
      p, out: (d) => body.dirToWorld(turn ? matVec(turn, d) : d),
      vel: spin ? spin.velocityAt(p) : body.velocityAt(p),
      ang: spin ? add(body.ang, mul(spin.worldAxis, spin.rate)) : body.ang,
    };
  }
}

const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const tidy = (x, step) => Math.round(x / step) * step;
const neat = (x, step) => Number(tidy(x, step).toFixed(3));

const READS = {
  /** Turn rate and acceleration about and along the robot's own x, y and z. At rest and level it reads 1 g upwards. */
  gyro(on, s, dt) {
    const { ang, vel, out } = on.pose(s);
    const push = s.last && dt > 0 ? mul(sub(vel, s.last), 1 / dt) : [0, 0, 0];
    s.last = vel;
    const felt = add(push, [0, 0, G]);
    const deg = 180 / Math.PI;
    return {
      spin: AXES.map((a) => neat(clamp(dot(ang, out(a)) * deg + on.noise(1.5), -MOST_SPIN, MOST_SPIN), 0.1)),
      g: AXES.map((a) => neat(clamp(dot(felt, out(a)) / G + on.noise(0.06), -MOST_G, MOST_G), 0.01)),
    };
  },

  /** The first thing its beam meets, its own machine's armour included. Nothing within range reads as the range. */
  distance(on, s) {
    const { p, out } = on.pose(s);
    const { r } = s.def.place;
    const beam = out([r[0][1], r[1][1], r[2][1]]);
    const ray = new RAPIER.Ray(toUnits(p), { x: beam[0], y: beam[1], z: beam[2] });
    const own = (collider) => on.box.owners.get(collider.handle)?.item !== s.item;
    on.box.whole();
    const hit = on.box.world.castRay(ray, (FAR / 1000 + s.edge) * UNIT, true, undefined, undefined, undefined, undefined, own);
    if (!hit) return { mm: FAR, sees: false };
    const mm = (hit.timeOfImpact / UNIT - s.edge) * 1000;
    return { mm: neat(clamp(mm * (1 + on.noise(0.02)) + on.noise(3), 0, FAR), 1), sees: true };
  },

  /** One pulse per turn tells how fast it goes, not which way. Slower than a turn in two seconds reads as standing still. */
  hall(on, s) {
    const rpm = Math.abs(on.machine.w[s.link]) * 30 / Math.PI;
    return { rpm: rpm < 30 ? 0 : neat(rpm * (1 + on.noise(0.01)), 1), turns: Math.floor(Math.abs(on.machine.q[s.link]) / (2 * Math.PI)), of: s.of };
  },

  temperature(on, s, dt) {
    const now = on.power.celsiusOf(s.on);
    s.bead = s.bead === undefined ? now : s.bead + (now - s.bead) * (1 - Math.exp(-dt / THERMAL_LAG));
    return { celsius: neat(s.bead + on.noise(0.6), 0.1), of: s.of };
  },

  current(on, s) {
    const amps = on.power.ampsIn(s.wire);
    return { amps: neat(clamp(amps + on.noise(1.5), 0, MOST_AMPS), 0.1), of: s.of };
  },

  /** A lever switch wired to the receiver as a bumper or an end stop. */
  limit(on, s) {
    return { pressed: on.power.isPressed(s.entry.item) };
  },
};

// What each of them watches is a question of where it was mounted, answered once.
const FINDS = {
  distance: (on, def) => ({ edge: Math.min(...[0, 1, 2].map((k) => {
    // from its middle to the face the beam leaves by
    const { r } = def.place;
    const along = Math.abs([r[0][1], r[1][1], r[2][1]][k]);
    return along > 1e-3 ? (def.max[k] - def.min[k]) / 2 / along : Infinity;
  })) / 1000 }),

  hall(on, def) {
    const { links, items } = on.machine.robot;
    const near = links.filter((l) => l.type === 'spin' && l.index !== def.link)
      .map((l) => ({ l, gap: Math.min(...l.items.map((k) => gapOf(def, items[k]))) }))
      .sort((a, b) => a.gap - b.gap)[0];
    if (!near || near.gap > MAGNET) return { missing: `nothing turns within ${MAGNET} mm of it${near ? `: ${near.l.id} is ${Math.round(near.gap)} mm away` : ''}` };
    return { link: near.l.index, of: near.l.id };
  },

  temperature(on, def) {
    const { items } = on.machine.robot;
    const warm = items.filter((i) => i !== def && on.power.celsiusOf?.(i.index) !== null).map((i) => ({ i, gap: gapOf(def, i) }))
      .sort((a, b) => a.gap - b.gap)[0];
    if (!warm || warm.gap > TOUCHES) return { missing: `it touches no motor, controller or battery${warm ? `: ${warm.i.id} is ${Math.round(warm.gap)} mm away` : ''}` };
    return { on: warm.i.index, of: warm.i.id };
  },

  current(on, def) {
    const near = on.power.cableNear(def.index, def.com, RING);
    return near ? { wire: near.index, of: near.id } : { missing: `no power cable passes within ${RING} mm of its middle` };
  },
};

/** mm between the boxes round two items. */
function gapOf(a, b) {
  return length([0, 1, 2].map((k) => Math.max(0, a.min[k] - b.max[k], b.min[k] - a.max[k])));
}

/** Readings of a machine that stands on a bench with nothing in front: for trying a program without a fight. */
export function sensorsAtRest(robot) {
  const calm = {
    gyro: { spin: [0, 0, 0], g: [0, 0, 1] }, distance: { mm: FAR, sees: false }, hall: { rpm: 0, turns: 0, of: null },
    temperature: { celsius: 25, of: null }, current: { amps: 0, of: null }, limit: { pressed: false },
    camera: { at: 0, age: 0.09, fresh: true, blind: null, things: [] },
  };
  const out = {};
  for (const { id, kind, spec } of robot.items ?? []) {
    const type = `${kind} ${spec?.type ?? ''}`.toLowerCase();
    if (kind === 'part' || !/\bsensor\b|limit switch/.test(type)) continue;
    const what = Object.keys(calm).find((k) => type.includes(k));
    if (what) out[id] = { ok: true, ...calm[what] };
  }
  return out;
}
