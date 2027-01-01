// What somebody sees who looks at a place on a robot: a picture from where it shows best, with what matters outlined and named,
// or the same in words and letters for those who can't take in pictures. Runs in a workshop thread (worker.js).
import { changeOf } from './change.js';
import { measure } from './measure.js';
import { boxOf, boxRound, viewsFrom } from './places.js';
import { listed } from './util.js';

// Where people stand when they want to see something: a little above, all the way round, then straight on, then from below
const STANDS = [[-52, 28], [-20, 30], [35, 28], [90, 25], [145, 28], [-145, 28], [-90, 25], [0, 8], [90, 5], [-90, 5], 'top', 'under', [35, -30], [-52, -30], [145, -30]];
const HIDDEN = 0.22;           // less than this of it shows from anywhere: look through the parts in front of it
const MOST_NAMES = 9;

const byId = (list) => new Map((list ?? []).map((one) => [one.id, one]));

// ---- how much is new since somebody last looked

const WEIGHS = { items: 1, looks: 1, links: 0.8, drives: 0.8, wires: 0.6, pins: 0.6 };
const PART = 3, PAINT = 2, MOVED = 0.6, GONE = 0.4;

// 1 is a component more on the robot. → { weight, ids: what is new or different on the robot, gone: what was on it }
export function differs(before, after) {
  if (!before) return { weight: after.items.length ? 99 : 0, ids: after.items.map((i) => i.id), gone: [] };
  const ids = new Set(), gone = [];
  let weight = 0;
  for (const [key, each] of Object.entries(WEIGHS)) {
    const list = (design) => (Array.isArray(design[key]) ? byId(design[key]) : new Map(Object.entries(design[key] ?? {})));
    const old = list(before), now = list(after);
    for (const [id, thing] of now) {
      if (JSON.stringify(old.get(id)) === JSON.stringify(thing)) continue;
      weight += old.has(id) ? each * MOVED : each;
      ids.add(id);
    }
    for (const id of old.keys()) if (!now.has(id)) { weight += GONE; gone.push(id); }
  }
  for (const [id, part] of Object.entries(after.parts ?? {})) {
    if (JSON.stringify(before.parts?.[id]) === JSON.stringify(part)) continue;
    const used = after.items.filter((i) => i.use === id);
    if (!used.length || !before.parts?.[id]) continue;          // a new part was seen when it was made; on the robot it counts as an item
    weight += PART;
    for (const item of used) ids.add(item.id);
  }
  if (JSON.stringify(before.paint) !== JSON.stringify(after.paint)) weight += PAINT;
  return { weight, ids: [...ids], gone };
}

// After a change: a look at what is new, if that is enough by now. glance: { since: the design last seen, limit, show, words }
// before: the robot as it was, to show the place where something has been taken away. → { picture, sight, saw } or {}
export function afterChange(core, robot, glance, before = null) {
  if (!glance || !robot.items.length || glance.show === false) return {};
  const { weight, ids, gone } = differs(glance.since, robot.design);
  if (weight < (glance.show ? 0 : glance.limit)) return {};
  const hole = !ids.length && before && boxRound(before, gone);
  const place = hole ? { box: hole, say: `Where ${listed(gone, 4)} ${gone.length > 1 ? 'were' : 'was'}` } : { ids };
  const all = ids.length > robot.items.length * 0.8;          // nothing on it is old, so nothing needs pointing out
  return { ...look(core, robot, all ? { words: glance.words } : { ...place, fresh: true, words: glance.words }), saw: true };
}

// ---- looking at a place

