// How the acts of the stage are played at a real bench: which mesh is taken from where, how it is held, where it goes, and what the
// other hand does. For player() in client/stage/hands.js: { <act>: (act, x, { who, control }) → [what the crew does, event, events] }.
// undefined: the usual way. null: nobody sees it, the clock does it.
import { Group, Quaternion, Vector3 } from 'three';
import { Shapes } from '../../crew/shapes.js';
import { crosswise } from '../../stage/acts.js';
import { PLAY } from '../../stage/hands.js';
import { isHere, MAT, spotOf, TOP } from './floor.js';
import { addedTo, sidesOf } from './metal.js';
import { filing, nearby } from './near.js';
import { objectOf } from './seen.js';
import { wearing } from './wearing.js';

const DOWN = new Vector3(0, 0, -1), STRAIGHT = new Quaternion();
const BIN = new Vector3(0.36, 0.80, 0.40);                    // a bin behind the bench, out of sight
const UNDER = new Vector3(-0.60, 0.66, 0.46);                // and the shelf for trays below its top
const LOOKS_FROM = new Vector3(0.08, 0.50, TOP + 0.05);
const OVER = new Vector3(-0.60, 0.68, TOP + 0.34);           // what comes from there goes up behind the bench first, then over the tools
const MANY = 8;                                               // more screws than this are not taken out one by one
const SMALL = 0.45;                                           // m from corner to corner: that much is carried in the hand, without a tray
const LONG = 0.6;                                             // … and that much when two trays stand on the bench already
const one = new Vector3(), DOWNWARD = [0, 0, -1];
const WAYS_IN = [[[0, 0, 1], 0.05], ...[[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([x, y]) => [[[x * 0.6, y * 0.6, 0.8], 0.12], [[x * 0.95, y * 0.95, 0.31], 0.2], [[x, y, 0], 0.24]])];       // … and how much less anybody likes them

export function acts(bench) {
  const { stage, seen, lying, standing, props } = bench, { shown } = stage;
  const loads = new Map();                                    // who → the carrier in their hands
  const added = new Map();                                    // key of a made part → where the last thing was joined on, in the room
  const things = (a) => a.marks.flatMap((m) => m.effects);
  // where a thing is in the room, and how it is turned
  const world = (node) => {
    const p = new Vector3(), q = new Quaternion();
    node.updateWorldMatrix(true, false);
    node.matrixWorld.decompose(p, q, one);
    return { p, q };
  };
  const turned = (v, q) => new Vector3(...v).applyQuaternion(q);
  const inHand = (who) => objectOf(bench.worker(who)?.lanes[0].part);

  // the highest metal at this place, seen from above
  const top = (p) => {
    const q = p.clone(), { space } = bench;
    for (q.z = Math.max(p.z + 0.12, standing.highest()) + 0.01; q.z > p.z; q.z -= 0.004) if (space.at(q)) return q.z + 0.002;
    return p.z;
  };

  // Nobody can drive a screw up into something that stands on the bench, or down through the plate above it: then it is done from
  // the top, at the same place
  const fromAbove = (list) => list.map((p) => {
    const high = Math.abs(p.dir.z) > 0.35 ? top(p.at) : p.at.z;
    return p.dir.z > 0.35 || high > p.at.z + 0.012 ? { ...p, at: p.at.clone().setZ(high), dir: DOWN.clone() } : p;
  });
  // Where something lies over the place that is worked at, the hands stay above it: they do not reach through metal
  const over = (x) => x.at({ point: (p) => { const at = new Vector3(...x.point(p)); return at.setZ(top(at)).toArray(); } });
  // Something that goes in from the side: is there room behind it for a tool and the hand that holds it? If not, the tool leans, or a drill
  // comes from the other side (both). Where neither goes, because a deck lies over it, it is done from above too
  const LEANS = [0, 0.45], LEANS_MORE = [0, 0.45, 1];
  const fromSide = (p, both) => {
    if (Math.abs(p.dir.z) > 0.35) return p;
    const { space, crew } = bench, hand = new Vector3(), way = new Vector3();
    let best = null;
    for (const side of both ? [1, -1] : [1]) for (const lean of both ? LEANS_MORE : LEANS) {
      way.copy(p.dir).multiplyScalar(side).addScaledVector(DOWN, lean).normalize();
      const behind = (far) => hand.copy(p.at).addScaledVector(way, -far);
      const taken = [0.05, 0.08, 0.11].reduce((n, far) => n + space.crowded(behind(far), 0.014), 0) + 2 * space.crowded(behind(0.13), 0.034), unseen = both && crew.eye ? 0.5 * space.covers(crew.eye, behind(0.13), 0.025) : 0;
      const cost = taken + unseen + lean * 0.4 + (side < 0 ? 0.2 : 0);
      if (!best || cost < best.cost - 1e-6) best = { cost, taken, dir: way.clone() };
    }
    if (best.taken > 1) { const high = top(p.at); if (high > p.at.z + 0.012) return { ...p, at: p.at.clone().setZ(high), dir: DOWN.clone() }; }
    return { ...p, dir: best.dir };
  };
  const points = (list, size, x, both = false) => fromAbove(x.points(list, size).map((p) => ({ ...p, at: new Vector3(...p.at), dir: new Vector3(...p.dir) }))).map((p) => fromSide(p, both));

  // Is something lying on it, or is it not at the bench at all, but in somebody's hands or with a machine?
  const covered = (rec) => {
    const c = lying.holding(rec);
    if (c?.kind === 'stack' && [...c.slots.keys()].at(-1) !== rec) return true;
    const { p } = world(rec.node);
    return Math.abs(p.x) > 1 || Math.abs(p.y) > 0.6 || Boolean(seen.held?.has(rec.node) || (c && seen.held?.has(c.holder)));
  };

  // ---- things on their way

  // Everything one pair of hands will bring back from this errand lies on one tray, or on one pile
  function load(who, control, from) {
    const all = control.job.acts.flatMap(things), recs = control.job.do === 'shop' ? chosen(all) : ordered(all);
    if (!recs.length) return null;
    const carrier = lying.make(recs, { out: (rec) => seen.outside(rec) });
    carrier.holder.position.set(...spotOf(from).at);
    carrier.fill();
    Object.assign(carrier, { where: 'hands', job: control.job });
    loads.set(who, carrier);
    return carrier;
  }

  // What these hands have loaded on this errand. What an errand before has left behind, because it was broken off, does not count
  function loaded(who, { job }) {
    const carrier = loads.get(who);
    if (!carrier || carrier.job === job) return carrier ?? null;
    loads.delete(who);
    if (carrier.empty) lying.drop(carrier);
    return null;
  }

  // what the agent has taken from the store
  function chosen(effects) {
    return effects.filter((e) => e.set === 'crate').flatMap((e) => Array.from({ length: e.by }, () => bench.crate.body(e.id))).filter(Boolean);
  }

  // what this errand is for, in the order it is needed
  function ordered(effects) {
    const order = new Map(stage.pace.jobs.filter((j) => j.item).map((j, i) => [`item:${j.item}`, i])), place = (e) => order.get(e.key) ?? 999;
    const news = effects.filter((e) => e.key && (e.set === 'new' || (e.set === 'to' && e.at === 'trip'))).sort((p, q) => place(p) - place(q));
    return news.map((e) => {
      const rec = seen.of(e.key) ?? seen.coming.get(e.key) ?? seen.body(e.of, e.kind);
      if (!seen.of(e.key)) seen.expect(e.key, rec);
      return rec;
    }).filter((rec) => rec.node);
  }

  // Fetches from a shelf or from a machine. What comes later on the same way is on the tray already, but not to be seen
  function fetch(a, who, control) {
    const lone = byHand(a, who, control);
    if (lone) return lone;
    const before = loaded(who, control), first = !before, carrier = before ?? load(who, control, a.from), { at } = spotOf(a.from);
    if (!carrier) return null;
    const old = first ? inHand(who) : null;                                 // an empty tray that has come along
    const recs = a.what === 'choice' ? [...carrier.slots.keys()].filter((rec) => a.keys.includes(rec.id))
      : a.keys.map((key) => seen.coming.get(key) ?? seen.of(key)).filter(Boolean);
    if (first) for (const rec of carrier.slots.keys()) rec.node.visible = recs.includes(rec) && recs.indexOf(rec) < Math.max(1, recs.length - 1);
    const more = carrier.kind === 'tray' ? Math.min(2, recs.length - (first ? 1 : 0)) : 0;
    const done = () => { for (const rec of recs) if (rec.node) rec.node.visible = true; hitAll(a, control); };
    return [{ act: 'gather', object: carrier.holder, from: at, at, size: carrier.size, more, instead: old, own: true }, null, {
      picked: () => { dropped(old); if (!more) done(); },
      added: ({ index }) => { if (index === more - 1) done(); },
    }];
  }
  const dropped = (holder) => { const c = holder && lying.carriers.find((x) => x.holder === holder); if (c) lying.drop(c); };
  const hitAll = (a, control) => { for (let i = 0; i < a.marks.length; i++) control.hit(); };

  // One small part needs no tray: it is carried in the hand and laid on a tray that has room for it, or on the mat
  function onlyOne(control) {
    if (control.job.do === 'shop') return null;
    const [rec, ...others] = ordered(control.job.acts.flatMap(things));
    // two trays are full already: a larger one comes in the hands as well, that is no third tray
    return rec && !others.length && rec.piece.size.length() <= (lying.many < 2 ? SMALL : LONG) ? rec : null;
  }
  function byHand(a, who, control) {
    const old = inHand(who), empty = !old || lying.carriers.some((c) => c.holder === old && c.empty), rec = empty && !loaded(who, control) ? onlyOne(control) : null;
    if (!rec) return null;
    if (!lying.gap(rec, seen.outside(rec))) lying.single(rec, seen.outside(rec));
    const { at } = spotOf(a.from), { node, piece } = rec;
    lying.parent.add(node);
    node.position.set(...at);
    node.visible = true;
    rec.lone = true;
    // the empty tray that has come along stays where the part was: that is one less on the bench
    if (old) return [{ act: 'gather', object: node, from: at, at, size: piece.size, more: 0, instead: old, own: true }, null, { picked: () => { dropped(old); hitAll(a, control); } }];
    return [{ act: 'pick', item: a.keys[0], object: node, from: at, size: piece.size, own: true }, null, { picked: () => hitAll(a, control) }];
  }

  // Puts the tray, or whatever it is, where there is room
  function putDown(a, who, control) {
    const carrier = loaded(who, control);
    if (carrier) {
      const { p, q } = lying.place(carrier), { holder: object, size } = carrier;
      const placed = () => { loads.delete(who); lying.stands(carrier); bench.crate.landed(carrier); };
      return [{ act: 'place', object, from: world(object).p, at: p, turn: q, dir: DOWNWARD, size, leave: lying.parent, own: true, hover: 0.07 }, 'placed', { placed }];
    }
    const rec = seen.of(a.keys[0]);
    if (!rec?.node || inHand(who) !== rec.node) return null;
    const c = lying.holding(rec) ?? lying.room(rec, seen.outside(rec)), { at, turn } = inSlot(c, rec), { size } = rec.piece;
    rec.lone = false;
    return [{ act: 'place', object: rec.node, from: world(rec.node).p, at, turn, dir: DOWNWARD, size, leave: c.holder, own: true }, 'placed'];
  }

  // the place of a thing on its tray, in the room
  function inSlot(carrier, rec) {
    const slot = carrier.slotOf(rec), { p, q } = world(carrier.holder);
    return { at: slot.at.clone().applyQuaternion(q).add(p), turn: q.clone().multiply(slot.q) };
  }

  // An empty tray does not stay on the bench: whoever has a moment puts it away under the bench
  function tidyUp(a, { who, control }) {
    const tray = ['idle', 'hook'].includes(control.job.do) && !inHand(who) ? lying.spare() : null;
    if (!tray) return null;
    tray.waiting = true;
    const { p, q } = world(tray.holder);
    // whole: once it is in the hands, that is not broken off for work, or the tray hangs in the air: it is only done quicker. Called away before,
    // they leave it where it stands
    const { holder: object, size } = tray, picked = () => { a.whole = () => { bench.worker(who).speed = 2; }; }, placed = () => { tray.stowed = true; };
    const under = UNDER.clone().setX(Math.max(-0.6, Math.min(0.6, p.x)));
    return [{ act: 'place', object, from: p, fromTurn: q, at: under, turn: q, dir: DOWNWARD, size, leave: lying.parent, own: true, lift: 0.16, hover: 0.03 }, null, { picked, placed }];
  }

  const held = (seconds) => [{ act: 'lookOver', seconds }];

  // Bolts of the robot, in the room, that the key gets to: free is whether nothing lies over the head
  const heads = (list) => list.map((b) => {
    const at = standing.toRoom(b.at), dir = new Vector3(...(b.dir ?? DOWNWARD)).applyQuaternion(standing.root.quaternion).normalize();
    return { at, dir, size: Number(/[\d.]+/.exec(String(b.size ?? ''))?.[0]) || 4, length: b.length ?? 12, free: (bench.metal.top(at.x, at.y) ?? -1) < at.z + 0.007 };
  });
  const near = nearby(bench, { world, covered, leaning, swept, points: heads });
  // The place on a part where something is joined on or taken off: the edge nearest to what has just been put there (added), or to its owner
  const seam = (rec, filed = false) => {
    const { metal } = bench, onIt = stage.shown.get(rec.thing?.key)?.at === 'robot';
    const list = metal.edges(rec, { least: 0.03 }).filter((e) => (!onIt || metal.isTop(e.a.clone().lerp(e.b, 0.5), e.side)) && (!filed || metal.roomToFile(e)));
    if (!list.length) return null;
    const at = added.get(rec.thing?.key) ?? new Vector3(-0.2, 0.2, TOP + 0.2), far = (e) => e.a.clone().lerp(e.b, 0.5).distanceTo(at) - Math.min(e.long, 0.15);
    const { a, b, out, side, long } = list.reduce((x, e) => (far(e) < far(x) ? e : x)), k = Math.min(1, 0.15 / long) / 2;
    return { a: a.clone().lerp(b, 0.5 - k), b: a.clone().lerp(b, 0.5 + k), out, side };
  };

  // Where on the rim of a wheel there is room for a flat hand: as near to its top as it goes. null: it is covered all round
  function handAt(at, axis, r) {
    const { space } = bench, up = new Vector3(0, 0, 1).addScaledVector(axis, -axis.z);
    if (up.lengthSq() < 0.05) up.copy(bench.worker('you').figure.pos).sub(at).addScaledVector(axis, -axis.dot(up));      // it lies flat: the side of its owner
    up.normalize();
    const turned = new Quaternion(), free = (p) => !space.crowded(p, 0.022);
    for (const angle of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) {
      const side = up.clone().applyQuaternion(turned.setFromAxisAngle(axis, angle)), over = (h) => at.clone().addScaledVector(side, r + h);
      if (free(over(0.05)) && free(over(0.09))) return side;
    }
    return null;
  }

  // From which side somebody gets at a seam: where torch and hand have room, and where whoever watches sees them. A seam at the foot of a
  // wall is welded from outside when a plate lies over the inside already
  function reach(path) {
    const { space, crew } = bench, mid = path[Math.floor((path.length - 1) / 2)].clone().lerp(path[Math.ceil((path.length - 1) / 2)], 0.5), go = path.at(-1).clone().sub(path[0]), turn = new Quaternion();
    if (go.lengthSq() < 1e-8) go.set(1, 0, 0);
    go.normalize();
    const up = new Vector3(0, 0, 1).addScaledVector(go, -go.z);
    if (up.lengthSq() < 0.05) up.copy(bench.worker('you').figure.pos).sub(mid).addScaledVector(go, -up.dot(go));
    up.normalize();
    let best = null;
    for (const angle of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.5, -1.5]) {
      const out = up.clone().applyQuaternion(turn.setFromAxisAngle(go, angle)), at = (far) => mid.clone().addScaledVector(out, far), hand = at(0.12);
      if (hand.z < MAT + 0.03) hand.z = MAT + 0.03;
      const taken = [0.03, 0.055, 0.08].reduce((n, far) => n + space.crowded(at(far), 0.008), 0) + 1.5 * space.crowded(hand, 0.034), cost = taken * 1.6 + (crew.eye ? 1.4 * space.covers(crew.eye, hand, 0.025) : 0) + Math.abs(angle) * 0.12;
      if (!best || cost < best.cost) best = { out, cost };
    }
    return best.out;
  }

  const own = {
    loads, covered, can: near.can, calmly: near.calmly, restOn: near.restOn,

    // What passes the time has been looked for already (near.js): stage is an act of the stage, do one of the crew
    near(a, x, how) {
      const what = a.on.do;
      // firm: nobody lets go of it half way. When there are things to do again they are quicker about it
      if (what.firm) a.whole = () => { bench.worker(how.who).speed = 2; };
      if (what.stage) return own[what.stage]({ ...a, ...what }, x, how);
      // a part that is in their hands is put back first when there is work: let go in the air it would find its way to its tray by itself
      const w = bench.worker(how.who), picked = () => { const { act } = w.queue[0]; a.whole = () => { act.hurry = true; w.speed = 2; }; };
      return what.object && what.own ? [what, null, { picked }] : [what];
    },


    goTo(a, x, { who, control }) {
      const { stand, at } = isHere(a.to) ? bench.homeOf(who) : spotOf(a.to), go = { at: stand, face: at, bench: false };
      // an empty tray goes along
      const tray = !isHere(a.to) && ['trip', 'load', 'shop', 'collect'].includes(control.job.do) && !inHand(who) ? lying.spare() : null;
      if (!tray) return [{ act: 'goTo', ...go }];
      tray.waiting = true;
      const { p, q } = world(tray.holder);
      return [{ act: 'leaveWith', object: tray.holder, from: p, fromTurn: q, size: tray.size, own: true, ...go }];
    },

    pick(a, x, { who, control }) {
      if (a.what === 'stock') return stock(a);
      if (!['tray', 'crate'].includes(a.from)) return fetch(a, who, control);
      const [key] = a.keys, e = things(a).find((f) => f.key === key || f.to === key);
      let rec = seen.of(key);
      if (e?.set === 'as') { rec = seen.recast(seen.of(e.key), e.of, e.kind); seen.expect(e.to, rec); }
      if (e?.set === 'new') rec = bench.crate.give(e);
      if (!rec?.node?.parent) return undefined;
      const { p, q } = world(rec.node), robot = world(standing.root).q, way = x.item(key) && a.keys.length === 1 ? comesFrom(key, control, rec) : null;
      const dir = way ? turned(way, robot).negate() : DOWN, picked = () => lying.leave(rec);
      return [{ act: 'pick', item: key, object: rec.node, from: p, fromTurn: q, turn: robot, dir, size: rec.piece.size, sides: sidesOf(rec.of.mesh), own: true }, 'picked', { picked }];
    },

    look(a, x, { who }) { return a.key && inHand(who) ? held(a.seconds) : undefined; },

    place(a, x) {
      const rec = seen.of(a.key);
      if (!rec?.node) return undefined;
      const parent = goesOn(a.to, stage.shown.get(a.key)?.link), { p, q } = world(parent), from = world(rec.node), { mid, size } = rec.piece;
      freeWay(a, rec);
      return [{
        act: 'place', item: a.key, object: rec.node, size, sides: sidesOf(rec.of.mesh), own: true, leave: parent,
        from: from.p, fromTurn: from.q, at: mid.clone().applyQuaternion(q).add(p), turn: q, dir: turned(a.from, q).negate(),
        hover: a.to === 'robot' ? above(rec, a.from, q) : undefined,
      }, 'placed'];
    },

    laydown: (a, x, { who, control }) => putDown(a, who, control),

    // ---- fastening and undoing

    bolt(a, x) {
      if (a.way === 'all at once') return PLAY.bolt(a, over(x));
      return [{ act: 'bolt', points: points(a.points, a.size, x), tool: a.tool === 'wrench' ? 'spanner' : undefined }, 'fixed'];
    },
    setscrew(a, x) { return [{ act: 'bolt', points: points([{ at: a.at, dir: a.dir ?? [0, 0, -1] }], a.size, x), tool: 'hexkey' }, 'fixed']; },
    drill(a, x) { return [{ act: 'drill', points: points(a.points.slice(0, 5), 4, x, true), floor: MAT }, 'drilled']; },
    tug(a, x) { return [{ act: 'check', points: points(a.points.slice(0, 3), 4, x) }, 'checked']; },

    weld(a, x) {
      const path = a.path.map((p) => new Vector3(...x.point(p))), live = {};
      const back = path[0].clone().sub(path.at(-1)).dot(bench.worker('you').figure.right) > 0;         // the seam grows from its other end
      const progress = ({ k }) => Object.assign(live, { k, back });
      seen.live.set(a.fix, live);
      return [{ act: 'weld', path, out: reach(path), seconds: Math.max(0.8, a.seconds * 0.7), floor: MAT }, 'progress', { progress }];
    },

    unbolt(a, x, { control }) {
      const fix = shown.get(a.fix), bolts = fix?.of.bolts.filter((b) => b.drawn !== false) ?? [];
      if (!bolts.length) return undefined;
      const all = crosswise(bolts).slice(0, Math.max(1, fix.n)).reverse(), live = { n: all.length };
      const some = all.filter((_, i) => i % Math.ceil(all.length / MANY) === 0);
      const unscrewed = ({ index }) => {
        live.n = Math.max(0, all.length - Math.round(((index + 1) * all.length) / some.length));
        if (index === some.length - 1) hitAll(a, control);
      };
      seen.live.set(a.fix, live);
      return [{ act: 'undo', points: points(some, a.size, x) }, null, { unscrewed }];
    },

    remove(a, x, { control }) {
      const rec = seen.of(a.key);
      if (!rec?.node?.parent) return undefined;
      const as = things(a).find((e) => e.set === 'as' || e.at === 'tray'), item = x.item(a.key), hits = a.marks.length;
      if (as?.set === 'as') { seen.recast(rec, as.of, 'loose'); seen.expect(as.to, rec); }
      const from = world(rec.node), dir = item?.size ? turned(wayOut(item), world(standing.root).q).negate() : DOWN;        // a belt or a chain has no size
      let to = BIN, toTurn = from.q, leave = false;
      if (as) {
        const c = lying.room(rec, [0, 0, 1]);
        ({ at: to, turn: toTurn } = inSlot(c, rec));
        leave = c.holder;
      }
      return [{ act: 'remove', item: a.key, object: rec.node, at: from.p, turn: from.q, size: rec.piece.size, dir, to, toTurn, leave }, null, {
        lifted: () => { if (hits > 1) control.hit(); },
        removed: () => hitAll(a, control),
      }];
    },

    // the hands draw it themselves while they pull it over
    belt(a, x) {
      const rec = seen.of(a.marks.flatMap((m) => m.effects).find((e) => e.at === 'robot')?.key), [act, event] = PLAY.belt(a, x);
      return [act, event, { drawn: () => { if (rec?.node) { rec.drawn = true; rec.node.visible = false; } } }];
    },

    // ---- the robot as a whole

    // More than there is time for: gloves, tools and dust, and when it settles everything is in its place
    flurry(a) {
      const at = new Vector3(...bench.robotAt, MAT + 0.09), wide = Math.max(0.14, standing.wide() * 0.7);
      if (!a.helper) bench.clear = true;                                    // one sees through it still
      const progress = () => { bench.clear = false; };
      return [{ act: 'cloud', at, wide, helper: Boolean(a.helper), seconds: a.seconds }, 'progress', { progress }];
    },

    tip(a) {
      const t = standing.turning(a.up);
      standing.busy = true;
      const onTurned = () => { t.done(); standing.busy = false; };
      return [{ act: 'turnOver', object: standing.root, path: t.path, wide: t.wide, seconds: t.seconds, onTurned }, 'turned'];
    },
    stand(a) {
      const at = standing.toRoom(a.at), rec = seen.of(`item:${a.items[0]}`), high = at.z - (rec?.piece?.size.z ?? 0.02) / 2 - MAT;
      if (high < 0.02) return null;
      const object = standing.post(a.items[0], high), from = new Vector3(-0.40, 0.44, TOP + high / 2), size = [0.02, 0.02, high];
      at.setZ(MAT + high / 2);
      return [{ act: 'place', item: 'post', object, from, at, turn: STRAIGHT, dir: DOWNWARD, size, leave: lying.parent }, 'placed'];
    },
    lift: (a, x, { control }) => (control.job.do === 'clear' ? [{ act: 'think', seconds: 0.6 }] : null),
    setdown: () => null,
    rollAway(a) {
      const all = new Group(), { p } = world(standing.root);
      all.position.copy(p).setZ(p.z + 0.05);
      lying.parent.add(all);
      all.updateMatrixWorld(true);
      for (const e of things(a)) {
        const node = e.set === 'gone' && seen.of(e.key)?.node;
        if (node?.parent) all.attach(node);
      }
      const from = all.position.clone(), size = [standing.wide() * 0.8, 0.2, 0.1];
      return [{ act: 'place', item: 'old', object: all, from, at: BIN, turn: STRAIGHT, dir: DOWNWARD, size, leave: false }, 'placed'];
    },
    mount(a) {
      const name = `jig:${a.link}`, jig = seen.jig(name), from = world(jig.holder), parent = goesOn(a.to, a.link), { p, q } = world(parent);
      return [{
        act: 'place', item: name, object: jig.holder, size: jig.size, own: true, leave: parent, hover: 0.10,
        from: from.p, fromTurn: from.q, at: jig.mid.clone().applyQuaternion(q).add(p), turn: q, dir: turned(a.from ?? [0, 0, 1], q).negate(),
      }, 'placed'];
    },
    // The lid comes off so that hands get at the wires, and lies beside the robot
    lidOff(a) {
      const jig = seen.lid(shown.along(a.ids)), { p, q } = lying.place(jig), from = world(jig.holder), stands = () => lying.stands(jig, true);
      return [{ act: 'place', item: 'lid', object: jig.holder, size: jig.size, own: true, leave: lying.parent, lift: 0.14, hover: 0.05, from: from.p, fromTurn: from.q, at: p, turn: q, dir: DOWNWARD }, 'picked', { placed: stands }];
    },
    lidOn(a) {
      if (!stage.shown.lid) return null;
      const jig = seen.lid(), from = world(jig.holder), { p, q } = world(standing.linkNode(stage.view.items.get(a.ids[0])?.linkId));
      return [{ act: 'place', item: 'lid', object: jig.holder, size: jig.size, own: true, leave: lying.parent, hover: 0.10, from: from.p, fromTurn: from.q, at: jig.mid.clone().applyQuaternion(q).add(p), turn: q, dir: DOWNWARD }, 'placed'];
    },
    spin(a, x) {
      const link = x.link(a.link);
      if (!link || link.type === 'hinge') return null;
      const axis = turned(link.axis, world(standing.linkNode(a.link)).q).normalize(), rim = standing.rim(a.link), at = standing.toRoom(link.at);
      // on the side that looks to whoever does it, or up
      const face = bench.worker('you').figure.pos.clone().sub(at), out = axis.clone().multiplyScalar(axis.dot(face) < 0 ? -1 : 1);
      at.addScaledVector(out, rim.half);
      let from = null;
      const turn = ({ angle }) => { if (Number.isFinite(angle)) standing.spin(a.link, (angle - (from ??= angle)) * (out.dot(axis) < 0 ? -1 : 1)); };
      const side = handAt(at, out, rim.r);
      return side && [{ act: 'roll', at, axis: out, r: rim.r, side, strokes: a.strokes ?? 3, rest: near.palm('L', { away: at, far: 0.12 }) }, null, { progress: turn }];
    },

    // ---- at the machines

    // a piece is sawn off at the rack and taken along: to the machine, and then to the bench
    sawStock: (a, x, { who, control }) => fetch({ ...a, from: 'rack', keys: [a.key] }, who, control) ?? undefined,
    // A wall or a bracket that is welded on next: a hand brings it and puts it there, and from then on it is a piece of the part
    addTo(a) {
      const rec = seen.of(a.key), more = rec?.node?.parent && rec.of.mesh ? addedTo(rec.of.mesh, a.of.mesh) : null;
      if (!more) return null;
      const { q } = world(rec.node), size = more.size.map((x) => x * 0.001), at = rec.node.localToWorld(new Vector3(...more.mid).multiplyScalar(0.001).sub(rec.piece.mid));
      // the piece as it is; when it cannot be told from the rest, a strip as large as it
      const object = more.mesh ? bench.pieces.item({ ...a.of, id: `${a.of.id} joined`, tints: null, mesh: more.mesh }).holder : new Group();
      if (!more.mesh) bench.dress(object.add(new Shapes().block(a.of.colour ?? 'brushed', [0, 0, 0], size, Math.min(0.0008, Math.min(...size) / 3)).done('what is joined on')));
      added.set(a.key, at.clone().setZ(at.z - size[2] / 2));
      return [{ act: 'place', item: 'wall', object, from: UNDER, via: OVER, fromTurn: q, at, turn: q, dir: DOWNWARD, size: more.hold.map((x) => x * 0.001), leave: false, hover: 0.08 }, 'placed'];
    },
    // where it lies, or right on the robot: a seam is welded, everything else is done with the file
    work(a, x, { who }) {
      if (inHand(who)) return held(a.seconds);
      const rec = seen.of(a.key), step = a.steps?.at(-1), welds = step?.do === 'join' && step.how !== 'glue', at = rec?.node?.parent ? seam(rec, !welds) : null;
      if (!at) return null;
      if (welds) return [{ act: 'weld', path: [at.a, at.b], out: at.out.clone().addScaledVector(at.side, 0.7).normalize(), seconds: Math.max(1.6, a.seconds * 0.8), floor: MAT }];
      return [{ act: 'file', ...filing(at), strokes: 5 }];
    },

    machine(a, x, { who }) {
      const { at } = spotOf(a.machine), blank = inHand(who);
      if (!blank) return [{ act: 'machine', what: 'button', at, dir: [-1, 0, 0] }];
      return [{ act: 'place', object: blank, from: world(blank).p, at, turn: STRAIGHT, dir: [-1, 0, 0], size: [0.34, 0.26, 0.005], leave: false }, 'placed'];
    },
    watch: (a) => [{ act: 'look', at: spotOf(a.machine).at, seconds: a.seconds }],

    // ---- by themselves

    grind(a, x, { who }) {
      if (inHand(who)) return held(a.seconds);
      const rec = seen.of(a.keys?.[0]);
      if (!rec?.node?.parent) return null;
      // not always the same one: the long ones in turn, those on the side of whoever watches first
      const row = covered(rec) ? [] : bench.metal.edges(rec, { least: 0.03, free: (e) => bench.metal.roomToFile(e) }).sort((p, q) => Math.min(q.long, 0.12) - q.side.y * 0.05 - Math.min(p.long, 0.12) + p.side.y * 0.05).slice(0, 6), edge = row[bench.turn++ % Math.max(1, row.length)] ?? (covered(rec) ? null : bench.metal.edge(rec, { least: 0.02, free: (e) => bench.metal.roomToFile(e) }));
      return edge && [{ act: 'file', ...filing(edge), strokes: Math.max(5, Math.round(a.seconds * 1.2)) }];
    },
    examine(a) {
      const sample = a.key ? null : bench.stock(a.id), rec = a.key ? seen.of(a.key) : null, object = rec?.node ?? sample?.holder;
      if (!object || (rec && (!object.parent || covered(rec)))) return null;
      const { at } = spotOf(a.at);
      if (sample) { object.position.set(...at); lying.parent.add(object); }
      const { p, q } = world(object), size = rec?.piece.size ?? sample.size;
      return [{ act: 'examine', object, from: p, fromTurn: q, size, seconds: a.seconds, leave: rec ? object.parent : false, own: true }];
    },
    putBack: () => null,
    measure(a, x) {
      const id = a.key?.slice(a.key.indexOf(':') + 1), what = near.can('gauge', { ids: id ? [id] : [], view: stage.view });
      return what && [what.do];
    },
    // Something it wears: it comes from behind the reels, like all that is not in the box, and hands put it on
    ...wearing(bench.dressed, { from: () => [{ from: LOOKS_FROM }], top }),
    probe(a, x) {
      const [p, q] = x.pair(a).map((at) => { const v = new Vector3(...at); return v.setZ(top(v)); });
      if (p.distanceTo(q) < 0.02) q.addScaledVector(bench.worker('you').figure.right, 0.03);
      return [{ act: 'probe', a: p, b: q, seconds: Math.max(0.6, a.seconds - 1.2) }];
    },
    round(a) { return [{ act: 'stroll', to: bench.turn++ % 2 ? 0.34 : -0.52, looks: bench.sights(), seconds: a.seconds }]; },
    think(a) {
      if (bench.turn++ % 2 || !shown.things.size) return [{ act: 'think', seconds: a.seconds, at: bench.sights()[0] }];
      return leaning(a);
    },
    lean: (a) => leaning(a),
    drink() {
      const { mug: object, mugSize: size } = props, { p, q } = world(object);
      return [{ act: 'sip', object, from: p, fromTurn: q, size, look: bench.sights()[0], seconds: 3.4, leave: lying.parent }];
    },
    wipe: () => swept(),
    tidy: () => swept(),
  };
  for (const name of ['solder', 'plug', 'wire', 'glue', 'strap', 'mounts', 'tie', 'rub', 'dress', 'mask', 'press', 'pin', 'shift', 'cutSeam', 'pry', 'pull', 'unstrap', 'unpin']) own[name] = (a, x) => PLAY[name](a, over(x));
  for (const name of ['near', 'read', 'think', 'round', 'sketch', 'lean', 'tidy', 'leave']) {
    const usual = own[name];
    own[name] = (a, x, how) => (a.on?.do?.firm ? null : tidyUp(a, how)) ?? usual?.(a, x, how);
  }
  return own;

  function leaning({ seconds }) { return [{ act: 'leanOn', edge: [HOME_X(bench), 0.49, TOP], looks: bench.sights(), seconds }]; }

  function swept() {
    const rag = props.rag, { p, q } = world(rag), path = bench.freeStrip();
    return path ? [{ act: 'wipe', object: rag, from: p, fromTurn: q, size: props.ragSize, path, seconds: 3, leave: lying.parent }] : null;
  }

  // a sheet of what it will be made of
  function stock(a) {
    const object = blank(a.materials?.[0]), { at } = spotOf('rack');
    bench.dress(object);
    object.position.set(...at);
    lying.parent.add(object);
    return [{ act: 'pick', item: 'stock', object, from: at, size: [0.34, 0.26, 0.005], own: true }, 'picked'];
  }

  // What a part is put on: the robot, or the group that is put together beside it
  function goesOn(to, link) { return to && to !== 'robot' ? seen.jig(to).inner : standing.linkNode(link); }

  // From where a part will go in later: the way of the act "place" of the same job
  function comesFrom(key, control, rec) { const a = control.job.acts.find((b) => b.act === 'place' && b.key === key); return a ? freeWay(a, rec) : null; }

  // The way in that the plan has goes by the kind of part alone. Where metal is in it by now, the next best one that is free: down from
  // above beside the guard, slanting in under half a lid, or flat in from the side under a deck that does not come off
  function freeWay(a, rec) {
    if (a.looked || a.to !== 'robot' || !rec?.piece) return a.from;
    const { space } = bench, { mid, size } = rec.piece, at = [mid.x, mid.y, mid.z], s = [size.x, size.y, size.z], spots = [-0.35, 0, 0.35], p = {};
    const taken = (d) => {
      let n = 0;
      for (const x of spots) for (const y of spots) for (const z of spots) for (let far = 0.008; far < 0.16; far += 0.006) {
        const off = [x * s[0] + d[0] * far, y * s[1] + d[1] * far, z * s[2] + d[2] * far];
        if (off.every((v, k) => Math.abs(v) < s[k] / 2 + 0.004)) continue;                 // that is where it will be
        p.x = at[0] + off[0]; p.y = at[1] + off[1]; p.z = at[2] + off[2];
        if (space.cells?.[space.index(p)] > 0) { n++; break; }
      }
      return n / 27;
    };
    a.looked = true;
    const first = taken(a.from);
    if (first < 0.2) return a.from;
    let best = { d: a.from, cost: first };
    for (const [d, more] of WAYS_IN) { const cost = taken(d) + more; if (cost < best.cost - 0.08) best = { d, cost }; }
    a.from = best.d;
    return a.from;
  }

  // High enough to pass over everything that stands there already
  function above(rec, from, q) {
    if (new Vector3(...from).applyQuaternion(q).z < 0.7) return undefined;
    const { p } = world(standing.root), low = p.z + rec.piece.mid.z - rec.piece.size.z / 2;
    return Math.max(0.05, Math.min(0.22, standing.highest() - low + 0.02));
  }
}

const HOME_X = (bench) => bench.worker('you').home.x + 0.02;

export function wayOut(item) {
  const s = item?.size;
  if (!s) return [0, 0, 1];                                            // a belt or a chain has none
  const thin = s.indexOf(Math.min(...s));
  if (item.own && thin !== 2 && s[thin] < 0.25 * Math.max(...s)) return [0, 1, 2].map((k) => (k === thin ? Math.sign(item.mid[k]) || 1 : 0));
  return [0, 0, 1];
}

const METAL = { AR500: '#6f6a66', steel: '#8b8f95', titanium: '#9a9690', aluminium: '#c3c7cc' };
function blank(material = 'aluminium') {
  const name = Object.keys(METAL).find((k) => new RegExp(k, 'i').test(material));
  const mesh = new Shapes().block(name ? 'brushed' : 'cream', [0, 0, 0], [0.34, 0.26, 0.005], 0.0008).done('blank'), object = new Group();
  object.add(mesh);
  return object;
}


