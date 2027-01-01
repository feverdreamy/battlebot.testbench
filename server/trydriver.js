// Runs a new driver program for two seconds against a made-up situation, to find typing mistakes before a fight does.
// → { ok, error, logs, did }, or null when there is no pilot to try it with.

import { tyreOf } from '../core/tyre.js';
import { sensorsAtRest } from '../sim/sensors.js';

const TICKS = 120;

export async function tryDriver(robot, loadBrains) {
  let brain;
  try {
    const brains = await loadBrains();
    if (!brains) return null;
    brain = new brains.Brain(robot, 0);
    const actions = new Set(), own = aboard(robot);
    for (let i = 0; i < TICKS && !brain.error; i++) {
      const t = i / 60;
      const out = brain.tick({ ...situation(robot, t, 0), ...own }, { ...told(situation(robot, t, 1)), ...relation(t) }, { half: 3.5, wall: 1.2, wallBearing: 170, timeLeft: 120 - t, quietLeft: null }, t);
      note(out, actions);
    }
    return { ok: !brain.error, error: brain.error ? String(brain.error.message ?? brain.error) : null, logs: (brain.logs ?? []).slice(0, 20).map(String), did: [...actions] };
  } catch (error) {
    return { ok: false, error: error.message, logs: [], did: [] };
  } finally {
    try { brain?.dispose(); } catch { /* it is finished either way */ }
  }
}

// Two machines walking towards each other
function situation(robot, t, side) {
  const links = {}, motors = {};
  for (const link of robot.links ?? []) if (link.type !== 'frame') links[link.id] = { rpm: 900 * Math.min(1, t), angle: (t * 90) % 360, pos: 0, power: 1, ok: true, load: 0.2 };
  for (const item of robot.items ?? []) if (/motor|servo/.test(item.kind)) motors[item.id] = { amps: 8, temp: 0.1, ok: true };
  const x = (side ? 1 : -1) * (2 - t * 0.5);
  return { x, y: 0.1, z: 0.05, heading: side ? 180 : 0, speed: 0.5, vx: side ? -0.5 : 0.5, vy: 0, spin: 0, up: 1, battery: 0.95, volts: robot.circuit?.volts ?? 22, gas: 1, hurt: 0, lost: [], motors, links, stuck: 0, jammed: 0, count: 0, out: false, front: robot.design.driver?.front ?? 0 };
}

// Of the other machine a program knows no more than in a fight (publicPart() in sim/index.js): no motors, no battery. Whoever reads them hears it here
const TOLD = ['x', 'y', 'z', 'vx', 'vy', 'heading', 'up', 'speed', 'spin', 'hurt', 'stuck', 'count', 'out', 'front'];
const told = (all) => ({
  ...Object.fromEntries(TOLD.map((k) => [k, all[k]])), vz: 0, idle: 0, name: 'the other one',
  links: Object.fromEntries(Object.entries(all.links).map(([id, { rpm, angle, pos }]) => [id, { rpm, angle, pos }])),
});

// What else a program finds in `me` in a fight, because this machine has it on board: sensors and cameras (sim/sensors.js), engines and
// oil (senses() in sim/power.js), tyres with air (sim/tread.js). In a calm moment, with nobody in front of the lens
const HEAVY = 100;           // kg, from here on tyres have air (sim/tread.js)
function aboard(robot) {
  const items = robot.items ?? [], out = { sensors: sensorsAtRest(robot), bar: 0 }, engines = items.filter((item) => item.kind === 'engine');
  if (engines.length) Object.assign(out, { engines: Object.fromEntries(engines.map((item) => [item.id, { rpm: 1500, C: 80, on: true, gear: 1 }])), fuel: 10 });
  if (items.some((item) => item.kind === 'pump')) out.oil = { bar: 60, l: 10, C: 50 };
  const tyres = robot.mass >= HEAVY ? items.filter((item) => robot.links?.[item.link]?.wheel && tyreOf(item, robot.design)) : [];
  if (tyres.length) out.tyres = Object.fromEntries(tyres.map((item) => [robot.links[item.link].id, { bar: tyreOf(item, robot.design).bar, flat: false, load: Math.round(robot.mass * 2.45) }]));
  return out;
}

const relation = (t) => ({ distance: 4 - t, gap: 3.4 - t, bearing: 3, facing: -3 });

function note(out, actions) {
  if (!out) return;
  if (out.drive?.some((v) => v)) actions.add('drives');
  for (const link of Object.keys(out.set ?? {})) actions.add(`sets ${link}`);
  for (const link of out.fire ?? []) actions.add(`fires ${link}`);
}
