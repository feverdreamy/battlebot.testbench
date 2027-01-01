// Finds what somebody means by "the left weapon bearing" and where to stand for "from below, on the left". Works on a compiled
// robot (core/robot.js). An id always wins; otherwise every word has to fit what a thing is called, what it is, or what it
// does on this machine, and words such as left and front choose among several.
import { listed } from './util.js';
import { viewsOf } from './pictures.js';

// ---- where to stand

const AROUND = [[/\bfront|ahead\b/, 0], [/\bleft\b/, 90], [/\b(behind|back|rear)\b/, 180], [/\bright\b/, -90]];
const BELOW = /\b(below|under|underneath|beneath|bottom)\b/, ABOVE = /\b(above|over|overhead|top)\b/;

// 'below' | 'the front left, a little above' | 'behind' | 'iso, top' | '30,20' → a list of views draw() understands
export function viewsFrom(given) {
  if (typeof given !== 'string' || /^[\s\d.,[\]-]*$/.test(given)) return viewsOf(given);
  const said = given.toLowerCase();
  if (/^\s*(iso|front|back|left|right|top|under)(\s*,\s*(iso|front|back|left|right|top|under))*\s*$/.test(said)) return viewsOf(said);
  const sides = AROUND.filter(([word]) => word.test(said)).map(([, az]) => az);
  const tilt = BELOW.test(said) ? -1 : ABOVE.test(said) ? 1 : 0;
  if (sides.length > 2 || (sides.length === 2 && Math.abs(sides[0] - sides[1]) === 180)) throw new Error(`"${given}" is two opposite sides at once. Say one, or give two views: "left, right".`);
  if (!sides.length) return tilt ? [tilt < 0 ? 'under' : 'top'] : viewsOf(given);
  if (sides.length === 1 && !tilt) return [['front', 'left', 'back', 'right'][[0, 90, 180, -90].indexOf(sides[0])]];
  const [a, b = a] = sides, middle = a === 180 && b === -90 ? -135 : (a + b) / 2;
  const little = /\b(little|bit|slightly)\b/.test(said);
  return [[middle, tilt * (little ? 15 : 35) || 12]];
}

// 'the left weapon bearing from below' → { what: 'the left weapon bearing', from: 'below' }
export function splitPlace(said) {
  const m = /^(.*?)[,\s]*\b(?:as )?(?:seen |viewed |looking )?from (?:the )?([^]*)$/i.exec(String(said ?? '').trim());
  if (m && m[1].trim()) return { what: m[1].trim(), from: m[2].trim() };
  if (m) return { what: '', from: m[2].trim() };
  return { what: String(said ?? '').trim(), from: null };
}

// ---- what things are called

