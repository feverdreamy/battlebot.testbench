// The tech inspector. It advises; it does not forbid.
//
// 'stop' is only for the rules of the sport (weight, size, money, volts, a safety switch) and for what cannot exist
// (two solids in one place, a part held by nothing, a wheel with nothing to turn on). All else is a 'warn' with the
// reason: it may go into the box and find out.
//
// Problems that mean "this drive will not run" carry dead: true, so that submit can ask twice about those.

import { TOLERANCE } from './rules.js';
import { ranked } from './limits.js';
import { ENDS, WIRE, BOLTS } from './catalog.js';
import { didYouMean } from './edit.js';
import { fromOneBlock } from './price.js';
import { groupOf } from './plumbing.js';
import { boxesMeet } from './fastening.js';
import {
  limbsOf, add, sub, mul, dot, cross, len, unit, apply, tidy, spot, RAD, poseLinks, move, readTravel, sayJam, motorsOf, asMotor, spinUp, pullOf, isMotor,
} from './mechanics.js';
import { gripMargins } from './drives/gearbox.js';
import { standing, slidesOut, colours } from './care.js';
import { blocksLens, isClear, sayBlocked } from './lens.js';
import { sweptProfile, nearestOn, bundle, fullVolts, signalPort, machineOf, packOf, isFluid, isCoil } from './electrics.js';

// ---------------------------------------------------------------- the list of remarks

export class Report {
  constructor() {
    this.problems = [];
    this.notes = [];
    this.causes = new Set();
  }

  // One remark per cause: the first one found is the closest to the root of it.
  put(level, where, say, { rank = 50, cause = null, dead = false } = {}) {
    if (cause) {
      if (this.causes.has(cause)) return;
      this.causes.add(cause);
    }
    if (this.problems.some((p) => p.say === say)) return;
    const problem = { level, where: String(where), say, rank };
    if (dead) problem.dead = true;
    this.problems.push(problem);
  }

  stop(where, say, options = {}) { this.put('stop', where, say, options); }

  warn(where, say, options = {}) { this.put(options.level ?? 'warn', where, say, options); }

  note(where, say) {
    if (!this.notes.some((n) => n.say === say)) this.notes.push({ where: String(where), say });
  }

  once(level, where, cause, say, options = {}) { this.put(level, where, say, { cause, ...options }); }

  about(where) { return this.problems.some((p) => p.where === String(where)); }

  list() { return ranked(this.problems); }
}

const kg = (x) => (x < 0.1 ? `${tidy(x * 1000, x < 0.01 ? 1 : 0)} g` : `${tidy(x, x < 10 ? 2 : 1)} kg`);
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- everything, in order of importance

export function inspect(b) {
  overlaps(b);
  attachments(b);
  sweeps(b);
  ropes(b);
  springs(b);
  noBattery(b);
  circuitFaults(b);
  electricalMargins(b);
  mechanicalMargins(b);
  wireRoutes(b);
  processes(b);
  mobility(b);
  colours(b);
}

// ---- two solids in one place

function overlapOf(b, x, y) {
  return b.cached('overlap', `${x.finalKey}~${y.finalKey}`, () => {
    const both = x.solid.intersect(y.solid);
    const volume = both.volume() / 1000;
    const box = both.isEmpty() ? null : both.boundingBox();
    both.delete();
    return { volume, box };
  });
}

function tooMuch(volume, x, y) {
  const small = Math.min(x.volume, y.volume);
  return volume > mostShared(x, y) || (volume > TOLERANCE.overlapPart * small && volume > 0.02);
}

const mostShared = (x, y) => (x.isPart || y.isPart ? TOLERANCE.overlapCm3 : TOLERANCE.boughtCm3);

// Why so little is too much: small things may share less.
function share(volume, x, y) {
  if (volume > TOLERANCE.overlapCm3) return '';
  if (volume > mostShared(x, y)) return ` (up to ${TOLERANCE.boughtCm3} passes between two bought things)`;
  const small = x.volume < y.volume ? x : y;
  return ` (${Math.round((100 * volume) / small.volume)}% of ${small.id}; up to ${100 * TOLERANCE.overlapPart}% passes)`;
}

function overlaps(b) {
  const found = [];
  for (const [x, y] of b.pairs) {
    if (x.sticker || y.sticker || b.isExempt(x, y)) continue;
    const { volume, box } = overlapOf(b, x, y);
    if (!box || !tooMuch(volume, x, y)) continue;
    found.push({ x, y, volume, box });
  }
  found.sort((p, q) => q.volume - p.volume);
  b.overlapping = new Set(found.flatMap((f) => [`${f.x.index}|${f.y.index}`]));
  for (const { x, y, volume, box } of found.slice(0, 12)) {
    if (x.auto || y.auto) {
      sayHubBlocked(b, x.auto ? x : y, x.auto ? y : x, box);
      continue;
    }
    if (sayTwice(b, x, y)) continue;
    if ((x.pinned || y.pinned) && sayPinBlocked(b, x.pinned ? x : y, x.pinned ? y : x, box)) continue;
    const { say, cause } = howToSeparate(b, x, y, box);
    b.report.stop(x.id, `${x.id}: overlaps ${y.id} by ${tidy(volume, volume < 1 ? 2 : 1)} cm³${share(volume, x, y)}, ${say}`, { rank: 20, cause });
  }
  if (found.length > 12) {
    b.report.stop('items', `${found.length - 12} more pairs of items overlap. Sort out the ones above first.`, { rank: 21 });
  }
}

// A hub nobody placed by hand: talk about the shaft it sits on.
function sayHubBlocked(b, hub, other, box) {
  const motor = b.items[hub.onMotor];
  const wheel = b.links[hub.link].id;
  const { dir } = motor?.line ?? { dir: [0, 1, 0] };
  const short = tidy(Math.abs(dot(sub(box.max, box.min), dir)) + 0.2);
  const out = motor ? `Move ${motor.id} to ${spot(add(motor.design.at ?? [0, 0, 0], mul(dir, short)))}` : 'Move the motor outwards';
  b.report.stop(wheel, `${wheel}: its hub (${hub.use}, ${tidy(hub.line?.length ?? 12)} mm long) runs into ${other.id}: ${short} mm of shaft are missing outside it. ${out}, make ${other.id} thinner there, or cut a ${Math.ceil(Math.max(...hub.size) + 4)} mm hole in it.`, { rank: 20 });
}

// Two of the same in one place. Mostly because mirror turns the place round too, and it had been turned by hand already.
function sayTwice(b, x, y) {
  if (x.use !== y.use || len(sub(x.middle, y.middle)) > 1) return false;
  const [turned, other] = y.design.mirror ? [y, x] : [x, y];
  const k = 'xyz'.indexOf(turned.design.mirror ?? '-');
  const at = [...(turned.design.at ?? [0, 0, 0])];
  if (k < 0 || !at[k]) {
    b.report.stop(turned.id, `${turned.id}: is in the same place as ${other.id}. Move one of them, or take one off.`, { rank: 20 });
    return true;
  }
  const there = at.map((v, j) => (j === k ? -v : v));
  b.report.stop(turned.id, `${turned.id}: is in the same place as ${other.id}. mirror: '${turned.design.mirror}' turns its place round as well, so at ${spot(at)} ends up at ${spot(there)}. Give it at ${spot(there)}.`, { rank: 20 });
  return true;
}

// A lug in the place of a ram's own eye. Says how wide the eye is, or how much fits into the fork.
function sayPinBlocked(b, ram, lug, box) {
  const drive = b.driveList.find((d) => d.motor === ram);
  if (!drive?.baseMm || !drive.tipMm || !lug.isPart) return false;
  const middle = mul(add(box.min, box.max), 0.5);
  const atBase = len(sub(middle, drive.baseMm)) < len(sub(middle, drive.tipMm));
  const pin = atBase ? drive.baseMm : drive.tipMm;
  if (len(sub(middle, pin)) > 30) return false;
  const eye = eyeAt(ram, pin);
  if (!eye) return false;
  const across = ram.dirWorld([1, 0, 0]).map(Math.abs);
  const way = 'xyz'[across.indexOf(Math.max(...across))];
  const end = `${ram.id} has ${eye.gap > 1 ? 'a fork' : 'an eye'} ${tidy(eye.width)} mm wide at its ${atBase ? 'base' : 'tip'}`;
  const beside = `one plate on each side of it, at least ${tidy(eye.width / 2 + 0.3)} mm from the pin's middle in ${way}`;
  b.report.stop(lug.id, `${lug.id}: is where ${ram.id} is. ${end}: ${eye.gap > 1 ? `put a lug of up to ${tidy(eye.gap - 0.4)} mm in the middle of it, or ` : 'put '}${beside}.`, { rank: 20 });
  return true;
}

// Width over the outside of the eye round a pin, and of the slot in it if it is a fork. Read off its mesh.
function eyeAt(item, pin) {
  const own = item.toOwn(pin);
  const { v } = item.raw.mesh;
  let hole = Infinity;
  const all = [];
  for (let k = 0; k < v.length; k += 3) {
    const r = Math.hypot(v[k + 1] - own[1], v[k + 2] - own[2]);
    if (r > 15) continue;
    hole = Math.min(hole, r);
    all.push([r, Math.abs(v[k] - own[0])]);
  }
  const rim = all.filter(([r]) => r < hole + 0.6).map(([, x]) => x);
  return rim.length > 3 ? { width: 2 * Math.max(...rim), gap: 2 * Math.min(...rim) < 1.8 * Math.max(...rim) ? 2 * Math.min(...rim) : 0 } : null;
}

// How far one of them has to move to come free, along the axis where that is the least.
function howToSeparate(b, x, y, box) {
  const size = sub(box.max, box.min);
  const k = size.indexOf(Math.min(...size));
  const name = 'xyz'[k];
  // The one that is easier to move: bought before made, light before heavy.
  const mover = (x.isPart === y.isPart ? x.mass < y.mass : !x.isPart) ? x : y;
  const other = mover === x ? y : x;
  const opening = other.isPart && !mover.isPart ? openingFor(other, box) : null;
  if (opening) return { say: `which goes right through it. ${opening}, or move one of them.` };
  const deep = `about ${tidy(size[k])} mm in ${name}`;
  const wide = mover.box.max[k] - mover.box.min[k];
  const right = size[k] < 0.7 * Math.min(other.box.max[k] - other.box.min[k], wide);
  if (mover.auto || mover.pinned || !right) return { say: `${deep}. Move one of them.` };
  const way = mover.middle[k] >= other.middle[k] ? 1 : -1;
  const by = way * tidy(size[k] + 0.1, 1);
  const blocker = blockedAt(b, mover, k, by);
  const free = blocker ? freeSpot(b, mover, k, Math.max(1.3 * Math.abs(by), wide / 2)) : by;
  if (free !== null) {
    const target = [...(mover.design.at ?? [0, 0, 0])];
    target[k] = tidy(target[k] + free * (mover.design.mirror === name ? -1 : 1), 1);
    return { say: `${deep}. Move one of them, for example ${mover.id} to ${spot(target)}.` };
  }
  // Out of one and into the next: say so, instead of sending it to and fro between the two
  const gap = way > 0 ? blocker.box.min[k] - other.box.max[k] : other.box.min[k] - blocker.box.max[k];
  const fits = gap > 0.05 ? `Between ${other.id} and ${blocker.id} there are ${tidy(gap)} mm in ${name} and ${mover.id} takes ${tidy(wide)} mm, so it fits nowhere between them. Make ${mover.id} narrower, or move those two ${tidy(wide - gap + 0.2)} mm apart.`
    : other === blocker ? `Even so far aside ${mover.id} is still in ${other.id}. Move it another way, move ${other.id}, or make ${mover.id} smaller.`
      : `Moving ${mover.id} out of ${other.id} that way puts it into ${blocker.id}. Move ${other.id} or ${blocker.id}, or make ${mover.id} smaller.`;
  return { say: `${deep}. ${fits}`, cause: `gap-${mover.id}` };
}

// What an item would run into after a shift along one axis. Its own shaft and seat don't count.
function blockedAt(b, item, k, shift) {
  const by = [0, 0, 0];
  by[k] = shift;
  const box = { min: add(item.box.min, by), max: add(item.box.max, by) };
  let moved = null;
  const hit = b.items.find((other) => {
    if (other === item || other.sticker || b.isExempt(item, other) || !boxesMeet(box, other.box, 0)) return false;
    const { volume } = b.cached('overlap', `${item.finalKey}+${shift}${'xyz'[k]}~${other.finalKey}`, () => {
      moved ??= item.solid.translate(by);
      const both = moved.intersect(other.solid);
      const shared = both.volume() / 1000;
      both.delete();
      return { volume: shared };
    });
    return tooMuch(volume, item, other);
  });
  moved?.delete();
  return hit ?? null;
}

// The shortest way along one axis to where an item is clear of everything: right beside one of its neighbours.
function freeSpot(b, item, k, most) {
  const { min, max } = item.box;
  const steps = b.items.filter((i) => i !== item && !i.sticker && [0, 1, 2].every((j) => j === k || (i.box.min[j] < max[j] && i.box.max[j] > min[j])))
    .flatMap((i) => [i.box.min[k] - max[k] - 0.1, i.box.max[k] - min[k] + 0.1])
    .filter((shift) => Math.abs(shift) <= most).sort((p, q) => Math.abs(p) - Math.abs(q));
  for (const shift of steps.slice(0, 8)) if (!blockedAt(b, item, k, shift)) return shift;
  return null;
}

