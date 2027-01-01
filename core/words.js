// What a person calls the things on a robot. Ids are for whoever builds it; the page, the callouts and the
// pictures say 'left drive motor', 'weapon belt pulley' or 'signal wire to the drive controller'.
//
//   labelsOf(robot) → { items, links, wires, drives, pins }    texts by index, each unique within its list
//
// Bought things are named after what they do and where they sit, an agent's own parts after the id it gave them.
// A name is only as long as it takes to tell one thing from the next.

const PLACES = {
  l: { y: 'left' }, left: { y: 'left' }, r: { y: 'right' }, right: { y: 'right' }, f: { x: 'front' }, front: { x: 'front' },
  b: { x: 'back' }, back: { x: 'back' }, rear: { x: 'back' }, up: { z: 'upper' }, upper: { z: 'upper' }, top: { z: 'upper' },
  low: { z: 'lower' }, lower: { z: 'lower' }, bot: { z: 'lower' }, bottom: { z: 'lower' }, down: { z: 'lower' },
  m: { x: 'middle' }, mid: { x: 'middle' }, middle: { x: 'middle' }, in: { d: 'inner' }, inner: { d: 'inner' }, out: { d: 'outer' }, outer: { d: 'outer' },
};
const SIDES = { x: ['back', 'middle', 'front'], y: ['right', 'middle', 'left'], z: ['lower', 'middle', 'upper'] };
const AXES = ['x', 'y', 'z'];

// Short names builders use
const SHORT = {
  brg: 'bearing', pul: 'pulley', gm: 'gearmotor', mot: 'motor', esc: 'controller', rx: 'receiver', spr: 'spring', bat: 'battery', batt: 'battery',
  sup: 'support', brkt: 'bracket', mag: 'magnet', spk: 'sprocket', spkt: 'sprocket', wpn: 'weapon', arm: 'arm', chas: 'chassis', whl: 'wheel', mnt: 'mount', plt: 'plate',
};
// Names that say where a plate is and not what it is
const VAGUE = new Set(['side', 'front', 'back', 'rear', 'top', 'bottom', 'base', 'left', 'right', 'end', 'mid', 'middle', 'up', 'low', 'upper', 'lower', 'nose', 'tail']);

const made = new WeakMap();

export function labelsOf(robot) {
  if (!made.has(robot)) made.set(robot, nameAll(robot));
  return made.get(robot);
}

function nameAll(robot) {
  const r = { ...robot, roles: rolesOf(robot), centre: robot.min.map((x, k) => (x + robot.max[k]) / 2) };
  const items = settle(r, robot.items.map((item) => describeItem(r, item)));
  r.labels = items;
  const links = settle(r, robot.links.map((link) => describeLink(r, link)));
  r.linkLabels = links;
  return {
    items, links, wires: distinct(robot.circuit.wires.map((w) => wireWords(r, w))),
    drives: distinct(robot.drives.map((d) => driveWords(r, d))),
    pins: settle(r, robot.pins.map((p) => { const { noun, places, number } = idWords(p.id); return { base: noun, places, number, at: p.at.map((x) => x * 1000) }; })),
  };
}

// ---------------------------------------------------------------- what a link is there for

const driven = (robot, link) => robot.drives.some((d) => d.to === link.index && d.type !== 'spring');

// 'drive' for what carries it along, 'weapon' for the one other thing that is powered; with more of those, their own names.
function rolesOf(robot) {
  const walks = new Set(Object.values(robot.design.driver?.moves ?? {}).flatMap((m) => Object.keys(m ?? {})));
  const carries = (l) => l.wheel || walks.has(l.id);
  const powered = robot.links.filter((l) => l.index > 0 && !carries(l) && driven(robot, l));
  return robot.links.map((l) => {
    if (l.index === 0) return null;
    if (carries(l)) return 'drive';
    if (powered.length === 1 && powered[0] === l) return 'weapon';
    return linkNoun(robot, l);
  });
}

