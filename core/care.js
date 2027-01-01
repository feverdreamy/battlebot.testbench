// What a careful friend sees before the first test drive, and what otherwise only shows on the bench: how the robot
// stands on its floor (stance.js), and a weapon axle that nothing but set screws keeps in its place.
//
// These are warnings that cost an agent a look, so each has a reason in numbers, and a robot that is fine gets none.

import { mul, tidy, spot } from './mechanics.js';
import { inTheWay, boxesMeet } from './fastening.js';
import { colourIn } from './tints.js';

const percent = (x) => Math.round(100 * x);
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Leaning on the weapon, dragging a corner along, or a driven wheel in the air. Said once: they come from one cause. */
export function standing(b) {
  const { stance, driving, report } = b;
  if (!stance || !driving) return;
  const tips = tipping(stance);
  const wheels = stance.on.filter((o) => o.wheel).map((o) => b.links[o.link].id);
  const others = stance.on.filter((o) => !o.wheel && o.share > 0.02).sort((p, q) => q.share - p.share);
  const weapon = others.find((o) => b.links[o.link].type === 'spin' && b.links[o.link].topRpm > 0);
  if (weapon) {
    const link = b.links[weapon.link];
    report.once('warn', link.id, 'floor', `${link.id}: the robot leans on it.${tips} ${percent(weapon.share)}% of the weight rests on ${b.items[weapon.item].id}, near ${spot(weapon.at, 0)}, which then grinds on the floor instead of spinning up. Put a skid of UHMW or a wheel beside it that reaches the floor first, or move weight to the other side of the wheels.`, { rank: 48 });
    return;
  }
  const push = driving.grip * stance.onWheels * stance.weight;
  if (others.length && stance.drag > 0.5 * push) {
    const [worst] = others;
    const item = b.items[worst.item];
    const m = b.materials[item.material] ?? {};
    const slides = (m.grip ?? 0.4) < 0.22;
    report.once('warn', item.id, 'floor', `${item.id}: lies on the floor with ${percent(worst.share)}% of the weight on it.${tips} ${others.length > 1 ? `With ${list(others.slice(1, 4).map((o) => b.items[o.item].id))} it` : 'It'} drags with ${Math.round(stance.drag)} N, and the wheels, with what weight is left to them, push ${Math.round(push)} N: ${stance.drag > 0.9 * push ? 'it hardly moves' : 'little is left to drive with'}. Move weight over the wheels${slides ? '' : ', or put a skid of UHMW under it, which slides twice as well'}.`, { rank: 48 });
    return;
  }
  const idle = stance.hanging.filter((h) => h.gap > 1 && b.links[h.link].topRpm > 0);
  if (!idle.length) return;
  const names = idle.map((h) => b.links[h.link].id);
  const feet = [...new Set([...wheels, ...others.map((o) => b.items[o.item].id)])];
  report.once('warn', names[0], 'floor', `${list(names)}: ${names.length > 1 ? 'hang' : 'hangs'} ${tidy(Math.max(...idle.map((h) => h.gap)), 1)} mm above the floor and only ${names.length > 1 ? 'turn' : 'turns'} in the air. The robot stands on ${list(feet.slice(0, 5))}. Lower ${names.length > 1 ? 'them' : 'it'}, or lift what it stands on.`, { rank: 52 });
}

function tipping({ tilt, down }) {
  if (tilt < 0.3) return '';
  const way = Math.abs(down[0]) > Math.abs(down[1]) ? (down[0] > 0 ? 'forward' : 'back') : down[1] > 0 ? 'to the left' : 'to the right';
  return ` It tips ${way} by ${tidy(tilt, 1)}° until something touches.`;
}