// ids or box: what is meant; none of both is the whole robot. from: views, or none for the best one. near: mm across the
// picture. fresh: what is new, for the wording. → { picture, sight }
export function look(core, robot, { ids = null, box = null, from = null, near = null, xray = false, fresh = false, words = false, say = null, poses, against, labels = true, ...more }) {
  const place = whereIs(robot, { ids, box, near });
  const scene = { poses, against, ...(against ? { fit: more.fit } : {}) };
  const stand = place.whole ? { view: from?.[0] ?? 'iso', shows: 1, xray } : standpoint(core, robot, { place, from, xray, scene });
  const options = { ...more, ...scene, xray: stand.xray, view: stand.view, ...(place.whole ? {} : { focus: place.focus }) };
  const seen = core.sight(robot, { ...options, w: 320, h: 240, mark: place.mark, map: words });
  const sight = lines(
    `${say ?? (place.whole ? (robot.name || 'The robot') : fresh ? `What is new: ${listed(place.names, 8)}` : listed(place.names, 8))}, seen ${whereFrom(stand.view)}${stand.xray && !xray ? ', through the parts in front of it' : ''}.`,
    hiddenLines(seen, place, stand, from),
  );
  if (words) return { sight: lines(sight, letters(seen, robot, place), figures(core, robot, place)) };
  const names = labels === false ? false : place.whole ? true : [...new Set([...place.mark, ...largest(seen, place.mark)])];
  const pointed = !place.whole || fresh, ring = pointed && !place.mark.length ? place.box : null;
  const picture = core.draw(robot, { ...options, w: 1000, h: 720, labels: names, mark: pointed ? place.mark : [], ring, overview: !place.whole });
  const legend = place.mark.length ? 'It is outlined in magenta, dotted where something is in front of it.' : ring ? 'The place has a dashed ring round it.' : null;
  return { picture, sight: lines(sight, pointed ? legend : null) };
}

const lines = (...parts) => parts.flat().filter(Boolean).join('\n');

// The place in mm, and whether it is as good as the whole robot
function whereIs(robot, { ids, box, near }) {
  const known = new Set([...robot.items.map((i) => i.id), ...(robot.circuit?.wires ?? []).map((w) => w.id), ...robot.drives.map((d) => d.id)]);
  const mark = (ids ?? []).filter((id) => known.has(id)), worn = new Set((robot.looks ?? []).flatMap((l) => [l.id, l.of]));
  const names = (ids ?? []).filter((id) => known.has(id) || worn.has(id));         // what is for looks only has a place and no outline
  const at = box ?? (names.length ? boxRound(robot, names) : null);
  if (!at) return { whole: true, mark, names };
  const large = Math.max(...at.max.map((n, k) => n - at.min[k])), all = Math.max(...robot.size);
  if (!near && large > all * 0.7) return { whole: true, mark, names, box: at };
  if (near) {
    const half = Math.min(2000, Math.max(8, Number(near) || 0)) / 2, middle = at.min.map((n, k) => (n + at.max[k]) / 2);
    return { mark, names, box: at, focus: { box: { min: middle.map((n) => n - half), max: middle.map((n) => n + half) }, grow: 1, least: 1 } };
  }
  return { mark, names, box: at, focus: { box: at, grow: 1.5, least: 60 } };
}

// From where most of it shows. Somebody who says where to stand gets that, even if it shows little
function standpoint(core, robot, { place, from, xray, scene }) {
  if (from) return { view: from[0], xray };
  if (!place.mark.length) return { view: outside(robot, place.box), xray };
  const views = core.sight(robot, { views: STANDS, w: 110, h: 80, mark: place.mark, focus: place.focus, xray, poses: scene.poses });
  const most = new Map();
  for (const view of views) for (const [id, { whole }] of view.marked) most.set(id, Math.max(most.get(id) ?? 0, whole));
  const score = (view) => place.mark.reduce((sum, id) => sum + (view.marked.get(id)?.n ?? 0) / Math.max(12, most.get(id) ?? 0), 0) / place.mark.length;
  const best = views.map((view, k) => ({ view: view.view, shows: score(view) - k * 0.004 })).sort((a, b) => b.shows - a.shows)[0];
  return best.shows < HIDDEN ? { view: 'iso', xray: true, shows: best.shows } : { ...best, xray };
}