const KINDS = {
  bearing: ['bearing'], motor: ['motor', 'gearmotor', 'servo'], gearmotor: ['gearmotor'], servo: ['servo'], wheel: ['wheel'], tyre: ['wheel'], tire: ['wheel'],
  battery: ['battery'], pack: ['battery'], cells: ['battery'], lipo: ['battery'], controller: ['esc'], esc: ['esc'], receiver: ['receiver'], radio: ['receiver'],
  switch: ['switch'], link: ['switch'], kill: ['switch'], pulley: ['pulley'], gear: ['gear'], sprocket: ['sprocket'], shaft: ['shaft'], axle: ['shaft'], hub: ['hub'],
  collar: ['collar'], clutch: ['clutch'], brake: ['brake'], spring: ['spring'], ram: ['ram'], cylinder: ['ram'], piston: ['ram'], tank: ['tank'], bottle: ['tank'], valve: ['valve'], regulator: ['regulator'],
  fuse: ['fuse'], light: ['light'], lamp: ['light'], led: ['light'], mount: ['mount'], electronics: ['esc', 'receiver', 'bec', 'switch', 'fuse', 'pdb', 'extra'], armour: ['part'], armor: ['part'], part: ['part'],
};
const EMPTY = new Set(['the', 'a', 'an', 'my', 'its', 'of', 'on', 'at', 'in', 'and', 'with', 'to', 'for', 'one', 'side', 'end', 'robot', "robot's", 'where', 'is', 'it', 'that', 'by', 'near', 'around', 'up', 'close']);
const WIRES = /^(wire|wires|lead|leads|cable|cables|wiring)$/, ENDS = /^(solder|soldering|soldered|joined|wired|joint|joints|connector|connectors|plug|plugs|connection|connections|terminal|terminals)$/, BOLTS = /^(bolt|bolts|screw|screws|fastener|fasteners)$/;
const LOOPS = /^(belt|belts|chain|chains)$/;
const SIDES = {
  left: [1, 1], right: [1, -1], front: [0, 1], back: [0, -1], rear: [0, -1], top: [2, 1], upper: [2, 1], bottom: [2, -1], lower: [2, -1],
};
const SHORT = { left: ['l', 'lh', 'fl', 'bl', 'rl', 'lf', 'lb'], right: ['r', 'rh', 'fr', 'br', 'rr', 'rf', 'rb'], front: ['f', 'fl', 'fr', 'lf', 'rf'], back: ['b', 'bl', 'br', 'rear'], rear: ['r', 'b', 'back', 'rl', 'rr'], top: ['t', 'up'], bottom: ['b', 'low'] };

const wordsOf = (text) => String(text ?? '').toLowerCase().split(/[^a-z0-9.]+|_/).filter(Boolean);
const singular = (word) => (word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word);

// What every item does on this machine: 'weapon' for what moves and is no wheel, with all that holds and drives it; 'drive' likewise
function rolesOf(robot) {
  const roles = robot.items.map(() => new Set()), add = (index, role) => { if (roles[index]) roles[index].add(role); };
  for (const link of robot.links) {
    if (link.type === 'frame') {
      for (const i of link.items) add(i, 'frame');
      continue;
    }
    const under = (l) => (l.type === 'frame' ? null : l.wheel ? 'drive' : 'weapon');
    const role = under(link), own = [...link.items, link.axle?.shaft, ...(link.axle?.supports ?? []).map((s) => s.item), ...(link.drives ?? []).flatMap((d) => [robot.drives[d]?.from, robot.drives[d]?.driver, robot.drives[d]?.driven])];
    for (const i of own) {
      add(i, role);
      if (role === 'weapon') for (const word of wordsOf(link.id)) add(i, word);
    }
  }
  // a controller belongs to what the motors on it do
  for (const { from, to } of robot.circuit?.wires ?? []) {
    for (const [a, b] of [[from.item, to.item], [to.item, from.item]]) {
      if (robot.items[a]?.kind === 'esc' && /motor/.test(robot.items[b]?.kind ?? '')) for (const role of roles[b]) add(a, role);
    }
  }
  return roles;
}

function called(robot, item, roles) {
  const { design } = robot, part = design?.parts?.[item.use];
  const words = new Set([...wordsOf(item.id), ...wordsOf(item.use), ...wordsOf(item.name), ...wordsOf(item.material), item.kind, ...roles[item.index ?? robot.items.indexOf(item)] ?? []]);
  if (part) for (const word of ['part', { cut: 'plate', print: 'printed', mill: 'block' }[item.process]]) if (word) words.add(word);
  for (const word of [...words]) words.add(singular(word));
  return words;
}

function fits(word, words, kind) {
  if (words.has(word) || words.has(singular(word))) return true;
  if ((KINDS[word] ?? KINDS[singular(word)])?.includes(kind)) return true;
  return word.length > 3 && [...words].some((w) => w.length > 3 && (w.startsWith(singular(word)) || word.startsWith(w)));
}

// ---- finding it