/** A colour nobody can mix stays off without a word, unless somebody says so. */
export function colours(b) {
  const seen = new Set();
  const look = (where, name) => {
    if (!name || seen.has(name) || colourIn(b.design.paint, name)) return;
    seen.add(name);
    b.report.warn(where, `${where}: there is no colour "${name}", so it stays bare. Use '#rrggbb', base, accent or trim, a plain name such as red or teal, or add it to the paint of the robot.`, { rank: 90 });
  };
  for (const [name, value] of Object.entries(b.design.paint ?? {})) look(`paint.${name}`, value);
  for (const item of b.items) {
    look(item.id, item.design.colour);
    if (!item.isPart) continue;
    look(item.use, item.raw.ask?.colour);
    for (const s of item.raw.ask?.steps ?? []) if (s?.do === 'paint') look(item.use, s.colour ?? s.color);
  }
}

const LETS_GO = new Set(['clamp', 'press']);

/**
 * The axle of a weapon can be clamped with set screws, but a good hit pushes it sideways with several kN. Something has to
 * stand in its way: a collar against a bearing or a plate, a shoulder, a cap. hit: N, what a good hit of this weapon gives.
 */
export function slidesOut(b, link, hit) {
  const shaft = b.items[link.axle?.shaft];
  if (!shaft || link.wheel || link.axle.kind === 'motor' || shaft.spec?.type === 'slew') return;       // a slewing ring holds along its axis by itself
  const goes = carriedBy(b, link, shaft);
  const ways = b.joints.filter((j) => goes.has(j.a) !== goes.has(j.b));
  if (!ways.length || ways.some((j) => !LETS_GO.has(j.type))) return;
  const holds = ways.reduce((s, j) => s + (j.tensileN ?? 0), 0);
  const sideways = 0.5 * hit;                        // measured in the box: a hit that slips off to the side gives about half
  if (holds > sideways) return;
  const free = [1, -1].map((sign) => mul(link.axis, sign)).filter((dir) => !stopped(b, goes, dir));
  if (!free.length) return;
  const d = tidy(shaft.line?.d ?? link.axle.d);
  const collar = b.catalogue[`collar-${d}`] ? `a collar-${d}` : 'a collar';
  const way = (dir) => { const k = [0, 1, 2].reduce((m, j) => (Math.abs(dir[j]) > Math.abs(dir[m]) ? j : m)); return `${dir[k] > 0 ? '+' : '-'}${'xyz'[k]}`; };
  b.report.warn(shaft.id, `${shaft.id}: only friction and set screws, about ${tidy(holds / 1000, 1)} kN, keep the axle of ${link.id} from sliding out towards ${free.map(way).join(' or ')}, and a good hit pushes sideways with ${tidy(sideways / 1000, 0)} kN or so. Put ${collar} on it right against the inner side of what holds it, one at each end, or bolt a plate over its ends.`, { rank: 60 });
}

// Whatever goes along when the axle slides: the axle, all that is fixed to nothing else, and the link when it turns with it
function carriedBy(b, link, shaft) {
  const goes = new Set([shaft.index]);
  if (shaft.link === link.index) link.items.forEach((k) => goes.add(k));
  for (let more = true; more;) {
    more = false;
    for (const item of b.items) {
      if (goes.has(item.index) || item.link !== shaft.link || !item.joints.length) continue;
      const ends = item.joints.map((k) => b.joints[k]).map((j) => (j.a === item.index ? j.b : j.a));
      if (!ends.every((k) => goes.has(k))) continue;
      goes.add(item.index);
      more = true;
    }
  }
  return goes;
}

// Does anything on the axle run into something that stays?
function stopped(b, goes, dir) {
  const shaped = (item) => ({ index: item.index, solid: item.solid, box: item.box, crush: 1 });
  for (const k of goes) {
    const mover = b.items[k];
    for (const other of b.near(mover)) {
      if (goes.has(other.index) || other.sticker || !stays(b, mover, other) || !boxesMeet(mover.box, other.box, 2.5)) continue;
      if (b.cached('overlap', `${mover.finalKey}>${other.finalKey}>${dir}`, () => !!inTheWay(shaped(mover), shaped(other), dir))) return true;
    }
  }
  return false;
}

// What turns with the weapon on a still axle goes along with that axle, so it stops nothing
const stays = (b, mover, other) => !(b.links[other.link].type === 'spin' && b.links[other.link].parent === mover.link);