// Something bought that goes through a plate: the opening it needs, in the plate's own frame.
function openingFor(plate, box) {
  const [w, h, t] = plate.raw.size;
  if (plate.process !== 'cut' || t > 30) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) {
    plate.toOwn([x, y, z]).forEach((v, k) => { min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v); });
  }
  const size = sub(max, min);
  if (size[2] < 0.93 * t || size[0] > 0.8 * w || size[1] > 0.8 * h) return null;
  const at = mul(add(min, max), 0.5);
  return `Cut an opening in part ${plate.use}: .sub(rect(${Math.ceil(size[0] + 1)}, ${Math.ceil(size[1] + 1)}).move(${tidy(at[0])}, ${tidy(at[1])}))`;
}

// ---- held by nothing

function attachments(b) {
  if (b.missing.size) return;                       // what they hang on may be the part that did not come out
  for (const link of b.links) {
    const items = link.items.map((k) => b.items[k]).filter((i) => !i.sticker);
    if (items.length < 2) continue;
    const groups = groupsOf(b, items);
    if (groups.length < 2) continue;
    // The main body is the heaviest group, or the one the link turns on.
    const held = groups.filter((g) => g.some((i) => onDrive(b, link, i)));
    const main = held.length === 1 ? held[0] : groups.reduce((p, q) => (weightOf(b, link, q) > weightOf(b, link, p) ? q : p));
    for (const group of groups) if (group !== main) sayLoose(b, link, group, main);
  }
  sayUntouched(b);
  sayBarelyGlued(b);
  for (const item of b.items) {
    if (!item.sticker || !item.solid0) continue;
    const near = b.near(item).some((other) => !other.sticker && item.solid0.minGap(other.solid0, 2) < 2);
    if (!near) b.report.warn(item.id, `${item.id}: a sticker needs a surface to stick to, and there is none within 2 mm.`, { rank: 90 });
  }
}

// Glue on a strip of what is glued: a landing puts some 80 times its own weight on everything there is, and then the regulator is off
// and with it the 5 V. A broad side holds ten times as much.
const LANDING = 80;
function sayBarelyGlued(b) {
  for (const item of b.items) {
    if (item.isPart || item.auto || item.pinned || item.sticker || b.report.about(item.id)) continue;
    const mine = item.joints.map((j) => b.joints[j]);
    if (!mine.length || mine.some((j) => j.type !== 'glue')) continue;
    const N = mine.reduce((s, j) => s + j.tensileN, 0), g = N / (item.mass * 9.81), area = mine.reduce((s, j) => s + j.area, 0);
    if (g >= LANDING) continue;
    const on = and(mine.slice(0, 3).map((j) => b.items[j.a === item.index ? j.b : j.a].id));
    b.report.warn(item.id, `${item.id}: ${tidy(N, 0)} N of glue hold it on ${on}, where only ${tidy(area, 0)} mm² of it lie: a knock of ${tidy(g, 0)} times its own weight takes it off, and a hard landing is more. Turn it so that a broad side lies on, or hold it with bolts or a strap.`, { rank: 48 });
  }
}

// What was asked with fix and did not come about: it names something that is not there or that it does not lie against,
// or the two hold together in another way. The machine may hold together all the same, but not as it was meant to.
function sayUntouched(b) {
  for (const item of b.items) {
    if (item.auto || item.pinned || item.sticker || b.report.about(item.id)) continue;
    for (const fixing of item.fixes) {
      if (!fixing.to) sayOtherwise(b, item, fixing);
      for (const id of fixing.to ?? []) sayNotFixed(b, item, fixing, id);
    }
  }
}

function sayNotFixed(b, item, fixing, id) {
  const other = b.items.find((i) => i.id === id);
  if (other === item || b.missing.has(id)) return;
  if (!other) {
    b.report.warn(item.id, `${item.id}: is to be fixed to "${id}", which is not on this robot.${didYouMean(id, b.items.map((i) => i.id))}`, { rank: 48 });
    return;
  }
  if (other.sticker) return;
  const mine = item.joints.map((j) => b.joints[j]);
  const between = mine.filter((j) => j.a === other.index || j.b === other.index);
  if (between.length) {
    if (!between.some((j) => j.type === fixing.type)) sayHeldBy(b, item, fixing, other, between);
    return;
  }
  if (b.joined(item, other) || b.mated(item, other)) return;
  const held = [...new Set(mine.map((j) => b.items[j.a === item.index ? j.b : j.a].id))];
  const by = held.length ? ` It is held by ${and(held.slice(0, 4))} alone.` : '';
  if (other.link !== item.link) {
    b.report.warn(item.id, `${item.id}: is to be fixed to ${id}, which is on ${b.links[other.link].id} and moves against it.${by}`, { rank: 48 });
    return;
  }
  const gap = item.solid0.minGap(other.solid0, 100);
  const { move, axis } = towards(item, other);
  const where = gap > TOLERANCE.gapMm
    ? `${tidy(gap)} mm away${axis === null ? '' : ` in ${'xyz'[axis]}. ${item.id} at ${spot(add(item.design.at ?? [0, 0, 0], move))} would touch it`}`
    : `right beside it, ${whyNot(fixing)}`;
  b.report.warn(item.id, `${item.id}: is to be fixed to ${id}, which is ${where}.${by}`, { rank: 48 });
}

// They touch, and still nothing joins them: what there was to join them with has gone elsewhere.
function whyNot(fixing) {
  const { type, n, to } = fixing;
  if (type === 'bolts' && n < (to?.length ?? 1)) return `but ${n} bolt${n === 1 ? '' : 's'} can't reach ${to.length} things. Give it at least n: ${to.length}`;
  return 'but there is no face or edge of it to get hold of';
}

// A fixing that names nobody and that nothing came of.
function sayOtherwise(b, item, fixing) {
  if (!typeAsked(item, fixing)) return;
  const mine = item.joints.map((j) => b.joints[j]).filter((j) => j.a === item.index);
  if (!mine.length || mine.some((j) => j.type === fixing.type)) return;
  sayHeldBy(b, item, fixing, b.items[mine[0].b], mine.filter((j) => j.b === mine[0].b));
}

const typeAsked = (item, fixing) => [item.design.fix].flat()[item.fixes.indexOf(fixing)]?.type !== undefined;

const WORDS = { bolts: 'bolts', weld: 'weld', glue: 'glue', rubber: 'rubber mounts', strap: 'straps', print: 'printed seam', press: 'press fit', clamp: 'clamp' };

// Held, but not the way it was asked. What a bearing or a shaft does with its fix is said where the seat is made.
function sayHeldBy(b, item, fixing, other, [joint]) {
  if (joint.seat !== undefined || !typeAsked(item, fixing)) return;
  const is = ['bolts', 'rubber', 'strap'].includes(fixing.type) ? 'are' : 'is';
  b.report.warn(item.id, `${item.id}: the ${WORDS[fixing.type] ?? fixing.type} to ${other.id} ${is} not made: ${WORDS[joint.type] ?? joint.type} between the two ${joint.type === 'bolts' || joint.type === 'strap' || joint.type === 'rubber' ? 'are' : 'is'} there already. For both, make fix a list and name ${other.id} in the to of each.`, { rank: 48 });
}

// What lies at the drive that turns the link is what the rest of it has to hold on to
const onDrive = (b, link, item) => b.drives.some((d) => d.to === link.index && d.from !== null && b.near(b.items[d.from]).includes(item));
const weightOf = (b, link, group) => group.reduce((s, i) => s + i.mass, 0);