// → { ids, box, say } with the ids of items, wires and loops, or null when nothing here is called that
export function findPlace(robot, said) {
  const word = String(said ?? '').trim();
  if (!word || /^(robot|all|everything|the (whole )?(robot|machine|thing)|(the )?whole (robot|machine|thing)|machine|me)$/i.test(word)) return { ids: null, box: null, say: robot.name || 'the robot' };
  return byPoint(robot, word) ?? byId(robot, word) ?? byLook(robot, word) ?? between(robot, word) ?? byWords(robot, word);
}

// Things for looks (robot.looks: { id, of, use, at, size }) have a place, but are no items
const wornOf = (robot) => robot.looks ?? [];
const boxOfWorn = ({ at, size }) => round(at, Math.max(8, ...[size ?? 30].flat().map(Number).filter(Number.isFinite)) / 2);
function byLook(robot, word) {
  const key = wordsOf(word).join(' '), found = wornOf(robot).filter((l) => l.at && [l.id, l.of, l.use].some((name) => wordsOf(name).join(' ') === key));
  return found.length ? { ids: found.map((l) => l.id), box: null, say: listed([...new Set(found.map((l) => l.id))]) } : null;
}

const round = (box, r) => ({ min: box.map((n) => n - r), max: box.map((n) => n + r) });

function byPoint(robot, word) {
  if (!/^\[?\s*-?[\d.]+(\s*,\s*|\s+)-?[\d.]+(\s*,\s*|\s+)-?[\d.]+\s*\]?$/.test(word)) return null;
  const at = word.replace(/[[\]]/g, '').split(/[\s,]+/).filter(Boolean).map(Number);
  const near = robot.items.filter((i) => !i.sticker && gapTo(boxOf(i), at) < 25).sort((a, b) => gapTo(boxOf(a), at) - gapTo(boxOf(b), at)).slice(0, 5);
  return { ids: near.map((i) => i.id), box: round(at, 25), say: `the place at [${at.join(', ')}]` };
}

const wiresOf = (robot) => robot.circuit?.wires ?? [];
const loopsOf = (robot) => robot.drives.filter((d) => d.plane && ['belt', 'chain'].includes(d.type));

function byId(robot, word) {
  const bare = word.replace(/^the /i, ''), is = (thing) => thing.id === word || thing.id === bare;
  const item = robot.items.find(is);
  if (item) return place([item.id], item.id);
  const wire = wiresOf(robot).find(is);
  if (wire) return place([wire.id], `the wire ${wire.id}`);
  const link = robot.links.find((l) => is(l) && l.type !== 'frame');
  if (link) return place(link.items.map((i) => robot.items[i].id), `all that moves with ${link.id}`);
  const drive = robot.drives.find(is);
  if (drive) return place([drive.from, drive.driver, drive.driven].filter((i) => robot.items[i]).map((i) => robot.items[i].id).concat(drive.plane ? [drive.id] : []), `the drive ${drive.id}`);
  const used = robot.items.filter((i) => i.use === bare);
  if (used.length) return place(used.map((i) => i.id), bare);
  const port = /^(\S+)\.([\w+-]+)$/.exec(bare), owner = port && robot.items.find((i) => i.id === port[1]);
  if (!owner) return null;
  const end = wiresOf(robot).flatMap((w) => ['from', 'to'].map((k, n) => ({ ...w[k], at: w.ends?.[n]?.at, wire: w.id }))).find((e) => robot.items[e.item]?.id === owner.id && e.port === port[2].replace(/[+-]$/, ''));
  if (end?.at) return { ids: [owner.id, end.wire], box: round(end.at, 14), say: `${bare}, where ${end.wire} is joined on` };
  return place([owner.id], `${owner.id} (nothing is joined to a port ${port[2]} on it)`);
}

const place = (ids, say) => ({ ids: [...new Set(ids)], box: null, say });