// From the side of the robot that a place is on, a little above
function outside(robot, box) {
  if (!box) return 'iso';
  const [x, y] = [0, 1].map((k) => (box.min[k] + box.max[k]) / 2 - (robot.min[k] + robot.max[k]) / 2);
  if (Math.hypot(x, y) < Math.max(...robot.size) * 0.12) return 'iso';
  return [Math.round((Math.atan2(y, x) * 180) / Math.PI), 28];
}

// What of it is hidden, and by what
function hiddenLines(seen, place, stand, from) {
  if (stand.xray) return [];
  const out = [];
  for (const id of place.mark.slice(0, 6)) {
    const at = seen.marked.get(id);
    if (!at) { if (from) out.push(`${id} is not in this view.`); continue; }
    const shows = at.n / at.whole;
    if (shows > 0.6) continue;
    const [front] = [...at.by].sort((a, b) => b[1] - a[1]);
    out.push(`${id} is ${shows < 0.03 ? 'hidden' : shows < 0.35 ? 'mostly hidden' : 'half hidden'} behind ${front?.[0] ?? 'something'} from here.`);
  }
  if (out.length && from) out.push('Another side, "xray": true or "section" shows more.');
  return out;
}

const largest = (seen, mark) => [...seen.ids].filter(([id, s]) => !mark.includes(id) && s.n > seen.pixels / 220).sort((a, b) => b[1].n - a[1].n).slice(0, Math.max(0, MOST_NAMES - mark.length)).map(([id]) => id);

// ---- where one stands, in words

const NAMED = {
  front: 'from the front', back: 'from behind', left: 'from the left', right: 'from the right', top: 'from straight above, its front to the right',
  under: 'from straight below, its front to the right', iso: 'from the front right, from above',
};

export function whereFrom(view) {
  if (typeof view === 'string') return NAMED[view] ?? view;
  const [az, el] = view, round = ((((az + 180) % 360) + 360) % 360) - 180;
  if (Math.abs(el) > 80) return NAMED[el > 0 ? 'top' : 'under'];
  const across = Math.abs(round) < 22 ? 'the front' : Math.abs(round) > 158 ? 'behind' : `${Math.abs(round) < 68 ? 'the front ' : Math.abs(round) > 112 ? 'the back ' : 'the '}${round > 0 ? 'left' : 'right'}`;
  const height = Math.abs(el) < 3 ? '' : `, ${Math.abs(el) < 16 ? 'a little ' : ''}from ${el > 0 ? 'above' : 'below'}`;
  return `from ${across}${height}`;
}

// ---- in letters: a drawing for those who read it as text

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const CELL = [5, 10];         // pixels of sight() in one letter, which is about twice as high as it is wide

function letters(seen, robot, place) {
  const w = 320, h = 240, cols = w / CELL[0], rows = h / CELL[1], letter = new Map();
  const order = [...place.mark, ...[...seen.ids].sort((a, b) => b[1].n - a[1].n).map(([id]) => id).filter((id) => !place.mark.includes(id))];
  for (const id of order.slice(0, 30)) if (seen.ids.has(id)) letter.set(id, ALPHABET[letter.size]);
  const grid = Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_unused, col) => {
    const count = new Map();
    for (let y = row * CELL[1]; y < (row + 1) * CELL[1]; y++) {
      for (let x = col * CELL[0]; x < (col + 1) * CELL[0]; x++) {
        const id = seen.map[y * w + x];
        count.set(id, (count.get(id) ?? 0) + 1);
      }
    }
    const [id] = [...count].sort((a, b) => b[1] - a[1])[0];
    return id === null ? '.' : letter.get(id) ?? '+';
  }));
  const used = (line) => line.some((c) => c !== '.');
  const first = grid.findIndex(used), last = grid.findLastIndex(used);
  if (first < 0) return null;
  const columns = grid[0].map((_, k) => used(grid.map((line) => line[k])));
  const from = columns.indexOf(true), to = columns.lastIndexOf(true);
  const drawn = grid.slice(first, last + 1).map((line) => `   ${line.slice(from, to + 1).join('')}`);
  const named = [...letter].map(([id, l]) => `${l} ${id}`).join(', ');
  return [`One letter is ${round1(seen.mm * CELL[0])} mm wide and ${round1(seen.mm * CELL[1])} mm high.`, ...drawn, `   ${named}`];
}

