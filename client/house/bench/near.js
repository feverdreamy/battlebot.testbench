// What there is to do at this bench right now while the agent thinks, or while it reads, measures or looks at something: can(way) finds
// the metal for it, or the page, and says what the crew has to do. null: there is nothing to do that with, and then nobody does it.
// The ways are those of client/stage/idle.js.
import { Quaternion, Vector3 } from 'three';
import { COMPONENTS } from '../../../core/catalog.js';
import { manualAt, palmOn } from '../../crew/acts-near.js';
import { card, plan, program } from '../../crew/pages.js';
import { portrait } from './portrait.js';
import { HOME, MAT, TOP } from './floor.js';
import { edgesOf, outlineOf } from './metal.js';
import { touches } from '../../stage/pace.js';

const M = 0.001, APART = 0.11, LINES = 2600;                                          // m between the two hands; lines of a drawing at most
const CALLIPER = [0.012, 0.105], a = new Vector3();
const mix = (list, turn) => (list.length ? list[turn % list.length] : null);
const nameOf = ({ of }) => (of.label ?? of.id ?? '').replaceAll('_', ' ');             // a hose or a sheet of metal on a tray has none

export function nearby(bench, { world, covered, leaning, swept, points }) {
  const { metal, standing, seen, stage, props } = bench, { shown } = stage;
  const owner = () => bench.worker('you').figure, recOf = (id) => seen.of(`item:${id}`) ?? seen.of(`loose:${id}`);
  const onRobot = (rec) => rec?.thing?.at === 'robot' && rec.thing.kind === 'item';
  let flat = { version: -1, list: [] };
  const flats = () => (flat.version === shown.version && !standing.busy ? flat : (flat = { version: shown.version, list: metal.flats().filter(roomForPalm) })).list;
  // not down between two walls: the fingers would go through them
  const roomForPalm = (p) => bench.space.crowded(a.copy(p).setZ(p.z + 0.04), 0.045) < 0.1;

  // Where a palm lies well, the best place first: on its own side of the robot, not too far away, and away from what the other hand does
  function spots(side, { away = null, far = 0.07, many = 1 } = {}) {
    const { right, pos } = owner(), s = side === 'R' ? 1 : -1, mid = standing.toRoom([0, 0, 0]);
    const worth = (p) => {
      const beside = a.copy(p).sub(mid).dot(right) * s, near = Math.hypot(p.x - pos.x, p.y - pos.y);
      return -Math.abs(beside - 0.10) * 1.2 - Math.abs(near - 0.62) * 0.7 + p.z * 0.2;
    };
    const row = flats().filter((p) => !away || p.distanceTo(away) > far).map((p) => ({ p, w: worth(p) })).sort((x, y) => y.w - x.w), out = [];
    for (const { p } of row) if (out.every((q) => q.distanceTo(p) > 0.045)) { out.push(p); if (out.length === many) break; }
    return out;
  }
  const palm = (side, about) => spots(side, { ...about, many: 1 })[0] ?? null;
  // Is there nothing but the mat at this place, for a hand to lie there?
  function bareMat(p) {
    if (Math.abs(p.x) > 0.85 || Math.abs(p.y) > 0.40 || bench.space.crowded(a.copy(p).setZ(MAT + 0.03), 0.05)) return false;
    if (bench.handy?.taken().some((o) => Math.hypot(o.x - p.x, o.y - p.y) < o.w / 2 + 0.05)) return false;
    return bench.lying.carriers.every(({ spot, w, d }) => !spot || spot.low || Math.abs(spot.x - p.x) > w / 2 + 0.06 || Math.abs(spot.y - p.y) > d / 2 + 0.06);
  }
  // Where a hand lies that has nothing to do: on the robot beside the one that works, on the mat, or on the edge of the bench before whoever
  // stands there. beside: null when the other one does not work anywhere either
  function restOn(figure, side, beside) {
    const s = side === 'R' ? 1 : -1, mine = figure === owner();
    if (mine && !home(figure)) return null;                                              // on the way somewhere
    if (!beside) {
      const on = mine && has() ? spots(side, { many: 6 }).find(free(figure)) : null;
      return on ? palmOn(figure, on, side, { name: 'rest' }) : mine ? edgeOf(figure, side) : null;
    }
    return besideIt(figure, side, beside, s) ?? (mine ? edgeOf(figure, side) : null);
  }
  const home = ({ pos }) => Math.hypot(pos.x - HOME[0], pos.y - HOME[1]) < 0.35;
  // is no other hand of the bench near that place?
  const free = (figure) => (p) => bench.crew.workers.every((w) => w.figure === figure || w.lanes.every((l) => l.pair.hands.every((hand) => !hand.on || hand.p.distanceTo(p) > 0.11)));
  const edgeOf = (figure, side) => palmOn(figure, new Vector3(HOME[0] + (side === 'R' ? -0.165 : 0.165), 0.45, TOP), side, { name: 'edge' });
  function besideIt(figure, side, beside, s) {
    if (Math.abs(beside.x) > 0.8 || Math.abs(beside.y) > 0.5) return null;               // at the machines nobody looks that closely
    const off = (p) => p.distanceTo(beside), way = (p) => a.copy(p).sub(beside).dot(figure.right) * s;
    const others = bench.crew.workers.filter((w) => w.figure !== figure), busy = others.flatMap((w) => w.lanes[0].pair.hands.filter((hand) => hand.on).map((hand) => hand.p)), clear = (p) => busy.every((q) => q.distanceTo(p) > 0.11);
    const on = has() && flats().filter((p) => off(p) > 0.10 && off(p) < 0.20 && way(p) > 0.03 && clear(p)).sort((p, q) => Math.abs(off(p) - 0.14) - Math.abs(off(q) - 0.14))[0];
    if (on) return palmOn(figure, on, side, { name: 'beside' });
    const mat = beside.clone().addScaledVector(figure.right, s * 0.14).setZ(MAT);
    return clear(mat) && bareMat(mat) ? palmOn(figure, mat, side, { name: 'beside' }) : null;
  }
  function palms(many = 2) {
    const L = spots('L', { many }), R = L.length ? spots('R', { away: L[0], far: APART, many }).filter((p) => L.every((q) => q.distanceTo(p) > 0.08)) : [];
    return L.length && R.length ? { L, R } : null;
  }
  const looks = () => { const mid = standing.toRoom([0, 0, 0]).setZ(standing.highest()); return [mid, ...flats().filter((_, i, all) => i % Math.max(1, Math.floor(all.length / 3)) === 1).slice(0, 3)]; };
  // while they read: what it is about, and where the other hand lies
  const onIt = () => (has() ? { look: looks()[0], rest: palm('L') } : {});
  const has = () => Boolean(seen.onRobot?.length) && !standing.over && !standing.busy;

  // is somebody at work with it, or will be in a moment? Then it is left alone
  const wanted = (rec) => [...stage.pace.active, ...stage.pace.jobs.slice(0, 6)].some((job) => job.keys && touches(job, rec.thing?.key));
  // parts that lie on a tray and can be reached
  const lying = () => [...seen.recs.values()].filter((rec) => rec.piece && !wanted(rec) && nameOf(rec) && rec.node?.parent && ['tray', 'crate'].includes(rec.thing?.at) && !covered(rec) && !bench.lying.holding(rec)?.spot?.low);
  const asked = (ids = []) => ids.map(recOf).find((rec) => rec?.node?.parent && (onRobot(rec) || !wanted(rec))) ?? null;

  // the ends of an edge, no further apart than the tool opens
  function span({ a: p, b: q, long }, most = CALLIPER[1]) {
    const k = Math.min(1, most / long) / 2, at = (u) => p.clone().lerp(q, u);
    return [at(0.5 - k), at(0.5 + k)];
  }

  const ways = {
    hands() { const on = palms(3); return on && { act: 'handsOn', ...on, looks: looks(), seconds: 11 }; },
    edge({ ids }) {
      const rec = asked(ids), found = (onRobot(rec) ? metal.edges(rec, { least: 0.04 }).filter((e) => metal.isTop(e.a.clone().lerp(e.b, 0.5), e.side)) : []).concat(metal.robotEdges({ least: 0.05 }));
      const best = mix(found.sort((p, q) => Math.min(q.long, 0.2) - Math.min(p.long, 0.2)).slice(0, 6), bench.turn++);
      if (!best) return null;
      const [p, q] = span(best, 0.17), rest = palm('L', { away: p.clone().lerp(q, 0.5), far: 0.09 });
      return rest && { act: 'trace', a: p, b: q, rest, seconds: 10, times: 2 };
    },
    knock() {
      const at = spots('R', { many: 2 }), rest = at.length ? palm('L', { away: at[0], far: APART }) : null;
      return rest && { act: 'knock', at, rest, seconds: 8 };
    },
    joint({ view, ids = [], live }) {
      if (live) return null;
      const used = new Set(seen.onRobot.map((rec) => view.links[rec.of.link]?.id)), moves = view.links.filter((l) => l.parent >= 0 && l.type === 'spin' && used.has(l.id));       // a flap has no rim to turn it by: it would go up by itself
      const link = moves.find((l) => ids.includes(l.id)) ?? mix(moves.filter((l) => !l.wheel).concat(moves.filter((l) => l.wheel)), bench.turn++);
      return link ? { stage: 'spin', link: link.id, strokes: 5, seconds: 8 } : null;
    },
    tight({ points: wanted }) {
      const all = wanted ?? shown.kind('fix').filter((f) => f.n > 0 && f.at === 'robot' && f.of.bolts?.length).flatMap((f) => f.of.bolts.filter((b) => b.drawn !== false).slice(0, 2).map((b) => ({ ...b, size: b.size ?? f.of.size })));
      const free = points(all.filter((b) => (b.dir?.[2] ?? -1) < -0.5)).filter((p, i, list) => p.free && list.findIndex((q) => q.at.distanceTo(p.at) < 0.02) === i), n = bench.turn++;
      const some = free.length > 3 ? [0, 1, 2].map((k) => free[(n * 5 + k * Math.floor(free.length / 3)) % free.length]) : free;
      return some.length ? { act: 'check', points: some.filter((p, i) => some.indexOf(p) === i) } : null;
    },
    gauge({ ids }) {
      const rec = asked(ids), loose = rec && !onRobot(rec);
      if (loose && covered(rec)) return null;
      const good = (list) => list.filter((e) => e.long > CALLIPER[0]).sort((p, q) => Math.abs(p.long - 0.06) - Math.abs(q.long - 0.06)).slice(0, 5);
      const own = !rec ? [] : loose ? metal.edges(rec, { least: CALLIPER[0] }) : metal.edges(rec, { least: CALLIPER[0] }).filter((e) => metal.isTop(e.a.clone().lerp(e.b, 0.5), e.side));
      const edge = mix(good(own.length ? own : metal.robotEdges({ least: 0.02 })), bench.turn++);
      if (!edge) return null;
      const [p, q] = span(edge);
      return { about: loose && own.length ? rec : null, act: 'measure', a: p, b: q, hold: 6, rest: has() ? palm('L', { away: p.clone().lerp(q, 0.5), far: 0.09 }) : null };
    },
    offer({ view }) {
      const rec = lying().filter((r) => r.piece.size.length() < 0.26 && r.piece.size.length() > 0.02).sort((p, q) => q.piece.size.length() - p.piece.size.length())[0];
      if (!rec) return null;
      const { p, q } = world(rec.node), size = rec.piece.size, name = nameOf(rec);
      const act = { about: rec, act: 'offer', object: rec.node, from: p, fromTurn: q, size, seconds: 5.5, own: true, leave: rec.node.parent };
      if (rec.kind === 'item' && view.items.has(rec.thing.id)) {
        const at = world(standing.linkNode(rec.thing.link));
        return { ...act, tell: `holds ${name} against its place`, at: rec.piece.mid.clone().applyQuaternion(at.q).add(at.p), turn: at.q, out: [0, 0, 1] };
      }
      const spot = palm('R');
      return spot && { ...act, tell: `holds ${name} to the robot: will it fit?`, at: spot.clone().setZ(spot.z + size.z / 2 + 0.004), turn: q, out: [0, 0, 1] };
    },
    peer({ ids }) {
      const on = palms(1), rec = asked(ids);
      return on && { act: 'peer', at: rec ? world(rec.node).p : standing.toRoom([0, 0, 0]).setZ(standing.highest()), R: on.R[0], L: on.L[0], seconds: 10 };
    },
    polish() {
      const rest = palm('L'), { right } = owner(), object = props.rag, from = world(object);
      if (!rest) return null;
      const level = flats().filter((p) => p.distanceTo(rest) > 0.10 && a.copy(p).sub(rest).dot(right) > 0.02), first = palm('R', { away: rest, far: APART });
      const same = first ? level.filter((p) => Math.abs(p.z - first.z) < 0.003 && p.distanceTo(first) < 0.09) : [];
      if (same.length < 4) return null;
      const row = [...same].sort((p, q) => p.dot(right) - q.dot(right)), ends = [row[0], row.at(-1), row[Math.floor(row.length * 0.3)], row[Math.floor(row.length * 0.8)], row[Math.floor(row.length / 2)]];
      return { act: 'wipe', object, from: from.p, fromTurn: from.q, size: props.ragSize, path: ends.map((p) => p.clone().setZ(first.z + 0.002)), rest, seconds: 7, leave: bench.lying.parent };
    },
    ponder() { const rest = palm('L'); return rest && { act: 'ponder', rest, looks: looks(), seconds: 11 }; },
    mug() {
      const rest = palm('L'), { p, q } = world(props.mug);
      return rest && { act: 'sip', object: props.mug, from: p, fromTurn: q, size: props.mugSize, look: looks()[0], rest, seconds: 7, leave: bench.lying.parent };
    },
    meter({ points: wanted, live }) {
      const ends = wanted?.map((p) => p.at) ?? shown.kind('wire').filter((t) => t.laid >= 1).flatMap((t) => [t.of.path?.[0], t.of.path?.at(-1)].filter(Boolean));
      const free = ends.map((p) => standing.toRoom(p)).filter((p) => (metal.top(p.x, p.y) ?? -1) < p.z + 0.006);
      const first = mix(free, bench.turn++), second = first && free.filter((p) => p.distanceTo(first) > 0.03).sort((p, q) => p.distanceTo(first) - q.distanceTo(first))[0];
      return second ? { act: 'probe', a: first, b: second, seconds: live ? 3 : 6 } : null;
    },

    // ---- pages
    drawing({ view }) {
      const lines = drawn(view.model);
      return lines.length ? { act: 'page', what: 'drawing', paint: plan({ lines, title: '' }), ...onIt(), seconds: 11 } : null;
    },
    slate({ call = {} }) {
      const id = call.ids?.[0], of = COMPONENTS[id], stock = id && bench.stock(id), facts = factsOf(of);
      const page = card({ name: call.name ?? of?.name ?? call.search ?? call.section ?? 'parts', section: call.section ?? of?.kind ?? '', facts, faces: stock ? portrait(stock.holder) : null });
      return { act: 'page', what: 'slate', paint: page, seconds: 10, ...onIt() };
    },
    manual: ({ call }) => ({ act: 'page', ...manualAt(call?.heading ?? 'Building'), seconds: 9, ...onIt() }),
    program({ call }) {
      const lines = call?.lines?.slice(0, 8);
      return lines?.length ? { act: 'page', what: 'slate', typing: { lines, name: call.name ?? 'driver' }, paint: program({ lines, name: call.name ?? 'driver' }, 0), seconds: 9 } : null;
    },
    pencil({ view, ids, call }) {
      const made = [...view.loose.values(), ...[...view.items.values()].filter((i) => i.own)].filter((x) => x.of.mesh), one = made.find((x) => ids?.includes(x.id)) ?? mix(made, bench.turn++), shape = call?.outline ?? (one && outlineOf(one.of.mesh));
      return shape?.length > 2 ? { act: 'draw', points: shape, say: call?.part ?? one?.id.replaceAll('_', ' ') ?? '', look: has() ? looks()[0] : null, seconds: 10 } : null;
    },
    write({ view, call }) {
      const { min, max, items } = view.model, words = call?.text ?? (items.length ? `${items.length} parts so far, ${[0, 1, 2].map((k) => Math.round(max[k] - min[k])).join(' x ')} mm` : null);
      return words ? { act: 'draw', words, look: has() ? looks()[0] : null, seconds: 9 } : null;
    },

    // ---- with a part, or at the bench
    weigh({ ids }) {
      const rec = [asked(ids), ...lying()].find((r) => r && !onRobot(r) && !covered(r) && r.piece.size.length() < 0.42);
      if (!rec) return null;
      const { p, q } = world(rec.node);
      return { about: rec, act: 'examine', object: rec.node, from: p, fromTurn: q, size: rec.piece.size, seconds: 6, leave: rec.node.parent, own: true, tell: `turns ${nameOf(rec)} over in the hands` };
    },
    edges({ ids }) {
      const rec = asked(ids) ?? lying()[0], edge = rec && !onRobot(rec) && !covered(rec) ? metal.edge(rec, { least: 0.02, free: (e) => metal.roomToFile(e) }) : null;
      return edge && { about: rec, act: 'file', ...filing(edge), strokes: 14 };
    },
    sweep() { const [act] = swept() ?? []; return act ? { ...act, seconds: 6, rest: has() ? palm('L') : null } : null; },
    // one hand on the robot, the other on the bench beside it
    lean() {
      const { right } = owner(), L = has() ? palm('L') : null, mid = standing.toRoom([0, 0, 0]).setZ(MAT);
      const beside = L && [0.16, 0.20, 0.24, 0.28].map((far) => mid.clone().addScaledVector(right, far).addScaledVector(owner().forward, -0.04)).find((p) => bareMat(p) && !bench.space.crowded(a.copy(p).setZ(MAT + 0.04), 0.085));
      return beside ? { act: 'handsOn', L: [L], R: [beside], looks: looks(), seconds: 11 } : L ? null : leaning({ seconds: 11 })[0];
    },
  };

  const PAGES = new Set(['drawing', 'slate', 'manual', 'program', 'pencil', 'write', 'weigh', 'edges', 'sweep', 'lean', 'gauge']);
  // → { do: what the crew plays, or stage: an act of the stage, say }
  function can(way, about) {
    if (!has() && !PAGES.has(way)) return null;
    const what = ways[way]?.(about) ?? null;
    if (!what) return null;
    const { tell, about: rec, ...rest } = what;
    return { do: rest, say: tell, seconds: rest.seconds ?? 5, about: rec?.thing?.key ?? null };
  }
  // What somebody does all the time at the calm bench: → one act of the crew
  function calmly() {
    const rest = has() ? palm('L') : null;
    if (!rest) return bench.turn++ % 2 ? leaning({ seconds: 9 })[0] : { act: 'page', what: 'drawing', paint: plan({ lines: drawn(bench.model), title: '' }), seconds: 10 };
    const about = ways.tight({}), top = spots('R', { away: rest, far: APART, many: 2 });
    const list = about?.points ?? top.map((at) => ({ at, dir: new Vector3(0, 0, -1) }));
    return list.length ? { act: 'tinker', points: list.slice(0, 2), rest, looks: looks(), seconds: 18 } : { act: 'ponder', rest, looks: looks(), seconds: 9 };
  }
  return { can, palm, calmly, restOn };

  function drawn(model) {
    if (drawn.model === model) return drawn.lines;
    const lines = [], had = new Set(), all = [...model.items, ...(model.items.length ? [] : model.loose ?? [])].filter((of) => of.mesh && !of.sticker);
    let shift = 0;
    for (const of of all) {
      const part = edgesOf(of.mesh), low = Math.min(...part.map((e) => Math.min(e.a.x, e.b.x))), high = Math.max(...part.map((e) => Math.max(e.a.x, e.b.x)));
      const dx = model.items.length ? 0 : shift - low;                                 // parts that are not in a robot yet lie side by side
      for (const { a: p, b: q, long } of part) {
        if (Math.hypot(p.x - q.x, p.y - q.y) < 2) continue;
        const row = [p.x + dx, p.y, q.x + dx, q.y].map((x) => Math.round(x * 2) / 2), key = row.join();
        if (!had.has(key)) { had.add(key); lines.push([...row, long > 70]); }
      }
      if (part.length) shift += high - low + 15;
    }
    lines.sort((p, q) => Math.hypot(q[0] - q[2], q[1] - q[3]) - Math.hypot(p[0] - p[2], p[1] - p[3]));
    Object.assign(drawn, { model, lines: lines.slice(0, LINES) });
    return drawn.lines;
  }
}

// What the card of a component says: weight, price and what it can do
function factsOf(of) {
  if (!of) return [];
  const { kv, maxA, V, bore, stallNm } = of.spec ?? {}, mass = of.mass < 1 ? `${Math.round(of.mass * 1000)} g` : `${of.mass?.toFixed(2)} kg`;
  return [of.mass && mass, of.price && `$${of.price}`, kv && `${kv} Kv`, V && `${V} V`, maxA && `${maxA} A`, stallNm && `${stallNm} N m`, bore && `${bore} mm bore`].filter(Boolean);
}

// How a file goes on an edge: between its two sides, a little nearer to the upper one
export const filing = ({ a: p, b: q, out, side }) => ({ edge: [p, q], out: out.clone().addScaledVector(side, 0.45).normalize(), floor: MAT });