// 'between disc and cheek_l', 'the joint of side_l and base': the bolts or the seam that hold the two together
function between(robot, word) {
  const m = /^(?:the )?(?:(?:place|gap|joint|bolts?|seam|weld)s? )?(?:between |of |that hold )(.+?) (?:and|to|with) (.+)$/i.exec(word);
  if (!m) return null;
  const [a, b] = [m[1], m[2]].map((one) => findPlace(robot, one)).map((p) => p?.ids?.map((id) => robot.items.findIndex((i) => i.id === id)).filter((i) => i >= 0) ?? []);
  const joint = robot.joints.find((j) => (a.includes(j.a) && b.includes(j.b)) || (a.includes(j.b) && b.includes(j.a)));
  const ids = [...a, ...b].map((i) => robot.items[i].id);
  if (!ids.length) return null;
  const spots = joint ? [...(joint.bolts ?? []).map((x) => x.at), joint.at].filter(Boolean) : [];
  if (!spots.length) return { ids, box: null, say: `${listed(ids)} (nothing holds them together directly)` };
  const box = { min: [0, 1, 2].map((k) => Math.min(...spots.map((s) => s[k])) - 8), max: [0, 1, 2].map((k) => Math.max(...spots.map((s) => s[k])) + 8) };
  return { ids, box, say: `the joint between ${robot.items[joint.a].id} and ${robot.items[joint.b].id} (${joint.type}${joint.n ? `, ${joint.n} x ${joint.size}` : ''})` };
}

function byWords(robot, said) {
  const roles = rolesOf(robot);
  const named = robot.items.map((item) => ({ item, words: called(robot, item, roles) }));
  const all = wordsOf(said).filter((w) => !EMPTY.has(w) || (w === 'side' && named.some(({ words }) => words.has('side'))));
  const sides = all.filter((w) => SIDES[w]), about = all.filter((w) => !SIDES[w]);
  const things = about.filter((w) => !WIRES.test(w) && !ENDS.test(w) && !BOLTS.test(w));
  const wantsWire = about.some((w) => WIRES.test(w)), wantsEnd = about.some((w) => ENDS.test(w)), wantsBolt = about.some((w) => BOLTS.test(w));

  if (things.some((w) => LOOPS.test(w))) {
    const rest = things.filter((w) => !LOOPS.test(w)), loops = loopsOf(robot).filter((d) => !rest.length || rest.every((w) => [d.driver, d.driven, d.from].some((i) => robot.items[i] && fits(w, called(robot, robot.items[i], roles), robot.items[i].kind))));
    if (loops.length) return place(loops.flatMap((d) => [d.id, robot.items[d.driver]?.id, robot.items[d.driven]?.id]).filter(Boolean), `the ${loops[0].type} of ${listed(loops.map((d) => d.id))}`);
  }
  let found = things.length ? named.filter(({ item, words }) => things.every((w) => fits(w, words, item.kind))).map((n) => n.item) : wantsWire || wantsEnd ? [] : named.map((n) => n.item);
  if (!found.length && things.length && !wantsWire) found = best(named, things);
  if (sides.length && found.length > 1) found = onThe(sides, found, roles, robot);
  if (wantsWire || wantsEnd) return ofWires(robot, found, things, wantsEnd);
  if (!found.length || (!things.length && !sides.length)) return null;
  if (wantsBolt) return ofBolts(robot, found) ?? place(found.map((i) => i.id), `${listed(found.map((i) => i.id))} (no bolts in it)`);
  return place(found.map((i) => i.id), listed(found.map((i) => i.id)));
}

// Nothing has all of the words: what has more than half of them
function best(named, things) {
  const scored = named.map(({ item, words }) => ({ item, n: things.filter((w) => fits(w, words, item.kind)).length }));
  const most = Math.max(0, ...scored.map((s) => s.n));
  return most > things.length / 2 ? scored.filter((s) => s.n === most).map((s) => s.item) : [];
}