const round1 = (n) => Math.round(n * 10) / 10;

// Sizes, places and what touches, of what it is about
function figures(core, robot, place) {
  const items = place.mark.map((id) => robot.items.find((i) => i.id === id)).filter(Boolean).slice(0, 4);
  return items.map((item) => {
    const holes = item.solid?.genus?.() ?? 0, box = boxOf(item), volume = item.solid?.volume?.() ?? 0;
    const full = volume / box.max.reduce((n, m, k) => n * Math.max(0.01, m - box.min[k]), 1);
    const shape = item.process && volume ? `  fills ${Math.round(full * 100)}% of its box, ${holes > 0 ? `${holes} hole${holes > 1 ? 's' : ''} right through` : 'no hole right through'}` : null;
    return lines(measure(robot, item.id, undefined, core).text, shape);
  });
}

// ---- somebody else's machine, in letters: its outline and its size, and not one name of what it is made of

export function fromOutside(core, robot, view) {
  const seen = core.sight(robot, { view, w: 320, h: 240, map: true }), whole = { ...seen, map: seen.map.map((id) => (id === null ? null : 'it')), ids: new Map([['it', { n: 1 }]]) };
  const drawn = letters(whole, null, { mark: ['it'] });
  return drawn && lines(`Seen ${whereFrom(view)}. ${robot.size.map((mm) => Math.round(mm)).join(' x ')} mm in all.`, drawn.slice(0, -1));
}

// ---- a part by itself, in letters

export function partInWords(core, made) {
  return made.slice(0, 3).map((one) => {
    const pieces = [{ mesh: one.mesh, id: one.id }], flat = one.size && one.size[2] <= Math.min(one.size[0], one.size[1]);
    const seen = core.sight(pieces, { view: flat ? 'top' : 'left', w: 320, h: 240, map: true });
    const drawn = letters(seen, null, { mark: [one.id] });
    return drawn && lines(`${one.id}, ${flat ? 'from above, its +X to the right' : 'from its +Y side'}:`, drawn.slice(0, -1));
  }).filter(Boolean).join('\n');
}

// ---- moments of a test, in words

export function strip(robot, frames, other) {
  if (!frames?.length) return '';
  const most = 6, picked = frames.length <= most ? frames : Array.from({ length: most }, (_, i) => frames[Math.round((i * (frames.length - 1)) / (most - 1))]);
  const at = (poses) => { const p = Array.isArray(poses) ? poses[0] : poses && Object.values(poses)[0]; return Array.isArray(p) ? p : p?.pose ?? null; };
  const stands = ([x, y, z, qx, qy, qz, qw]) => {
    const up = 1 - 2 * (qx * qx + qy * qy), way = Math.round((Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz)) * 180) / Math.PI);
    return `at [${x.toFixed(2)}, ${y.toFixed(2)}] m, facing ${way}°${z > 0.12 ? `, ${z.toFixed(2)} m up` : ''}${up > 0.8 ? '' : up < -0.6 ? ', on its back' : ', tipped over'}`;
  };
  const told = picked.map((frame) => {
    const me = at(frame.poses), foe = other && at(frame.against);
    if (!me) return null;
    return `   ${Number(frame.t).toFixed(1)} s: ${stands(me)}${foe ? `; the other ${stands(foe)}, ${Math.hypot(foe[0] - me[0], foe[1] - me[1]).toFixed(2)} m away` : ''}`;
  }).filter(Boolean);
  return told.length ? lines('The moments of the film, in words:', told) : '';
}

export { viewsFrom, changeOf };