function linkNoun(robot, link) {
  const { noun, poor } = idWords(link.id);
  if (!poor) return noun;
  const heavy = heaviest(robot, link);
  return heavy ? idWords(heavy.id, heavy.kind === 'part' ? heavy.use : head(heavy.name)).noun : noun;
}

const heaviest = (robot, link) => link.items.map((k) => robot.items[k]).filter((i) => i && !i.sticker).sort((a, b) => b.mass - a.mass)[0];

// ---------------------------------------------------------------- ids as words

/**
 * 'hoof_rb3' → { noun: 'hoof', places: { x: 'back', y: 'right' }, number: '3', poor: false }
 * full: a longer name of the same thing (the part an item is made from): 'up_l' of part 'upright' is an upright.
 */
function idWords(id, full = '') {
  const bits = String(id).replace(/([a-z])([A-Z])/g, '$1_$2').replace(/([A-Za-z])(\d)/g, '$1_$2').replace(/(\d)([A-Za-z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const places = {};
  const numbers = [];
  const stem = [];
  bits.forEach((bit, k) => {
    if (/^\d+$/.test(bit)) { numbers.push(bit); return; }
    const place = placeOf(bit);
    const others = bits.some((o, n) => n !== k && !/^\d+$/.test(o) && !(n > k && placeOf(o)) && (n < k ? stem.length > 0 : o.length > 2));
    if (place && others) Object.assign(places, place);
    else stem.push(bit);
  });
  let words = stem.map((w) => SHORT[w] ?? w);
  const longer = String(full).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
  const last = words.at(-1) ?? '';
  const whole = longer.find((w) => w.length > last.length && last.length > 1 && w.startsWith(last));
  if (whole) words = [...words.slice(0, -1), whole];
  let poor = !words.length || words.every((w) => w.length < 3 || !/[aeiouy]/.test(w));
  if (poor && longer.length) { words = longer.filter((w) => !placeOf(w)); if (words.length) poor = false; }
  return { noun: words.join(' ') || String(id), places, number: numbers.length ? numbers.map(Number).join('.') : null, poor };
}

// 'l', 'rear', and the pairs: 'lf' and 'fl' are both the front left
function placeOf(bit) {
  if (PLACES[bit]) return PLACES[bit];
  if (!/^[lrfbm]{2}$/.test(bit)) return null;
  if (bit === 'rl' || bit === 'lr') return { x: 'back', y: 'left' };
  if (bit === 'rr') return { x: 'back', y: 'right' };
  const [a, c] = [...bit].map((k) => PLACES[k]);
  return Object.keys(a)[0] === Object.keys(c)[0] ? null : { ...a, ...c };
}

// ---------------------------------------------------------------- items

const head = (name) => String(name ?? '').split(/,|\d|\bfor\b/)[0].trim().toLowerCase();

/** { base, places, number, at (mm), turning: axis of the rotor it goes round with, or null } */
function describeItem(r, item) {
  const own = item.kind === 'part';
  const words = idWords(item.id, own ? item.use : head(item.name));
  const at = item.min.map((x, k) => (x + item.max[k]) / 2);
  const out = { id: item.id, places: words.places, number: words.number, at, turning: turningAxis(r, item.link) };
  if (own) return { ...out, base: partNoun(item, words) };
  const told = (KINDS[item.kind] ?? ((x, y, w) => w))(r, item, words.poor ? null : words.noun);
  const [base, where] = Array.isArray(told) ? told : [told, null];
  return { ...out, base: base ?? (head(item.name) || item.kind), at: where ?? at };
}

function partNoun(item, { noun }) {
  if (item.sticker) return /sticker|decal|logo|print/.test(noun) ? noun : `${noun} sticker`;
  if (!VAGUE.has(noun)) return noun;
  const [thin, wide] = [...item.max.map((x, k) => x - item.min[k])].sort((a, b) => a - b);
  return `${noun} ${item.process === 'cut' ? 'plate' : thin < 0.2 * wide ? 'panel' : 'piece'}`;
}

const withRole = (role, noun) => (role ? `${role} ${noun}` : noun);
const roleOf = (r, link) => r.roles[link] ?? null;
const fromHere = (r, item) => r.drives.filter((d) => d.from === item.index);
const common = (list) => (new Set(list).size === 1 ? list[0] : null);

// The link whose axle this is, or which turns on it
const axleFor = (r, item) => r.links.find((l) => l.axle?.shaft === item.index);
const bearingFor = (r, item) => r.links.find((l) => l.axle?.supports?.some((s) => s.item === item.index)) ?? (item.link > 0 ? r.links[item.link] : null);
const mover = (noun) => (r, item) => withRole(common(fromHere(r, item).map((d) => roleOf(r, d.to))), noun);

const through = (noun) => (r, item) => withRole(common(r.drives.filter((d) => d.use === item.index).map((d) => roleOf(r, d.to))), noun);

function onDrive(noun) {
  return (r, item, id) => {
    const drive = r.drives.find((d) => d.driver === item.index || d.driven === item.index);
    if (!drive) return id && id !== noun ? id : item.link > 0 ? withRole(roleOf(r, item.link), noun) : noun;
    const role = roleOf(r, drive.to);
    const first = drive.driver === item.index;
    switch (drive.type) {
      case 'winch': return withRole(role, 'winch drum');
      case 'worm': return withRole(role, first ? 'worm' : 'worm wheel');
      case 'rack': return withRole(role, first ? 'pinion' : 'rack');
      case 'gear': return withRole(role, first ? 'motor gear' : 'gear');
      default: return withRole(role, first ? `${drive.from === null ? 'jackshaft' : 'motor'} ${noun}` : `${drive.type} ${noun}`);
    }
  };
}

const KINDS = {
  motor: mover('motor'), gearmotor: mover('motor'), servo: mover('servo'), ram: mover('ram'), spring: mover('spring'),
  pulley: onDrive('pulley'), sprocket: onDrive('sprocket'), gear: onDrive('gear'),
  clutch: through('clutch'), brake: through('brake'),
  wheel: (r, item) => (r.links[item.link].wheel ? 'wheel' : withRole(roleOf(r, item.link), 'roller')),
  hub(r, item, id) {
    if (r.drives.some((d) => d.driver === item.index || d.driven === item.index)) return onDrive('hub')(r, item, id);
    return r.links[item.link].wheel ? 'wheel hub' : withRole(item.link > 0 ? roleOf(r, item.link) : null, 'hub');
  },
  shaft(r, item, id) {
    const link = axleFor(r, item);
    if (link) return withRole(link.wheel ? 'wheel' : roleOf(r, link.index), link.type === 'hinge' ? 'hinge pin' : 'axle');
    return id ?? 'shaft';
  },
  bearing(r, item) {
    const link = bearingFor(r, item);
    const noun = /^thrust/.test(item.use) ? 'thrust bearing' : /^bush/.test(item.use) ? 'bush' : 'bearing';
    return withRole(link?.wheel ? 'wheel' : link ? roleOf(r, link.index) : null, noun);
  },
  collar(r, item) {
    const shaft = item.joints.map((k) => r.joints[k]).map((j) => r.items[j.a === item.index ? j.b : j.a]).find((o) => o.kind === 'shaft' && axleFor(r, o));
    const link = shaft ? axleFor(r, shaft) : item.link > 0 ? r.links[item.link] : null;
    return withRole(link?.wheel ? 'wheel' : link ? roleOf(r, link.index) : null, 'collar');
  },
  // Named after what they feed, and placed there too: the left controller is the one of the left wheel
  esc(r, item) {
    const fed = Object.entries(r.circuit.feeds).filter(([, f]) => f.esc === item.index).map(([k]) => r.items[Number(k)]);
    if (!fed.length) return 'speed controller';
    const role = common(fed.flatMap((m) => r.drives.filter((d) => d.from === m.index).map((d) => roleOf(r, d.to))));
    const middle = [0, 1, 2].map((k) => fed.reduce((s, m) => s + (m.min[k] + m.max[k]) / 2, 0) / fed.length);
    return [role ? `${role} controller` : 'speed controller', middle];
  },
  battery(r, item) {
    const packs = r.items.filter((i) => i.kind === 'battery');
    const size = (i) => (i.spec.volts ?? 1) * (i.spec.Ah ?? i.mass);
    if (packs.every((p) => p === item || size(item) > 2 * size(p))) return 'main battery';
    return packs.some((p) => size(p) > 2 * size(item)) ? 'small battery' : 'battery';
  },
  receiver: () => 'receiver', fuse: () => 'fuse', light: () => 'power light', mcu: () => 'computer board', valve: () => 'gas valve', regulator: () => 'gas regulator',
  bec: (r, item) => `${item.spec.out ?? item.spec.volts ?? 5} V regulator`,
  switch: (r, item) => (/link/i.test(item.name) ? 'safety link' : 'safety switch'),
  tank: (r, item) => (/buffer/i.test(item.name) ? 'buffer tank' : 'gas bottle'),
  extra(r, item, id) {
    const latch = fromHere(r, item).find((d) => d.type === 'latch');
    return latch ? withRole(roleOf(r, latch.to), 'latch') : id;
  },
};

// Something on a weapon goes round with it, so front, back, up and down mean nothing there: only along its axis they do.
function turningAxis(r, index) {
  for (let k = index; k > 0; k = r.links[k].parent) if (r.links[k].type === 'spin' && !r.links[k].wheel) return r.links[k].axis;
  return null;
}

// ---------------------------------------------------------------- links, wires and drives

function describeLink(r, link) {
  const at = link.at.map((x) => x * 1000);
  const main = heaviest(r, link);
  if (link.index === 0) return { id: link.id, base: 'frame', places: {}, number: null, at, turning: null };
  const wheel = link.wheel && link.items.map((k) => r.items[k]).find((i) => i.kind === 'wheel');
  if (wheel || (link.wheel && main)) return { id: link.id, base: r.labels[(wheel ?? main).index], places: {}, number: null, at, turning: null };
  const { places, number } = idWords(link.id);
  return { id: link.id, base: linkNoun(r, link), places, number, at, turning: turningAxis(r, link.parent) };
}

const NEAR_PACK = new Set(['battery', 'switch', 'fuse', 'pdb']);

function wireWords(r, wire) {
  const [a, z] = [r.items[wire.from.item], r.items[wire.to.item]];
  const the = (item) => `the ${r.labels[item.index]}`;
  const pole = wire.kind === 'power' ? [wire.from, wire.to].map((e) => ['plus', 'minus'][e.pad] ?? null).find(Boolean) : null;
  const tail = pole ? `, ${pole}` : '';
  if (wire.kind === 'hose') return `${wire.of ?? 'gas'} hose from ${the(a)} to ${the(z)}`;
  if (wire.kind === 'signal') return signalWords(r, wire, a.kind === 'receiver' ? z : z.kind === 'receiver' ? a : z);
  // Away from the pack, whichever way round it was written down
  const back = NEAR_PACK.has(z.kind) && !NEAR_PACK.has(a.kind);
  const [from, to] = back || z.kind === 'battery' ? [z, a] : [a, z];
  if (wire.kind === 'phase') return `motor lead to ${the(/motor/.test(a.kind) ? a : z)}${tail}`;
  if (from.kind === 'battery') return `${r.items.filter((i) => i.kind === 'battery').length > 1 ? `lead from ${the(from)}` : 'main lead from the battery'}${to.kind === 'battery' ? ` to ${the(to)}` : ''}${tail}`;
  return `power lead to ${the(to)}${tail}`;
}

// One controller with several channels has several signal wires: each is for the motor it is about.
function signalWords(r, wire, to) {
  const same = r.circuit.wires.filter((w) => w.kind === 'signal' && [w.from.item, w.to.item].includes(to.index));
  const fed = Object.entries(r.circuit.feeds).filter(([, f]) => f.signal?.includes(wire.index)).map(([k]) => r.labels[Number(k)]);
  return same.length > 1 && fed.length === 1 ? `signal wire for the ${fed[0]}` : `signal wire to the ${r.labels[to.index]}`;
}

const DOES = { direct: 'drive', gear: 'gears', worm: 'worm drive', rack: 'rack and pinion' };

function driveWords(r, drive) {
  // A ram, a spring or a latch is the thing itself
  if (['ram', 'spring', 'latch'].includes(drive.type) && drive.from !== null) return r.labels[drive.from];
  const role = roleOf(r, drive.to);
  return withRole(role === 'weapon' ? role : r.linkLabels[drive.to], DOES[drive.type] ?? drive.type);
}

// ---------------------------------------------------------------- only as long as needed

/** Texts for a list of { base, places, number, at, turning }: what tells them apart is added where names coincide. */
function settle(r, list) {
  const groups = new Map();
  list.forEach((x, k) => groups.set(x.base, [...(groups.get(x.base) ?? []), k]));
  const out = [];
  for (const [base, group] of groups) {
    const mine = group.map((k) => list[k]);
    const words = mine.length === 1 ? [base] : tellApart(r, base, mine);
    group.forEach((k, n) => { out[k] = words[n]; });
  }
  return distinct(out);
}

function tellApart(r, base, list) {
  const asked = list.map((x) => placed(base, checked(r, x, list)));
  if (differ(asked)) return asked;
  const seen = list.length <= 12 && bySight(r, base, list);
  if (seen) return seen;
  const numbered = list.map((x, k) => (x.number ? `${asked[k]} ${x.number}` : asked[k]));
  if (differ(numbered)) return numbered;
  return list.map((x, k) => `${base} ${k + 1}`);
}

const differ = (words) => new Set(words).size === words.length;
const order = ({ z, x, y, d }) => [d, z, x, y].filter(Boolean).join(' ');
const placed = (base, places) => [order(places), base].filter(Boolean).join(' ');

// 'left' in an id is only repeated when the thing is on the left. Some count sides from the front.
function checked(r, item, list) {
  const out = { ...item.places };
  AXES.forEach((axis, k) => {
    if (!out[axis] || out[axis] === 'middle' || item.turning) return;
    const all = list.map((x) => x.at[k]);
    const middle = Math.min(...all) < r.centre[k] && Math.max(...all) > r.centre[k] && axis !== 'z' ? r.centre[k] : (Math.min(...all) + Math.max(...all)) / 2;
    const off = item.at[k] - middle;
    if (Math.abs(off) > 5) out[axis] = SIDES[axis][off > 0 ? 2 : 0];
  });
  return out;
}

// Left and right if that is enough, then front and back, then above and below, then two or three of them together.
function bySight(r, base, list) {
  for (const axes of [[1], [0], [2], [0, 1], [1, 2], [0, 2], [0, 1, 2]]) {
    if (axes.some((k) => list.some((x) => x.turning && Math.abs(x.turning[k]) < 0.7))) continue;
    const words = list.map(() => ({}));
    for (const k of axes) {
      const all = list.map((x) => x.at[k]);
      const [lo, hi] = [Math.min(...all), Math.max(...all)];
      if (hi - lo < 8) { words.length = 0; break; }
      const middle = k < 2 && lo < r.centre[k] && hi > r.centre[k] ? r.centre[k] : (lo + hi) / 2;
      all.forEach((v, n) => { words[n][AXES[k]] = SIDES[AXES[k]][Math.abs(v - middle) < 0.12 * (hi - lo) ? 1 : v > middle ? 2 : 0]; });
    }
    if (!words.length || words.some((w) => Object.values(w).filter((x) => x === 'middle').length > 1)) continue;
    const out = words.map((w) => placed(base, w));
    if (differ(out)) return out;
  }
  return null;
}

/** Last resort for two of the same name: counted. */
function distinct(words) {
  const all = new Map();
  for (const w of words) all.set(w, (all.get(w) ?? 0) + 1);
  const so = new Map();
  return words.map((w) => {
    if (all.get(w) < 2) return w;
    so.set(w, (so.get(w) ?? 0) + 1);
    return `${w}, ${so.get(w)} of ${all.get(w)}`;
  });
}