// Those on the left, at the front …: by what they are called, otherwise by where they are among the others
function onThe(sides, found) {
  let left = found;
  for (const side of sides) {
    const byName = left.filter((i) => wordsOf(i.id).some((w) => w === side || SHORT[side]?.includes(w)));
    const [axis, way] = SIDES[side], at = (i) => i.com[axis] * way;
    const low = Math.min(...left.map(at)), high = Math.max(...left.map(at));
    if (high - low < 4) { if (byName.length) left = byName; continue; }
    const there = left.filter((i) => at(i) > (low + high) / 2);
    const both = byName.filter((i) => there.includes(i));
    left = both.length ? both : there;
  }
  return left;
}

function ofWires(robot, items, things, ends) {
  const own = new Set(items.map((i) => robot.items.indexOf(i)));
  const wires = wiresOf(robot).filter((w) => (items.length ? own.has(w.from.item) || own.has(w.to.item) : !things.length || things.every((t) => wordsOf(w.id).some((x) => x === t || x === singular(t)))));
  if (!wires.length) return null;
  if (!ends) return place(wires.map((w) => w.id), `the wire${wires.length > 1 ? 's' : ''} ${listed(wires.map((w) => w.id))}`);
  const spots = wires.flatMap((w) => [w.from, w.to].map((e, n) => ({ item: e.item, at: w.ends?.[n]?.at }))).filter((s) => s.at && (!items.length || own.has(s.item))).map((s) => s.at);
  if (!spots.length) return place(wires.map((w) => w.id), listed(wires.map((w) => w.id)));
  const box = { min: [0, 1, 2].map((k) => Math.min(...spots.map((s) => s[k])) - 9), max: [0, 1, 2].map((k) => Math.max(...spots.map((s) => s[k])) + 9) };
  return { ids: [...items.map((i) => i.id), ...wires.map((w) => w.id)], box, say: `where ${listed(wires.map((w) => w.id))} ${wires.length > 1 ? 'are' : 'is'} joined${items.length ? ` to ${listed(items.map((i) => i.id))}` : ''}` };
}

function ofBolts(robot, items) {
  const own = new Set(items.map((i) => robot.items.indexOf(i)));
  const joints = robot.joints.filter((j) => j.bolts?.length && (own.has(j.a) || own.has(j.b)));
  const spots = joints.flatMap((j) => j.bolts.map((b) => b.at));
  if (!spots.length) return null;
  const box = { min: [0, 1, 2].map((k) => Math.min(...spots.map((s) => s[k])) - 8), max: [0, 1, 2].map((k) => Math.max(...spots.map((s) => s[k])) + 8) };
  return { ids: items.map((i) => i.id), box, say: `the bolts of ${listed(items.map((i) => i.id))}: ${joints.map((j) => `${j.n ?? j.bolts.length} x ${j.size}`).join(', ')}` };
}

// ---- small things

export function boxOf(item) {
  if (item.solid?.boundingBox) return item.solid.boundingBox();
  const { v } = item.mesh, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) { min[i % 3] = Math.min(min[i % 3], v[i]); max[i % 3] = Math.max(max[i % 3], v[i]); }
  return { min, max };
}

const gapTo = (box, p) => Math.hypot(...p.map((n, k) => Math.max(0, box.min[k] - n, n - box.max[k])));

// The box round several things, wires included, in the robot frame at rest
export function boxRound(robot, ids) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const grow = (p) => p.forEach((n, k) => { min[k] = Math.min(min[k], n); max[k] = Math.max(max[k], n); });
  for (const id of ids) {
    const item = robot.items.find((i) => i.id === id);
    if (item) { const box = boxOf(item); grow(box.min); grow(box.max); continue; }
    const path = wiresOf(robot).find((w) => w.id === id)?.path ?? loopsOf(robot).find((d) => d.id === id)?.plane.path;
    path?.forEach(grow);
    for (const worn of wornOf(robot)) if (worn.at && (worn.id === id || worn.of === id)) { const box = boxOfWorn(worn); grow(box.min); grow(box.max); }
  }
  return Number.isFinite(min[0]) ? { min, max } : null;
}