function groupsOf(b, items) {
  const left = new Set(items);
  const groups = [];
  while (left.size) {
    const [first] = left;
    left.delete(first);
    const group = [first];
    for (let k = 0; k < group.length; k++) {
      for (const j of group[k].joints) {
        const joint = b.joints[j];
        const other = b.items[joint.a === group[k].index ? joint.b : joint.a];
        if (left.delete(other)) group.push(other);
      }
      for (const other of [...left]) {
        if (b.mates.some((m) => (m.rider === group[k] && m.shaft.item === other) || (m.rider === other && m.shaft.item === group[k]))) {
          left.delete(other);
          group.push(other);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

// All that an item is to be fixed to, or null when it takes whatever it touches.
const aims = (item) => (item.fixes.some((f) => !f.to) ? null : [...new Set(item.fixes.flatMap((f) => f.to))]);

function sayLoose(b, link, group, main) {
  if (group.some((i) => i.pinned || i.excused || b.report.problems.some((p) => p.level === 'stop' && p.where === i.id && p.rank >= 30 && p.rank < 40))) return;
  let best = null;
  const plates = main.filter((i) => i.isPart);
  // If somebody said what it is to be fixed to, that is where it wants to go.
  const asked = group.filter((i) => aims(i)?.some((id) => main.some((y) => y.id === id)));
  for (const x of asked.length ? asked : group) {
    const wanted = asked.length ? main.filter((y) => aims(x).includes(y.id)) : plates;
    for (const y of wanted.length ? wanted : main) {
      const rough = Math.hypot(...[0, 1, 2].map((k) => Math.max(0, x.box.min[k] - y.box.max[k], y.box.min[k] - x.box.max[k])));
      if (best && rough >= best.gap) continue;
      const gap = rough > 80 ? rough : x.solid0.minGap(y.solid0, 100);
      if (!best || gap < best.gap) best = { x, y, gap };
    }
  }
  const names = and(group.slice(0, 5).map((i) => i.id)) + (group.length > 5 ? ` and ${group.length - 5} more` : '');
  const one = group.length === 1;
  const lead = one ? `${names}: ` : `${names} hold together but `;
  const where = link.index ? ` on ${link.id}` : '';
  if (best.gap <= TOLERANCE.gapMm) {
    const why = aims(best.x) ? `it is to be fixed to ${aims(best.x).join(', ')} only` : `${best.y.id} is right beside it, but nothing fastens them`;
    b.report.stop(best.x.id, `${lead}not fixed to anything${where}: ${why}. Give it fix: {type: 'bolts', to: ['${best.y.id}']}, or let them touch over a flat face.`, { rank: 25 });
    return;
  }
  const { move, axis } = towards(best.x, best.y);
  const step = axis === null ? '' : ` in ${'xyz'[axis]}`;
  const fix = axis === null || (!one && !asked.length) ? '' : ` ${best.x.id} at ${spot(add(best.x.design.at ?? [0, 0, 0], move))} would touch it.`;
  b.report.stop(best.x.id, `${lead}touch${one ? 'es' : ''} nothing${where} ${one ? 'it' : 'they'} could be fixed to. ${asked.length ? `${best.x.id} is to go on ${best.y.id}, which is` : `The nearest is ${best.y.id},`} ${tidy(best.gap)} mm away${step}.${fix}`, { rank: 25 });
}

function towards(x, y) {
  const gaps = [0, 1, 2].map((k) => (x.box.min[k] > y.box.max[k] ? y.box.max[k] - x.box.min[k] : y.box.min[k] > x.box.max[k] ? y.box.min[k] - x.box.max[k] : 0));
  const apart = gaps.map((g, k) => (g ? k : -1)).filter((k) => k >= 0);
  if (apart.length !== 1) return { move: [0, 0, 0], axis: null };
  const move = [0, 0, 0];
  move[apart[0]] = gaps[apart[0]];
  return { move, axis: apart[0] };
}

// ---------------------------------------------------------------- moving things that hit still things

const kin = (links, k, top) => { for (let i = k; i >= 0; i = links[i].parent) if (i === top) return true; return false; };

function sweeps(b) {
  for (const link of b.links) {
    if (link.type !== 'spin' || !link.items.length || !link.sweep || inLoop(b, link)) continue;
    spinHits(b, link);
  }
  for (const m of b.mechanisms) linkageHits(b, m);
}

const inLoop = (b, link) => b.mechanisms.some((m) => m.links.includes(link.index));

/** How deep a link of a closed loop comes in the positions the loop lets it take, mm. The box round it goes deeper than the thing itself, so only then it is turned itself. */
function lowestOf(b, link) {
  const items = b.items.filter((i) => i.link === link.index && !i.sticker);
  let low = Math.min(...items.map((i) => i.box.min[2]));
  for (const { q } of b.mechanisms.filter((m) => m.links.includes(link.index)).flatMap((m) => Object.values(m.travel).flatMap((t) => t.poses))) {
    const pose = poseLinks(b.links, q)[link.index];
    for (const item of items) {
      if (turnedBox(item.box, pose).min[2] >= low) continue;
      const solid = turnedSolid(item.solid, pose);
      low = Math.min(low, solid.boundingBox().min[2]);
      solid.delete();
    }
  }
  return low;
}

// Links in a closed loop do not go round freely: check them in the positions the loop lets them take.
function linkageHits(b, mechanism) {
  const mine = b.links.filter((l) => mechanism.links.some((k) => kin(b.links, l.index, k))).map((l) => l.index);
  const moving = b.items.filter((i) => mine.includes(i.link) && !i.sticker);
  const others = b.items.filter((i) => !mine.includes(i.link) && !i.sticker);
  for (const [id, travel] of Object.entries(mechanism.travel)) {
    const hits = [];
    for (const way of [1, -1]) {
      const poses = travel.poses.filter((p) => p.at * way > 0);
      const step = Math.max(1, Math.floor(poses.length / 12));
      const picked = poses.filter((_, k) => k % step === step - 1);
      const still = inTheWay(b, moving, others, picked);
      const key = JSON.stringify([moving.map((i) => i.finalKey), still.map((i) => i.finalKey), picked, b.touchList]);
      const hit = b.cached('swing', key, () => firstClash(b, moving, still, picked));
      if (!hit) continue;
      hits.push(hit);
      if (way > 0) travel.to = hit.free; else travel.from = hit.free;
      travel.full = false;
    }
    const link = b.links.find((l) => l.id === id);
    if (hits.length) {
      readTravel(b, travel);
      link.reach = [travel.from, travel.to];
      sayLinkageHits(b, id, mechanism, travel, hits);
    }
    if (travel.jam && !hits.some((h) => h.at * travel.jam.way > 0)) sayJam(b, link, travel);
  }
}

function sayLinkageHits(b, id, mechanism, travel, hits) {
  const u = travel.unit === 'mm' ? 'mm' : 'degrees';
  const name = (key) => b.items.find((i) => i.finalKey === key)?.id;
  const text = hits.map((h) => `at ${tidy(h.at, 0)} ${u} ${name(h.x)} runs into ${name(h.y)}`);
  const say = `${id}: ${and(text)}, so the linkage only runs from ${tidy(travel.from, 0)} to ${tidy(travel.to, 0)} ${u}.`;
  if (mechanism.inputs.length) b.report.warn(id, `${say} Set them side by side along the axis, or change the lengths.`, { rank: 44 });
  else b.report.note(id, say);
}

const boxesApart = ({ min: a, max: c }, { min: p, max: q }) => a[0] > q[0] || c[0] < p[0] || a[1] > q[1] || c[1] < p[1] || a[2] > q[2] || c[2] < p[2];
const turnedSolid = (solid, { r, t }) => solid.transform([0, 1, 2].flatMap((c) => [r[0][c], r[1][c], r[2][c], 0]).concat(...t, 1));

// A box that what is in `box` stays within when it is turned: larger than need be, but it saves turning the solid
function turnedBox(box, pose) {
  const middle = move(pose, mul(add(box.min, box.max), 0.5));
  const half = mul(sub(box.max, box.min), 0.5);
  const reach = pose.r.map((row) => Math.abs(row[0]) * half[0] + Math.abs(row[1]) * half[1] + Math.abs(row[2]) * half[2] + 0.01);
  return { min: sub(middle, reach), max: add(middle, reach) };
}

// Those of the others that one of the moving ones comes near in some pose. What stands elsewhere may be shifted about
// without anybody having to try all the poses again.
function inTheWay(b, moving, others, poses) {
  const rooms = poses.flatMap(({ q }) => {
    const place = poseLinks(b.links, q);
    return moving.map((x) => turnedBox(x.box, place[x.link]));
  });
  return others.filter((y) => rooms.some((room) => !boxesApart(room, y.box)));
}

// The first of the poses in which two things share space that do not at rest.
function firstClash(b, moving, still, poses) {
  let free = 0;
  for (const { at, q } of poses) {
    const place = poseLinks(b.links, q);
    const now = moving.map((item) => ({ item, rough: turnedBox(item.box, place[item.link]), solid: null, box: null }));
    const others = still.map((item) => ({ item, rough: item.box, solid: item.solid, box: item.box }));
    const turn = (x) => {
      x.solid ??= turnedSolid(x.item.solid, place[x.item.link]);
      x.box ??= x.solid.boundingBox();
    };
    let worst = null;
    now.forEach((x, i) => {
      for (const y of [...now.slice(i + 1), ...others]) {
        if (x.item.link === y.item.link || boxesApart(x.rough, y.rough)) continue;
        if (b.meets(x.item.link, y.item.link) || b.isExempt(x.item, y.item) || b.overlapping.has(pairOf(x.item.index, y.item.index))) continue;
        turn(x);
        turn(y);
        if (boxesApart(x.box, y.box)) continue;
        const both = x.solid.intersect(y.solid);
        const volume = both.volume() / 1000;
        both.delete();
        if (volume > Math.max(0.15, worst?.volume ?? 0)) worst = { x: x.item.finalKey, y: y.item.finalKey, volume };
      }
    });
    now.forEach((x) => x.solid?.delete());
    if (worst) return { ...worst, at, free };
    free = at;
  }
  return null;
}

// A sliver is the roundness of a hole drawn with corners. More than a millimetre deep is metal in the way, except
// close to the axis: that is the shaft it sits on.
function isClash({ volume, box }, item, link) {
  if (volume > 0.15 && volume > 0.004 * item.volume) return true;
  const q = sub(mul(add(box.min, box.max), 0.5), link.at);
  const out = len(sub(q, mul(link.axis, dot(q, link.axis))));
  return volume > 0.02 && out > 0.3 * link.radius * 1000 && Math.min(...sub(box.max, box.min)) > 1.2;
}

function spinHits(b, link) {
  const r = link.radius * 1000;
  const lo = Math.min(...link.sweep.slabs.map((s) => s.from)) * 1000;
  const hi = Math.max(...link.sweep.slabs.map((s) => s.to)) * 1000;
  const own = new Set(link.items);
  const suspects = b.items.filter((i) => !own.has(i.index) && !i.sticker && !kin(b.links, i.link, link.index) && nearCylinder(i.box, link, r, lo, hi));
  if (!suspects.length) return;
  let swept = null;
  const hits = [];
  for (const item of suspects) {
    if (b.meets(link.index, item.link) || link.items.some((k) => b.isExempt(b.items[k], item))) continue;
    if (link.items.some((k) => b.overlapping.has(pairOf(k, item.index)))) continue;
    if (sharesMotion(b, link, item)) continue;
    const found = b.cached('overlap', `${link.sweepKey}*${item.finalKey}`, () => {
      swept ??= b.cached('sweep', `solid:${link.sweepKey}`, () => b.keep(sweptSolid(b, link)));
      const both = swept.intersect(item.solid);
      const volume = both.volume() / 1000;
      const box = both.isEmpty() ? null : both.boundingBox();
      both.delete();
      return { volume, box };
    });
    if (found.box && isClash(found, item, link)) hits.push({ item, ...found });
  }
  hits.sort((p, q) => q.volume - p.volume);
  if (!hits.length) return;
  const [worst] = hits;
  const others = hits.slice(1, 4).map((h) => h.item.id);
  const at = mul(add(worst.box.min, worst.box.max), 0.5);
  const q = sub(at, link.at);
  if (!link.drives.length) {
    if (link.real) b.report.note(link.id, `${link.id} swings freely and would pass through ${worst.item.id}. touches: [['${link.id}', '${b.links[worst.item.link].id}']] makes it stop there.`);
    else b.report.warn(link.id, `${link.id}: ${worst.item.id} is in its way near ${spot(at, 0)}, so it can't turn freely.`, { rank: 51 });
    return;
  }
  const out = len(sub(q, mul(link.axis, dot(q, link.axis))));
  b.report.stop(link.id, `${link.id}: hits ${worst.item.id} when it turns (${tidy(worst.volume, 1)} cm³ in its way near ${spot(at, 0)}, ${tidy(out, 0)} mm from the axis; it sweeps ${tidy(r, 0)} mm)${others.length ? `, and also ${and(others)}` : ''}. Move the axis, make ${link.id} smaller or cut ${worst.item.id} back.`, { rank: 27 });
}

const pairOf = (p, q) => (p < q ? `${p}|${q}` : `${q}|${p}`);

// A link on an arm and the arm's parts move against each other, but a drive's own motor or an outside link does not count twice.
function sharesMotion(b, link, item) {
  const other = b.links[item.link];
  if (other.type === 'spin' && other.items.length === 1 && b.links[link.parent] === other) return false;
  // Two rotors that sweep through each other's space are only a clash if they are not geared together.
  return b.drives.some((d) => (d.to === link.index && d.fromLink === item.link) || (d.to === item.link && d.fromLink === link.index))
    && ['gear', 'worm'].some((t) => b.drives.some((d) => d.type === t && (d.driven === item.index || d.driver === item.index)));
}

function nearCylinder(box, link, r, lo, hi) {
  const middle = mul(add(box.min, box.max), 0.5);
  const half = mul(sub(box.max, box.min), 0.5);
  const q = sub(middle, link.at);
  const along = dot(q, link.axis);
  const reach = Math.abs(half[0] * link.axis[0]) + Math.abs(half[1] * link.axis[1]) + Math.abs(half[2] * link.axis[2]);
  if (along + reach < lo || along - reach > hi) return false;
  return len(sub(q, mul(link.axis, along))) < r + len(half);
}

export function sweptSolid(b, link) {
  const { shape } = sweptProfile(b, link);
  const { a, p, q } = b.geometry.axisFrame(link.axis);
  const turned = shape.revolve(64);
  const placed = turned.transform([...p, 0, ...q, 0, ...a, 0, ...link.at, 1]);
  turned.delete();
  return placed;
}

/**
 * Hinges and slides: how far they go before something is in the way. The link stops there, as it would on a bench.
 * What it is meant to run into (touches) is not in the way: the two push each other in the fight.
 */
export function checkSwing(b) {
  // Limbs of a mech meet in the fight (sim/mech/limbs.js), so none is the end of the way of another: what cuts is the limb itself and the trunk
  const limbs = b.design.mech ? limbsOf(b.links, (l) => Math.max(0, ...b.items.filter((i) => i.link === l.index && !i.sticker).map((i) => farOf(i.box, l.at))), (b.design.mech.gyros ?? []).map((g) => g?.tilt)) : null;
  b.limbs = limbs;
  // The engine has eleven bits for them and for the pairs of `touches`, of which three stay for those (sim/mech/limbs.js, TOUCH_MAX of sim/world.js)
  const room = 11 - Math.min(3, b.touchList.length);
  if (limbs?.ends.length > room) b.report.warn('machine', `It has ${limbs.ends.length} limbs. Any two of up to ${room} stop each other when they meet; of more than that, the two that stand farthest out on either side go through each other. Nothing else about them is different.`, { rank: 80 });
  for (const link of b.links) {
    if (link.type !== 'hinge' && link.type !== 'slide') continue;
    if (!link.items.length) continue;
    if (b.pinList.some((p) => kin(b.links, p.a, link.index) || kin(b.links, p.b, link.index))) continue;
    const range = link.reach ?? link.limits;
    if (!range) continue;
    const family = b.links.filter((l) => kin(b.links, l.index, link.index)).map((l) => l.index);
    const moving = b.items.filter((i) => family.includes(i.link) && !i.sticker);
    const room = sweptBox(link, moving, range);
    const still = b.items.filter((i) => !family.includes(i.link) && !i.sticker && !boxesApart(i.box, room));
    const key = `${moving.map((i) => i.finalKey)}~${still.map((i) => i.finalKey)}~${link.at}~${link.axis}~${range}~${b.touchList.join(';')}${limbs ? `~${limbs.of}` : ''}`;
    const free = b.cached('swing', key, () => swingFree(b, link, moving, still, range));
    if (free.hit === null) continue;
    link.reach = free.range;
    const unitName = link.type === 'slide' ? 'mm' : 'degrees';
    for (const h of free.hit) {
      if (Math.abs(h.at - h.wanted) < 1) continue;          // stops there within a degree or a millimetre: nothing to tell
      const [p, q] = [h.a, h.b].map((k) => b.items.find((i) => i.finalKey === k));
      const push = q.link ? ` If it is meant to push ${b.links[q.link].id} there, say so with touches: [['${b.links[p.link].id}', '${b.links[q.link].id}']].` : '';
      b.report.warn(link.id, `${link.id}: ${p.id} runs into ${q.id} at ${tidy(h.at, 0)} ${unitName}, so it stops there and not at ${tidy(h.wanted, 0)}. It moves from ${tidy(free.range[0], 0)} to ${tidy(free.range[1], 0)} ${unitName}.${push}`, { rank: 47 });
    }
  }
}

const farOf = (box, at) => len([0, 1, 2].map((k) => Math.max(Math.abs(box.min[k] - at[k]), Math.abs(box.max[k] - at[k]))));

// The room a hinge or a slide can need at all. What stands outside is not in its way, wherever it is moved to.
function sweptBox(link, moving, [lo, hi]) {
  const { axis, atMm } = link;
  if (link.type === 'slide') {
    const ends = [Math.min(0, lo), Math.max(0, hi)].flatMap((at) => moving.map((i) => turnedBox(i.box, poseLinks([{ ...link, index: 0, parent: -1 }], [at])[0])));
    return { min: [0, 1, 2].map((k) => Math.min(...ends.map((e) => e.min[k]))), max: [0, 1, 2].map((k) => Math.max(...ends.map((e) => e.max[k]))) };
  }
  const corners = moving.flatMap(({ box }) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => sub([0, 1, 2].map((k) => (n >> k & 1 ? box.max[k] : box.min[k])), atMm)));
  const along = corners.map((p) => dot(p, axis));
  const radius = Math.max(...corners.map((p, n) => len(sub(p, mul(axis, along[n])))));
  const [from, to] = [Math.min(...along), Math.max(...along)];
  const wide = axis.map((a) => radius * Math.sqrt(Math.max(0, 1 - a * a)) + 0.1);
  return {
    min: axis.map((a, k) => atMm[k] + Math.min(a * from, a * to) - wide[k]),
    max: axis.map((a, k) => atMm[k] + Math.max(a * from, a * to) + wide[k]),
  };
}

function swingFree(b, link, moving, still, [lo, hi]) {
  const step = link.type === 'slide' ? Math.max(1, (hi - lo) / 24) : Math.max(2, (hi - lo) / 24);
  const base = new Map();
  // The ram that turns this joint does not stand still: it swings about the pin at its base and looks at its tip wherever that goes.
  // Checked is its barrel, which keeps its length; the rod grows out of it.
  const rams = new Map();
  if (link.type === 'hinge') for (const d of b.driveList) {
    if (d.type !== 'ram' || !d.motor || !d.baseMm || !d.tipMm || !moving.some((x) => x.link === d.toLink) || !still.includes(d.motor)) continue;
    const way = unit(sub(d.tipMm, d.baseMm)), closed = d.motor.closed ?? len(sub(d.tipMm, d.baseMm));
    rams.set(d.motor, { d, barrel: d.motor.solid.trimByPlane(mul(way, -1), -(dot(d.baseMm, way) + 0.85 * closed)) });
  }
  const placeOf = (y, pose) => {
    const r = rams.get(y); if (!r) return { solid: y.solid, own: false };
    const { baseMm, tipMm } = r.d, from = sub(tipMm, baseMm), to = sub(move(pose, tipMm), baseMm), flat = (v) => sub(v, mul(link.axis, dot(v, link.axis))), [u, w] = [flat(from), flat(to)];
    const angle = Math.atan2(dot(cross(u, w), link.axis), dot(u, w));
    return { solid: turnedSolid(r.barrel, poseLinks([{ ...link, index: 0, parent: -1, at: baseMm, atMm: baseMm }], [angle])[0]), own: true };
  };
  const strangers = (p, q) => !!b.limbs && b.limbs.of[p] >= 0 && b.limbs.of[q] >= 0 && b.limbs.of[p] !== b.limbs.of[q];
  const clash = (at) => {
    const pose = poseLinks(b.links, { [link.index]: link.type === 'slide' ? at : at * RAD })[link.index];
    for (const x of moving) {
      const rough = turnedBox(x.box, pose);
      const near = still.filter((y) => (rams.has(y) || !boxesApart(rough, y.box)) && !b.isExempt(x, y) && !b.meets(x.link, y.link) && !strangers(x.link, y.link));
      if (!near.length) continue;
      const turned = turnedSolid(x.solid, pose);
      const box = turned.boundingBox();
      for (const y of near) {
        const its = placeOf(y, pose);
        if (boxesApart(box, its.own ? its.solid.boundingBox() : y.box)) { if (its.own) its.solid.delete(); continue; }
        const both = turned.intersect(its.solid);
        const volume = both.volume() / 1000;
        both.delete(); if (its.own) its.solid.delete();
        const key = `${x.index}|${y.index}`;
        if (at === 0) base.set(key, volume);
        else if (volume - (base.get(key) ?? 0) > 0.12) {
          turned.delete();
          return { a: x.finalKey, b: y.finalKey };
        }
      }
      turned.delete();
    }
    return null;
  };
  clash(0);
  const range = [Math.min(0, lo), Math.max(0, hi)];
  const hits = [];
  for (const [way, end] of [[1, hi], [-1, lo]]) {
    if (end * way <= 0) continue;
    for (let at = step; ; at += step) {
      const here = Math.min(at, Math.abs(end)) * way;
      const hit = clash(here);
      if (hit) {
        // Close in on the angle where they meet.
        let [free, stuck] = [here - step * way, here];
        for (let k = 0; k < 4; k++) {
          const middle = (free + stuck) / 2;
          if (clash(middle)) stuck = middle; else free = middle;
        }
        hits.push({ ...hit, at: free, wanted: end });
        range[way > 0 ? 1 : 0] = free;
        break;
      }
      if (at >= Math.abs(end)) break;
    }
  }
  for (const r of rams.values()) r.barrel.delete();
  return { range, hit: hits.length ? hits : null };
}

// A rope (pin of type rope) reaches from its place on one link to its place on the other.
function ropes(b) {
  for (const pin of b.pinList) {
    if (pin.type !== 'rope') continue;
    const apart = len(sub(pin.p2, pin.p));
    if (pin.length >= apart - 0.5) continue;
    b.report.warn(pin.id, `${pin.id}: the rope is ${tidy(pin.length)} mm long and its ends are ${tidy(apart)} mm apart, so it pulls ${b.links[pin.a].id} and ${b.links[pin.b].id} together from the start. Give it length: ${Math.ceil(apart)} or more, or move its ends (at on ${b.links[pin.a].id}, to on ${b.links[pin.b].id}).`, { rank: 46 });
  }
}

// A spring or ram pushes the link it goes to away from what that link sits on. Put on a third one, it does not reach there.
function springs(b) {
  for (const d of b.driveList) {
    if (!['spring', 'ram'].includes(d.type) || !d.motor) continue;
    const to = b.links[d.toLink];
    const on = b.links[d.motor.link];
    if (to.index === on.index || to.parent === on.index || !d.motor.design.link || on.index <= 0) continue;
    const base = b.links[to.parent];
    b.report.warn(d.id, `${d.id}: works between ${base.id} and ${to.id}, because ${to.id} sits on ${base.id}, though ${d.motor.id} is on ${on.id}. For a ${d.type} between ${on.id} and ${to.id}, let ${to.id} sit on ${on.id}: links {${to.id}: {on: '${on.id}'}}. Otherwise put ${d.motor.id} on ${base.id}.`, { rank: 47 });
  }
}

// ---------------------------------------------------------------- what the scales, the bill and the tape measure say

function noBattery(b) {
  if (b.items.some((i) => i.kind === 'battery')) return;
  b.report.stop('battery', 'No battery on board, so nothing can run. Add one (kind battery in the store) and wire it: battery, removable link, controllers.', { rank: 39 });
}

// The one with the most of something, or all of them together under the name of the biggest: { id, value }, or null when there is none
function most(items, value) {
  const best = items.reduce((p, q) => ((value(q) ?? 0) > (p ? value(p) : 0) ? q : p), null);
  return best && { id: best.id, value: value(best) };
}
function whole(items, value) {
  const best = most(items, value);
  return best && { id: best.id, value: items.reduce((sum, i) => sum + (value(i) ?? 0), 0) };
}

// bar at a ram: what its regulator lets through, or all that is in the tank when there is none on the way
function gasAt(b, ram) {
  const feed = b.circuit?.feeds?.[ram.index];
  const from = b.items[feed?.regulator ?? feed?.tank ?? -1];
  return from ? from.spec.out ?? from.spec.bar ?? 0 : 0;
}

/** What limits are held against (judge() in limits.js): measured here, judged there, so that new limits need no new inspection. */
export function factsOf(b) {
  // At the scales (limits.js) what is only for looks is taken off again as far as it is free, so here it is on
  const { kg = 0, price: paid = 0, over = { kg: 0, price: 0 } } = b.worn ?? {};
  const first = (value) => [...b.items].sort((p, q) => value(q) - value(p)).slice(0, 3).map((i) => [i.id, value(i)]);
  return {
    mass: (b.mass ?? 0) + kg - over.kg, price: (b.price ?? 0) + paid - over.price, size: b.size ?? [0, 0, 0],
    looks: { mass: kg, money: paid },
    ...(b.design.mech ? { rolls: [b.links.some((l) => l.wheel) && 'wheels', b.links.some((l) => l.track) && 'tracks'].filter(Boolean).join(' and ') } : {}),        // what of a mech rolls on the floor: for a match of walkers
    packs: (b.packs ?? []).map((p) => ({ ids: p.items.map((i) => i.id), volts: p.fullVolts })),
    gas: most(b.items.filter((i) => i.kind === 'ram'), (i) => gasAt(b, i)), oil: most(b.items, (i) => (i.spec?.group === 'pump' ? i.spec.bar : 0)), fuel: whole(b.items, (i) => (i.spec?.group === 'fuel' ? i.spec.litres : 0)),
    heaviest: first((i) => i.mass ?? 0), dearest: first((i) => i.price ?? 0), waste: b.items.length ? wasteful(b) : '',
  };
}

// Milling a shell out of the solid is what makes a part expensive, and nobody expects it.
function wasteful(b) {
  const dearest = b.items.reduce((p, q) => (q.price > p.price ? q : p));
  if (!dearest.isPart || !fromOneBlock(dearest.raw)) return '';
  const [x, y, z] = dearest.raw.size;
  const kept = (1000 * dearest.volume) / (x * y * z);
  if (kept > 0.25) return '';
  return ` ${dearest.id} is milled from a block of ${[x, y, z].map((s) => tidy(s, 0)).join(' × ')} mm and ${Math.round(100 * (1 - kept))}% of it ends up as chips. Bent or rolled sheet, welded or bolted together, costs a fraction of that.`;
}

// ---------------------------------------------------------------- what is missing in the circuit

const strand = (b) => (b.mass < 4 ? 20 : b.mass < 40 ? 12 : 8);
// From 250 A up it is battery cable with pressed lugs, not a wire that is soldered
const thickFor = (amps) => amps >= 250;
const feedRecipe = (from, to, amps, awg, ends) => (thickFor(amps) ? recipe(from, to, "'70mm2'", ['lug', 'lug']) : recipe(from, to, awg, ends));

function freePort(b, item, type, wanted) {
  const used = new Set(b.wires.flatMap((w) => [w.a, w.z].filter((e) => e.item === item).map((e) => e.name)));
  const names = Object.keys(item.ports).filter((p) => item.ports[p].type === type || (type === 'power' && ['battery', 'dc'].includes(item.ports[p].type)));
  const outs = names.filter((p) => (wanted ? wanted.test(p) : true));
  return outs.find((p) => !used.has(p)) ?? outs[0] ?? names[0] ?? null;
}

const recipe = (from, to, awg, ends) => `{from: '${from}', to: '${to}', awg: ${awg}, ends: ['${ends[0]}', '${ends[1]}']}`;

function circuitFaults(b) {
  const { report, circuit } = b;
  const batteries = b.items.filter((i) => i.kind === 'battery');
  const receivers = b.items.filter((i) => i.kind === 'receiver');
  if (!receivers.length) {
    report.warn('receiver', 'No receiver, so nothing obeys the driver. Add one (kind receiver), give it 5 V and run a channel to every controller, servo and valve.', { rank: 30, dead: true });
  }
  if (batteries.length) safetySwitch(b, batteries);
  if (batteries.length) {
    for (const radio of b.radios) if (radio.source === null || radio.dead) sayNoRadio(b, b.items[radio.item], radio);
  }
  sayTornWires(b);
  for (const pack of b.packs) sayShort(b, pack);
  const missing = { controller: [], power: [], return: [], reversed: [], phase: [], signal: [], supply: [], tank: [], valve: [], 'valve-signal': [] };
  for (const [key, feed] of Object.entries(circuit.feeds)) {
    const item = b.items[Number(key)];
    if (!feed.missing) continue;
    if (!usedByDrive(b, item) && item.kind !== 'valve') continue;
    (missing[feed.missing] ??= []).push({ item, feed });
  }
  const planned = new Map();
  for (const { item } of missing.controller) sayNoController(b, item, planned);
  const taken = new Set();
  for (const [esc, outputs] of planned) sayBareController(b, esc, outputs, onSame(b, esc, 'receiver'), taken);
  const bySupply = new Map();
  for (const entry of [...missing.power, ...missing.return, ...missing.reversed]) {
    const esc = entry.feed.esc ?? entry.item.index;
    if (!bySupply.has(esc)) bySupply.set(esc, { ...entry, what: entry.feed.missing, motors: [] });
    bySupply.get(esc).motors.push(entry.item.id);
  }
  sayNoPower(b, [...bySupply], batteries, taken);
  for (const { item, feed } of missing.phase) {
    report.warn(item.id, `${item.id}: only ${feed.phases} of its ${feed.needs} leads are connected to ${b.items[feed.esc].id}, so it only hums. Run a cable with ${feed.needs} conductors: ${recipe(`${b.items[feed.esc].id}.${feed.escPort}`, `${item.id}.leads`, 14, ['solder', 'bullet4'])}.`, { rank: 33, dead: true });
  }
  for (const { item, feed } of missing.signal) saySilent(b, b.items[feed.esc ?? feed.relay ?? item.index], item, feed, onSame(b, item, 'receiver'), taken);
  sayTwoVoices(b);
  for (const { item } of missing.tank) sayNoGas(b, item);
  for (const { item } of missing.valve) {
    report.warn(item.id, `${item.id}: is on the tank with no valve between them, so nothing lets the gas in when you want it. Put a valve (kind valve) in the hose.`, { rank: 34, dead: true });
  }
  limits(b, batteries);
  overVolted(b);
  alwaysOn(b);
  unused(b);
  unwired(b);
  unread(b);
  for (const item of b.items) { const found = blocksLens(item, b.items.filter((o) => !isClear(o, b.materials))); if (found) b.report.warn(item.id, sayBlocked(item, found), { rank: 44 }); }
}

// The first item of these kinds on the same machine.
function onSame(b, item, ...kinds) {
  const mine = b.items.filter((i) => machineOf(b, i) === machineOf(b, item));
  for (const kind of kinds) {
    const found = mine.find((i) => i.kind === kind);
    if (found) return found;
  }
  return null;
}

function sayShort(b, pack) {
  if (pack.short) {
    b.report.warn(pack.short.id, `${pack.short.id}: plus and minus meet somewhere in the wiring, so it is shorted out and burns the moment it is plugged in. Look for a wire with swap: true, or one that ends on the wrong pad.`, { rank: 29, dead: true });
  } else if (pack.clash) {
    const [p, q] = pack.clash;
    b.report.warn(p.id, `${p.id} (${tidy(p.spec.volts)} V) and ${q.id} (${tidy(q.spec.volts)} V) are wired side by side. The fuller one pushes hundreds of ampere into the other until something burns. Use packs of the same cells, or give each its own circuit.`, { rank: 29 });
  }
}

function sayTornWires(b) {
  for (const w of b.wires) {
    const [p, q] = [machineOf(b, w.a.item), machineOf(b, w.z.item)];
    if (p === q) continue;
    b.report.warn(w.id, `wire ${w.id}: runs from ${b.links[p].id} to ${b.links[q].id}, which are two separate machines, so it tears off when they part. Each needs its own battery and receiver.`, { rank: 46 });
  }
}

function usedByDrive(b, item) {
  return b.driveList.some((d) => d.motor === item || (isCoil(item) && d.design.use === item.id));
}

// The one thing every event insists on: pull something out and the whole machine is dead.
function safetySwitch(b, batteries) {
  const naked = [];
  const names = (index) => b.items[index];
  for (const feed of Object.values(b.circuit.feeds)) {
    if (feed.battery === null || feed.battery === undefined) continue;
    if (!feed.bus.some((k) => names(k).kind === 'switch' || names(k).spec.removable)) naked.push(feed);
  }
  const switches = b.items.filter((i) => i.kind === 'switch');
  const connected = Object.values(b.circuit.feeds).some((f) => f.battery !== null && f.battery !== undefined);
  const pack = batteries[0];
  if (!switches.length) {
    b.report.stop('switch', `No removable link or switch between ${pack.id} and the rest. Every robot needs one: add a kind switch and wire ${recipe(`${pack.id}.out`, 'kill.in', strand(b), ['xt90', 'solder'])}, then everything else from kill.out.`, { rank: 39 });
  } else if (connected && naked.length) {
    const bare = [...new Set(naked.map((f) => (f.esc ?? f.bus[f.bus.length - 1])).filter((x) => x !== null && x !== undefined))].map((k) => names(k).id);
    b.report.stop('switch', `${and(bare.slice(0, 5))} ${bare.length > 1 ? 'are' : 'is'} fed from ${pack.id} without going through ${switches[0].id}, so pulling ${switches[0].id} does not make the robot safe. Feed ${bare.length > 1 ? 'them' : 'it'} from ${switches[0].id}.out.`, { rank: 39 });
  }
}

function sayNoRadio(b, receiver, radio) {
  // A wire that would burn it has been spoken of already.
  if (b.wires.some((w) => !w.ok && [w.a, w.z].some((end) => end.item === receiver && end.name === 'power'))) return;
  const withBec = b.items.find((i) => i.kind === 'esc' && i.spec.bec && machineOf(b, i) === machineOf(b, receiver));
  const reg = onSame(b, receiver, 'bec');
  const port = Object.keys(receiver.ports).find((p) => receiver.ports[p].type !== 'signal') ?? 'power';
  let fix;
  if (radio.source !== null && radio.dead) fix = `it would come from ${b.items[radio.source].id}, which has no power itself.`;
  else if (radio.almost !== undefined) fix = `${b.items[radio.almost].id} could supply it but has no power itself.`;
  else if (withBec) fix = `${withBec.id} has a built-in 5 V supply that reaches it through a signal lead: ${recipe(`${receiver.id}.${freePort(b, receiver, 'signal', /^ch/) ?? 'ch1'}`, `${withBec.id}.${signalName(withBec)}`, 26, ['servo', 'servo'])}.`;
  else if (reg) fix = `wire ${recipe(`${reg.id}.out`, `${receiver.id}.${port}`, 24, ['solder', 'servo'])}${feedsReg(b, reg)}.`;
  else fix = 'nothing on board supplies 5 V. A controller with a built-in supply does it through its signal lead; without one, add a regulator (kind bec) between the switch and the receiver.';
  b.report.warn(receiver.id, `${receiver.id}: the receiver gets no power, so nothing obeys: ${fix}`, { rank: 31, dead: true });
}

function feedsReg(b, reg) {
  if (reachesPack(b, reg)) return '';
  const from = onSame(b, reg, 'pdb', 'switch', 'battery');
  return from ? ` and ${recipe(`${from.id}.${freePort(b, from, 'power', /^out/) ?? 'out'}`, `${reg.id}.in`, 20, ['solder', 'solder'])}` : '';
}

const signalName = (item) => Object.keys(item.ports).find((p) => item.ports[p].type === 'signal') ?? 'signal';

// planned: controller → its outputs that an earlier remark has already given away.
function sayNoController(b, motor, planned) {
  const port = motor.ports.leads ? 'leads' : Object.keys(motor.ports)[0];
  const pads = motor.ports[port]?.pads ?? 2;
  const [free, out] = freeOutput(b, pads, planned);
  if (free) {
    planned.set(free, [...(planned.get(free) ?? []), out]);
    b.report.warn(motor.id, `${motor.id}: nothing is connected to its leads. ${free.id} is free: ${feedRecipe(`${free.id}.${out}`, `${motor.id}.${port}`, motor.spec.maxA, pads === 3 ? 14 : 16, ['solder', pads === 3 ? 'bullet4' : 'solder'])}.`, { rank: 32, dead: true });
  } else {
    b.report.warn(motor.id, `${motor.id}: nothing is connected to its leads. It needs a ${pads === 3 ? 'brushless (three-wire)' : 'brushed (two-wire)'} speed controller, kind esc, wired from its motor port to ${motor.id}.${port}.`, { rank: 32, dead: true });
  }
}

function freeOutput(b, pads, planned) {
  for (const esc of b.items.filter((i) => i.kind === 'esc')) {
    const used = b.wires.flatMap((w) => [w.a, w.z]).filter((e) => e.item === esc).map((e) => e.name);
    const out = Object.keys(esc.ports).find((p) => esc.ports[p].type === 'phase' && (esc.ports[p].pads ?? 3) === pads
      && !used.includes(p) && !planned.get(esc)?.includes(p));
    if (out) return [esc, out];
  }
  return [null, null];
}

// The controller a motor was just pointed to may have no wires itself. All of them in one remark saves two rounds.
function sayBareController(b, esc, outputs, receiver, taken) {
  const wired = (port) => b.wires.some((w) => [w.a, w.z].some((e) => e.item === esc && e.name === port));
  const needs = [];
  const inPort = freePort(b, esc, 'power', /^in/) ?? 'in';
  const source = onSame(b, esc, 'pdb', 'switch');
  if (!wired(inPort) && source) {
    const out = freePort(b, source, 'power', /^out/) ?? 'out';
    needs.push(`current, ${feedRecipe(`${source.id}.${out}`, `${esc.id}.${inPort}`, esc.spec.amps, strand(b), ['solder', 'solder'])}`);
  } else if (!wired(inPort) && !onSame(b, esc, 'battery')) needs.push(`a battery and a link of its own, because ${b.links[machineOf(b, esc)].id} is a separate machine`);
  for (const port of new Set(outputs.map((name) => signalPort(esc, name)))) {
    const from = receiver && port && !wired(port) ? spare(b, receiver, taken) : null;
    if (from) needs.push(`orders, ${recipe(`${receiver.id}.${from}`, `${esc.id}.${port}`, 26, ['servo', 'servo'])}`);
  }
  if (needs.length) b.report.warn(esc.id, `${esc.id}: still needs ${needs.join('; ')}.`, { rank: 32.5, dead: true });
}

function sayNoPower(b, entries, batteries, taken) {
  if (!batteries.length || !entries.length) return;
  const source = b.items.find((i) => i.kind === 'pdb') ?? b.items.find((i) => i.kind === 'switch') ?? batteries[0];
  const out = freePort(b, source, 'power', /^out/) ?? 'out';
  const dead = entries.filter(([, e]) => e.what === 'power');
  const sourceFed = source.kind === 'battery' || reachesPack(b, source);
  if (dead.length && !sourceFed) {
    const inPort = freePort(b, source, 'power', /^in/) ?? 'in';
    b.report.warn(source.id, `${source.id}: nothing brings current to it, so ${and(dead.map(([k]) => b.items[k].id).slice(0, 6))} ${dead.length > 1 ? 'are' : 'is'} dead. Wire ${recipe(`${batteries[0].id}.${freePort(b, batteries[0], 'power') ?? 'out'}`, `${source.id}.${inPort}`, strand(b) - 2, ['xt90', 'solder'])}.`, { rank: 32, dead: true });
    return;
  }
  for (const [index, entry] of entries) {
    const esc = b.items[index];
    const inPort = freePort(b, esc, 'power', /^in|leads/) ?? 'in';
    const drives = and([...new Set(entry.motors)]);
    if (entry.what === 'reversed') {
      b.report.warn(esc.id, `${esc.id}: plus and minus are crossed on the way from the battery, which kills it at once. Take swap off one of its power wires.`, { rank: 32, dead: true });
    } else if (entry.what === 'return') {
      b.report.warn(esc.id, `${esc.id}: only one pole reaches it, and current needs a way back. Wire a two-conductor cable from ${source.id}.${out} to ${esc.id}.${inPort}, or add the other single wire.`, { rank: 32, dead: true });
    } else {
      const receiver = entry.feed.unheard && entry.feed.escPort ? onSame(b, esc, 'receiver') : null, port = receiver && signalPort(esc, entry.feed.escPort), from = port && spare(b, receiver, taken);
      const orders = from ? `, and it hears no orders either: ${recipe(`${receiver.id}.${from}`, `${esc.id}.${port}`, 26, ['servo', 'servo'])}` : '';
      b.report.warn(esc.id, `${esc.id}: no current reaches it, so ${drives} won't run. Wire ${feedRecipe(`${source.id}.${out}`, `${esc.id}.${inPort}`, esc.spec.amps, strand(b), ['solder', 'solder'])}${orders}.`, { rank: 32, dead: true });
    }
  }
}

function reachesPack(b, item) {
  const inPort = Object.keys(item.ports).find((p) => /^in/.test(p)) ?? Object.keys(item.ports)[0];
  return b.wires.some((w) => [w.a, w.z].some((e) => e.item === item && e.name === inPort));
}

// Two outputs of the computer on one lead: both drive it, and it follows neither.
function sayTwoVoices(b) {
  for (const item of b.items) {
    const also = b.circuit.feeds[item.index]?.also;
    if (!also?.length) continue;
    const wires = b.wires.filter((w) => w.ok && [w.a, w.z].some((e) => e.item === item && e.port.type === 'signal')).map((w) => w.id);
    b.report.warn(item.id, `${item.id}: ${[b.circuit.feeds[item.index].channel, ...also].join(' and ')} both give it orders, and it can follow only one. Take one lead out: remove: ['${wires.at(-1)}'].`, { rank: 47 });
  }
}

function saySilent(b, esc, motor, feed, receiver, taken) {
  const port = (feed.escPort && signalPort(esc, feed.escPort)) ?? signalName(esc);
  const from = receiver ? spare(b, receiver, taken) : null;
  const who = receiver?.id ?? 'rx';
  const label = esc.kind === 'valve' ? 'nothing tells it when to open' : esc.kind === 'servo' ? 'nothing tells it where to go' : 'it has power but no signal';
  const plural = esc === motor ? '' : `, so ${motor.id} won't run`;
  // Both at once: whoever hears of the orders alone wires them and is told next that it has no current either.
  const source = feed.unfed && esc === motor ? onSame(b, esc, 'pdb', 'switch', 'battery') : null;
  const hungry = source ? `, and no current reaches it either: ${recipe(`${source.id}.${freePort(b, source, 'power', /^out/) ?? 'out'}`, `${esc.id}.${feed.unfed}`, strand(b), ['solder', 'solder'])}` : '';
  b.report.warn(esc.id, `${esc.id}: ${label}${plural}. Wire a receiver channel to ${esc.id}.${port}, for example ${recipe(`${who}.${from ?? 'ch1'}`, `${esc.id}.${port}`, 26, ['servo', 'servo'])}${hungry}.`, { rank: 33, dead: true, cause: `signal-${esc.id}-${port}` });
}

function spare(b, receiver, taken) {
  const used = new Set(b.wires.flatMap((w) => [w.a, w.z].filter((e) => e.item === receiver).map((e) => e.name)));
  const name = Object.keys(receiver.ports).find((p) => receiver.ports[p].type === 'signal' && !used.has(p) && !taken.has(p));
  if (name) taken.add(name);
  return name;
}

function sayNoGas(b, ram) {
  const tank = b.items.find((i) => i.kind === 'tank');
  const valve = b.items.find((i) => i.kind === 'valve');
  const port = Object.keys(ram.ports).find((p) => ram.ports[p].type === 'gas');
  const say = !tank
    ? 'There is no gas tank on board. It needs tank, regulator, valve and hoses (awg: \'hose\').'
    : valve
      ? `Run hoses: {from: '${tank.id}.out', to: '<regulator>.in', awg: 'hose'}, regulator to ${valve.id}.in, and {from: '${valve.id}.out', to: '${ram.id}.${port}', awg: 'hose'}.`
      : `${tank.id} is there, but a valve (kind valve) has to sit between them.`;
  b.report.warn(ram.id, `${ram.id}: no gas reaches it. ${say}`, { rank: 33, dead: true });
}

function limits(b, batteries) {
  for (const item of b.items) {
    const { maxV: most, minV: least } = item.spec;
    const volts = voltsAt(b, item);
    if (!volts) continue;                     // a shorted pack has been spoken of already
    if (!most || item.kind === 'receiver' || (volts <= most + 0.3 && !(volts < least))) continue;
    const fed = b.wires.some((w) => (w.a.item === item || w.z.item === item) && w.kind === 'power') && ON_THE_PACK(item);
    if (!fed) continue;
    if (volts < least) {
      b.report.warn(item.id, `${item.id}: wants at least ${least} V to start and the battery gives ${tidy(volts, 1)} V. Take a pack with more cells.`, { rank: 35, dead: true });
      continue;
    }
    b.report.warn(item.id, `${item.id}: stands ${most} V and the battery gives ${tidy(volts, 1)} V when full. It will burn out at switch-on. Take one for more volts, or a pack with fewer cells.`, { rank: 35, dead: true });
  }
  for (const item of b.items.filter((i) => i.kind === 'tank')) {
    const lines = b.wires.filter((w) => w.kind === 'hose' && (w.a.item === item || w.z.item === item));
    for (const w of lines) {
      const other = w.a.item === item ? w.z.item : w.a.item;
      const most = other.spec.maxIn ?? other.spec.maxBar ?? (other.spec.bar ? 1.6 * other.spec.bar : 999);
      if (most < item.spec.bar) {
        b.report.warn(other.id, `${other.id}: stands ${tidy(most, 0)} bar and gets ${item.spec.bar} bar straight from ${item.id}, so it bursts. ${other.kind === 'regulator' ? 'Take a regulator made for that.' : 'Put a regulator between them.'}`, { rank: 36 });
      }
    }
  }
}

// Fully charged, of the pack this item hangs on.
function voltsAt(b, item) {
  const fed = Object.entries(b.circuit.feeds).find(([, f]) => f.battery !== null && f.battery !== undefined && f.bus.includes(item.index));
  const pack = fed ? packOf(b, b.items[Number(fed[0])]) : b.packs.find((p) => p.machine === machineOf(b, item));
  return pack?.fullVolts ?? 0;
}

// Boards and lights live on battery voltage; relays only switch it.
const ON_THE_PACK = (item) => !/regulator/.test(item.kind);

// A motor wound for 12 V on 30 V is quick and does not last.
function overVolted(b) {
  for (const [key, feed] of Object.entries(b.circuit.feeds)) {
    const motor = b.items[Number(key)];
    const { volts } = motor.spec;
    const gets = packOf(b, motor)?.volts ?? 0;
    if (!volts || !feed.ok || !['motor', 'gearmotor', 'ram'].includes(motor.kind) || gets < 1.65 * volts) continue;
    b.report.warn(motor.id, `${motor.id}: is wound for ${volts} V and gets ${tidy(gets)} V. It turns ${tidy(gets / volts)} times as fast as it is meant to, and burns out if it is held still for more than a moment.`, { rank: 66 });
  }
}

// Without a controller a motor is only on or off, and without a relay it is never off.
function alwaysOn(b) {
  for (const [key, feed] of Object.entries(b.circuit.feeds)) {
    if (!feed.direct || !feed.ok) continue;
    const { id } = b.items[Number(key)];
    if (feed.relay !== null) b.report.note(id, `${id}: is switched by ${b.items[feed.relay].id}, so it runs flat out one way or not at all.`);
    else b.report.warn(id, `${id}: hangs straight on the battery. It runs from the moment the link goes in, and nobody can stop or turn it. A relay (relay-rc-30) or a controller changes that.`, { rank: 65 });
  }
}

// Bought, paid for, carried about, and connected to nothing. Only three cases, because only these can be proved: a thing
// with ports and no wire, a motor or ram that moves nothing, a sensor nobody reads. What a bracket or a strap is for, an
// inspector can't know, and it doesn't ask.

// What is wrong with it may have been said already, with a better cure. Then that becomes the stop.
function stopIdle(b, item, say) {
  const told = b.report.problems.find((p) => p.dead && p.where === item.id);
  if (told) told.level = 'stop';
  else b.report.stop(item.id, say, { rank: 44, dead: true });
}

function unwired(b) {
  const joined = new Set(b.wires.flatMap((w) => [w.a.item, w.z.item]));
  const steered = new Set(Object.values(b.circuit.feeds).map((feed) => feed.esc));
  for (const item of b.items) {
    const ports = Object.keys(item.ports ?? {});
    if (!ports.length || item.auto || item.sticker || (groupOf(item) && !isCoil(item))) continue;      // engines and oil have a judge of their own, plumbing.js
    if (!joined.has(item)) {
      const kinds = [...new Set(ports.map((p) => item.ports[p].type))];
      stopIdle(b, item, `${item.id}: no ${kinds.every(isFluid) ? 'hose' : 'wire'} goes to it, so it does nothing. Connect it (${ports.slice(0, 4).map((p) => `${item.id}.${p}`).join(', ')}) or take it out.`);
    } else if (item.kind === 'esc' && !steered.has(item.index) && !b.radios.some((r) => r.source === item.index)) {
      const out = ports.find((p) => item.ports[p].type === 'phase') ?? 'motor';
      stopIdle(b, item, `${item.id}: no motor hangs on it, so it does nothing. Run a cable from ${item.id}.${out} to the leads of a motor, or take it out.`);
    }
  }
}

function unread(b) {
  const code = String(b.design.driver?.code ?? '');
  const named = [...code.matchAll(/\bsensors\b(\s*\??\.\s*([\w$]+))?/g)];
  if (named.some((m) => !m[2])) return;                      // sensors[name] or a loop over them: then it may read any of them
  // The house pilot looks through a camera by itself, and sees() asks all of them.
  const watched = !code.trim() || /\b(sees|house)\s*\(/.test(code);
  for (const item of b.items) {
    if (watched && /camera/.test(item.spec?.type ?? '')) continue;
    if (!/^sensor/.test(item.spec?.type ?? '') || named.some((m) => m[2] === item.id)) continue;
    stopIdle(b, item, `${item.id}: ${code.trim() ? 'the program never looks at it' : 'there is no program that reads it, and the house pilot does not'}. Use me.sensors.${/^[a-zA-Z_$][\w$]*$/.test(item.id) ? item.id : `['${item.id}']`} in driver.code, or take it out.`);
  }
}

// Bought and not used: usually a forgotten drive.
function unused(b) {
  for (const item of b.items) {
    if (!isMotor(item) || item.auto) continue;
    if (!usedByDrive(b, item)) {
      b.report.stop(item.id, `${item.id}: no drive uses it, so it moves nothing. Add a drive with from: '${item.id}' and to: the link it should move, or take it out.`, { rank: 44, dead: true });
    }
  }
}

// ---------------------------------------------------------------- currents against copper

function electricalMargins(b) {
  const { report } = b;
  const hot = new Set();
  for (const w of b.wires) {
    if (!w.expected || w.kind === 'hose') continue;
    if (w.expected > w.spec.burst) {
      const better = thicker(w.expected);
      hot.add(w.index);
      report.warn(w.id, `wire ${w.id}: ${w.awg} AWG carries ${Math.round(w.expected)} A at full load and stands ${w.spec.burst} A for seconds (${w.spec.amps} A all day), so it melts. ${better ? `Use ${better} AWG.` : 'Split the load over two wires.'}`, { rank: 60 });
    }
    w.endTypes.forEach((type, k) => {
      const end = ENDS[type];
      const most = end.burst ?? end.amps * 2;
      if (!most || w.expected <= 1.05 * most) return;
      const item = (k ? w.z : w.a).item;
      report.warn(w.id, `wire ${w.id}: the ${end.name} at ${item.id} is good for ${most} A for seconds and sees ${Math.round(w.expected)} A. Use a bigger one or solder it.`, { rank: 61 });
    });
  }
  for (const [key, feed] of Object.entries(b.circuit.feeds)) {
    const motor = b.items[Number(key)];
    const esc = feed.esc !== null && feed.esc !== undefined ? b.items[feed.esc] : null;
    if (!esc || !motor.spec.maxA || !feed.ok) continue;
    const share = motor.spec.maxA / (esc.spec.amps ?? 50);
    if (share > 2.2) {
      report.warn(esc.id, `${esc.id}: gives ${esc.spec.amps} A and ${motor.id} can use ${Math.round(motor.spec.maxA)} A, so the controller holds the motor back to ${Math.round(100 / share)}% of its pull.`, { rank: 68 });
    }
    const { volts } = packOf(b, motor);
    if (volts > 0 && feed.volts !== undefined && feed.lostV > 0.12 * volts) {
      report.warn(motor.id, `${motor.id}: ${tidy(feed.lostV, 1)} of ${tidy(volts)} V are lost in wires and joints at full load. Thicker or shorter wire gives it back.`, { rank: 67 });
    }
  }
  for (const pack of b.packs) {
    if (!pack.maxA || pack.expectedA <= 1.15 * pack.maxA) continue;
    const names = and(pack.items.map((i) => i.id));
    report.warn(pack.items[0].id, `${names}: ${pack.items.length > 1 ? 'give' : 'gives'} ${Math.round(pack.maxA)} A for a while and everything on ${pack.items.length > 1 ? 'them' : 'it'} asks for ${Math.round(pack.expectedA)} A at full load. The voltage sags to about ${tidy(Math.max(0, pack.volts - pack.sagV), 1)} V and ${pack.items.length > 1 ? 'they get' : 'it gets'} hot. More Ah, a higher C rating, or less motor.`, { rank: 63 });
  }
  strain(b);
}

// The thinnest wire that stands this for seconds.
function thicker(amps) {
  const sizes = Object.keys(WIRE).map(Number).filter(Boolean).sort((p, q) => q - p);
  return sizes.find((s) => WIRE[s].burst >= amps * 1.05) ?? null;
}

// Solder and plugs near a weapon need something to take the jerks.
function strain(b) {
  const weapons = b.links.filter((l) => l.type === 'spin' && !l.wheel && (l.energy ?? 0) > 100);
  if (!weapons.length) return;
  const bare = [];
  for (const w of b.wires) {
    if (w.design.strain || w.kind === 'hose' || w.kind === 'signal') continue;
    const near = w.ends.some((e) => weapons.some((l) => len(sub(e.at, l.at)) < l.radius * 1000 + 120));
    if (near && w.endTypes.some((t) => ENDS[t].cracks || ENDS[t].loosens > 0.15)) bare.push(w.id);
  }
  if (bare.length) {
    b.report.warn('strain', `${bare.length === 1 ? `Wire ${bare[0]} has` : `Wires ${and(bare.slice(0, 6))}${bare.length > 6 ? ' and others' : ''} have`} no strain relief and sit${bare.length === 1 ? 's' : ''} near the weapon, where every hit bends the joints. strain: true adds glue and heat-shrink for about a gram.`, { rank: 80 });
  }
}

// ---------------------------------------------------------------- will it hold

function mechanicalMargins(b) {
  const { report, tip } = b;
  for (const link of b.links) {
    if (link.tipSpeed && link.freeTip > tip) {
      report.warn(link.id, `${link.id}: its edge would do ${Math.round(link.freeTip)} m/s and ${tip} m/s is the limit, so it is held at ${Math.round(link.topRpm)} rpm. Gear it down and it gets there sooner.`, { rank: 65 });
    }
    balance(b, link);
    axleMargins(b, link);
  }
  gripMargins(b);
  nearEdges(b);
  cutThrough(b);
  belowFloor(b);
  standing(b);
}

// A hole as wide as the metal round it saws a piece off. In the fight nothing holds that piece (core/apart.js).
function cutThrough(b) {
  for (const item of b.items) {
    if (!item.isPart || item.sticker || !item.cutters.length) continue;
    item.done.lumps ??= lumpsOf(item.solid);
    if (item.done.lumps.length < 2) continue;
    item.placed.lumps ??= lumpsOf(item.solid0).length;
    if (item.done.lumps.length <= item.placed.lumps) continue;
    for (const lump of item.done.lumps.slice(1)) {
      const others = item.joints.map((k) => b.joints[k]).map((j) => b.items[j.a === item.index ? j.b : j.a]);
      if (others.some((o) => (o.solid0 ?? o.solid).minGap(lump, 1) < 0.3)) continue;
      const hole = item.cutters.find((c) => c.why !== 'wire' && nearLump(c, lump)) ?? item.cutters.find((c) => nearLump(c, lump));
      const { min, max } = lump.boundingBox();
      const at = min.map((x, k) => (x + max[k]) / 2);
      b.report.warn(item.id, `${item.id}: ${hole ? `the ${tidy(hole.d, 1)} mm hole ${FOR[hole.why] ?? ''} at ${spot(hole.at, 0)} goes right through it and` : 'a hole goes right through it and'} cuts off a piece of ${tidy(lump.volume() / 1000, 1)} cm³ near ${spot(at, 0)}. Nothing else holds that piece, so it falls off at the first knock. Leave metal all round the hole, or make the part wider there.`, { rank: 47, cause: `cut-${item.id}` });
    }
  }
}

const FOR = { bolt: 'for a bolt', bearing: 'for a bearing', wire: 'for a wire', shaft: 'for a shaft' };
const CRUMB = 3000;                  // mm3: what is smaller stays with the part (core/apart.js)

function lumpsOf(solid) {
  return solid.decompose().filter((l) => l.volume() > CRUMB || l.delete()).sort((p, q) => q.volume() - p.volume());
}

function nearLump({ at, dir, d, length }, lump) {
  const { min, max } = lump.boundingBox();
  const middle = min.map((x, k) => (x + max[k]) / 2);
  const q = sub(middle, at);
  const along = dot(q, dir);
  const size = len(sub(max, min)) / 2;
  return Math.abs(along) < length / 2 + size && len(sub(q, mul(dir, along))) < d / 2 + size;
}

// The wheels stand on the floor. Whatever reaches lower lifts them off it, or digs in when it turns.
function belowFloor(b) {
  const wheels = b.links.filter((l) => l.wheel), bands = b.items.filter((i) => i.wrapped);
  if (!wheels.length && !bands.length) return;
  const floor = Math.min(...wheels.map((w) => w.at[2] - w.radius * 1000 * Math.hypot(w.axis[0], w.axis[1])), ...bands.map((i) => i.box.min[2]));
  let worst = null;
  const consider = (what, low, link = null) => {
    if (low < floor - 1 && (!worst || low < worst.low)) worst = { what, low, link };
  };
  for (const link of b.links) {
    if (link.type === 'spin' && !link.wheel && link.sweep) consider(link.id, inLoop(b, link) ? lowestOf(b, link) : link.at[2] - link.radius * 1000 * Math.hypot(link.axis[0], link.axis[1]), link);
  }
  for (const item of b.items) {
    if (!item.sticker && !b.links[item.link].wheel) consider(item.id, item.box.min[2]);
  }
  if (!worst) return;
  const deep = tidy(floor - worst.low);
  // A machine on two wheels just tips a little until its wedge or its tail lies on the floor, which is how it is meant
  const { stance } = b;
  if (!worst.link && stance && stance.onWheels > 0.4 && !stance.hanging.some((h) => h.gap > 1)) return;
  if (worst.link) {
    b.report.once('warn', worst.what, 'floor', `${worst.what}: reaches ${deep} mm below the floor the wheels stand on, so it chews the floor and throws the robot about. Lift its axis by ${Math.ceil(deep + 3)} mm, or make it that much smaller.`, { rank: 49 });
  } else {
    b.report.once('warn', worst.what, 'floor', `${worst.what}: hangs ${deep} mm lower than the wheels, so they hardly touch the floor. Lift it, or use bigger wheels.`, { rank: 49 });
  }
}

function balance(b, link) {
  if (link.type !== 'spin' || !link.topRpm || link.mass < 0.05 || b.missing.size) return;
  const w = link.topRpm * (Math.PI / 30);
  const force = link.imbalance * w * w;
  const weight = b.mass * 9.81;
  if (force < 1.2 * weight) return;
  const grams = (link.imbalance / (0.85 * link.radius)) * 1000;
  const heavy = unit(link.offCentre);
  const at = sub(link.at, mul(heavy, 0.85 * link.radius * 1000));
  b.report.warn(link.id, `${link.id}: out of balance. At ${Math.round(link.topRpm)} rpm it shakes the machine with ${Math.round(force)} N. Its centre of mass is ${tidy(len(link.offCentre), 2)} mm off the axis: take ${Math.round(grams)} g off the heavy side or add them opposite, near ${spot(add(at, mul(link.axis, dot(sub(link.comMm, link.at), link.axis))), 0)}.`, { rank: 58 });
}

function axleMargins(b, link) {
  const { axle } = link;
  if (!axle || !link.energy) return;
  const { report } = b;
  for (const s of axle.supports) {
    if (s.type === 'plain' && link.topRpm > 1200) {
      report.warn(link.id, `${link.id}: runs metal on metal in ${b.items[s.item].id} at ${Math.round(link.topRpm)} rpm. It will heat up and seize. Put a bearing with a ${tidy(axle.d)} mm bore there.`, { rank: 57, cause: `plain-${link.id}` });
    } else if (s.maxRpm && link.topRpm > s.maxRpm * 1.1 && s.type !== 'plain') {
      report.warn(link.id, `${link.id}: ${b.items[s.item].id} is good for ${Math.round(s.maxRpm)} rpm and will turn at ${Math.round(link.topRpm)}.`, { rank: 66, cause: `rpm-${link.id}` });
    }
  }
  for (const s of axle.thrust ?? []) {
    if (s.maxRpm && link.topRpm > s.maxRpm * 1.1) {
      report.warn(link.id, `${link.id}: the thrust bearing ${b.items[s.item].id} is good for ${Math.round(s.maxRpm)} rpm and will turn at ${Math.round(link.topRpm)}. It runs hot and seizes. A ball bearing with a step on the shaft against it takes the push along the axle at any speed it can turn.`, { rank: 60, cause: `flat-${link.id}` });
    }
  }
  if (axle.single && !link.wheel && link.type === 'spin') {
    report.warn(link.id, `${link.id}: turns on one bearing, which lets it wobble. Put a second one as far along the axle as there is room.`, { rank: 59 });
  }
  if (link.wheel || link.energy < 60) return;
  const hit = ownHit(b, link);
  slidesOut(b, link, hit);
  if (axle.bendN < hit) {
    const how = axle.overhang > 0.004
      ? `it hangs ${tidy(axle.overhang * 1000, 0)} mm outside its nearest support. Support it on both sides or use a thicker one`
      : `with ${tidy(axle.span * 1000, 0)} mm between supports. Bring them closer or use a thicker one`;
    report.warn(link.id, `${link.id}: a full hit puts about ${tidy(hit / 1000, 0)} kN on its ${tidy(axle.d)} mm axle, which bends at ${tidy(axle.bendN / 1000, 1)} kN: ${how}.`, { rank: 55 });
  }
  const weakest = Math.min(...axle.supports.map((s) => s.C0));
  if (weakest * axle.supports.length * 2.5 < hit && axle.supports.length) {
    const s = axle.supports.find((x) => x.C0 === weakest);
    report.warn(link.id, `${link.id}: a full hit puts about ${tidy(hit / 1000, 0)} kN on ${b.items[s.item].id}, rated ${tidy(weakest / 1000, 1)} kN at rest. The balls dent the races and it runs rough. Bigger bearings, or more of them.`, { rank: 62 });
  }
}

// The sideways push on its own axle when a weapon bites something as heavy as this robot. Its edge carries J/r² of
// mass; a good bite passes on some 40% of that momentum in the time two bodies touch, as half a sine wave.
export function ownHit(b, link) {
  const tooth = link.sweep?.slabs.reduce((p, s) => (!p || s.r > p.r ? s : p), null);
  const m = b.materials[tooth?.material] ?? {};
  const seconds = (1.6 * Math.max(0.8, m.contact ?? 1)) / 1000;
  const edge = link.axisInertia / Math.max(link.radius, 0.02) ** 2;
  const together = (edge * b.mass) / (edge + b.mass);
  return ((Math.PI / 2) * 0.4 * together * link.tipSpeed) / seconds;
}

// One remark per item that is bolted down badly, however many plates its bolts go into.
function boltsBy(b, test) {
  const found = new Map();
  for (const joint of b.joints) {
    if (joint.type !== 'bolts') continue;
    const owner = b.items[joint.a];
    const mine = found.get(owner) ?? { bad: [], all: 0, into: new Set(), seats: new Set(), size: joint.size };
    mine.all += joint.bolts.length;
    for (const bolt of joint.bolts) {
      if (!test(bolt, joint)) continue;
      mine.bad.push(bolt);
      mine.seats.add(joint);
      const thin = bolt.edgeHead < bolt.edgeThread ? bolt.head : bolt.thread;
      mine.into.add(b.items[thin ?? joint.b].id);
    }
    found.set(owner, mine);
  }
  return [...found].filter(([, m]) => m.bad.length);
}

const EDGE = 0.62;                                  // of a bolt's diameter: less than that and the hole is open

function nearEdges(b) {
  const edge = (k) => Math.min(k.edgeHead, k.edgeThread);
  for (const [item, m] of boltsBy(b, (k) => edge(k) < EDGE * k.d)) {
    const least = Math.min(...m.bad.map(edge));
    const { d } = m.bad[0];
    const said = `${item.id}: ${m.bad.length} of its ${m.all} ${m.size} bolts sit ${tidy(least)} mm from the edge of ${and([...m.into])}, so the holes break out.`;
    if (item.fixing.at?.length) {
      b.report.warn(item.id, `${said} You placed them yourself, with at in its fix: move them in to ${tidy(1.5 * d)} mm or more.`, { rank: 75 });
      continue;
    }
    // Where they could sit: along the middle of the strip on which the two lie on each other
    const wide = Math.min(...[...m.seats].map((seat) => stripOf(b, seat)));
    const small = Object.entries(BOLTS).filter(([, s]) => s.d < d && s.d >= 2.5 && wide / 2 > 0.8 * s.d).pop()?.[0];
    const advice = wide >= 3 * d ? 'There is room further in: say where each one goes, fix {at: [[x, y, z], …]}.'
      : `The strip on which they lie on each other is ${tidy(wide)} mm wide, and ${m.size} wants ${tidy(3 * d)} mm: give it a wider strip, thicker stock or a bracket${small ? `, or take ${small}` : ''}.`;
    b.report.warn(item.id, `${said} ${advice}`, { rank: 75 });
  }
}

// How wide the seat of a joint is at its widest spot
function stripOf(b, joint) {
  const patches = b.contact(b.items[joint.a], b.items[joint.b]).filter((p) => p.loops?.length);
  if (!patches.length) return 0;
  const patch = patches.reduce((p, q) => (len(sub(p.middle, joint.at)) < len(sub(q.middle, joint.at)) ? p : q));
  const section = new b.wasm.CrossSection(patch.loops);
  let [lo, hi] = [0, 200];
  while (hi - lo > 0.01) {
    const half = (lo + hi) / 2;
    const inner = section.offset(-half, 'Miter', 2);
    if (inner.isEmpty()) hi = half; else lo = half;
    inner.delete();
  }
  section.delete();
  return lo + hi;
}

// ---------------------------------------------------------------- where the wires run

function wireRoutes(b) {
  const spinning = b.links.filter((l) => l.type === 'spin' && l.sweep && !inLoop(b, l));       // a rod between two pins never goes round
  for (const w of b.wires) {
    throughSweep(b, w, spinning);
    windsUp(b, w);
  }
}

function throughSweep(b, w, spinning) {
  for (const link of spinning) {
    if (w.crossing.includes(link)) continue;
    const r = bundle(w) / 2;
    const near = closely(w.points, link.at, link.radius * 1000 + r).map((p) => {
      const q = sub(p, link.at);
      const along = dot(q, link.axis);
      return [Math.sqrt(Math.max(0, dot(q, q) - along * along)), along, p];
    }).filter(([out]) => out < link.radius * 1000 + r);
    if (!near.length) continue;
    const { shape } = sweptProfile(b, link);
    const inside = shape.windingNumber(near.map(([out, along]) => [out, along]));
    // A cable has a thickness: its skin is in the way before its middle is.
    const loops = shape.toPolygons();
    const hit = near.find((_, k) => inside[k] > 0) ?? near.find(([out, along]) => nearestOn(loops, [out, along]).d < r - 0.5);
    if (!hit) continue;
    const what = link.wheel ? `rubs on ${link.id}` : `runs through the space ${link.id} sweeps`;
    const cost = isMainLead(w) ? ', and with it everything on the robot goes dead' : '';
    b.report.warn(w.id, `wire ${w.id}: ${what} near ${spot(hit[2], 0)} and gets cut${cost}. Route it round with via: [[x, y, z], …], or move what it connects.`, { rank: link.wheel ? 56 : 46 });
    return;
  }
}

// Points at most 1.5 mm apart wherever the wire comes close: a saw blade is thinner than the steps of its path
function closely(points, middle, reach) {
  const out = [];
  points.forEach((p, k) => {
    const next = points[k + 1];
    out.push(p);
    if (!next) return;
    const way = sub(next, p);
    const long = len(way);
    if (long < 1.5 || len(sub(p, middle)) > 2 * reach + long) return;
    const steps = Math.ceil(long / 1.5);
    for (let n = 1; n < steps; n++) out.push(add(p, mul(way, n / steps)));
  });
  return out;
}

const isMainLead = (w) => [w.a.item, w.z.item].some((i) => i.kind === 'battery');

function windsUp(b, w) {
  const spin = w.crossing.find((l) => l.type === 'spin');
  if (!spin) return;
  if ([w.a.item, w.z.item].some((i) => /slip/.test(`${i.kind} ${i.use}`) || i.spec.slip)) return;
  b.report.warn(w.id, `wire ${w.id}: one end turns with ${spin.id} and the other does not, so it winds up and tears off in the first second. Put a slip ring on the axis of ${spin.id} and wire through that.`, { rank: 45 });
}

// ---------------------------------------------------------------- how parts are made

function processes(b) {
  const done = new Set();
  for (const item of b.items) {
    if (!item.isPart || item.sticker || done.has(item.use)) continue;
    done.add(item.use);
    const m = b.materials[item.material];
    if (!m?.minWall) continue;
    item.raw.walls ??= b.geometry.wallsOf(item.raw.solid);
    const { p5, at } = item.raw.walls;
    if (p5 > 0 && p5 < 0.92 * m.minWall) {
      b.report.warn(item.use, `part ${item.use}: walls of about ${tidy(p5, 1)} mm${at ? ` near ${spot(at, 0)} (its own frame)` : ''}, and ${m.name} needs ${m.minWall} mm to survive being made.`, { rank: 78 });
    }
  }
}

// ---------------------------------------------------------------- can it move at all

const STYLES = ['charge', 'circle', 'counter', 'hitrun'];                   // sim/pilot.js

function mobility(b) {
  const { moves, style, weapons, right, mode } = b.design.driver;
  if (mode !== 'code' && !b.design.mech && style && !STYLES.includes(style)) b.report.warn('driver', `driver.style: the house pilot knows ${STYLES.join(', ')}, not "${style}", so it charges.`, { rank: 48 });
  const none = (key, id, so) => b.links.some((l) => l.id === id) || b.report.warn('driver', `driver.${key}: "${id}" is not a link of this robot, so ${so}. Links: ${b.links.slice(1).map((l) => l.id).join(', ') || 'none yet'}.`, { rank: 48 });
  for (const id of [weapons ?? []].flat()) none('weapons', id, 'the pilot has no weapon there');
  if (right) none('right', right, 'the pilot looks for one itself');
  const wheels = b.links.filter((l) => (l.wheel || l.track) && l.topRpm > 0);
  const named = moves && typeof moves === 'object' ? Object.values(moves).flatMap((m) => Object.keys(m ?? {})) : [];
  for (const id of new Set(named)) {
    const link = b.links.find((l) => l.id === id);
    const drive = b.driveList.find((d) => d.id === id);
    if (!link) b.report.warn('driver', `driver.moves: "${id}" is not a link of this robot.${drive?.toLink >= 0 ? ` It is a drive; the link it moves is ${b.links[drive.toLink].id}.` : ''}`, { rank: 48 });
    else if (!b.driveList.some((d) => d.toLink === link.index)) b.report.warn('driver', `driver.moves: ${id} has no drive, so it can't be told to move.`, { rank: 48 });
  }
  if (wheels.length || named.length) return;
  const rolling = b.links.filter((l) => l.wheel || l.track);
  if (rolling.length) return;                       // wheels are there; what is missing is said about their motors
  const others = b.driveList.filter((d) => b.links[d.toLink]);
  if (onItsLimbs(b, others)) {                      // it stands on what its drives move: legs, or whatever it walks on
    const legs = others.filter((d) => d.motor?.spec.torque && b.links[d.toLink].type === 'hinge');
    if (legs.length > 1 && !b.design.mech) {
      b.report.warn('mobility', `It stands on joint drives, and nothing says that it is a mech, so nothing keeps it on its feet and it falls over like a chair with loose legs. assemble {"mech": {"feet": {"footL": {"link": "<the last link of that leg>"}}, "hands": {}}} gives it its balance; manual {"topic": "whole"} has the rest.`, { rank: 32 });
    }
    return;
  }
  if (b.design.mech && others.length) return;       // what a mech can do with what it has, sim/mech/viable.js says in numbers
  b.report.warn('mobility', others.length
    ? 'It has no driven wheels, and driver.moves does not say which links carry it along. Legal, but a machine that can\'t move itself is counted out after 10 seconds.'
    : 'Nothing on it can move it. Legal, but it is counted out after 10 seconds.', { rank: 49 });
}

// Everything that reaches the floor is on something that is driven, and nothing of the frame lies there.
function onItsLimbs(b, drives) {
  const moved = new Set(drives.map((d) => d.toLink)), items = b.items.filter((i) => !i.sticker);
  // A crank takes along whatever is pinned to it.
  for (let more = true; more;) {
    more = false;
    for (const { a, b: other } of b.pinList) for (const [x, y] of [[a, other], [other, a]]) if (x > 0 && y > 0 && moved.has(x) && !moved.has(y)) { moved.add(y); more = true; }
  }
  const carried = (k) => { for (let l = b.links[k]; l; l = l.index === l.parent ? null : b.links[l.parent]) if (moved.has(l.index)) return true; return false; };
  const low = Math.min(...items.map((i) => i.box.min[2])), high = Math.max(...items.map((i) => i.box.max[2]));
  const feet = items.filter((i) => i.box.min[2] < low + 0.03 * (high - low));
  return feet.length > 0 && feet.every((i) => carried(i.link));
}

// ---------------------------------------------------------------- how fast, how hard, how soon

const DRIVEN = new Set(['spin', 'hinge']);

/** Top speed, edge speed, energy and spin-up time of every driven link, with the volts it will really see. */
export function performance(b) {
  const { circuit } = b;
  for (const link of b.links) {
    link.topRpm = 0;
    link.tipSpeed = 0;
    link.energy = 0;
    if (!DRIVEN.has(link.type)) continue;
    const motors = motorsOf(b, link.index).map((m) => (link.type === 'spin' ? asMotor(m) : m));
    if (!motors.length) continue;
    link.motors = motors;
    const pack = packOf(b, motors[0].motor);
    const volts = pack?.volts ?? 0;
    const supply = (motor, amps) => {
      const feed = circuit.feeds[motor.index];
      const ohm = (feed?.ohm ?? 0.01) + pack.R * Math.max(1, motors.length * 0.8);
      return Math.max(0, volts - amps * ohm);
    };
    const live = motors.filter((m) => {
      const feed = circuit.feeds[m.motor.index];
      m.limit = feed?.esc !== null && feed?.esc !== undefined ? (b.items[feed.esc].spec.burst ?? (b.items[feed.esc].spec.amps ?? 60) * 1.2) : Infinity;
      return m.motor.kind !== 'servo' && volts > 0;
    });
    if (!live.length) continue;
    const reflected = live.reduce((s, m) => s + (m.motor.spec.inertia ?? 0) * m.ratio ** 2, 0) + jackInertia(b, link, live);
    link.hung = flungOut(b, link);
    const whole = link.axisInertia + (link.hung?.inertia ?? 0);
    const inertia = Math.max(whole + reflected, 1e-7);
    const run = spinUp(live, inertia, supply, link.axle?.frictionNm ?? 0);
    if (!run) continue;
    link.freeRpm = run.rpm;
    link.freeTip = (run.rpm / 9.549) * Math.max(link.radius, link.hung?.radius ?? 0);
    // Wheels are not weapons: the tip rule is about edges.
    const share = link.wheel ? 1 : Math.min(1, b.tip / Math.max(link.freeTip, 1e-9));
    link.topRpm = run.rpm * share;
    link.tipSpeed = link.freeTip * share;
    const w = link.topRpm / 9.549;
    link.energy = 0.5 * whole * w * w;
    link.spinUp = run.seconds * (share < 1 ? share * 0.8 : 1);
    link.stallNm = run.stallNm;
    link.wouldRun = motors.some((m) => circuit.feeds[m.motor.index]?.ok);
  }
  driving(b);
}

/**
 * Flails, hinged teeth and chains fly outwards and go round with the rotor that carries them. What that adds:
 * inertia about its axis (kg m2) and how far out they reach (m). Null when nothing hangs on it.
 */
function flungOut(b, rotor) {
  if (rotor.type !== 'spin') return null;
  const out = (p) => {
    const q = sub(p, rotor.at);
    return len(sub(q, mul(rotor.axis, dot(q, rotor.axis))));
  };
  const q = {};
  let [inertia, radius] = [0, 0];
  for (const link of b.links) {
    if (!link.items.length || !hangsOn(b, link, rotor)) continue;
    const comAt = (angle) => out(move(poseLinks(b.links, { ...q, [link.index]: angle })[link.index], link.comMm));
    if (!link.drives.length && link.type !== 'free') q[link.index] = swings(link).reduce((best, x) => (comAt(x) > comAt(best) + 1e-6 ? x : best), 0);
    const pose = poseLinks(b.links, q)[link.index];
    const along = apply(transposed(pose.r), rotor.axis);
    inertia += dot(along, apply(link.inertia, along)) + link.mass * (out(move(pose, link.comMm)) / 1000) ** 2;
    const arm = offAxis(link);
    const tip = len(arm) > 1 ? add(link.at, mul(unit(arm), link.radius * 1000)) : null;
    radius = Math.max(radius, (tip ? out(move(pose, tip)) : out(move(pose, link.at)) + link.radius * 1000) / 1000);
  }
  return inertia ? { inertia, radius } : null;
}

const transposed = (r) => r.map((_, k) => r.map((row) => row[k]));

const offAxis = (link) => {
  const q = sub(link.comMm, link.at);
  return sub(q, mul(link.axis, dot(q, link.axis)));
};

// Links that are pinned to something else as well, such as legs on a crank, can't fly out.
function hangsOn(b, link, rotor) {
  if (link === rotor || b.pinList.some((p) => p.type !== 'rope' && (p.a === link.index || p.b === link.index))) return false;
  for (let k = link.parent; k > 0; k = b.links[k].parent) if (k === rotor.index) return true;
  return false;
}

// The positions a loose joint can take: all the way round, or between its limits.
function swings(link) {
  const slide = link.type === 'slide';
  const [lo, hi] = link.limits ?? (slide ? [0, 0] : [-180, 180]);
  return Array.from({ length: 73 }, (_, k) => (lo + ((hi - lo) * k) / 72) * (slide ? 1 : RAD));
}

// Jackshafts between motor and link have to be spun up as well.
function jackInertia(b, link, motors) {
  let sum = 0;
  const seen = new Set();
  for (const m of motors) {
    let ratio = 1;
    for (const k of m.path) {
      const drive = b.drives[k];
      ratio *= drive.ratio;
      if (drive.fromLink > 0 && !seen.has(drive.fromLink)) {
        seen.add(drive.fromLink);
        sum += (b.links[drive.fromLink].axisInertia ?? 0) * ratio ** 2;
      }
    }
  }
  return sum;
}

// What the wheels do for the machine as a whole.
function driving(b) {
  const all = b.links.filter((l) => (l.wheel || l.track) && machineOf(b, b.items[l.items[0]]) === 0), radius = (l) => l.track?.r ?? l.radius;
  const wheels = all.filter((l) => l.topRpm > 0);
  if (!wheels.length) {
    b.driving = null;
    return;
  }
  const speed = Math.min(...wheels.map((l) => (l.topRpm / 9.549) * radius(l))) * 0.92;
  const tyre = (l) => b.items[l.track?.item ?? l.items.find((k) => b.items[k].kind === 'wheel') ?? l.items[0]];
  const grip = wheels.reduce((s, l) => s + (tyre(l).spec.grip ?? b.materials[tyre(l).material]?.grip ?? 0.6), 0) / wheels.length;
  const share = wheels.length / Math.max(wheels.length, all.length);
  b.driving = { speed, grip, share, stall: wheels.reduce((s, l) => s + Math.max(0, l.stallNm ?? 0) / radius(l), 0) };
}

/** Finished once the weight is known: push, and seconds to cover the first metres. */
export function finishDriving(b) {
  if (!b.driving) return null;
  const { grip, share, stall } = b.driving;
  const mass = Math.max(0.05, b.mass - b.items.reduce((s, i) => s + (machineOf(b, i) ? i.mass : 0), 0));
  const down = mass * 9.81 + b.items.reduce((s, i) => s + (i.spec.pullN ?? 0), 0);
  // What rests on a skid or a wedge does not press on the wheels, and drags besides
  const { drag = 0, onWheels = 1, lean = 0 } = b.stance ?? {};
  const rub = onWheels < 1 ? drag / ((1 - onWheels) * b.stance.weight) : 0;
  const net = (grip * onWheels - rub * (1 - onWheels)) / Math.max(0.2, 1 - lean * (grip + rub));
  const most = Math.max(0, Math.min(grip, net)) * down * share;
  const push = Math.max(0, Math.min(stall - drag, most));
  const speed = most > 0 && stall > drag ? b.driving.speed : 0;
  let v = 0;
  let x = 0;
  let t = 0;
  while (x < 2 && t < 10) {
    const force = Math.min(most + drag, stall * Math.max(0, 1 - v / b.driving.speed)) - drag;
    v += (force / mass) * 0.01;
    x += v * 0.01;
    t += 0.01;
  }
  return { speed, push, gripLimited: stall > most, grip, twoMetres: t < 10 ? t : null };
}

export { kg, and, cap, pullOf };
